"""Experimental GPU renderer for Mimic Studio. Deploy with Modal."""
import modal

app = modal.App("mimic-studio-renderer")
image = (
    modal.Image.debian_slim(python_version="3.10")
    .apt_install("git", "ffmpeg", "libgl1", "libglib2.0-0", "libsm6", "libxext6", "libxrender1")
    .run_commands(
        "git clone --depth 1 https://github.com/KlingAIResearch/LivePortrait.git /opt/liveportrait",
        "pip install torch==2.3.0 torchvision==0.18.0 --index-url https://download.pytorch.org/whl/cu118",
        "pip install -r /opt/liveportrait/requirements.txt opencv-python-headless==4.10.0.84 huggingface_hub==0.25.2",
        "python -c \"from huggingface_hub import snapshot_download; snapshot_download('KlingTeam/LivePortrait', local_dir='/opt/liveportrait/pretrained_weights', allow_patterns=['liveportrait/**','insightface/**'])\"",
    )
    .pip_install("fastapi[standard]")
)


@app.function(
    image=image,
    gpu="L4",
    secrets=[modal.Secret.from_name("mimic-render")],
    timeout=3600,
    scaledown_window=60,
)
@modal.concurrent(max_inputs=1)
@modal.asgi_app()
def web():
    import base64
    import hashlib
    import hmac
    import os
    import sys
    import time

    import cv2
    import numpy as np
    import torch
    from fastapi import FastAPI, WebSocket, WebSocketDisconnect

    sys.path.insert(0, "/opt/liveportrait")
    api = FastAPI()
    pipeline = None

    def valid_token(token):
        try:
            expiry, nonce, signature = token.split(".")
            payload = expiry + "." + nonce
            expected = hmac.new(
                os.environ["RENDER_SHARED_SECRET"].encode(), payload.encode(), hashlib.sha256
            ).hexdigest()
            return int(time.time()) <= int(expiry) <= int(time.time()) + 180 and hmac.compare_digest(signature, expected)
        except (ValueError, TypeError, KeyError, AttributeError):
            return False

    def decode(data):
        if len(data) > 2_000_000:
            raise ValueError("Image too large")
        bgr = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if bgr is None or max(bgr.shape[:2]) > 1800:
            raise ValueError("Invalid image")
        return cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)

    @api.websocket("/ws")
    async def render(ws: WebSocket):
        nonlocal pipeline
        await ws.accept()
        try:
            init = await ws.receive_json()
            if not valid_token(init.get("token")):
                await ws.close(code=1008)
                return
            source = init.get("source", "")
            if not source.startswith("data:image/jpeg;base64,"):
                raise ValueError("Invalid source")
            rgb = decode(base64.b64decode(source.split(",", 1)[1], validate=True))
            from src.config.inference_config import InferenceConfig
            from src.config.crop_config import CropConfig
            from src.live_portrait_pipeline import LivePortraitPipeline
            from src.utils.camera import get_rotation_matrix
            from src.utils.crop import prepare_paste_back, paste_back

            if pipeline is None:
                pipeline = LivePortraitPipeline(InferenceConfig(), CropConfig())
            wrapper, cropper = pipeline.live_portrait_wrapper, pipeline.cropper
            crop = cropper.crop_source_image(rgb, cropper.crop_cfg)
            if crop is None:
                await ws.send_json({"type": "error", "message": "No face found in the uploaded portrait."})
                await ws.close()
                return
            with torch.inference_mode():
                source_tensor = wrapper.prepare_source(crop["img_crop_256x256"])
                source_info = wrapper.get_kp_info(source_tensor)
                source_rot = get_rotation_matrix(source_info["pitch"], source_info["yaw"], source_info["roll"])
                source_kp = wrapper.transform_keypoint(source_info)
                features = wrapper.extract_feature_3d(source_tensor)
            mask = prepare_paste_back(wrapper.inference_cfg.mask_crop, crop["M_c2o"], (rgb.shape[1], rgb.shape[0]))
            baseline = None
            last_exp = None
            last_rot = None
            await ws.send_json({"type": "ready"})
            while True:
                frame = decode(await ws.receive_bytes())
                driving_crop = cropper.crop_source_image(frame, cropper.crop_cfg)
                if driving_crop is None:
                    await ws.send_json({"type": "no_face"})
                    continue
                with torch.inference_mode():
                    tensor = wrapper.prepare_source(driving_crop["img_crop_256x256"])
                    info = wrapper.get_kp_info(tensor)
                    rotation = get_rotation_matrix(info["pitch"], info["yaw"], info["roll"])
                    if baseline is None:
                        baseline = {"exp": info["exp"].clone(), "rot": rotation.clone()}
                    exp = source_info["exp"] + info["exp"] - baseline["exp"]
                    rot = (rotation @ baseline["rot"].transpose(1, 2)) @ source_rot
                    if last_exp is not None:
                        exp = .65 * exp + .35 * last_exp
                    last_exp = exp.clone()
                    # Smooth rotation in keypoint space after decoding to keep pose matrices valid.
                    target = source_info["scale"][:, :, None] * (source_info["kp"] @ rot + exp)
                    target[:, :, :2] += source_info["t"][:, None, :2]
                    if last_rot is not None:
                        target = .75 * target + .25 * last_rot
                    last_rot = target.clone()
                    target = wrapper.stitching(source_kp, target)
                    output = wrapper.warp_decode(features, source_kp, target)
                    face = wrapper.parse_output(output["out"])[0]
                face = cv2.resize(face, (cropper.crop_cfg.dsize, cropper.crop_cfg.dsize))
                result = paste_back(face, crop["M_c2o"], rgb, mask)
                ok, jpeg = cv2.imencode(".jpg", cv2.cvtColor(result, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 82])
                if not ok:
                    raise ValueError("Encoding failed")
                await ws.send_bytes(jpeg.tobytes())
        except WebSocketDisconnect:
            pass
        except Exception:
            import traceback
            traceback.print_exc()
            try:
                await ws.send_json({"type": "error", "message": "GPU renderer failed. Check Modal logs."})
                await ws.close()
            except Exception:
                pass

    return api
