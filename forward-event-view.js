/* Screen-space handles for geological event editing. */
'use strict';
window.ForwardEventView=(()=>{
  function faultParts(event,a){
    const {x0,x1,y0,y1}=a.range,k=1/Math.tan(event.dip*Math.PI/180);
    const zs=[y0,y1];
    if(Math.abs(k)>1e-10)zs.push((x0-event.x)/k,(x1-event.x)/k);
    const ends=zs.filter(z=>z>=y0-1e-7&&z<=y1+1e-7&&event.x+k*z>=x0-1e-7&&event.x+k*z<=x1+1e-7).sort((a,b)=>a-b);
    if(ends.length<2)return null;
    return {zs:[ends[0],ends.at(-1)],k};
  }
  function geometry(event,a){
    const r=a.range,span=r.y1-r.y0;
    if(event.type==='fault'){
      const parts=faultParts(event,a);
      if(!parts)return {points:[],handles:[]};
      const {zs:[lo,hi],k}=parts;
      const at=t=>{const z=lo+(hi-lo)*t;return [event.x+k*z,z];};
      const pin=at(.32),angle=at(.84),from=at(.56);
      const side=event.side==='right'?1:-1;
      const offset=side*Math.min(42,a.pw*.10);
      let target=[a.X(from[0])+offset,a.Y(from[1])+event.throw*a.ph/span];
      target=[Math.min(a.left+a.pw-13,Math.max(a.left+13,target[0])),Math.min(a.top+a.ph-13,Math.max(a.top+13,target[1]))];
      return {points:[at(0),at(1)],arrow:[[a.X(from[0])+offset,a.Y(from[1])],target],
        handles:[{id:'move',label:'位置',p:pin},{id:'angle',label:'倾角',p:angle},{id:'throw',label:'错距',p:a.inv(...target)}]};
    }
    const base=event.type==='fold'?(r.y0+r.y1)/2:0;
    const points=event.points.map(([x,z])=>[x,z+base]);
    return {points,base:event.type==='fold'?base:null,
      handles:points.map((p,i)=>({id:i,p,label:'折点 '+(i+1)}))};
  }
  function line(a,points,color,width,dash=[]){
    if(!points.length)return;
    const {c}=a;
    c.beginPath();
    points.forEach(([x,z],i)=>i?c.lineTo(a.X(x),a.Y(z)):c.moveTo(a.X(x),a.Y(z)));
    c.setLineDash(dash);c.strokeStyle=color;c.lineWidth=width;c.stroke();c.setLineDash([]);
  }
  function draw(event,a,stage,active){
    const g=geometry(event,a),{c}=a;
    const color=event.type==='fault'?'#7546a0':event.type==='fold'?'#147184':'#ab5c2d';
    if(g.base!==null&&g.base!==undefined)line(a,[[a.range.x0,g.base],[a.range.x1,g.base]],'#8da4a5',1,[3,4]);
    line(a,g.points,color,2.4,[6,3]);
    if(g.arrow){
      const [[x,y],[u,v]]=g.arrow;
      c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=color;c.lineWidth=1.7;c.stroke();
      if(Math.abs(v-y)>7){c.beginPath();c.moveTo(u-4,v-Math.sign(v-y)*6);c.lineTo(u,v);c.lineTo(u+4,v-Math.sign(v-y)*6);c.stroke();}
    }
    c.font='11px Microsoft YaHei';c.textAlign='left';
    for(const h of g.handles){
      const x=a.X(h.p[0]),y=a.Y(h.p[1]);
      c.beginPath();c.arc(x,y,h.id===active?7:5.5,0,Math.PI*2);
      c.fillStyle=h.id===active?color:'#fff';c.fill();c.strokeStyle=color;c.lineWidth=2;c.stroke();
      if(event.type==='fault'){
        const label=h.id==='throw'?'错距 '+event.throw+' m':h.label;
        const w=c.measureText(label).width+8,left=x+w+12>a.left+a.pw?x-w-10:x+9;
        const top=y-16<a.top?y+7:y-16;
        c.fillStyle='#fffef6';c.fillRect(left,top,w,17);
        c.fillStyle=color;c.fillText(label,left+4,top+12);
      }
    }
  }
  function nearest(event,a,screen,radius=13){
    let best=null,closest=radius;
    for(const h of geometry(event,a).handles){
      const distance=Math.hypot(a.X(h.p[0])-screen[0],a.Y(h.p[1])-screen[1]);
      if(distance<closest){best=h;closest=distance;}
    }
    return best;
  }
  function distance(event,a,[px,py]){
    const points=geometry(event,a).points;
    let best=Infinity;
    for(let i=1;i<points.length;i++){
      const [x,y]=[a.X(points[i-1][0]),a.Y(points[i-1][1])];
      const dx=a.X(points[i][0])-x,dy=a.Y(points[i][1])-y;
      const t=Math.max(0,Math.min(1,((px-x)*dx+(py-y)*dy)/(dx*dx+dy*dy||1)));
      best=Math.min(best,Math.hypot(px-x-dx*t,py-y-dy*t));
    }
    return best;
  }
  const rounded=v=>+v.toFixed(5);
  function drag(event,a,handle,start,point){
    const next={...event};
    const [dx,dz]=[point[0]-start[0],point[1]-start[1]];
    if(handle.id==='move')next.x=rounded(event.x+dx);
    else if(handle.id==='throw')next.throw=rounded(event.throw+dz);
    else if(handle.id==='angle'){
      const pivot=geometry(event,a).handles.find(h=>h.id==='move').p;
      const [x,z]=[handle.p[0]+dx,handle.p[1]+dz];
      let dip=Math.atan2(z-pivot[1],x-pivot[0])*180/Math.PI;
      if(dip>90)dip-=180;
      if(dip< -90)dip+=180;
      next.dip=rounded(Math.abs(dip)<1?Math.sign(dip||1):dip);
      next.x=rounded(pivot[0]-pivot[1]/Math.tan(next.dip*Math.PI/180));
    }else{
      const k=handle.id,p=event.points;
      const lo=k?p[k-1][0]+.001:-20000,hi=k+1<p.length?p[k+1][0]-.001:20000;
      next.points=p.map((v,i)=>i===k?[rounded(Math.min(hi,Math.max(lo,v[0]+dx))),rounded(v[1]+dz)]:v);
    }
    return next;
  }
  return {draw,nearest,distance,drag,geometry};
})();
