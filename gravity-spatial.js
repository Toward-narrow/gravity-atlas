/* Shared orthographic geometry. z is depth; all axes retain their physical origin. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.GravitySpatial=api;})(typeof self!=='undefined'?self:globalThis,()=>{
'use strict';
function camera(frame,rect,{yaw=Math.PI/4,pitch=Math.PI/6,exaggeration=1,zoom=1,panX=0,panY=0}={}){
 const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cx=(frame.xMin+frame.xMax)/2,cn=(frame.yMin+frame.yMax)/2;
 const raw=p=>{const x=p[0]-cx,y=p[1]-cn,z=p[2]*exaggeration;return [cy*x-sy*y,-sp*(sy*x+cy*y)+cp*z,cp*(sy*x+cy*y)+sp*z];};
 const corners=[];for(const x of [frame.xMin,frame.xMax])for(const y of [frame.yMin,frame.yMax])for(const z of [0,frame.zMax])corners.push(raw([x,y,z]));
 const u0=Math.min(...corners.map(p=>p[0])),u1=Math.max(...corners.map(p=>p[0])),v0=Math.min(...corners.map(p=>p[1])),v1=Math.max(...corners.map(p=>p[1])),scale=Math.min(rect.width/(u1-u0||1),rect.height/(v1-v0||1))*zoom;
 const project=p=>{const q=raw(p);return [rect.x+rect.width/2+panX+(q[0]-(u0+u1)/2)*scale,rect.y+rect.height/2+panY+(q[1]-(v0+v1)/2)*scale,q[2]];};
 const vectors={x:[cy,-sy*sp],y:[-sy,-cy*sp],z:[0,cp]};return {project,raw,scale,vectors,frame,exaggeration};
}
function niceRange(lo,hi){const span=Math.max(hi-lo,50),step=span>1200?200:span>400?100:span>150?50:25,pad=Math.max(25,span*.1);return [Math.floor((lo-pad)/step)*step,Math.ceil((hi+pad)/step)*step];}
function frameFor(b,P,origin={x:0,y:0}){const q=P.bounds(b),r=b.yaw*Math.PI/180,cx=(q[0]+q[1])/2,ax=(q[1]-q[0])/2,ay=b.sy/2,ex=Math.abs(Math.cos(r))*ax+Math.abs(Math.sin(r))*ay,ey=Math.abs(Math.sin(r))*ax+Math.abs(Math.cos(r))*ay,[xMin,xMax]=niceRange(Math.min(cx-ex,origin.x),Math.max(cx+ex,origin.x)),[yMin,yMax]=niceRange(Math.min(b.y-ey,origin.y),Math.max(b.y+ey,origin.y));return {xMin,xMax,yMin,yMax,zMax:Math.ceil((q[3]+25)/50)*50,top:q[2],bottom:q[3]};}
function hull(points){const p=[...new Map(points.map(v=>[v[0]+','+v[1],v.slice(0,2)])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);const lo=[],hi=[];for(const v of p){while(lo.length>1&&cross(lo.at(-2),lo.at(-1),v)<=0)lo.pop();lo.push(v);}for(const v of [...p].reverse()){while(hi.length>1&&cross(hi.at(-2),hi.at(-1),v)<=0)hi.pop();hi.push(v);}return lo.slice(0,-1).concat(hi.slice(0,-1));}
return {camera,frameFor,hull};
});
