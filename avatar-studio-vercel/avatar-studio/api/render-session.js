const crypto = require('node:crypto');
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
  const { MODAL_RENDER_URL, GPU_RENDER_URL, RENDER_SHARED_SECRET, RENDER_ACCESS_CODE } = process.env;
  const renderUrl = req.body?.kind === 'gpu' ? GPU_RENDER_URL : MODAL_RENDER_URL;
  if (!renderUrl || !RENDER_SHARED_SECRET || !RENDER_ACCESS_CODE) {
    res.statusCode = 503; return res.end(JSON.stringify({error:'Cloud renderer is not configured.'}));
  }
  const supplied = req.body?.accessCode;
  const hash = s => crypto.createHash('sha256').update(String(s)).digest();
  if (typeof supplied !== 'string' || !crypto.timingSafeEqual(hash(supplied), hash(RENDER_ACCESS_CODE))) {
    res.statusCode = 403; return res.end(JSON.stringify({error:'Incorrect renderer access code.'}));
  }
  const payload = Math.floor(Date.now()/1000+120) + '.' + crypto.randomBytes(16).toString('hex');
  const signature = crypto.createHmac('sha256', RENDER_SHARED_SECRET).update(payload).digest('hex');
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({url:renderUrl, token:payload+'.'+signature}));
};
