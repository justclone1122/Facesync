# Self-hosted AI reference video

This experimental renderer runs Wan-Animate-2 Distilled on a CUDA GPU you
control. No Vidu account or paid video-generation API is used. It downloads
public model weights from Hugging Face on first use. Review the model license
and the cost of your GPU host before running it.

The browser collects 17 camera frames at 12 fps. The GPU generates a batch
from those frames and the reference photo, and the studio sends the returned
video to the existing OBS output URL. This is buffered inference, not a
guaranteed real-time stream. A batch may take much longer than its playback
duration. Independent batches can show discontinuities and identity drift.

## Run on your GPU host

Use Linux, Python 3.11, a compatible NVIDIA CUDA driver, ample RAM and disk.
The model is 14B parameters. Follow the upstream memory guidance. The example
uses CPU block offload and compilation, which can still require substantial
GPU and system memory. Install the appropriate CUDA PyTorch build first,
then install the remaining dependencies:

```sh
python -m venv .venv
source .venv/bin/activate
pip install torch==2.7.0 torchvision==0.22.0 torchaudio==2.7.0 --index-url https://download.pytorch.org/whl/cu126
pip install -r requirements.txt
```

Set `RENDER_SHARED_SECRET` to the same application secret used by Vercel.
Run from this directory with one worker:

```sh
uvicorn renderer:app --host 127.0.0.1 --port 8000
```

Expose the service through your own HTTPS reverse proxy with WebSocket support.
The studio connects to its public `wss://…/ws` URL. On Vercel set
`GPU_RENDER_URL` to that URL, and set `RENDER_SHARED_SECRET` and
`RENDER_ACCESS_CODE` for the studio. Redeploy the Vercel project after changing
environment variables. These last two values belong to your own application.

Upload a clear reference photo showing the upper body, enable the camera,
enter the studio access code and select **Start self-hosted AI**. Once a batch
appears, start the OBS stream and use the copied Browser Source URL at
960 × 540. Keep the studio tab open.

This integration has not been run on a CUDA GPU. Verify the installed
Diffusers version, memory use, first-batch latency and output on your host
before relying on it for a live broadcast. Model API changes may require
pinning a compatible Diffusers revision. The provider example is at
https://huggingface.co/docs/diffusers/main/en/api/pipelines/wan_animate_2
and the upstream project is https://github.com/Wan-Video/Wan-Animate-2 .
