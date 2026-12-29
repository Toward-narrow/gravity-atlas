/* One horizontal transform for terrain, observation points and both anomaly channels.
   Pointer reads touch only the transparent overlay. Rebuild the base on model/view changes. */
'use strict';
window.createJointPlot=function(canvas,overlay,actions){
  const P=window.ForwardPhysics;
  let model,result,refs,residual,selected,key,base=null,geometry,stations,signature,frame,drag;
  let index=0,locked=false,zoom=1,center=.5,pending=0;
  const color=v=>v<0?'#377fb6':v>0?'#d86846':'#8494a2';
  const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
  const label=v=>String(+v.toPrecision(5));
  function setup(node,w,h,d){
    const {ctx:c}=LabCanvas(node,{width:w,height:h,scale:d});
    c.lineJoin=c.lineCap='round';
    return c;
  }
  function ticks(lo,hi,n){
    const step=(hi-lo)/n,unit=10**Math.floor(Math.log10(step));
    const gap=[1,2,2.5,5,10].find(v=>v*unit>=step)*unit;
    const values=[];
    for(let i=0,start=Math.ceil(lo/gap);i<=n+1&&(start+i)*gap<=hi;i++)values.push((start+i)*gap);
    return values;
  }
  function draw(node,w,h,d){
    const c=setup(node,w,h,d),small=w<560;
    c.fillStyle='#fff';c.fillRect(0,0,w,h);
    const left=small?47:69,right=w-(small?14:28),width=right-left;
    const range=P.sectionRange(model);
    const xs=stations.map(p=>p.x),zs=stations.map(p=>p.z);
    const aX=Math.min(...xs),bX=Math.max(...xs);
    const min=Math.min(range.x0,aX),max=Math.max(range.x1,bX);
    const reversed=model.displayWest===true;
    const span=(max-min)/zoom,lo=min+(max-min)*center-span/2,hi=lo+span;
    const X=x=>left+width*(reversed?hi-x:x-lo)/span;
    const axes=ticks(lo,hi,Math.max(3,Math.floor(width/78)));
    const block=(h-36)*.31,chartTop=37;
    const text=(s,x,y,align='left',fill='#607289',size=11,bold=false)=>{
      c.font=`${bold?600:400} ${size}px "Segoe UI","Microsoft YaHei",sans-serif`;
      c.textBaseline='middle';c.textAlign=align;c.fillStyle=fill;c.fillText(s,x,y);
    };
    function line(x,y,x1,y1,stroke='#e6ecf2',size=1){
      c.strokeStyle=stroke;c.lineWidth=size;c.beginPath();c.moveTo(x,y);c.lineTo(x1,y1);c.stroke();
    }
    function dot(x,y,r,fill,stroke){
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill();
      if(stroke){c.lineWidth=1.15;c.strokeStyle=stroke;c.stroke();}
    }
    function panel(y,title,unit,note){
      text(title,small?12:21,y+18,'left','#192f46',14,true);
      text(unit,small?110:121,y+18,'left','#647992',12);
      if(!small||note.length<22)text(note,right,y+18,'right','#546b84',11);
    }
    function grid(top,bottom,a,b,Y){
      for(const x of axes)line(X(x),top,X(x),bottom);
      for(const v of ticks(a,b,Math.max(2,Math.floor((bottom-top)/32)))){
        line(left,Y(v),right,Y(v),v===0?'#b1c2d1':'#e6ecf2');
        text(label(v),left-9,Y(v),'right');
      }
      c.strokeStyle='#d5dfe9';c.lineWidth=1;c.strokeRect(left,top,width,bottom-top);
      c.save();c.beginPath();c.rect(left,top,width,bottom-top);c.clip();
    }
    function unobserved(top,bottom){
      for(const [a,b] of [[min,aX],[bX,max]]){
        if(b<=a)continue;
        const l=Math.max(left,Math.min(X(a),X(b))),r=Math.min(right,Math.max(X(a),X(b)));
        if(l>=r)continue;
        c.fillStyle='#efe2c952';c.fillRect(l,top,r-l,bottom-top);
        if(r-l>70)text('未布站',(l+r)/2,top+14,'center','#946231');
        const edge=X(a===min?b:a);
        c.setLineDash([4,4]);line(edge,top,edge,bottom,'#b48443');c.setLineDash([]);
      }
    }
    const tracks=[];
    for(const [k,offset] of [['g',0],[key,block]]){
      const top=offset+chartTop,bottom=offset+block-9;
      const pts=result?.profile||[],values=pts.map(p=>p[k]);
      const comparison=refs[k]&&!residual?refs[k].values:[];
      const low=Math.min(...values),high=Math.max(...values);
      panel(offset,residual&&refs[k]?(k==='g'?'重力残差':'磁法残差'):k==='g'?'垂向重力异常':k==='dt'?'总场磁异常':'化极磁异常',k==='g'?'g_z / mGal':k==='dt'?'ΔT / nT':'RTP / nT',
        pts.length?label(low)+'  ～  '+label(high):'等待计算');
      if(!small&&comparison.length)text('--- DAT 参考',left+170,offset+18,'left','#098265',12);
      if(!small&&base&&!residual)text('--- 基准',left+265,offset+18,'left','#7851af',12);
      const reference=residual?[]:base?.map(p=>p[k])||[];
      const a=Math.min(0,...comparison,...reference,...values),b=Math.max(0,...comparison,...reference,...values),pad=(b-a||1)*.09;
      const Y=v=>bottom-(v-a+pad)/(b-a+2*pad)*(bottom-top);
      tracks.push({k,Y,top,bottom});
      grid(top,bottom,a-pad,b+pad,Y);
      unobserved(top,bottom);
      function trace(points){
        c.beginPath();
        points.forEach((p,i)=>i?c.lineTo(X(p.x),Y(p[k])):c.moveTo(X(p.x),Y(p[k])));
      }
      if(pts.length){
        // Fill each interval independently so a survey doubling back never fills across unrelated stations.
        const gradient=c.createLinearGradient(0,top,0,bottom);
        gradient.addColorStop(0,'#ed7042');
        gradient.addColorStop(clamp((Y(0)-top)/(bottom-top),0,1),'#fff8f5ae');
        gradient.addColorStop(1,'#3189c3');
        c.fillStyle=gradient;
        c.beginPath();
        for(let i=1;i<pts.length;i++){
          const p=pts[i-1],q=pts[i];
          c.moveTo(X(p.x),Y(0));c.lineTo(X(p.x),Y(p[k]));
          c.lineTo(X(q.x),Y(q[k]));c.lineTo(X(q.x),Y(0));c.closePath();
        }
        c.fill();
        trace(pts);c.strokeStyle='#183d60';c.lineWidth=1.8;c.stroke();
        if(pts.length<width*zoom/3)for(const p of pts)dot(X(p.x),Y(p[k]),2.35,'white','#234d72');
      }
      if(comparison.length){
        trace(stations.map((p,i)=>({x:p.x,[k]:comparison[i]})));
        c.setLineDash([6,3]);c.lineWidth=1.8;c.strokeStyle='#008764';c.stroke();c.setLineDash([]);
      }
      if(base&&!residual){
        trace(base);c.setLineDash([5,4]);c.lineWidth=1.6;c.strokeStyle='#8964b9';c.stroke();c.setLineDash([]);
      }
      c.restore();
    }
    const top=2*block+chartTop,bottom=h-43;
    panel(2*block,'地下构造剖面','z / m','');
    if(w>410){
      dot(right-143,top-19,4,color(1));text('正密度差',right-134,top-19);
      dot(right-64,top-19,4,color(-1));text('负密度差',right-55,top-19);
    }
    const zMin=Math.min(range.y0,...zs),zMax=Math.max(range.y1,...zs);
    const zSpan=(zMax-zMin)*1.06;
    const Z=z=>top+(z-zMin+.06*(zMax-zMin))*(bottom-top)/zSpan;
    for(const x of axes)text(label(x),X(x),bottom+14,'center');
    text('水平坐标 x / m'+(reversed?'  ←':''),(left+right)/2,h-9,'center','#526880',12);
    grid(top,bottom,zMax-zSpan,zMax,Z);
    const ground=window.ForwardTerrain.fillEnds(model.terrain?.points||[[min,0],[max,0]],min,max);
    const path=(points,dx=0,dz=0)=>{
      c.beginPath();
      points.forEach(([x,z],i)=>i?c.lineTo(X(x)+dx,Z(z)+dz):c.moveTo(X(x)+dx,Z(z)+dz));
    };
    const earth=c.createLinearGradient(0,top,0,bottom);
    earth.addColorStop(0,'#efe6d5dc');earth.addColorStop(1,'#faf6ee8c');
    path(ground);c.lineTo(X(ground.at(-1)[0]),bottom);c.lineTo(X(ground[0][0]),bottom);
    c.closePath();c.fillStyle=earth;c.fill();
    unobserved(top,bottom);
    path(ground);c.lineWidth=1.8;c.strokeStyle='#008474';c.stroke();
    if(model.stations&&model.terrain){
      for(const [l,r] of [[min,aX],[bX,max]])if(r>l){
        path([[l,P.groundAt(ground,l)],...ground.filter(([x])=>x>l&&x<r),[r,P.groundAt(ground,r)]]);
        c.strokeStyle='#b87324';c.setLineDash([5,4]);c.stroke();c.setLineDash([]);
      }
    }
    for(const p of stations)dot(X(p.x),Z(p.z),stations.length>300?1:1.9,'#354f66');
    const hits=[];
    geometry.forEach((parts,i)=>{
      const b=model.bodies[i],fill=color(b.rho-model.background);
      const moving=drag?.kind==='body'&&drag.i===i;
      const dx=moving?drag.dx:0,dz=moving?drag.dy:0;
      const contours=window.ForwardGeology.contours(parts);
      for(const poly of parts){
        path(poly,dx,dz);c.closePath();c.fillStyle=fill;c.fill();
        hits.push({i,points:poly.map(([x,z])=>[X(x),Z(z)])});
      }
      for(const poly of contours){
        path(poly,dx,dz);c.closePath();
        c.lineWidth=i===selected?2.4:1.1;c.strokeStyle=i===selected?'#102f4c':'#304a62';c.stroke();
      }
      if(!parts.length)return;
      const largest=parts.reduce((a,b)=>Math.abs(P.area(a))>Math.abs(P.area(b))?a:b);
      const x=largest.reduce((v,p)=>v+X(p[0]),0)/largest.length+dx;
      const y=largest.reduce((v,p)=>v+Z(p[1]),0)/largest.length+dz;
      dot(x,y,9,'white',i===selected?'#143b5e':fill);
      text(i+1,x,y,'center','#243c55',11,true);
    });
    c.setLineDash([5,4]);c.strokeStyle='#76465b';c.lineWidth=1.6;
    if(model.fault){path(model.fault.trace);c.stroke();}
    for(const e of model.events||[])if(e.enabled&&e.type==='fault'){path(window.ForwardGeology.lineOfFault(e,range));c.stroke();}
    c.restore();
    return {w,h,d,left,right,X,Z,top,bottom,tracks,hits,span,reversed,zSpan};
  }
  function cursor(){
    if(!frame)return;
    const {w,h,left,right,X,Z,tracks,bottom}=frame;
    const c=overlay.getContext('2d');
    c.clearRect(0,0,w,h);
    const p=result?.profile[index];
    actions.read(p,index,locked,key);
    if(!p||X(p.x)<left||X(p.x)>right)return;
    const x=X(p.x);
    c.strokeStyle='#087e80';c.lineWidth=1.2;
    for(const [a,b] of [...tracks.map(t=>[t.top,t.bottom]),[frame.top,bottom]]){
      c.setLineDash([4,4]);c.beginPath();c.moveTo(x,a);c.lineTo(x,b);c.stroke();
    }
    c.setLineDash([]);
    for(const y of [...tracks.map(t=>t.Y(p[t.k])),Z(p.z)]){
      c.beginPath();c.arc(x,y,4.4,0,Math.PI*2);c.fillStyle='#087e80';c.fill();
      c.lineWidth=1.8;c.strokeStyle='white';c.stroke();
    }
  }
  function refresh(){
    if(!model||!canvas.clientWidth)return;
    const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio||1,2);
    frame=draw(canvas,w,h,d);
    setup(overlay,w,h,d);
    actions.scale(Math.round(100*zoom));
    cursor();
  }
  function schedule(full=false){
    if(full)pending=2;
    if(!pending)pending=1;
    if(schedule.id)return;
    schedule.id=requestAnimationFrame(()=>{
      schedule.id=0;
      const level=pending;pending=0;
      if(level===2)refresh();else cursor();
    });
  }
  function setZoom(factor,anchor=.5){
    const next=clamp(zoom*factor,1,32);
    center=clamp(center+(anchor-.5)*(1/zoom-1/next),.5/next,1-.5/next);
    zoom=next;
    schedule(true);
  }
  function reset(){zoom=1;center=.5;schedule(true);}
  function focusSurvey(){
    if(!stations?.length)return;
    const r=P.sectionRange(model),xs=stations.map(p=>p.x),a=Math.min(...xs),b=Math.max(...xs);
    const left=Math.min(r.x0,a),right=Math.max(r.x1,b),width=right-left;
    if(a===b)return;
    zoom=clamp(width/(b-a),1,32);
    center=clamp(((a+b)/2-left)/width,.5/zoom,1-.5/zoom);
    schedule(true);
  }
  function locate(i){
    if(!result)return;
    index=clamp(i,0,result.profile.length-1);locked=true;
    const x=frame.X(result.profile[index].x);
    if(x<frame.left||x>frame.right)reset();
    schedule();
  }
  function hit(x,y){
    if(y<frame.top||y>frame.bottom||x<frame.left||x>frame.right)return;
    return frame.hits.findLast(h=>P.inside(h.points,x,y));
  }
  function closest(x){
    if(!result)return;
    let dist=Infinity;
    result.profile.forEach((p,i)=>{
      const delta=Math.abs(x-frame.X(p.x));
      if(delta<dist){dist=delta;index=i;}
    });
    schedule();
  }
  const editable=()=>!model.events?.some(e=>e.enabled);
  overlay.onpointerdown=e=>{
    if(!frame||e.button!==0||drag)return;
    const x=e.offsetX,y=e.offsetY,b=hit(x,y);
    drag={x,y,dx:0,dy:0,center,i:b?.i,kind:b&&editable()?'body':'pan'};
    overlay.setPointerCapture(e.pointerId);
  };
  overlay.onpointermove=e=>{
    if(!frame)return;
    const x=e.offsetX,y=e.offsetY;
    if(!drag){
      overlay.style.cursor=hit(x,y)?(editable()?'grab':'pointer'):'crosshair';
      if(!locked)closest(x);
      return;
    }
    drag.dx=x-drag.x;drag.dy=y-drag.y;
    if(Math.hypot(drag.dx,drag.dy)<3&&!drag.moved)return;
    drag.moved=true;
    if(drag.kind==='pan'){
      center=clamp(drag.center+(frame.reversed?1:-1)*drag.dx/(frame.right-frame.left)/zoom,.5/zoom,1-.5/zoom);
    }
    schedule(true);
  };
  overlay.onpointerup=e=>{
    if(!drag)return;
    const a=drag;drag=null;
    if(a.i!==undefined){
      actions.select(a.i);
      if(a.moved&&a.kind==='body')actions.move(a.i,(frame.reversed?-1:1)*a.dx*frame.span/(frame.right-frame.left),a.dy*frame.zSpan/(frame.bottom-frame.top));
    }else if(!a.moved){
      const old=index;
      closest(e.offsetX);locked=!locked||old!==index;
    }
    schedule(true);
  };
  overlay.onpointercancel=()=>{drag=null;schedule(true);};
  overlay.onwheel=e=>{
    if(!frame)return;
    e.preventDefault();
    let ratio=clamp((e.offsetX-frame.left)/(frame.right-frame.left),0,1);
    if(drag)return;
    setZoom(Math.exp(clamp(-e.deltaY*.002,-.5,.5)),frame.reversed?1-ratio:ratio);
  };
  overlay.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    const order=stations.map((p,i)=>i).sort((a,b)=>frame.X(stations[a].x)-frame.X(stations[b].x));
    locate(order[clamp(order.indexOf(index)+(e.key==='ArrowRight'?1:-1),0,order.length-1)]);
  };
  new ResizeObserver(refresh).observe(canvas);
  return {
    color,reset,focusSurvey,locate,zoom:setZoom,
    unlock(){locked=false;schedule();},
    pin(){locked=!locked;schedule();},
    baseline(){base=base?null:result?.profile;},
    update(s,r,i,k,referenceData,difference){
      if(model!==s){
        geometry=P.resolvedOutlines(s,true);
        stations=P.profileStations(s);
        const id=JSON.stringify(stations.map(p=>[p.x,p.z]));
        if(id!==signature){
          base=null;signature=id;zoom=1;center=.5;locked=false;
          index=Math.floor(stations.length/2);
        }
      }
      model=s;selected=i;key=k;refs=referenceData;residual=difference;
      result=!r||!residual?r:{profile:r.profile.map((p,j)=>({...p,
        g:p.g-(refs.g?.values[j]??0),dt:p.dt-(refs.dt?.values[j]??0)
      }))};
      refresh();
      return !!base;
    },
    export(){
      const node=document.createElement('canvas');
      draw(node,Math.max(900,frame.w),Math.max(760,frame.h),2);
      const link=document.createElement('a');
      link.download='joint-profile.png';link.href=node.toDataURL();link.click();
    }
  };
};
