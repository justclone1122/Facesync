// One in-flight frame at a time keeps latency bounded on mobile networks.
export async function startCloudRenderer(source, video, accessCode, onStatus, onFrame, onClose) {
  const response=await fetch('/api/render-session',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({accessCode})});
  const session=await response.json();
  if(!response.ok)throw Error(session.error||'Cloud renderer unavailable');
  const url=new URL(session.url);
  if(url.protocol==='https:')url.protocol='wss:';
  if(url.protocol!=='wss:')throw Error('Renderer URL must use HTTPS or WSS');
  const socket=new WebSocket(url);socket.binaryType='blob';
  const upload=document.createElement('canvas');
  const ratio=Math.min(1,1024/Math.max(source.width,source.height));
  upload.width=Math.round(source.width*ratio);upload.height=Math.round(source.height*ratio);
  upload.getContext('2d').drawImage(source,0,0,upload.width,upload.height);
  const camera=document.createElement('canvas');camera.width=512;camera.height=512;
  const ctx=camera.getContext('2d',{alpha:false});
  let stopped=false, timer=0, lastTime=-1, ready=false;
  const stop=()=>{stopped=true;clearTimeout(timer);socket.close()};
  function sendFrame(){
    if(stopped||socket.readyState!==WebSocket.OPEN||!ready)return;
    if(video.readyState<2||video.currentTime===lastTime){timer=setTimeout(sendFrame,40);return}
    lastTime=video.currentTime;
    const scale=Math.min(512/video.videoWidth,512/video.videoHeight);
    const w=video.videoWidth*scale,h=video.videoHeight*scale;
    ctx.fillStyle='#000';ctx.fillRect(0,0,512,512);ctx.drawImage(video,(512-w)/2,(512-h)/2,w,h);
    camera.toBlob(blob=>{if(!stopped&&blob&&socket.readyState===WebSocket.OPEN)socket.send(blob)},'image/jpeg',.78);
  }
  socket.onopen=()=>{
    onStatus('Loading GPU model…');
    socket.send(JSON.stringify({token:session.token,source:upload.toDataURL('image/jpeg',.8)}));
  };
  socket.onmessage=async event=>{
    if(stopped)return;
    if(typeof event.data==='string'){
      let msg;try{msg=JSON.parse(event.data)}catch{return}
      if(msg.type==='ready'){ready=true;onStatus('Cloud AI connected');sendFrame();return}
      if(msg.type==='no_face'){onStatus('Camera face not detected');timer=setTimeout(sendFrame,80);return}
      if(msg.type==='error'){onStatus(msg.message||'Renderer error');stop();onClose();return}
      return;
    }
    try{
      const bitmap=await createImageBitmap(event.data);
      if(stopped){bitmap.close();return}
      onFrame(bitmap);onStatus('Cloud AI live');
    }catch{onStatus('Invalid rendered frame')}
    timer=setTimeout(sendFrame,65);
  };
  socket.onerror=()=>{if(!stopped)onStatus('Cloud connection failed')};
  socket.onclose=()=>{clearTimeout(timer);if(!stopped){stopped=true;onStatus('Cloud connection closed');onClose()}};
  onStatus('Connecting to GPU…');
  return stop;
}
