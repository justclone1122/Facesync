# Mimic Studio

A mobile camera-driven avatar studio with a shareable OBS Browser source. The phone renders an illustrated avatar or a portrait animated with mouth, eye, brow, and limited head-pose adjustments. WebRTC carries the rendered video to OBS. Vercel Functions exchange connection descriptions through Upstash Redis.

## Deploy on Vercel

1. Extract this project and push its contents to a Git repository. The repository root should contain `package.json`, `vercel.json`, `api/`, `lib/`, and `public/`.
2. Import the repository into Vercel. Choose **Other** as the framework. Leave the build and output settings at their defaults. If the project lives in a subfolder, select that folder as the Root Directory.
3. Create an Upstash Redis database. In its REST connection details, copy the REST URL and token. Add these environment variables to the Vercel project:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
4. Deploy. If you added the variables after deploying, redeploy.
5. Open the HTTPS deployment URL on your phone. Enable the camera, allow access, and choose an avatar or upload a front-facing portrait. Re-center while holding a neutral expression.
6. Press **Start OBS stream**. Copy the OBS output URL from the studio.
7. In OBS, add a **Browser** source with that URL. Set the dimensions to 960 × 540. Keep the studio open on the phone.

The studio URL contains a randomly generated room identifier. The copied output URL joins that room. Use a fresh studio URL for a new room and keep the room link private. One studio should publish per room. The stream contains video only. Use a separate audio source in OBS.

## Connections across networks

The app uses WebRTC with a public STUN server by default. Some mobile carriers and networks require a TURN relay. For those networks, obtain TURN service credentials and add these Vercel environment variables before redeploying:

- `TURN_URL` — one or more comma-separated TURN URLs
- `TURN_USERNAME`
- `TURN_PASSWORD`

The browser receives these TURN credentials to establish the connection. Use provider-issued credentials intended for browser clients. TURN traffic may incur usage charges. Redis is used for signaling, and does not carry the video.

## Local development

With Node.js 20 or later, run `npm start` and open `http://localhost:4173`. Local signaling uses memory in the Node process, so no Redis setup is needed. Open the studio and its output link in separate tabs to try the connection. For phone camera access across devices, use the HTTPS deployment.

## Limitations

Face tracking uses MediaPipe assets downloaded from external hosts on first use. Portrait animation retargets expression scores onto the uploaded face using a 2D landmark mesh. It cannot reconstruct hidden parts of the face or create a fully photorealistic 3D head turn. Actual performance depends on the phone and browser. Keep the phone awake and the studio in the foreground while streaming. Use portraits with the subject's permission.

## Updating an existing deployment

Copy the updated `public/studio.js` and `public/portrait-warp.js` into the corresponding `public/` folder in your repository. Commit the changes and redeploy on Vercel. Refresh the studio page before uploading the portrait again. Existing Redis environment variables can remain unchanged.

The app is a prototype with room links, no account system, and no recording. Anyone with a room link can join its output. For public multi-user use, add an application access system and a production TURN credential service.
