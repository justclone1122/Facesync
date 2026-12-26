# AI reference video

The optional Vidu S3 Editing integration sends the reference photo and camera
video to Vidu. Vidu generates the returned video. FaceSync publishes that
returned video through its existing OBS Browser Source link. This is an
experimental integration and has not been tested against a paid Vidu session.
Results, latency, hand detail and identity consistency depend on the provider.

## Setup

1. Obtain a Vidu MaaS API key with access to S3 real-time editing. Review
   Vidu's pricing and data terms before using it.
2. In the Vercel project environment settings, set `VIDU_API_KEY` to the
   full Vidu API key and `RENDER_ACCESS_CODE` to an operator access code.
   Apply them to Production and redeploy. Keep these values out of source code.
3. Open the studio, upload a clear reference photo showing the head, torso
   and arms, and enter the studio access code in AI reference video.
4. Start AI reference video and allow camera access. Wait for AI video live.
   Start the OBS stream and copy the output URL into an OBS Browser Source
   at 960 by 540. Keep the studio tab open.
5. Stop AI reference video when finished. Check the Vidu console for ended
   sessions and usage. Sessions may incur charges.

The browser uses the Alibaba RTC SDK to publish the camera and subscribe to
the Vidu result. The studio displays only the remote generated video in AI
mode. Microphone audio is not included in the OBS canvas stream.

Documentation:
- https://platform.vidu.com/vidu-stream/doc/s3-editing/realtime/introduction
- https://platform.vidu.com/vidu-stream/doc/s3-editing/quick-start
