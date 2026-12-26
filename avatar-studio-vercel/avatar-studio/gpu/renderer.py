"""Self-hosted reference video renderer. Run on a CUDA GPU host, not Vercel."""
import asyncio
import base64
import hashlib
import hmac
import io
import json
import os
import time

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from PIL import Image

app = FastAPI()
pipeline = None
gpu_lock = asyncio.Lock()
CHUNK = 17
FPS = 12


def valid_token(token):
    # Same short-lived studio token format as the existing cloud renderer.
    try:
        expiry, nonce, signature = token.split(".")
        secret = os.environ["RENDER_SHARED_SECRET"].encode()
        expected = hmac.new(secret, f"{expiry}.{nonce}".encode(), hashlib.sha256).hexdigest()
        return int(time.time()) <= int(expiry) <= int(time.time()) + 180 and hmac.compare_digest(signature, expected)
    except (KeyError, ValueError, AttributeError, TypeError):
        return False


def decode(raw):
    if len(raw) > 2_000_000:
        raise ValueError("Image too large")
    with Image.open(io.BytesIO(raw)) as im:
        if max(im.size) > 1800:
            raise ValueError("Image dimensions too large")
        return im.convert("RGB")


def load_pipeline():
    global pipeline
    if pipeline is not None:
        return pipeline
    import torch
    from diffusers import ModularPipeline
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU required")
    model = os.environ.get("MODEL_ID", "Wan-AI/Wan2.2-Animate-2-14B-Distilled-Diffusers")
    pipe = ModularPipeline.from_pretrained(model)
    pipe.load_components(dtype=torch.bfloat16)
    # Follow the memory-offload approach in the Diffusers Wan-Animate-2 example.
    pipe.transformer.enable_group_offload(
        onload_device=torch.device("cuda"), offload_device=torch.device("cpu"),
        offload_type="block_level", use_stream=True)
    pipe.text_encoder.to("cuda")
    pipe.image_encoder.to("cuda")
    pipe.vae.to("cuda")
    pipe.transformer.compile_repeated_blocks(fullgraph=False)
    pipeline = pipe
    return pipe


def render(reference, frames):
    import numpy as np
    import torch
    pipe = load_pipeline()
    with torch.inference_mode():
        videos = pipe(
            image=reference, driving_video=frames, driving_video_fps=FPS,
            fps=FPS, segment_frame_length=CHUNK, height=480, width=640,
            prompt="A realistic person from the reference image, following the driving video's head, face, arm and hand motion.",
            output="videos")
    encoded = []
    for frame in videos[0]:
        if not isinstance(frame, Image.Image):
            array = np.asarray(frame)
            if array.dtype != np.uint8:
                array = (array.clip(0, 1) * 255).astype("uint8")
            frame = Image.fromarray(array)
        buf = io.BytesIO()
        frame.convert("RGB").save(buf, "JPEG", quality=82)
        encoded.append(buf.getvalue())
    return encoded


@app.get("/health")
async def health():
    return {"service": "facesync-gpu", "model_loaded": pipeline is not None}


@app.websocket("/ws")
async def websocket(ws: WebSocket):
    await ws.accept()
    try:
        init = await asyncio.wait_for(ws.receive_json(), timeout=15)
        if not valid_token(init.get("token")):
            await ws.close(code=1008)
            return
        prefix, data = init["source"].split(",", 1)
        if prefix != "data:image/jpeg;base64":
            raise ValueError("Expected JPEG")
        reference = decode(base64.b64decode(data, validate=True))
        await ws.send_json({"type": "ready", "chunk": CHUNK, "fps": FPS})
        while True:
            message = await ws.receive_json()
            if message.get("type") != "chunk":
                raise ValueError("Expected chunk")
            data = message.get("frames", [])
            if len(data) != CHUNK:
                raise ValueError("Invalid frame count")
            frames = []
            for item in data:
                prefix, value = item.split(",", 1)
                if prefix != "data:image/jpeg;base64":
                    raise ValueError("Expected JPEG")
                frames.append(decode(base64.b64decode(value, validate=True)))
            await ws.send_json({"type": "rendering"})
            async with gpu_lock:
                result = await asyncio.to_thread(render, reference, frames)
            for frame in result:
                await ws.send_bytes(frame)
            await ws.send_json({"type": "complete"})
    except WebSocketDisconnect:
        pass
    except Exception:
        try:
            await ws.send_json({"type": "error", "message": "GPU rendering failed. Check the renderer logs."})
            await ws.close()
        except Exception:
            pass
