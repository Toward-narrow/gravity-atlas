/* Geometry for editable two-dimensional geological events.
 * Coordinates are metres, z positive down. Pieces partition the source area.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.ForwardGeology=factory();
})(globalThis,()=>{
  'use strict';
  const EPS=1e-8, maxParts=12000;
  const twiceArea=p=>p.reduce((sum,[x,z],i)=>{
    const [u,v]=p[(i+1)%p.length];
    return sum+x*v-u*z;
  },0);
  const xSpan=p=>[Math.min(...p.map(v=>v[0])),Math.max(...p.map(v=>v[0]))];

  function clean(p) {
    const points=[];
    for(const v of p){
      const last=points.at(-1);
      if(!last||Math.hypot(last[0]-v[0],last[1]-v[1])>EPS)points.push(v);
    }
    const a=points[0],b=points.at(-1);
    if(points.length>1&&Math.hypot(a[0]-b[0],a[1]-b[1])<=EPS)points.pop();
    if(points.length<3)return [];
    const area=twiceArea(points);
    if(Math.abs(area)<=EPS)return [];
    return area<0?points.reverse():points;
  }

  // Decompose a simple polygon into non-overlapping convex strips at its vertices.
  // This also handles concave polygons and cuts that disconnect a body.
  function strips(points) {
    const knots=[...new Set(points.map(v=>v[0]))].sort((a,b)=>a-b);
    const edges=points.map((a,i)=>[a,points[(i+1)%points.length]])
      .filter(([a,b])=>Math.abs(a[0]-b[0])>EPS)
      .map(([a,b])=>{
        const slope=(b[1]-a[1])/(b[0]-a[0]);
        return {lo:Math.min(a[0],b[0]),hi:Math.max(a[0],b[0]),z:x=>a[1]+(x-a[0])*slope};
      });
    const output=[];
    for(let i=1;i<knots.length;i++){
      const lo=knots[i-1],hi=knots[i],mid=(lo+hi)/2;
      if(hi-lo<=EPS)continue;
      const hits=edges.filter(e=>e.lo<mid&&e.hi>mid).sort((a,b)=>a.z(mid)-b.z(mid));
      for(let j=0;j+1<hits.length;j+=2){
        const [a,b]=[hits[j],hits[j+1]];
        const piece=clean([[lo,a.z(lo)],[hi,a.z(hi)],[hi,b.z(hi)],[lo,b.z(lo)]]);
        if(piece.length)output.push(piece);
      }
    }
    return output;
  }

  function clip(points,signed) {
    const output=[];
    points.forEach((a,i)=>{
      const b=points[(i+1)%points.length],da=signed(a),db=signed(b);
      if(da>=0)output.push(a);
      if((da<0&&db>0)||(da>0&&db<0)){
        const t=da/(da-db);
        output.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
      }
    });
    return clean(output);
  }

  function interpolate(points,x) {
    if(x<=points[0][0])return points[0][1];
    if(x>=points.at(-1)[0])return points.at(-1)[1];
    let lo=0,hi=points.length-1;
    while(hi-lo>1){
      const m=(lo+hi)>>1;
      if(points[m][0]<=x)lo=m;
      else hi=m;
    }
    const [a,b]=[points[lo],points[hi]];
    return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]);
  }

  function curveOperation(parts,points,apply) {
    const out=[];
    for(const p of parts){
      const [x0,x1]=xSpan(p);
      const breaks=[x0,...points.map(v=>v[0]).filter(x=>x>x0+EPS&&x<x1-EPS),x1];
      for(let i=1;i<breaks.length;i++){
        const a=breaks[i-1],b=breaks[i];
        const left=clip(p,([x])=>x-a),slab=left.length?clip(left,([x])=>b-x):[];
        if(!slab.length)continue;
        const dz=interpolate(points,a),slope=(interpolate(points,b)-dz)/(b-a);
        const piece=apply(slab,x=>dz+slope*(x-a));
        if(piece.length){out.push(piece);checkSize(out);}
      }
    }
    return out;
  }

  function faultSlope(event) {return 1/Math.tan(event.dip*Math.PI/180);}
  function applyEvent(parts,event) {
    if(event.type==='fault'){
      const slope=faultSlope(event),side=event.side==='right'?1:-1;
      const signed=([x,z])=>side*(x-event.x-slope*z);
      return parts.flatMap(p=>{
        const stationary=clip(p,v=>-signed(v)),moving=clip(p,signed);
        const shifted=moving.map(([x,z])=>[x+slope*event.throw,z+event.throw]);
        return [stationary,shifted].filter(q=>q.length);
      });
    }
    if(event.type==='fold'){
      return curveOperation(parts,event.points,(p,offset)=>p.map(([x,z])=>[x,z+offset(x)]));
    }
    return curveOperation(parts,event.points,(p,zBase)=>clip(p,([x,z])=>z-zBase(x)));
  }

  function checkSize(parts) {
    if(parts.length>maxParts)throw Error('地质事件产生的计算片段过多。请减少折点或事件数量。');
    return parts;
  }

  function extendBands(model,range,ground,events) {
    const source=model.contactConfig;
    if(!source||!events.some(e=>e.extendBeds))return new Map();
    const contacts=source.contacts.map(c=>[[c.topX,interpolate(ground,c.topX)],...c.knots,[c.bottomX,range.y1]]);
    const zReserve=events.reduce((sum,e)=>sum+(e.type==='fault'?Math.abs(e.throw):
      e.type==='fold'?Math.max(...e.points.map(p=>Math.abs(p[1]))):0),2);
    const xReserve=events.reduce((sum,e)=>sum+(e.type==='fault'?Math.abs(e.throw*faultSlope(e)):0),2);
    const z0=Math.min(...ground.map(p=>p[1]))-zReserve,z1=range.y1+zReserve;
    const extrapolate=(a,b,z)=>[a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1]),z];
    const extensions=contacts.map(line=>[extrapolate(line[0],line[1],z0),...line,
      extrapolate(line.at(-2),line.at(-1),z1)]);
    const x0=Math.min(range.x0-xReserve,...extensions.flat().map(p=>p[0]))-2;
    const x1=Math.max(range.x1+xReserve,...extensions.flat().map(p=>p[0]))+2;
    const complete=[[[x0,z0],[x0,z1]],...extensions,[[x1,z0],[x1,z1]]];
    for(let i=1;i<complete.length;i++){
      const left=complete[i-1].map(([x,z])=>[z,x]),right=complete[i].map(([x,z])=>[z,x]);
      if([...left,...right].some(([z])=>interpolate(left,z)>=interpolate(right,z)-EPS)){
        throw Error('地层延拓后界线相交，请缩小错距、调整界线或关闭连续地层延拓。');
      }
    }

    const base=[[[range.x0,interpolate(ground,range.x0)],[range.x0,range.y1]],...contacts,
      [[range.x1,interpolate(ground,range.x1)],[range.x1,range.y1]]];
    const result=new Map();
    base.slice(0,-1).forEach((a,i)=>{
      const b=base[i+1],id='topo-bed-'+(i+1),found=model.bodies.find(body=>body.id===id);
      if(!found?.surfaceContact)return;
      const expected=[a[0],...ground.filter(([x])=>x>a[0][0]&&x<b[0][0]),b[0],
        ...b.slice(1),...a.slice(1).reverse()];
      // A manually reshaped polygon retains its finite user-drawn geometry.
      if(expected.length!==found.points.length||expected.some((p,j)=>p.some((v,k)=>Math.abs(v-found.points[j][k])>EPS)))return;
      result.set(id,[...complete[i],...complete[i+1].slice().reverse()]);
    });
    return result;
  }

  function box(p) {
    return [Math.min(...p.map(v=>v[0])),Math.max(...p.map(v=>v[0])),
      Math.min(...p.map(v=>v[1])),Math.max(...p.map(v=>v[1]))];
  }

  function subtract(subject,mask) {
    const pieces=[];
    let remaining=subject;
    for(let i=0;i<mask.length&&remaining.length;i++){
      const [a,b]=[mask[i],mask[(i+1)%mask.length]];
      const inside=([x,z])=>(b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0]);
      const outside=clip(remaining,p=>-inside(p));
      if(outside.length)pieces.push(outside);
      remaining=clip(remaining,inside);
    }
    return pieces;
  }

  function replaceOverlaps(bodies) {
    const output=new Array(bodies.length),masks=[];
    for(let i=bodies.length-1;i>=0;i--){
      let parts=bodies[i].flatMap(strips);
      for(const {points,bounds} of masks){
        parts=checkSize(parts.flatMap(p=>{
          const a=box(p);
          if(a[1]<=bounds[0]+EPS||a[0]>=bounds[1]-EPS||a[3]<=bounds[2]+EPS||a[2]>=bounds[3]-EPS)return [p];
          return subtract(p,points);
        }));
        if(!parts.length)break;
      }
      output[i]=parts;
      for(const points of parts)masks.push({points,bounds:box(points)});
      checkSize(masks);
    }
    return output;
  }

  function resolve(model, helpers) {
    const {outline,sectionRange,belowTerrain}=helpers;
    const range=sectionRange(model);
    const ground=model.terrain?.points||[[range.x0,0],[range.x1,0]];
    const events=(model.events||[]).filter(e=>e.enabled);
    const continuous=extendBands(model,range,ground,events);
    let count=0;
    const geometry=model.bodies.map(body=>{
      if(!body.enabled)return [];
      const source=outline(body),active=events.filter(e=>e.targets===null||e.targets.includes(body.id));
      const [lo,hi]=xSpan(source);
      const clipped=model.clipGround&&(lo<range.x0-EPS||hi>range.x1+EPS||
        source.some(v=>v[1]>range.y1+EPS)||!belowTerrain(source,ground,0));
      if(!active.length&&!clipped)return [source];
      const extended=active.some(e=>e.extendBeds)?continuous.get(body.id):null;
      let parts=strips(extended||source);
      for(const event of active)parts=checkSize(applyEvent(parts,event));
      parts=parts.map(p=>clip(p,([x])=>x-range.x0))
        .map(p=>clip(p,([x])=>range.x1-x)).map(p=>clip(p,([,z])=>range.y1-z)).filter(p=>p.length);
      parts=curveOperation(parts,ground,(p,surface)=>clip(p,([x,z])=>z-surface(x)));
      count+=parts.length;
      if(count>maxParts)throw Error('地质事件生成的模型太细。请减少折点或事件数量。');
      return parts;
    });
    return model.overlap==='replace'?replaceOverlaps(geometry):geometry;
  }

  function validate(events,validateLine) {
    if(!Array.isArray(events)||events.length>20)throw Error('一个剖面支持最多 20 个地质事件。');
    const ids=new Set();
    events.forEach((e,i)=>{
      const invalid=()=>Error('第 '+(i+1)+' 个地质事件参数无效。');
      if(!e||!['fault','fold','erosion'].includes(e.type)||typeof e.name!=='string'||
         !e.name.trim()||e.name.length>80||typeof e.id!=='string'||ids.has(e.id)||
         typeof e.enabled!=='boolean'||(e.targets!==null&&
           (!Array.isArray(e.targets)||!e.targets.length||e.targets.some(id=>typeof id!=='string'))))throw invalid();
      if(e.extendBeds!==undefined&&typeof e.extendBeds!=='boolean')throw invalid();
      ids.add(e.id);
      if(e.type==='fault'){
        if(!Number.isFinite(e.x)||Math.abs(e.x)>40000||!Number.isFinite(e.dip)||
           Math.abs(e.dip)<1||Math.abs(e.dip)>90||!Number.isFinite(e.throw)||
           Math.abs(e.throw)>20000||!['left','right'].includes(e.side))throw invalid();
      }else validateLine(e.points);
    });
  }

  function lineOfFault(event,range) {
    const slope=faultSlope(event);
    return [[event.x+slope*range.y0,range.y0],[event.x+slope*range.y1,range.y1]];
  }

  // Display only. The solver needs every strip, but adjacent strips have
  // opposite windings along their common edge. A fault can leave just part
  // of an edge in common, so split at intermediate vertices before cancelling.
  const contourCache=new WeakMap();
  function contours(parts) {
    if(parts.length<2)return parts;
    if(contourCache.has(parts))return contourCache.get(parts);
    const tol=1e-7,vertices=new Map();
    function vertex(p){
      const key=Math.round(p[0]/tol)+','+Math.round(p[1]/tol);
      if(!vertices.has(key))vertices.set(key,{p,next:new Set()});
      return vertices.get(key);
    }
    const polygons=parts.map(poly=>poly.map(vertex));
    const sorted=[0,1].map(k=>[...vertices.values()].sort((a,b)=>a.p[k]-b.p[k]));
    function lower(k,v){
      const list=sorted[k];
      let lo=0,hi=list.length;
      while(lo<hi){
        const m=(lo+hi)>>1;
        if(list[m].p[k]<v)lo=m+1;else hi=m;
      }
      return lo;
    }
    function add(a,b){
      if(a!==b&&!b.next.delete(a))a.next.add(b);
    }
    function edge(a,b){
      if(a===b)return;
      const [x,z]=a.p,dx=b.p[0]-x,dz=b.p[1]-z,len=Math.hypot(dx,dz);
      // Search the shorter of the two coordinate ranges, including vertical edges.
      const ranges=[0,1].map(k=>[sorted[k],lower(k,Math.min(a.p[k],b.p[k])-tol),
        lower(k,Math.max(a.p[k],b.p[k])+tol)]);
      const [list,lo,hi]=ranges.sort((u,v)=>(u[2]-u[1])-(v[2]-v[1]))[0];
      const cuts=[];
      for(let i=lo;i<hi;i++){
        const v=list[i];
        if(v===a||v===b)continue;
        const u=v.p[0]-x,w=v.p[1]-z,t=u*dx+w*dz;
        if(t>0&&t<len*len&&Math.abs(u*dz-w*dx)<=tol*len)cuts.push({v,t});
      }
      let start=a;
      for(const {v} of cuts.sort((p,q)=>p.t-q.t)){add(start,v);start=v;}
      add(start,b);
    }
    for(const p of polygons)p.forEach((v,i)=>edge(v,p[(i+1)%p.length]));

    // Trace whole rings so that canvas dashes continue across strip endpoints.
    const rings=[];
    for(const start of vertices.values())while(start.next.size){
      const ring=[];
      let v=start;
      do{
        ring.push(v.p);
        const next=v.next.values().next().value;
        v.next.delete(next);
        v=next;
      }while(v&&v!==start);
      if(v===start&&ring.length>=3)rings.push(ring);
    }
    contourCache.set(parts,rings);
    return rings;
  }

  return {resolve,validate,lineOfFault,interpolate,contours};
});
