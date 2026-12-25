// Shared signaling storage. Local development uses process memory.
const memory = new Map();
const viewers = new Map();
// Vercel's Upstash integration injects the REST credentials as KV_* variables.
const restUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const remote = Boolean(restUrl && token);
function requireStore() {
  if (!remote && process.env.VERCEL) {
    throw new Error('Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, or connect Upstash for Redis.');
  }
}
async function redis(command) {
  const response = await fetch(restUrl.replace(/\/$/, ''), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(command)
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error('Signaling storage unavailable');
  return data.result;
}
async function get(key) {
  if (remote) return redis(['GET', key]);
  const item = memory.get(key);
  if (!item || item.until < Date.now()) { memory.delete(key); return null; }
  return item.value;
}
async function set(key, value) {
  if (remote) return redis(['SET', key, JSON.stringify(value), 'EX', 120]);
  memory.set(key, { value, until: Date.now() + 120000 });
}
function decode(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
}
async function touch(room, id) {
  const now = Date.now(), key = 'mimic:' + room + ':viewers';
  if (remote) {
    await redis(['ZADD', key, now, id]);
    await redis(['EXPIRE', key, 120]);
  } else {
    if (!viewers.has(room)) viewers.set(room, new Map());
    viewers.get(room).set(id, now);
  }
}
async function list(room) {
  const cutoff = Date.now() - 20000, key = 'mimic:' + room + ':viewers';
  if (remote) {
    await redis(['ZREMRANGEBYSCORE', key, '-inf', cutoff]);
    return (await redis(['ZRANGEBYSCORE', key, cutoff, '+inf'])).slice(0, 8);
  }
  const entries = viewers.get(room) || new Map();
  for (const [id, time] of entries) if (time < cutoff) entries.delete(id);
  return [...entries.keys()].slice(0, 8);
}
const valid = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{12,80}$/.test(value);
async function handle(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const reply = (status, data) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
  };
  try {
    requireStore();
    const url = new URL(req.url, 'http://localhost');
    let body = req.body;
    if (req.method === 'POST' && body === undefined) {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 100000) return reply(413, { error: 'Request too large' });
      }
      try { body = JSON.parse(raw); } catch { return reply(400, { error: 'Invalid request' }); }
    }
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { return reply(400, { error: 'Invalid request' }); } }
    const room = req.method === 'GET' ? url.searchParams.get('room') : body?.room;
    if (!valid(room)) return reply(400, { error: 'Invalid room' });
    const prefix = 'mimic:' + room + ':';
    if (req.method === 'GET' && url.searchParams.get('role') === 'host') {
      const ids = await list(room);
      const peers = await Promise.all(ids.map(async id => ({ id, answer: decode(await get(prefix + id + ':answer')) })));
      return reply(200, { peers });
    }
    const id = req.method === 'GET' ? url.searchParams.get('viewer') : body?.viewer;
    if (!valid(id)) return reply(400, { error: 'Invalid viewer' });
    if (req.method === 'GET') return reply(200, { offer: decode(await get(prefix + id + ':offer')) });
    if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' });
    if (body.action === 'join') { await touch(room, id); return reply(200, { ok: true }); }
    if (body.action === 'offer' || body.action === 'answer') {
      const value = body.value;
      if (!valid(value?.id) || typeof value?.sdp?.sdp !== 'string' || value.sdp.sdp.length > 80000 ||
          value.sdp.type !== body.action) return reply(400, { error: 'Invalid description' });
      await set(prefix + id + ':' + body.action, value);
      return reply(200, { ok: true });
    }
    return reply(400, { error: 'Unknown action' });
  } catch (error) {
    return reply(503, { error: error.message });
  }
}
module.exports = { handle };
