// Buffer a short driving clip, then play the generated frames as they arrive.
export async function startGpu(source,video,accessCode,{status,onFrame,onEnd}) {
  const response=await fetch('/api/render-session',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({accessCode,kind:'gpu'})});
  const session=await response.json();
  if(!response.ok)throw Error(session.error||'GPU renderer unavailable.');
  const url=new URL(session.url);
  if(url.protocol==='https:')url.protocol='wss:';
  if(url.protocol!=='wss:')throw Error('GPU renderer requires a secure WebSocket.');
  const ws=new WebSocket(url);ws.binaryType='blob';
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
  const ctx=canvas.getContext('2d',{alpha:false});
  const src=document.createElement('canvas'), scale=Math.min(1,1024/Math.max(source.width,source.height));
  src.width=Math.round(source.width*scale);src.height=Math.round(source.height*scale);
  src.getContext('2d').drawImage(source,0,0,src.width,src.height);
  let stopped=false,timer=0,playTimer=0,chunk=17,fps=12,frames=[],queue=[],inFlight=false,lastTime=-1;
  const stop=()=>{
    if(stopped)return;stopped=true;clearInterval(timer);clearInterval(playTimer);
    ws.close();for(const frame of [...queue,...incoming])frame.close();queue=[];incoming=[];
  };
  const fail=message=>{if(stopped)return;stop();status(message);onEnd()};
  function capture(){
    if(stopped||ws.readyState!==1||video.readyState<2||!video.videoWidth||video.currentTime===lastTime)return;
    lastTime=video.currentTime;
    const s=Math.min(640/video.videoWidth,480/video.videoHeight),w=video.videoWidth*s,h=video.videoHeight*s;
    ctx.fillStyle='#000';ctx.fillRect(0,0,640,480);ctx.drawImage(video,(640-w)/2,(480-h)/2,w,h);
    frames.push(canvas.toDataURL('image/jpeg',.72));
    if(frames.length>chunk)frames.shift();
    if(!inFlight&&frames.length===chunk){
      ws.send(JSON.stringify({type:'chunk',frames}));frames=[];inFlight=true;
      status('Generating AI video batch…');
    }
  }
  function play(){
    if(stopped||!queue.length)return;
    const frame=queue.shift();onFrame(frame);status('AI video live · delayed batches');
  }
  let incoming=[];
  ws.onopen=()=>ws.send(JSON.stringify({token:session.token,source:src.toDataURL('image/jpeg',.85)}));
  let messages=Promise.resolve();
  async function receive(event){
    if(stopped)return;
    if(typeof event.data==='string'){
      let msg;try{msg=JSON.parse(event.data)}catch{return}
      if(msg.type==='ready'){
        chunk=msg.chunk||17;fps=msg.fps||12;
        timer=setInterval(capture,1000/fps);playTimer=setInterval(play,1000/fps);
        status('Collecting camera frames…');
      }else if(msg.type==='complete'){
        for(const frame of queue)frame.close();
        queue=incoming;incoming=[];inFlight=false;
      }else if(msg.type==='error')fail(msg.message||'GPU rendering failed.');
      return;
    }
    try{const bitmap=await createImageBitmap(event.data);if(stopped)bitmap.close();else incoming.push(bitmap)}catch{}
  }
  ws.onmessage=event=>{messages=messages.then(()=>receive(event)).catch(()=>fail('Invalid GPU video frame.'))};
  ws.onerror=()=>fail('GPU connection failed.');
  ws.onclose=()=>fail('GPU connection closed.');
  status('Connecting to your GPU renderer…');
  return stop;
}
