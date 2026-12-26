const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/vidu-session.js');
function response() {
  return {headers:{},statusCode:200,setHeader(k,v){this.headers[k]=v},end(body){this.body=JSON.parse(body)}};
}
test('unconfigured service reports unavailable', async()=>{
  delete process.env.VIDU_API_KEY;delete process.env.RENDER_ACCESS_CODE;
  const res=response();await handler({method:'POST',body:{}},res);assert.equal(res.statusCode,503);
});
test('reference session uses provider response and requests S3 editing',async()=>{
  process.env.VIDU_API_KEY='test-key';process.env.RENDER_ACCESS_CODE='test-code';
  const original=global.fetch;
  global.fetch=async(url,opts)=>{
    assert.equal(url,'https://api.vidu.com/live/v1/streams');
    const body=JSON.parse(opts.body);assert.equal(body.model,'vidu-s3');
    assert.equal(body.images.length,1);assert.match(body.prompt,/<Image1>/);
    return {ok:true,json:async()=>({live:{id:'42'},client_secret:'temporary',rtc:{token:'rtc',user_id:'user'},render_uid:'render'})};
  };
  try {
    const res=response();await handler({method:'POST',body:{accessCode:'test-code',image:'data:image/jpeg;base64,YQ=='}},res);
    assert.equal(res.statusCode,200);assert.equal(res.body.liveId,'42');assert.equal(res.body.renderUid,'render');
    assert.equal(res.body.VIDU_API_KEY,undefined);
  } finally {global.fetch=original}
});
