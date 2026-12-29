/* Shared two-dimensional ground editor. No model mutation before Apply. */
'use strict';
window.mountGroundEditor=function({getModel,commit,resetView}){
  const P=window.ForwardPhysics,T=window.ForwardTerrain;
  const dialog=document.createElement('dialog');
  dialog.id='groundEditor';
  dialog.setAttribute('aria-labelledby','geTitle');
  dialog.innerHTML=`
    <div class="ge-head"><div><h2 id="geTitle">测点与地面</h2><p id="geFileName"></p></div>
      <button id="geClose" aria-label="关闭">×</button></div>
    <div class="ge-scroll">
      <div class="ge-files">
        <button id="geOpen">＋ 导入测点</button>
        <button id="geSurface">导入地表线</button>
        <input type="file" id="geFile" accept=".dat,.csv,.txt" hidden>
        <select id="geSign" aria-label="导入格式"><option value="z">x, z · 向下为正</option><option value="h">x, 高程 · 向上为正</option></select>
        <span>两列坐标 · m · DAT / CSV / TXT</span>
      </div>
      <div class="ge-modes" role="group" aria-label="地面形态">
        <button data-ground="follow"><svg viewBox="0 0 42 24"><path d="M1 20 12 9 23 15 40 4"/><circle cx="12" cy="9" r="2"/><circle cx="23" cy="15" r="2"/></svg><span>贴合测点<small>地面测量 / 等距仿地</small></span></button>
        <button data-ground="flat"><svg viewBox="0 0 42 24"><path d="M1 20H41"/><circle cx="6" cy="9" r="2"/><circle cx="21" cy="5" r="2"/><circle cx="36" cy="10" r="2"/></svg><span>水平地面<small>无人机 / 已知基准面</small></span></button>
        <button data-ground="custom"><svg viewBox="0 0 42 24"><path d="m1 19 12-6 14 6 14-9"/><circle cx="6" cy="5" r="2"/><circle cx="21" cy="5" r="2"/><circle cx="36" cy="5" r="2"/></svg><span>独立地形<small>手绘或导入地表线</small></span></button>
      </div>
      <div class="ge-row ge-settings">
        <div id="geFollow"><label>测点离地 / m <input id="geGap" type="number" step="any" min="0"></label>
          <button id="geTouch">贴地 0 m</button>
          <button id="geExtend">两端平接</button><button id="geZero">过渡至 z = 0</button></div>
        <div id="geFlat"><label>地面 z / m <input id="geLevel" type="number" step="any"></label>
          <button id="geDatum">z = 0</button><button id="geLowest">对齐最低测点</button></div>
        <div id="geCustom"><button id="geKeep">恢复原地表</button><button id="geSimplify">仅留两端</button></div>
        <button id="geReset">重置预览</button>
      </div>
      <div class="ge-plot">
        <div class="ge-summary"><strong id="geSpan"></strong><span id="geCoverage"></span></div>
        <canvas id="geCanvas" aria-label="剖面预览，蓝点是观测站，绿线是地表，橙色区域没有观测站"></canvas>
        <div class="ge-legend"><span>● 观测站</span><span>━ 地表</span><span>▧ 未测区段</span><span id="geCursor"></span><b id="geClearance"></b></div>
      </div>
      <p id="geHint"></p>
      <div class="ge-row ge-edit">
        <label>左界 x <input id="geLeft" type="number" step="any"></label>
        <label>右界 x <input id="geRight" type="number" step="any"></label>
        <button id="geExtent">恢复模型范围</button>
        <div id="geNode"><label>节点 x <input id="geX" type="number" step="any"></label>
          <label>z <input id="geZ" type="number" step="any"></label><button id="geDelete">删点</button></div>
      </div>
      <div class="ge-row ge-flags">
        <label><input id="geClip" type="checkbox">按地面与边界裁切地质体</label>
        <label><input id="geRelief" type="checkbox">计入地形引力</label>
        <label id="geDatumWrap">基准 z <input type="number" step="any" id="geReliefZ"></label>
      </div>
      <p id="geError" role="alert" hidden></p>
    </div>
    <div class="ge-row ge-foot"><span id="geStatus"></span>
      <button id="geCancel">取消</button><button id="geApply">应用到剖面</button></div>`;
  document.body.append(dialog);
  const el=id=>dialog.querySelector('#ge'+id),canvas=el('Canvas');
  const fmt=x=>String(+x.toFixed(3));
  const buttons=[...dialog.querySelectorAll('[data-ground]')];
  let original,stations,plan,name,height,initial,span,active,frame,drag,loading=false;
  const byX=(a,b)=>a[0]-b[0];
  const actual=()=>stations.map(([x,z])=>[x,z-height]);
  function editable(line){
    if(plan.mode==='follow')return line.filter(([x])=>x<span[0]||x>span[1]);
    return plan.mode==='flat'?[line[0]]:line;
  }
  function error(message){
    el('Error').hidden=!message;
    el('Error').textContent=message;
  }
  function open({points,fileName,model=getModel()}={}){
    original=model;
    stations=P.clone(points||T.baseStations(original));
    height=points?0:original.obsHeight;
    name=fileName||original.stationName||original.terrain?.name||'当前测线';
    span=T.surveySpan(stations);
    initial=T.planGround(original);
    const range=P.sectionRange(original);
    initial.left=Math.min(range.x0,span[0]);
    initial.right=Math.max(range.x1,span[1]);
    if(points){
      initial.mode='follow';initial.extra=[];initial.offset=0;
      try{T.groundLine(stations,initial);}catch{initial.mode='flat';}
    }
    if(!dialog.open)dialog.showModal();
    el('Sign').value='z';
    el('FileName').textContent=name+' · '+stations.length+' 站'+(height?' · 测点已上移 '+fmt(height)+' m':'');
    el('Reset').click();
    dialog.querySelector('.ge-scroll').scrollTop=0;
  }
  function reset(){
    drag=null;active=null;el('Cursor').textContent='';
    plan=P.clone(initial);
    el('Clip').checked=!!original.clipGround;
    el('Relief').disabled=original.method!=='standard';
    el('Relief').checked=original.reliefDatum!==undefined;
    el('ReliefZ').value=original.reliefDatum??0;
    sync();
  }
  function sync(){
    for(const b of buttons)b.setAttribute('aria-pressed',String(plan.mode===b.dataset.ground));
    for(const id of ['Follow','Flat','Custom'])el(id).hidden=id.toLowerCase()!==plan.mode;
    el('Left').value=plan.left;el('Right').value=plan.right;
    el('Gap').value=+(plan.offset+height).toFixed(9);
    el('Level').value=plan.level;
    const complete=span[0]===plan.left&&span[1]===plan.right;
    el('Zero').disabled=el('Extend').disabled=complete;
    el('DatumWrap').hidden=!el('Relief').checked;
    el('Hint').textContent=plan.mode==='follow'?(complete?'测点已覆盖左右边界。调整左右界可为未测区段留出空间。':'橙色区域可单击添加地形折点，拖动圆形手柄改变地面。实测段按测点连接。'):
      plan.mode==='flat'?'上下拖动水平线调整地面。测点仍按导入坐标起伏，z 越大，地面越低。':
      '单击图中空白处添加地表节点，拖动修改，选中后可输入精确坐标。测点保持不动。';
    draw();
  }
  function draw(){
    if(!dialog.open)return;
    if(!drag)el('Cursor').textContent='';
    const {ctx:c,w,h}=LabCanvas(canvas);
    let line;
    try{line=T.groundLine(stations,plan);}
    catch(e){frame=null;error(e.message);el('Apply').disabled=true;el('Node').hidden=true;return;}
    error('');el('Apply').disabled=false;
    const {left,right,mode}=plan,obs=actual(),width=right-left;
    const [a,b]=span,coverage=(b-a)/width*100;
    const clear=obs.map(([x,z])=>P.groundAt(line,x)-z),below=clear.filter(v=>v<-.00001).length;
    el('Span').textContent='测段 '+fmt(a)+' ～ '+fmt(b)+' m';
    el('Coverage').textContent='覆盖 '+fmt(coverage)+'% · 左侧未测 '+fmt(a-left)+' m · 右侧未测 '+fmt(right-b)+' m';
    el('Clearance').textContent=below?below+' 个测点低于地面':'离地 '+fmt(Math.min(...clear))+' ～ '+fmt(Math.max(...clear))+' m';
    el('Clearance').classList.toggle('ge-warning',!!below);
    el('Status').textContent=below?'请核对地面高度和坐标方向。':'保留 '+stations.length+' 个测点及站序，未测段仅补地面。';
    const zs=obs.concat(line).map(p=>p[1]),low=Math.min(...zs),high=Math.max(...zs);
    const pad=Math.max(12,(high-low)*.24,width*.012);
    const z0=drag?.z0??low-pad,z1=drag?.z1??high+pad;
    const L=w<500?51:62,R=w-25,U=23,B=h-30;
    const X=x=>L+(x-left)/width*(R-L),Z=z=>U+(z-z0)/(z1-z0)*(B-U);
    const handle=editable(line);
    frame={L,R,U,B,X,Z,line,handle,z0,z1,world:(x,y)=>[+(left+(x-L)*width/(R-L)).toFixed(3),+(z0+(y-U)*(z1-z0)/(B-U)).toFixed(3)]};
    c.font='11px Segoe UI,Microsoft YaHei';c.textBaseline='middle';
    function rule(x,y,u,v,col){
      c.strokeStyle=col;c.lineWidth=1;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
    }
    const nx=w<500?3:6;
    for(let i=0;i<=nx;i++){
      const x=left+i*width/nx;
      rule(X(x),U,X(x),B,'#dfe8ef');c.fillStyle='#567087';c.textAlign=i===nx?'right':'center';
      c.fillText(fmt(x),X(x),B+15);
    }
    for(let i=0;i<=4;i++){
      const z=z0+i*(z1-z0)/4;
      rule(L,Z(z),R,Z(z),'#dfe8ef');c.fillStyle='#567087';c.textAlign='right';
      c.fillText(fmt(z),L-6,Z(z));
    }
    c.textAlign='left';c.fillText('x / m',5,B+15);c.fillText('z / m',5,7);
    c.save();c.beginPath();c.rect(L,U,R-L,B-U);c.clip();
    const earth=c.createLinearGradient(0,U,0,B);
    earth.addColorStop(0,'#83c6b8aa');earth.addColorStop(1,'#e1f1ea94');
    c.beginPath();c.moveTo(L,B);
    for(const [x,z] of line)c.lineTo(X(x),Z(z));
    c.lineTo(R,B);c.closePath();c.fillStyle=earth;c.fill();
    for(const [start,end] of [[left,a],[b,right]])if(end>start){
      c.fillStyle='#ffc45a2e';c.fillRect(X(start),U,X(end)-X(start),B-U);
      const x=start===left?end:start;
      c.setLineDash([4,3]);rule(X(x),U,X(x),B,'#c58232');c.setLineDash([]);
      if(X(end)-X(start)>70){
        c.fillStyle='#995612';c.textAlign='center';c.fillText('未测区段',X((start+end)/2),U+13);
      }
    }
    if(z0<=0&&z1>=0){c.setLineDash([5,4]);rule(L,Z(0),R,Z(0),'#8698aa');c.setLineDash([]);}
    c.restore();
    c.beginPath();line.forEach(([x,z],i)=>i?c.lineTo(X(x),Z(z)):c.moveTo(X(x),Z(z)));
    c.strokeStyle='#008474';c.lineWidth=2.4;c.stroke();
    obs.forEach(([x,z],i)=>{
      c.fillStyle=clear[i]<-.00001?'#c24d25':'#23568a';
      c.beginPath();c.arc(X(x),Z(z),obs.length>400?1.4:3,0,Math.PI*2);c.fill();
    });
    for(const [x,z] of handle){
      const chosen=x===active;
      c.beginPath();c.arc(mode==='flat'?X((left+right)/2):X(x),Z(z),chosen?6:4.5,0,Math.PI*2);
      c.fillStyle=chosen?'#067e78':'white';c.fill();c.strokeStyle='#00736a';c.lineWidth=2;c.stroke();
    }
    const p=handle.find(q=>q[0]===active);
    el('Node').hidden=!p||mode==='flat';
    if(p){
      el('X').value=p[0];el('Z').value=p[1];
      el('Delete').disabled=el('X').disabled=p[0]===left||p[0]===right;
    }
  }
  function changePoint(x,z,remove=false){
    if(!frame)return;
    if(![x,z].every(Number.isFinite)||Math.abs(z)>20000){draw();error('节点 z 须在 ±20000 m 内。');return;}
    const {mode,left,right}=plan;
    if(mode==='flat'){
      plan.level=z;el('Level').value=z;draw();return;
    }
    const end=active===left||active===right;
    if(end){if(remove)return;x=active;}
    if(x<left||x>right||mode==='follow'&&x>=span[0]&&x<=span[1]){
      draw();error(x<left||x>right?'节点 x 须在剖面左右界之内。':'贴合模式只允许编辑未测区段。需要调整整个地面时请选择独立地形。');return;
    }
    const rest=frame.handle.filter(p=>p[0]!==active);
    if(!remove){
      if(rest.some(p=>p[0]===x)){draw();error('节点的 x 不能重复。');return;}
      rest.push([x,z]);rest.sort(byX);
    }
    if(mode==='follow')plan.extra=rest;
    else {plan.custom=rest;plan.keepSurface=true;}
    active=remove?null:x;
    draw();
  }
  function pickHandle(e){
    const {X,Z,handle}=frame;
    let hit,nearest=e.pointerType==='touch'?16:10;
    for(const p of handle){
      const dist=Math.hypot(Z(p[1])-e.offsetY,plan.mode==='flat'?0:X(p[0])-e.offsetX);
      if(dist<nearest){hit=p;nearest=dist;}
    }
    return hit;
  }
  canvas.onpointerleave=()=>{el('Cursor').textContent='';};
  canvas.onpointerdown=e=>{
    if(!frame||e.button!==0||drag)return;
    const {L,R,U,B,z0,z1,world}=frame;
    const px=e.offsetX,py=e.offsetY;
    if(px<L-8||px>R+8||py<U-8||py>B+8)return;
    const [x,z]=world(px,py);
    const hit=pickHandle(e);
    active=hit?.[0]??null;
    if(!hit){
      if(px<=L||px>=R||py<U||py>B)return;
      changePoint(x,z);
      if(plan.mode!=='flat'&&active===null)return;
    }
    drag={z0,z1,world};
    canvas.setPointerCapture(e.pointerId);
    draw();
  };
  canvas.onpointermove=e=>{
    if(!frame)return;
    const {L,R,U,B}=frame;
    const [x,z]=(drag||frame).world(Math.max(L,Math.min(R,e.offsetX)),Math.max(U,Math.min(B,e.offsetY)));
    if(drag)changePoint(x,z);
    if(!frame)return;
    const fixed=plan.mode==='follow'&&x>=span[0]&&x<=span[1];
    const hit=pickHandle(e);
    canvas.style.cursor=plan.mode==='flat'?'ns-resize':drag?'grabbing':hit?'grab':fixed?'default':'crosshair';
    el('Cursor').textContent='x '+fmt(x)+' m · 地面 z '+fmt(P.groundAt(frame.line,x))+' m';
  };
  canvas.onpointerup=canvas.onpointercancel=()=>{if(drag){drag=null;draw();}};
  function numeric(id,fn){
    const node=el(id);
    node.onchange=()=>{
      if(!node.value||!node.validity.valid){sync();error('请填写有效数值。');return;}
      fn(node.valueAsNumber);
    };
  }
  numeric('X',v=>changePoint(v,+el('Z').value));
  numeric('Z',v=>changePoint(+el('X').value,v));
  numeric('Left',v=>{plan.left=v;active=null;sync();});
  numeric('Right',v=>{plan.right=v;active=null;sync();});
  numeric('Level',v=>{plan.level=v;draw();});
  numeric('Gap',v=>{plan.offset=v-height;draw();});
  el('Delete').onclick=()=>changePoint(active,0,true);
  el('Extent').onclick=()=>{plan.left=initial.left;plan.right=initial.right;active=null;sync();};
  el('Touch').onclick=()=>{plan.offset=-height;sync();};
  el('Datum').onclick=()=>{plan.level=0;sync();};
  el('Lowest').onclick=()=>{plan.level=Math.max(...actual().map(p=>p[1]));sync();};
  el('Extend').onclick=()=>{plan.extra=[];active=null;sync();};
  el('Zero').onclick=()=>{plan.extra=[[plan.left,0],[plan.right,0]];active=null;sync();};
  el('Keep').onclick=()=>{plan.custom=P.clone(initial.custom);plan.keepSurface=true;active=null;sync();};
  el('Simplify').onclick=()=>{
    if(!frame)return;
    plan.custom=[frame.line[0],frame.line.at(-1)];plan.keepSurface=true;active=null;sync();
  };
  el('Relief').onchange=sync;
  el('Clip').onchange=draw;
  el('ReliefZ').oninput=draw;
  for(const b of buttons)b.onclick=()=>{
    const mode=b.dataset.ground;
    if(mode==='custom'&&!plan.editedCustom&&initial.mode!=='custom'&&frame){
      plan.custom=P.clone(frame.line);
      plan.editedCustom=true;
    }
    plan.mode=mode;active=null;
    if(mode==='flat')el('Relief').checked=false;
    sync();
  };
  let target='stations';
  el('Open').onclick=()=>{target='stations';el('File').click();};
  el('Surface').onclick=()=>{target='surface';el('File').click();};
  el('File').onchange=async e=>{
    const f=e.target.files[0];e.target.value='';
    if(!f)return;
    try{
      if(f.size>2e6)throw Error('文件不能超过 2 MB。');
      loading=true;el('Apply').disabled=true;
      const sign=el('Sign').value==='h'?-1:1;
      const text=(await f.text()).replace(/^\s*x(?:_m)?[\s,;]+(?:h|高程)(?:_m)?\s*$/im,'');
      if(!dialog.open)return;
      const points=T.parsePoints(text,target==='surface').map(([x,z])=>[x,z*sign]);
      if(target==='stations'){
        const surface=plan.keepSurface?plan.custom:null;
        open({points,fileName:f.name.slice(0,150),model:original});
        if(surface){
          plan.custom=surface;plan.mode='custom';plan.editedCustom=true;plan.keepSurface=true;
          plan.left=Math.min(plan.left,surface[0][0]);
          plan.right=Math.max(plan.right,surface.at(-1)[0]);
          sync();
        }
        el('Sign').value=sign===1?'z':'h';
      }else{
        plan.custom=points;plan.mode='custom';plan.editedCustom=true;plan.keepSurface=true;
        plan.left=Math.min(plan.left,points[0][0]);
        plan.right=Math.max(plan.right,points.at(-1)[0]);
        active=null;sync();
      }
    }catch(e){draw();error(e.message);}
    finally{loading=false;}
  };
  el('Reset').onclick=reset;
  el('Close').onclick=el('Cancel').onclick=()=>dialog.close();
  el('Apply').onclick=()=>{
    if(loading||!frame)return;
    try{
      const next=P.clone(original);
      next.obsHeight=height;
      next.stationName=name;
      next.clipGround=el('Clip').checked;
      if(el('Relief').checked)next.reliefDatum=el('ReliefZ').valueAsNumber;
      else delete next.reliefDatum;
      T.setGround(next,stations,plan);
      P.validate(next);
      if(P.hasDeformation(next))P.resolvedOutlines(next,true);
      if(!commit(next,'已应用'+next.terrain.name+'，保留 '+stations.length+' 个观测站。'))throw Error(document.getElementById('fwNotice').textContent);
      resetView();
      dialog.close();
    }catch(e){
      error(e.message+(el('Clip').checked?'':' 若地质体跨过边界，可调整地面或勾选裁切。'));
      el('Error').scrollIntoView({block:'nearest'});
    }
  };
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.onclose=()=>{drag=null;frame=null;};
  new ResizeObserver(draw).observe(canvas);
  return {open,close:()=>dialog.close()};
};
