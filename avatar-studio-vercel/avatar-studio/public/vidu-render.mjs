// Vidu S3 editing: publish camera video and receive the generated remote track.
let sdkPromise;
// Complete the provider's hangup flow if the operator stops during startup.
function endPendingSession(session) {
  const id=crypto.randomUUID(), url=new URL('wss://api.vidu.com/live/s_editing/realtime/'+encodeURIComponent(session.liveId)+'/stream');
  url.searchParams.set('conn_id',id);url.searchParams.set('client_secret',session.clientSecret);
  let ws, retry, deadline, seq=0;
  const finish=()=>{clearTimeout(retry);clearTimeout(deadline);try{ws?.close()}catch{}};
  const send=(type,payload)=>ws.send(JSON.stringify({type,live_id:session.liveId,conn_id:id,seq_id:++seq,payload}));
  try{
    ws=new WebSocket(url);deadline=setTimeout(finish,30000);
    ws.onopen=()=>send(1,{conn_init:{version:1}});
    ws.onmessage=e=>{
      let m;try{m=JSON.parse(e.data)}catch{return}
      const ack=m.payload?.conn_init_ack;
      if(m.type===2&&ack?.success){send(5,{hangup:{hangup_reason:'user_hangup'}});finish()}
      else if(m.type===2&&ack?.error_code==='NOT_READY')retry=setTimeout(()=>{if(ws.readyState===1)send(1,{conn_init:{version:1}})},2000);
      else if(m.type===2)finish();
    };
    ws.onerror=finish;
  }catch{finish()}
}
function loadSdk() {
  if (window.AliRtcEngine) return Promise.resolve(window.AliRtcEngine);
  if (!sdkPromise) sdkPromise = new Promise((resolve,reject) => {
    const script=document.createElement('script');
    script.src='https://g.alicdn.com/apsara-media-box/imp-web-rtc/7.1.9/aliyun-rtc-sdk.js';
    script.onload=()=>window.AliRtcEngine?resolve(window.AliRtcEngine):reject(Error('Video SDK unavailable.'));
    script.onerror=()=>reject(Error('Video SDK could not load.'));
    document.head.append(script);
  }).catch(error=>{sdkPromise=null;throw error});
  return sdkPromise;
}
export function startVidu(source,accessCode,{status,onVideo,onEnd}) {
  let stopped=false, initialized=false, socket=null, engine=null, session=null, remote=null, retry=0, timeout=0;
  const connId=crypto.randomUUID(), preview=document.querySelector('#viduPreview');
  const signal=(type,payload)=>({
    type,live_id:session.liveId,conn_id:connId,seq_id:++signal.sequence,payload
  });
  signal.sequence=0;
  function stop() {
    if(stopped)return;
    stopped=true;clearTimeout(retry);clearTimeout(timeout);
    if(socket?.readyState===WebSocket.OPEN&&initialized)
      socket.send(JSON.stringify(signal(5,{hangup:{hangup_reason:'user_hangup'}})));
    else if(session?.liveId)endPendingSession(session);
    if(socket)socket.close();
    if(engine){
      const e=engine;engine=null;
      Promise.resolve().then(async()=>{
        try{await e.stopPreview?.();await e.leaveChannel?.()}catch{}
        try{e.destroy()}catch{}
      });
    }
    if(remote){remote.srcObject=null;remote.remove();remote=null}
    preview.replaceChildren();preview.hidden=true;
    onVideo(null);
  }
  function fail(message){if(stopped)return;stop();status(message);onEnd()}
  async function run(){
    status('Loading video connection…');
    const sdk=await loadSdk();
    if(stopped)return;
    const support=await sdk.isSupported();
    if(!support.support)throw Error('This browser does not support the AI video connection.');
    // Ask for camera access before creating a potentially billable session.
    const permissionStream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
    permissionStream.getTracks().forEach(track=>track.stop());
    if(stopped)return;
    const imageCanvas=document.createElement('canvas');
    const scale=Math.min(1,1024/Math.max(source.width,source.height));
    imageCanvas.width=Math.round(source.width*scale);imageCanvas.height=Math.round(source.height*scale);
    imageCanvas.getContext('2d').drawImage(source,0,0,imageCanvas.width,imageCanvas.height);
    const response=await fetch('/api/vidu-session',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({accessCode,image:imageCanvas.toDataURL('image/jpeg',.85)})});
    session=await response.json();
    if(!response.ok)throw Error(session.error||'AI session could not start.');
    if(stopped){endPendingSession(session);return}
    status('Connecting AI session…');
    const url=new URL('wss://api.vidu.com/live/s_editing/realtime/'+encodeURIComponent(session.liveId)+'/stream');
    url.searchParams.set('conn_id',connId);url.searchParams.set('client_secret',session.clientSecret);
    await new Promise((resolve,reject)=>{
      const init=()=>{if(!stopped&&socket?.readyState===WebSocket.OPEN)
        socket.send(JSON.stringify(signal(1,{conn_init:{version:1}})))};
      socket=new WebSocket(url);
      timeout=setTimeout(()=>reject(Error('AI session initialization timed out.')),120000);
      socket.onopen=init;
      socket.onmessage=event=>{
        let msg;try{msg=JSON.parse(event.data)}catch{return}
        const ack=msg.payload?.conn_init_ack;
        if(msg.type===2&&ack){
          if(ack.success===true){initialized=true;clearTimeout(timeout);resolve()}
          else if(ack.error_code==='NOT_READY')retry=setTimeout(init,2000);
          else{clearTimeout(timeout);reject(Error('AI session initialization failed.'))}
        }else if(msg.type===6){clearTimeout(timeout);reject(Error('AI session ended.'));if(initialized)fail('AI session ended.')}
      };
      socket.onerror=()=>reject(Error('AI control connection failed.'));
      socket.onclose=()=>{reject(Error('AI control connection closed.'));if(initialized&&!stopped)fail('AI connection closed.')};
    });
    if(stopped)return;
    engine=sdk.getInstance();
    await engine.setChannelProfile?.('communication');
    await engine.setDefaultPublishLocalAudioStream?.(false);
    await engine.setDefaultPublishLocalVideoStream?.(true);
    await engine.setDefaultSubscribeAllRemoteVideoStreams?.(true);
    await engine.setDefaultSubscribeAllRemoteAudioStreams?.(false);
    const showRemote=(uid,state)=>{
      if(String(uid)!==String(session.renderUid)||state!==3||remote||stopped)return;
      remote=document.createElement('video');remote.autoplay=true;remote.playsInline=true;remote.muted=true;
      remote.className='viduRemote';document.body.append(remote);
      remote.onplaying=()=>{if(!stopped){onVideo(remote);status('AI video live')}};
      engine.setRemoteViewConfig(remote,uid,1);
      remote.play().catch(()=>{});
    };
    engine.on('videoSubscribeStateChanged',(uid,oldState,newState)=>showRemote(uid,newState));
    engine.on('bye',()=>fail('AI video room closed.'));
    await engine.joinChannel(session.rtc.token,session.rtc.userId);
    if(stopped)return;
    preview.hidden=false;
    await engine.setLocalViewConfig?.('viduPreview',1);
    await engine.startPreview?.(1);
    await engine.publishLocalVideoStream?.(true);
    status('Waiting for generated video…');
  }
  run().catch(error=>fail(error.message||'AI video failed.'));
  return stop;
}
