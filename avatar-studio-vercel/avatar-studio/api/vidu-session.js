const crypto = require('node:crypto');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const reply = (status, data) => { res.statusCode = status; res.end(JSON.stringify(data)); };
  if (req.method !== 'POST') return reply(405, {error:'Use POST.'});
  const {VIDU_API_KEY, RENDER_ACCESS_CODE} = process.env;
  if (!VIDU_API_KEY || !RENDER_ACCESS_CODE)
    return reply(503, {error:'Vidu AI is not configured on this deployment.'});
  const {accessCode, image} = req.body || {};
  const hash = value => crypto.createHash('sha256').update(value).digest();
  if (typeof accessCode !== 'string' || !crypto.timingSafeEqual(hash(accessCode), hash(RENDER_ACCESS_CODE)))
    return reply(403, {error:'Incorrect studio access code.'});
  if (typeof image !== 'string' || image.length > 3500000 ||
      !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image))
    return reply(400, {error:'A valid reference image is required.'});
  try {
    const response = await fetch('https://api.vidu.com/live/v1/streams', {
      method:'POST',
      headers:{Authorization:VIDU_API_KEY, 'Content-Type':'application/json'},
      body:JSON.stringify({
        model:'vidu-s3',
        prompt:'Replace the person in the incoming video with the person in <Image1>. Preserve the driving video head turns, facial expressions, speech mouth movements, shoulder motion, arm and hand gestures and timing. Keep the reference person identity and clothing consistent across frames. Produce natural continuous video.',
        images:[image], enhance:false, resolution:'720p', moderation:'strict',
        managed_rtc:{provider:'artc'}
      }),
      signal:AbortSignal.timeout(30000)
    });
    if (!response.ok) return reply(502, {error:'Vidu could not start the session. Check your Vidu plan and API access.'});
    const data = await response.json();
    if (!data.live?.id || !data.client_secret || !data.rtc?.token || !data.render_uid)
      return reply(502, {error:'Vidu returned incomplete session information.'});
    return reply(200, {liveId:String(data.live.id), clientSecret:data.client_secret,
      rtc:{token:data.rtc.token, userId:data.rtc.user_id}, renderUid:data.render_uid});
  } catch {
    return reply(502, {error:'Vidu session creation failed. Please try again.'});
  }
};
