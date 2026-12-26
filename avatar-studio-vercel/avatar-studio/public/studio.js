import {randomId,publish} from './rtc.js';
import {drawRetargeted} from './portrait-warp.js';
import {startCloudRenderer} from './cloud-render.js';
import {startVidu} from './vidu-render.mjs';
import {faceMetrics,NeutralCalibrator,normalizeBlendshapes,smoothPose,smoothBlends,fuseJaw} from './portrait-tracking.js';
const $=s=>document.querySelector(s);
const icons={
 studio:'<rect x="3" y="4" width="18" height="14" rx="3"/><path d="M8 21h8M12 18v3M8 9l3 3 5-5"/>',
 person:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
 broadcast:'<circle cx="12" cy="12" r="2"/><path d="M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 3h.01"/>',
 external:'<path d="M13 5h6v6m0-6-9 9"/><path d="M11 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5"/>',
 layers:'<path d="m3 9 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5"/>',
 upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
 camera:'<rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 10 5-3v10l-5-3"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>',
 sliders:'<path d="M5 5v14m7-14v14m7-14v14"/><path d="M2 9h6m1 6h6m1-6h6"/>',
 copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>'
};
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[el.dataset.icon]+'</svg>');
const canvas=$('#scene'), ctx=canvas.getContext('2d'), video=$('#video');
let avatar='nova', stream=null, tracker=null, trackerPromise=null, portrait=null, busy=false;
const POSE_ZERO={x:0,y:0,roll:0,headX:0,headY:0,headScale:0,blink:0,mouth:0,smile:0,gazeX:0,gazeY:0};
let pose={...POSE_ZERO}, calibration=null, lastVideo=-1, lastTrack=0, lostSince=0, mirror=true;
let frameCount=0, fpsTime=performance.now(), toastTimer;
function resetCalibration(){calibration=new NeutralCalibrator(14);if(portrait)portrait.blend={};lastTrack=0;lostSince=0}
let dirty=true,lastDraw=0,wakeLock=null;
let stopCloud=null, cloudFrame=null, cloudStarting=false;
let viduStop=null,viduVideo=null,viduActive=false;
function closeVidu(){
 const stop=viduStop;viduStop=null;viduActive=false;viduVideo=null;
 if(stop)stop();
 $('#viduBtn').textContent='Start AI reference video';
 $('#cameraBtn').disabled=false;$('#cloudBtn').disabled=false;dirty=true;
}
$('#viduBtn').onclick=()=>{
 if(viduActive){closeVidu();$('#viduStatus').textContent='AI video stopped';return}
 if(!portrait||avatar!=='portrait'){toast('Upload and select a reference portrait first.');return}
 const code=$('#viduCode').value;
 if(!code){toast('Enter the studio access code.');return}
 stopCamera();
 viduActive=true;$('#cameraBtn').disabled=true;$('#cloudBtn').disabled=true;
 $('#viduBtn').textContent='Stop AI reference video';
 viduStop=startVidu(portrait.image,code,{
   status:msg=>$('#viduStatus').textContent=msg,
   onVideo:video=>{viduVideo=video;dirty=true},
   onEnd:()=>closeVidu()
 });
 $('#viduCode').value='';dirty=true;
};
function closeCloud(){
 if(stopCloud)stopCloud();stopCloud=null;
 if(cloudFrame)cloudFrame.close();cloudFrame=null;
 $('#cloudBtn').textContent='Start cloud rendering';dirty=true;
}
$('#cloudBtn').onclick=async()=>{
 if(stopCloud){closeCloud();$('#cloudStatus').textContent='Local 2D rendering';return}
 if(cloudStarting)return;
 if(!stream||!portrait||avatar!=='portrait'){toast('Enable the camera and select your uploaded portrait first.');return}
 cloudStarting=true;$('#cloudBtn').disabled=true;
 try{
   stopCloud=await startCloudRenderer(portrait.image,video,$('#renderCode').value,
     msg=>$('#cloudStatus').textContent=msg,
     frame=>{if(cloudFrame)cloudFrame.close();cloudFrame=frame},
     ()=>closeCloud());
   if(!stream||avatar!=='portrait'){closeCloud();return}
   $('#cloudBtn').textContent='Stop cloud rendering';$('#renderCode').value='';
 }catch(e){$('#cloudStatus').textContent=e.message;toast(e.message)}
 finally{cloudStarting=false;$('#cloudBtn').disabled=false}
};
async function keepAwake(){
 if(!stream||!navigator.wakeLock||document.visibilityState!=='visible')return;
 try{wakeLock=await navigator.wakeLock.request('screen')}catch{}
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')keepAwake()});
const pageUrl=new URL(location.href);
let room=pageUrl.searchParams.get('room');
if(!/^[a-zA-Z0-9_-]{12,80}$/.test(room||'')){
 room=randomId();pageUrl.searchParams.set('room',room);history.replaceState(null,'',pageUrl);
}
const outputUrl=location.origin+'/output?room='+room;
let stopOutput=null, outputStarting=false;
$('#streamBtn').onclick=async()=>{
 if(outputStarting)return;
 if(stopOutput){stopOutput();stopOutput=null;$('#streamBtn').textContent='Start OBS stream';$('#outputStatus').textContent='Output stopped';return}
 outputStarting=true;$('#streamBtn').disabled=true;
 try{
   stopOutput=await publish(canvas,room,msg=>$('#outputStatus').textContent=msg);
   dirty=true;$('#streamBtn').textContent='Stop OBS stream';
 }catch(e){toast(e.message);$('#outputStatus').textContent='Output unavailable'}
 finally{outputStarting=false;$('#streamBtn').disabled=false}
};
$('#outputUrl').textContent=outputUrl;
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),4000)}
$('#openOutput').onclick=()=>window.open(outputUrl,'_blank','noopener');
$('#copy').onclick=async()=>{try{await navigator.clipboard.writeText(outputUrl);toast('Output link copied')}catch{const t=document.createElement('textarea');t.value=outputUrl;document.body.append(t);t.select();document.execCommand('copy');t.remove();toast('Output link selected for copying')}};
$('#helpDialog').querySelector('button').onclick=()=>$('#helpDialog').close();
document.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>{
 const dest=b.dataset.nav;
 if(dest==='help'){$('#helpDialog').showModal();return}
 document.querySelectorAll('[data-nav]').forEach(n=>n.classList.toggle('active',n===b));
 const target=dest==='library'?$('#library'):dest==='output'?$('#obs'):$('.heading');
 target.scrollIntoView({behavior:'smooth',block:'start'});
});
function range(id,out){const el=$(id), update=()=>{ $(out).textContent=el.value+'%';el.style.setProperty('--fill',100*(el.value-el.min)/(el.max-el.min)+'%')};el.oninput=update;update()}
range('#smoothing','#smoothVal');range('#expression','#exprVal');
$('#mirror').onclick=()=>{mirror=!mirror;$('#mirror').classList.toggle('on',mirror);$('#mirror').setAttribute('aria-checked',String(mirror));video.style.transform=mirror?'scaleX(-1)':'none';resetCalibration()};
$('#calibrate').onclick=()=>{resetCalibration();toast(stream?'Hold a neutral expression to re-center.':'Enable the camera to re-center.')};
function selectAvatar(name){
 if(name!=='portrait'&&viduActive){closeVidu();$('#viduStatus').textContent='AI video stopped'}
 if(name!=='portrait'&&stopCloud){closeCloud();$('#cloudStatus').textContent='Local 2D rendering'}
 avatar=name;dirty=true;
 document.querySelectorAll('[data-avatar]').forEach(b=>b.classList.toggle('selected',b.dataset.avatar===name));
 $('#addCard').classList.toggle('selected',name==='portrait');
 $('#sceneName').textContent=name==='portrait'?'My portrait':name[0].toUpperCase()+name.slice(1);
}
document.querySelectorAll('[data-avatar]').forEach(b=>{
 const c=b.querySelector('canvas'), g=c.getContext('2d');g.scale(c.width/960,c.height/540);MimicArt.draw(g,b.dataset.avatar);
 b.onclick=()=>selectAvatar(b.dataset.avatar);
});
$('#uploadBtn').onclick=()=>$('#portrait').click();
$('#addCard').onclick=()=>portrait?selectAvatar('portrait'):$('#portrait').click();
async function getTracker(){
 if(tracker)return tracker;
 if(!trackerPromise)trackerPromise=(async()=>{
   const vision=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs');
   const files=await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm');
   const options=delegate=>({
     baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',delegate},
     runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:true,
     minFaceDetectionConfidence:.5,minFacePresenceConfidence:.5,minTrackingConfidence:.5
   });
   try{tracker=await vision.FaceLandmarker.createFromOptions(files,options('GPU'))}
   catch{tracker=await vision.FaceLandmarker.createFromOptions(files,options('CPU'))}
   return tracker;
 })().catch(e=>{trackerPromise=null;throw e});
 return trackerPromise;
}
function setCameraUI(on){
 video.style.display=on?'block':'none';$('#cameraEmpty').style.display=on?'none':'flex';
 $('#camState').innerHTML='<i></i> '+(on?'ON':'OFF');
 $('#camState').style.color=on?'#8ce5b9':'';
 $('#cameraBtn').innerHTML=icons.camera.replace(/^/,'<svg viewBox="0 0 24 24">').replace(/$/,'</svg>')+' '+(on?'Disable camera':'Enable camera');
 $('#sceneStatus').innerHTML='<i></i> '+(on?'Camera on':'Preview');
}
function stopCamera(){
 if(stopCloud){closeCloud();$('#cloudStatus').textContent='Local 2D rendering'}
 if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;calibration=null;lastVideo=-1;lastTrack=0;lostSince=0;setCameraUI(false);
 pose={...POSE_ZERO};if(portrait)portrait.blend={};
 dirty=true;if(wakeLock){wakeLock.release().catch(()=>{});wakeLock=null}
}
$('#cameraBtn').onclick=async()=>{
 if(stream){stopCamera();return}
 if(!navigator.mediaDevices?.getUserMedia){toast('Camera requires HTTPS or localhost. Open the studio using a secure link.');return}
 const btn=$('#cameraBtn');btn.disabled=true;
 try{
   stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280},height:{ideal:720}},audio:false});
   video.srcObject=stream;video.style.transform=mirror?'scaleX(-1)':'none';await video.play();setCameraUI(true);
   keepAwake();
   $('#fps').textContent='Loading tracker…';
   await getTracker();resetCalibration();
 }catch(e){
   if(!stream)toast('Camera access was unavailable. Check your browser permissions.');
   else {toast('Face model could not load. Check your internet connection.');stopCamera()}
 }finally{btn.disabled=false}
};
function track(now){
 if(!stream||!tracker||busy||video.readyState<2||video.currentTime===lastVideo)return;
 lastVideo=video.currentTime;
 const dt=lastTrack?Math.min(.12,Math.max(.008,(now-lastTrack)/1000)):1/30;
 lastTrack=now;
 const result=tracker.detectForVideo(video,now), pts=result.faceLandmarks?.[0];
 const smoothing=Number($('#smoothing').value)/100;
 if(!pts){
   if(!lostSince)lostSince=now;
   if(now-lostSince>1400&&calibration?.geo){calibration.reset();for(const key in pose)pose[key]=0}
   smoothPose(pose,POSE_ZERO,dt,smoothing);
   if(portrait?.blend){
     const zero={};for(const key in portrait.blend)zero[key]=0;
     smoothBlends(portrait.blend,zero,dt,smoothing);
   }
   $('#sceneStatus').innerHTML='<i></i> Face not detected';
   return;
 }
 lostSince=0;
 $('#sceneStatus').innerHTML='<i></i> Tracking face';
 const metrics=faceMetrics(pts,video.videoWidth/video.videoHeight||1);
 if(!metrics)return;
 const raw=Object.fromEntries((result.faceBlendshapes?.[0]?.categories||[]).map(c=>[c.categoryName,c.score]));
 if(!calibration)calibration=new NeutralCalibrator(14);
 calibration.observe(metrics,raw);
 const strength=Number($('#expression').value)/100;
 const nb=normalizeBlendshapes(raw,calibration.blend);
 nb.jawOpen=fuseJaw(nb,metrics,calibration);
 const base=calibration.geo, dir=mirror?-1:1;
 let gazeX=0, gazeY=0;
 if(metrics.hasIris){
   gazeX=Math.max(-.32,Math.min(.32,(metrics.gaze.x-calibration.gaze.x)*1.15));
   gazeY=Math.max(-.32,Math.min(.32,(metrics.gaze.y-calibration.gaze.y)*1.05));
 }
 const target={
   x:Math.max(-32,Math.min(32,(metrics.yaw-base.yaw)*170))*dir,
   y:Math.max(-15,Math.min(15,(metrics.pitch-base.pitch)*90)),
   roll:(metrics.angle-base.angle)*dir,
   headX:Math.max(-.45,Math.min(.45,(metrics.cx-base.cx)/base.dist))*dir,
   headY:Math.max(-.4,Math.min(.4,(metrics.cy-base.cy)/base.dist)),
   headScale:Math.max(-.2,Math.min(.2,metrics.dist/base.dist-1)),
   blink:((nb.eyeBlinkLeft||0)+(nb.eyeBlinkRight||0))/2*strength,
   mouth:(nb.jawOpen||0)*strength,
   smile:((nb.mouthSmileLeft||0)+(nb.mouthSmileRight||0))/2*strength,
   gazeX, gazeY
 };
 smoothPose(pose,target,dt,smoothing);
 if(portrait){
   portrait.blend ||= {};
   smoothBlends(portrait.blend,nb,dt,smoothing);
 }
}
// Delaunay triangulation of the uploaded portrait's facial landmarks.
function triangulate(points){
 const n=points.length, p=points.concat([{x:-10000,y:-10000},{x:20000,y:-10000},{x:0,y:20000}]);
 function tri(a,b,c){
   const A=p[a],B=p[b],C=p[c], d=2*(A.x*(B.y-C.y)+B.x*(C.y-A.y)+C.x*(A.y-B.y));
   if(Math.abs(d)<1e-9)return null;
   const aa=A.x*A.x+A.y*A.y,bb=B.x*B.x+B.y*B.y,cc=C.x*C.x+C.y*C.y;
   const x=(aa*(B.y-C.y)+bb*(C.y-A.y)+cc*(A.y-B.y))/d;
   const y=(aa*(C.x-B.x)+bb*(A.x-C.x)+cc*(B.x-A.x))/d;
   return {v:[a,b,c],x,y,r:(x-A.x)**2+(y-A.y)**2};
 }
 let ts=[tri(n,n+1,n+2)];
 for(let i=0;i<n;i++){
   const edges=new Map(), keep=[];
   for(const t of ts){
     if((p[i].x-t.x)**2+(p[i].y-t.y)**2<=t.r){
       for(let j=0;j<3;j++){const a=t.v[j],b=t.v[(j+1)%3],key=Math.min(a,b)+','+Math.max(a,b);if(edges.has(key))edges.delete(key);else edges.set(key,[a,b])}
     }else keep.push(t);
   }
   for(const [a,b] of edges.values()){const t=tri(a,b,i);if(t)keep.push(t)}
   ts=keep;
 }
 return ts.filter(t=>t.v.every(i=>i<n)).map(t=>t.v);
}
// Extend the face mesh into the hair and nearby background so the head can move as a unit.
function headMesh(face,width,height){
 const xy=face.slice(), count=xy.length, a=xy[33],b=xy[263];
 const d=Math.hypot(b.x-a.x,b.y-a.y)||1, ux=(b.x-a.x)/d,uy=(b.y-a.y)/d;
 const center={x:(a.x+b.x)/2-uy*d*.12,y:(a.y+b.y)/2+ux*d*.12};
 for(const radius of [1.05,1.55,1.9]){
  for(let i=0;i<40;i++){
   const t=i*Math.PI*2/40, x=Math.cos(t)*d*.95*radius,y=Math.sin(t)*d*1.4*radius;
   const p={x:Math.max(0,Math.min(width,center.x+x*ux-y*uy)),y:Math.max(0,Math.min(height,center.y+x*uy+y*ux)),z:0};
   if(!xy.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<2))xy.push(p);
  }
 }
 for(const p of [{x:0,y:0,z:0},{x:width,y:0,z:0},{x:width,y:height,z:0},{x:0,y:height,z:0}])
  if(!xy.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<2))xy.push(p);
 return {xy,faceCount:count};
}
$('#portrait').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 if(viduActive){closeVidu();$('#viduStatus').textContent='AI video stopped'}
 if(stopCloud){closeCloud();$('#cloudStatus').textContent='Local 2D rendering'}
 busy=true;toast('Loading portrait model…');
 try{
   const model=await getTracker(), image=new Image(), url=URL.createObjectURL(file);
   try{image.src=url;await image.decode()}finally{URL.revokeObjectURL(url)}
   await model.setOptions({runningMode:'IMAGE'});
   const result=model.detect(image), pts=result.faceLandmarks?.[0];
   if(!pts)throw new Error('No face found in portrait');
   const ratio=Math.min(1,1600/Math.max(image.width,image.height));
   const resized=document.createElement('canvas');
   resized.width=Math.round(image.width*ratio);resized.height=Math.round(image.height*ratio);
   resized.getContext('2d').drawImage(image,0,0,resized.width,resized.height);
   const face=pts.map(p=>({x:p.x*resized.width,y:p.y*resized.height,z:(p.z||0)*resized.width}));
   const {xy,faceCount}=headMesh(face,resized.width,resized.height);
   const backdrop=document.createElement('canvas');backdrop.width=960;backdrop.height=540;
   const bg=backdrop.getContext('2d'), cover=Math.max(1000/resized.width,580/resized.height);
   bg.fillStyle='#17121e';bg.fillRect(0,0,960,540);bg.filter='blur(22px)';
   bg.drawImage(resized,(960-resized.width*cover)/2,(540-resized.height*cover)/2,resized.width*cover,resized.height*cover);
   bg.filter='none';bg.fillStyle='rgba(18,14,28,.28)';bg.fillRect(0,0,960,540);
   portrait={image:resized,backdrop,xy,faceCount,triangles:triangulate(xy),blend:{}};
   selectAvatar('portrait');$('#portraitHint').textContent='Portrait loaded. Enable the camera to animate it.';
   toast('Portrait loaded');
 }catch(err){toast(err.message==='No face found in portrait'?'No face found. Try a clear, front-facing portrait.':'Portrait model could not load. Check your internet connection.')}
 finally{if(tracker)await tracker.setOptions({runningMode:'VIDEO'});busy=false;lastVideo=-1;e.target.value=''}
};
function drawFrame(now){
 if(now-lastDraw<33)return;
 lastDraw=now;
 if(!stopCloud&&!viduActive)try{track(now)}catch(e){console.warn('Tracking frame skipped',e)}
 if(stream||dirty||stopOutput||viduActive){
   if(viduActive){
     ctx.fillStyle='#111016';ctx.fillRect(0,0,960,540);
     if(viduVideo&&viduVideo.readyState>=2&&viduVideo.videoWidth){
       const s=Math.min(960/viduVideo.videoWidth,540/viduVideo.videoHeight);
       const w=viduVideo.videoWidth*s,h=viduVideo.videoHeight*s;
       ctx.drawImage(viduVideo,(960-w)/2,(540-h)/2,w,h);
     }else{
       ctx.fillStyle='#aaa5b7';ctx.font='20px system-ui';ctx.textAlign='center';
       ctx.fillText('Waiting for AI video',480,270);
     }
   }
   else if(avatar==='portrait'&&portrait&&cloudFrame){
     ctx.drawImage(portrait.backdrop,0,0);
     const s=Math.min(960/cloudFrame.width,540/cloudFrame.height);
     ctx.drawImage(cloudFrame,(960-cloudFrame.width*s)/2,(540-cloudFrame.height*s)/2,cloudFrame.width*s,cloudFrame.height*s);
   }
   else if(avatar==='portrait'&&portrait&&stopCloud){
     ctx.drawImage(portrait.backdrop,0,0);
     const s=Math.min(960/portrait.image.width,540/portrait.image.height);
     ctx.drawImage(portrait.image,(960-portrait.image.width*s)/2,(540-portrait.image.height*s)/2,portrait.image.width*s,portrait.image.height*s);
   }
   else if(avatar==='portrait'&&portrait)drawRetargeted(ctx,portrait,pose,portrait.blend,Number($('#expression').value)/100);
   else MimicArt.draw(ctx,avatar,pose);
   dirty=false;
 }
 frameCount++;
 if(now-fpsTime>1000){$('#fps').textContent=stream?'Tracking · '+Math.round(frameCount*1000/(now-fpsTime))+' fps':'Preview ready';fpsTime=now;frameCount=0}
}
function render(now){drawFrame(now);requestAnimationFrame(render)}
// Browsers may suspend animation callbacks when the studio tab is hidden.
setInterval(()=>{if(document.hidden&&stopOutput)drawFrame(performance.now())},100);
window.addEventListener('pagehide',()=>{closeVidu();stopCamera();closeCloud();if(stopOutput)stopOutput()});
requestAnimationFrame(render);
