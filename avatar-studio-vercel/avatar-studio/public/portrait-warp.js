// Expression retargeting in the portrait's own coordinate system.
const upper = [61,185,40,39,37,0,267,269,270,409,291];
const lower = [61,146,91,181,84,17,314,405,321,375,291];
const innerUpper = [78,191,80,81,82,13,312,311,310,415,308];
const innerLower = [78,95,88,178,87,14,317,402,318,324,308];
const eyes = [
  [33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246],
  [263,249,390,373,374,380,381,382,362,398,384,385,386,387,388,466]
];
const boundary = new Set([10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]);
const lipTop = new Set([...upper,...innerUpper]), lipBottom = new Set([...lower,...innerLower]);
const eyeSets = eyes.map(a=>new Set(a));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)};
export function drawRetargeted(ctx, portrait, pose, blend={}, strength=1) {
  const {image,backdrop,xy,triangles}=portrait;
  const scale=Math.min(960/image.width,540/image.height);
  const ox=(960-image.width*scale)/2, oy=(540-image.height*scale)/2;
  if(backdrop)ctx.drawImage(backdrop,0,0);
  else {ctx.fillStyle='#17121e';ctx.fillRect(0,0,960,540)}
  ctx.drawImage(image,ox,oy,image.width*scale,image.height*scale);
  if(!blend || !Object.keys(blend).length)return;
  const origin=xy[33], right=xy[263], distance=Math.hypot(right.x-origin.x,right.y-origin.y)||1;
  const ux=(right.x-origin.x)/distance, uy=(right.y-origin.y)/distance;
  const vx=-uy, vy=ux;
  const local=p=>({x:((p.x-origin.x)*ux+(p.y-origin.y)*uy)/distance,
    y:((p.x-origin.x)*vx+(p.y-origin.y)*vy)/distance});
  const points=xy.map(local), mouth=local(xy[13]), chin=local(xy[152]);
  const width=Math.max(.12,Math.abs(local(xy[291]).x-local(xy[61]).x));
  const c=(key)=>clamp((blend[key]||0)*strength,0,1.2);
  const jaw=c('jawOpen'), smileL=c('mouthSmileLeft'),smileR=c('mouthSmileRight');
  const pucker=Math.max(c('mouthPucker'),c('mouthFunnel'));
  const blink=[c('eyeBlinkRight'),c('eyeBlinkLeft')];
  const brow=[c('browOuterUpRight'),c('browOuterUpLeft')];
  const eyeCenters=[[33,133],[362,263]].map(([a,b])=>({
    x:(points[a].x+points[b].x)/2,y:(points[a].y+points[b].y)/2,
    slope:(points[b].y-points[a].y)/(points[b].x-points[a].x||1),
    width:Math.abs(points[b].x-points[a].x)
  }));
  const dest=points.map((p,i)=>{
    if(boundary.has(i))return xy[i];
    let dx=0,dy=0;
    const mx=(p.x-mouth.x)/width, my=(p.y-mouth.y)/width;
    // Jaw influence fades before the face outline.
    const mouthWeight=Math.exp(-2.4*mx*mx-3.2*my*my);
    const lowerWeight=smooth(-.18,.22,my)*(1-smooth(.65,1.4,my)) * Math.exp(-1.6*mx*mx);
    dy+=jaw*width*.38*lowerWeight;
    if(lipTop.has(i)||lipBottom.has(i)){
      const corner=i===61||i===291||i===78||i===308;
      const taper=corner?0:Math.max(.25,1-Math.abs(mx)*1.45);
      if(!corner)dy+=(lipBottom.has(i)?1:-1)*jaw*width*(lipBottom.has(i)?.28:.10)*taper;
      dx+=(p.x-mouth.x)*(-.35*pucker);
      const side=mx<0?smileR:smileL;
      dx+=(p.x-mouth.x)*side*.25;
      dy-=side*width*.13*Math.min(1,Math.abs(mx)*2);
    }else{
      dx+=(p.x-mouth.x)*(-.22*pucker)*mouthWeight;
      dy-=((mx<0?smileR:smileL)*width*.12)*mouthWeight*Math.min(1,Math.abs(mx)*2);
    }
    for(let e=0;e<2;e++){
      const eye=eyeCenters[e], ex=(p.x-eye.x)/Math.max(.08,eye.width);
      const line=eye.y+(p.x-eye.x)*eye.slope;
      const ey=(p.y-line)/Math.max(.08,eye.width);
      const w=eyeSets[e].has(i)?1:Math.exp(-5*ex*ex-12*ey*ey);
      dy+=(line-p.y)*blink[e]*w*.94;
      const browY=eye.y-eye.width*.55;
      const bw=Math.exp(-5*ex*ex-9*((p.y-browY)/eye.width)**2);
      dy-=eye.width*.18*bw*Math.max(brow[e],c('browInnerUp'));
    }
    // Small, bounded pose changes preserve the portrait's proportions.
    const center={x:.5,y:(mouth.y+chin.y)/2};
    const radius=((p.x-center.x)/.65)**2+((p.y-center.y)/.9)**2;
    const mask=1-smooth(.35,1.5,radius);
    dx+=clamp(pose.x/170,-.12,.12)*mask*.35;
    dy+=clamp(pose.y/90,-.12,.12)*mask*.25;
    const roll=clamp(pose.roll||0,-.16,.16)*mask*.45;
    dx-=(p.y-center.y)*roll;dy+=(p.x-center.x)*roll;
    return {x:xy[i].x+distance*(dx*ux+dy*vx),y:xy[i].y+distance*(dx*uy+dy*vy)};
  });
  ctx.save();ctx.translate(ox,oy);ctx.scale(scale,scale);
  for(const [a,b,cIndex] of triangles){
    const s=[xy[a],xy[b],xy[cIndex]], d=[dest[a],dest[b],dest[cIndex]];
    if(s.every((p,i)=>Math.abs(p.x-d[i].x)+Math.abs(p.y-d[i].y)<.12))continue;
    const [A,B,C]=s, den=A.x*(B.y-C.y)+B.x*(C.y-A.y)+C.x*(A.y-B.y);
    if(Math.abs(den)<.01)continue;
    const coeff=v=>[(v[0]*(B.y-C.y)+v[1]*(C.y-A.y)+v[2]*(A.y-B.y))/den,
      (v[0]*(C.x-B.x)+v[1]*(A.x-C.x)+v[2]*(B.x-A.x))/den,
      (v[0]*(B.x*C.y-C.x*B.y)+v[1]*(C.x*A.y-A.x*C.y)+v[2]*(A.x*B.y-B.x*A.y))/den];
    const X=coeff(d.map(p=>p.x)),Y=coeff(d.map(p=>p.y));
    const cx=(d[0].x+d[1].x+d[2].x)/3,cy=(d[0].y+d[1].y+d[2].y)/3;
    ctx.save();ctx.beginPath();
    d.forEach((p,i)=>{const len=Math.hypot(p.x-cx,p.y-cy)||1;
      const x=p.x+(p.x-cx)/len*.65/scale,y=p.y+(p.y-cy)/len*.65/scale;
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});
    ctx.closePath();ctx.clip();ctx.transform(X[0],Y[0],X[1],Y[1],X[2],Y[2]);
    const left=Math.max(0,Math.floor(Math.min(A.x,B.x,C.x))-3);
    const top=Math.max(0,Math.floor(Math.min(A.y,B.y,C.y))-3);
    const right=Math.min(image.width,Math.ceil(Math.max(A.x,B.x,C.x))+3);
    const bottom=Math.min(image.height,Math.ceil(Math.max(A.y,B.y,C.y))+3);
    if(right>left&&bottom>top)ctx.drawImage(image,left,top,right-left,bottom-top,left,top,right-left,bottom-top);
    ctx.restore();
  }
  // Opening a closed mouth reveals an interior that the photo cannot supply.
  if(jaw>.12){
    const ring=[...innerUpper,...innerLower.slice(1,-1).reverse()].map(i=>dest[i]);
    ctx.beginPath();
    for(let i=0;i<ring.length;i++){
      const p=ring[i],n=ring[(i+1)%ring.length];
      if(i===0){const prev=ring[ring.length-1];ctx.moveTo((prev.x+p.x)/2,(prev.y+p.y)/2)}
      ctx.quadraticCurveTo(p.x,p.y,(p.x+n.x)/2,(p.y+n.y)/2);
    }
    ctx.closePath();ctx.save();ctx.clip();
    ctx.fillStyle='#392329';ctx.fillRect(0,0,image.width,image.height);
    const top=dest[13],bottom=dest[14];
    ctx.fillStyle='#ded0c4';ctx.beginPath();
    ctx.ellipse(top.x+vx*width*distance*.025,top.y+vy*width*distance*.025,
      width*distance*.32,width*distance*.055,Math.atan2(uy,ux),0,Math.PI*2);ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
