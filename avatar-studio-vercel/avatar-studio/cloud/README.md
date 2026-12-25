# Online GPU rendering

This experimental integration uses the original LivePortrait PyTorch renderer on a Modal GPU. Vercel hosts the studio and issues short-lived connection tokens. OBS continues to receive the studio's WebRTC output. No local GPU is required.

## Before deploying

- GPU execution and image builds can incur charges. Set a budget and review Modal's current pricing first.
- The renderer receives the uploaded portrait and camera frames when you press **Start cloud rendering**. Use images and camera feeds with the subjects' permission.
- Review the LivePortrait and underlying model licenses, especially the InsightFace weights, before commercial use.
- This integration has not been tested on a live Modal GPU. Check the build and runtime logs during your first deployment.

## Deploy

1. Create a Modal account and configure its billing. Create a Modal secret named `mimic-render` with one value, `RENDER_SHARED_SECRET`, containing a long random value you generate.
2. Deploy `cloud/modal_renderer.py` using one of the methods below. The first build downloads model weights and can take time.
3. In Vercel project settings, add these environment variables for the deployment environment:

   | Variable | Value |
   | --- | --- |
   | `MODAL_RENDER_URL` | The Modal web endpoint URL followed by `/ws` |
   | `RENDER_SHARED_SECRET` | The same value stored in the Modal secret |
   | `RENDER_ACCESS_CODE` | A separate, long access code you choose for studio operators |

4. Redeploy Vercel. Keep the existing Upstash variables.
5. Open the studio, enable the camera, upload a portrait, and select it. Face the camera with a neutral expression. Enter the access code and press **Start cloud rendering**. The first connection may wait for the GPU and model to load.
6. Start the OBS stream and use the existing copied OBS link.

The access code is entered in the studio and sent to Vercel to request a short-lived token. Keep the shared secret on the server and out of the frontend. The prototype has no user accounts or usage quotas. Set provider spending limits and add account-based access and rate controls before opening it to the public. GPU instances can start before a connection is rejected, so unauthorized traffic can still create costs.

The browser sends one compressed camera frame at a time and waits for the rendered frame. Network latency and GPU speed determine the actual frame rate. A single worker handles one connection at a time. The cloud path currently uses neural expression and rotation transfer, with limited ability to infer hidden details. It cannot guarantee accurate tongue or teeth from one photo.

## Deploy entirely online

With the project in GitHub, keep the included `.github/workflows/deploy-renderer.yml` file. Create a Modal token in your Modal account and add its ID and secret as GitHub Actions repository secrets named `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`. In GitHub, open **Actions → Deploy GPU renderer → Run workflow**. This manually starts the deployment. Read the job log for the endpoint URL.

Alternatively, from a computer with Python installed, run `python -m pip install modal`, `modal setup`, and `modal deploy cloud/modal_renderer.py`. The GPU runs on Modal in both cases.
