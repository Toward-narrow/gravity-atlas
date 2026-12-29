'use strict';
window.InversionMaps = (() => {
  const V=window.VolumePhysics, root=document.getElementById('inv-volume');
  const $=id=>document.getElementById('vm-'+id);
  const fmt=v=>Number.isFinite(v)?String(+v.toPrecision(4)):'—';
  const peak=a=>Math.max(Math.abs(Math.min(...a)),Math.max(...a));
  const methods={smooth:'平滑 L2',sparse:'稀疏 IRLS'};
  const channels={g:'重力 g_z',dt:'磁异常 ΔT',rtp:'化极 RTP'};
  const plots=(ids)=>ids.map(id=>'<figure><figcaption id="vm-'+id+'Title"></figcaption><canvas id="vm-'+id+'" tabindex="0"></canvas></figure>').join('');
  const slices=['xy','xz','yz'];
  root.innerHTML=`
    <section class="panel vm-controls">
      <div class="vm-row">
        <label>观测分量<select id="vm-key"></select></label>
        <label>底深（距观测面）/ m<input id="vm-depth" type="number" min="1" max="100000" step="any"></label>
        <label>正则强度<input id="vm-strength" type="number" min=".0001" max=".3" value=".006" step="any"></label>
        <label>磁倾角 I / °<input id="vm-inclination" type="number" min="-90" max="90" step="any"></label>
        <label>磁偏角 D / °<input id="vm-declination" type="number" min="-180" max="180" step="any"></label>
        <button id="vm-run" class="fw-primary">计算反演</button>
        <button id="vm-stop" hidden>停止</button>
      </div>
      <div class="inv-qc" id="vm-qc"></div>
      <div id="vm-status" role="status"></div><progress id="vm-progress" max="100" hidden></progress>
    </section>
    <div id="vm-results" hidden>
      <section id="vm-fit" class="panel">
        <div class="vm-row"><h2>观测与回算</h2>
          <div class="inv-scores" id="vm-scores"></div>
          <button id="vm-csv">测点 CSV</button><button id="vm-png">对比图 PNG</button>
        </div>
        <div class="vm-strip"><span id="vm-read"></span><button id="vm-lock" aria-pressed="false">锁定测点</button></div>
        <div class="vm-plots">${plots(['obs','pred','err'])}</div>
        <div class="vm-strip"><span>悬停或按方向键联动切片，点击锁定。坐标单位 m。</span>
          <label><input id="vm-unify" type="checkbox"> 残差与观测同色标</label></div>
      </section>
      <section class="panel" id="vm-model">
        <div class="vm-row"><h2 id="vm-heading"></h2>
          <label class="vm-slider">水平层 <input type="range" id="vm-layer" min="0" max="7" step="1" value="2"><output id="vm-depthRead"></output></label>
          <label id="vm-reference"><input type="checkbox" id="vm-outline" checked> 叠加正演边界</label>
          <button id="vm-voxel">物性网格 CSV</button>
        </div>
        <p id="vm-property"></p>
        <div class="vm-plots">${plots(['smooth','sparse'].flatMap(key=>slices.map(plane=>key+plane)))}</div>
        <p>两种解共用物性色标。正演边界按单元中心采样，细小异常体可能未被采到。点击切片定位，拖动滑块改变深度。剖面向下为正，水平图上北下南。</p>
      </section>
    </div>`;
  let input,s,solution,settings,revision=0,method='smooth',station=0,locked=false;
  const unit=()=>s.key==='g'?'mGal':'nT';
  const prop=()=>s.key==='g'?'g/cm³':'A/m';
  const set=(id,v)=>$(id).textContent=v;
  const state=(message,failed=false)=>{
    set('status',message);
    $('status').classList.toggle('error',failed);
  };
  function stop(){
    revision++;
    $('stop').hidden=$('progress').hidden=true;
    $('run').disabled=false;
  }
  function dirty(){
    stop();
    solution=null;
    $('results').hidden=true;
    state('设置已改变，点击计算反演更新结果。');
  }
  function install(transfer){
    input=transfer;
    $('key').replaceChildren(...Object.keys(channels).filter(k=>input.points.every(p=>Number.isFinite(p[k]))).map(k=>new Option(channels[k],k)));
    $('key').value=input.key;
    $('layer').value=2;
    $('inclination').value=input.field?.inclination??60;
    $('declination').value=input.field?.declination??0;
    const a=input.points[0], b=input.points.at(-1);
    $('depth').value=Math.max(1,Math.round(Math.max(b.x-a.x,b.y-a.y)*.4+(input.model?Math.max(0,-a.z):0)));
    channel();
  }
  function channel(){
    dirty();
    const key=$('key').value;
    if(key==='rtp'){
      $('inclination').value=90;$('declination').value=0;
    }else{
      $('inclination').value=input.field?.inclination??60;$('declination').value=input.field?.declination??0;
    }
    $('declination').disabled=$('inclination').disabled=key!=='dt';
    set('qc',input.source);
    try{
      s=V.survey({points:input.points,nx:input.nx,key,surfaceZ:input.model?0:undefined});
      station=Math.floor(s.ny/2)*s.nx+Math.floor(s.nx/2);
      lock(false);
      set('qc',input.source+'  ·  '+s.nx+' × '+s.ny+' 站  ·  间距 '+fmt(s.dx)+' × '+fmt(s.dy)+' m  ·  观测 z = '+fmt(s.z)+' m  ·  '
        +fmt(Math.min(...s.values))+' 至 '+fmt(Math.max(...s.values))+' '+unit()
        +(input.approximate?'  ·  解释对象为处理后的等效场。':'')
        +(key==='dt'&&!input.field?'  ·  未附地磁方向，请核对 I、D。':''));
      run();
    }catch(e){s=null;state(e.message,true);}
  }
  async function run(){
    if(!s)return;
    const params={};
    for(const id of ['depth','strength','inclination','declination']){
      const el=$(id);
      el.required=true;
      if(!el.disabled&&!el.reportValidity())return;
      params[id]=el.valueAsNumber;
    }
    const token=++revision;
    $('results').hidden=true;
    $('stop').hidden=$('progress').hidden=false;
    $('run').disabled=true;
    try{
      const result=await V.invert(s,params,(msg,p)=>{
        if(token!==revision)return;
        state(msg);$('progress').value=p;
      },()=>token!==revision);
      if(token!==revision)return;
      solution=result;settings=params;
      // Reference values are sampled only after solving, independently of the sensitivity matrix.
      $('reference').hidden=!input.model;
      if(input.model){
        const F=window.ForwardPhysics;
        const section=window.ForwardProfileModel.build(input.model,s.key==='g'?undefined:
          b=>F.susceptibility(b)*(input.model.field||F.defaultField).strength/(400*Math.PI));
        solution.reference=result.grid.cells.map(({box:[a,b,c,d,e,f]})=>{
          const bands=section.columnAt((a+b)/2,(c+d)/2);
          const z=(e+f)/2;
          return bands.find(band=>z>=band.top&&z<band.bottom)?.value??0;
        });
      }
      const {nx,ny,nz}=result.grid;
      state('已完成 · '+nx+' × '+ny+' × '+nz+' 个单元 · '+result.stationCount+' 站求解 · '+s.values.length+' 站回算 · 残差 = 回算 − 观测');
      $('results').hidden=false;
      set('heading',s.key==='g'?'密度差切片':'磁化强度差切片');
      select(method);
    }catch(e){if(token===revision)state(e.message,true);}
    finally{if(token===revision)stop();}
  }
  function select(key){
    method=key;
    const spread=Math.max(...s.values)-Math.min(...s.values);
    $('scores').replaceChildren(...Object.entries(methods).map(([k,title])=>{
      const b=document.createElement('button'), {rmse}=solution.results[k];
      b.setAttribute('aria-pressed',k===method);
      b.textContent=title+'　RMSE '+fmt(rmse)+' '+unit()+' · '+fmt(rmse/spread*100)+'%';
      b.title='点击显示该方法的回算图，百分比为 RMSE / 观测峰峰值';
      b.onclick=()=>select(k);return b;
    }));
    draw();
  }
  function lock(v){
    locked=v;
    $('lock').setAttribute('aria-pressed',v);
    set('lock',v?'解除锁定':'锁定测点');
  }
  // Blue for negative, ochre red for positive. Each scale is symmetric about zero.
  function color(v){
    const t=Math.min(1,Math.abs(v)), end=v<0?[28,80,142]:[181,61,30];
    return 'rgb('+end.map((c,i)=>Math.round((1-t)*[246,249,247][i]+t*c)).join(',')+')';
  }
  const bound=(n,len)=>Math.max(0,Math.min(len-1,Math.round(n)));
  let exportPlots;
  function chart(id,title,nx,ny,values,limit,scale,xr,yr,cx,cy,vertical=false){
    const canvas=exportPlots?document.createElement('canvas'):$(id);
    const {ctx:c,w,h}=LabCanvas(canvas,exportPlots?{width:460,height:344,scale:2}:{});
    if(exportPlots)exportPlots.push({canvas,title});
    if(!w||!h)return;
    set(id+'Title',title);
    canvas.setAttribute('aria-label',title+'，方向键查看');
    const a=48,b=11,width=w-a-22,height=h-b-62;
    const dx=width/nx,dy=height/ny;
    const row=j=>vertical?j:ny-1-j;
    canvas.coords={a,b,dx,dy,nx,ny,row};
    c.fillStyle='#fff';c.fillRect(0,0,w,h);
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      c.fillStyle=color(values[j*nx+i]/(limit||1));
      c.fillRect(a+i*dx,b+row(j)*dy,dx+.6,dy+.6);
    }
    if(solution.reference&&$('outline').checked&&slices.includes(id.slice(-2))){
      const {i,j,z}=selection(),g=solution.grid,plane=id.slice(-2);
      const at=(u,v)=>solution.reference[plane==='xy'?(z*g.ny+v)*g.nx+u:
        plane==='xz'?(v*g.ny+j)*g.nx+u:(v*g.ny+u)*g.nx+i];
      c.beginPath();
      for(let v=0;v<ny;v++)for(let u=0;u<nx;u++){
        const l=a+u*dx,t=b+row(v)*dy,value=at(u,v);
        if(value!==(u?at(u-1,v):0)){c.moveTo(l,t);c.lineTo(l,t+dy);}
        if(value!==(v?at(u,v-1):0)){const h=vertical?t:t+dy;c.moveTo(l,h);c.lineTo(l+dx,h);}
        if(value&&u===nx-1){c.moveTo(l+dx,t);c.lineTo(l+dx,t+dy);}
        if(value&&v===ny-1){const h=vertical?t+dy:t;c.moveTo(l,h);c.lineTo(l+dx,h);}
      }
      c.lineWidth=3;c.strokeStyle='#ffffff99';c.stroke();
      c.lineWidth=1.4;c.strokeStyle='#163746';c.setLineDash([4,2]);c.stroke();c.setLineDash([]);
    }
    c.strokeStyle='#bacbd6';c.strokeRect(a,b,width,height);
    const u=a+(cx+.5)*dx,v=b+(row(cy)+.5)*dy;
    c.beginPath();c.moveTo(u,b);c.lineTo(u,b+height);c.moveTo(a,v);c.lineTo(a+width,v);
    c.lineWidth=2.5;c.strokeStyle='#ffffffad';c.stroke();c.lineWidth=1;c.strokeStyle='#193c50';c.stroke();
    c.beginPath();c.arc(u,v,4,0,2*Math.PI);c.fillStyle='#152f42';c.fill();c.strokeStyle='white';c.stroke();
    c.fillStyle='#425d73';c.font='11px Segoe UI,Microsoft YaHei,sans-serif';
    for(const t of [0,.5,1]){
      c.textAlign='right';
      c.fillText(fmt(yr[0]+(yr[1]-yr[0])*t),a-6,b+(vertical?t:1-t)*height+4,40);
      c.textAlign='center';
      c.fillText(fmt(xr[0]+(xr[1]-xr[0])*t),a+width*t,b+height+15,44);
    }
    const grad=c.createLinearGradient(a,0,a+width,0);
    grad.addColorStop(0,color(-1));grad.addColorStop(.5,color(0));grad.addColorStop(1,color(1));
    c.fillStyle=grad;c.fillRect(a,h-34,width,7);
    c.fillStyle='#425d73';
    c.fillText('0  '+scale,a+width/2,h-10);
    c.textAlign='left';c.fillText('−'+fmt(limit),a,h-10);
    c.textAlign='right';c.fillText('+'+fmt(limit),a+width,h-10);
  }
  function selection(){
    const {x,y,nx,ny}=solution.grid;
    const ix=station%s.nx,iy=Math.floor(station/s.nx),z=+$('layer').value;
    const east=s.x0+ix*s.dx,north=s.y0+iy*s.dy;
    const i=bound((east-x.origin)/x.pitch-.5,nx),j=bound((north-y.origin)/y.pitch-.5,ny);
    return {ix,iy,east,north,i,j,z,k:(z*ny+j)*nx+i};
  }
  function draw(){
    if(!solution||root.hidden||!root.offsetWidth)return;
    const {grid,results}=solution,{nx,ny,nz,x,y,cells}=grid;
    const {ix,iy,east,north,i,j,z,k}=selection();
    const fit=results[method],amp=Math.max(peak(s.values),peak(fit.predicted));
    const xr=[s.x0-s.dx/2,s.x0+s.dx*(s.nx-.5)],yr=[s.y0-s.dy/2,s.y0+s.dy*(s.ny-.5)];
    const args=[unit(),xr,yr,ix,iy];
    chart('obs','观测 · '+channels[s.key],s.nx,s.ny,s.values,amp,...args);
    chart('pred','回算 · '+methods[method],s.nx,s.ny,fit.predicted,amp,...args);
    chart('err','残差 · '+($('unify').checked?'同色标':'独立色标'),s.nx,s.ny,fit.residual,$('unify').checked?amp:peak(fit.residual),...args);
    set('read','东 '+fmt(east)+' m　北 '+fmt(north)+' m　｜　观测 '+fmt(s.values[station])+'　回算 '+fmt(fit.predicted[station])+'　残差 '+fmt(fit.residual[station])+' '+unit());
    const limit=Math.max(...Object.values(results).map(v=>peak(v.model)));
    const xe=[x.origin,x.origin+nx*x.pitch],ye=[y.origin,y.origin+ny*y.pitch],zr=[cells[0].box[4],cells.at(-1).box[5]];
    const box=cells[k].box;
    set('depthRead',(z+1)+' / '+nz+'　z = '+fmt((box[4]+box[5])/2)+' m');
    set('property','单元中心 E '+fmt((box[0]+box[1])/2)+' m，N '+fmt((box[2]+box[3])/2)+' m　｜　'+(solution.reference?'正演 '+fmt(solution.reference[k])+'　':'')+'平滑 '+fmt(results.smooth.model[k])+'　稀疏 '+fmt(results.sparse.model[k])+' '+prop());
    for(const [key,{model:m}] of Object.entries(results)){
      const label=methods[key]+'  ·  ';
      chart(key+'xy',label+'水平 E–N',nx,ny,m.subarray(z*nx*ny,(z+1)*nx*ny),limit,prop(),xe,ye,i,j);
      chart(key+'xz',label+'东西 E–z',nx,nz,Array.from({length:nx*nz},(_,t)=>m[(Math.floor(t/nx)*ny+j)*nx+t%nx]),limit,prop(),xe,zr,i,z,true);
      chart(key+'yz',label+'南北 N–z',ny,nz,Array.from({length:ny*nz},(_,t)=>m[t*nx+i]),limit,prop(),ye,zr,j,z,true);
    }
  }
  let frame;
  function refresh(){
    cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);
  }
  for(const canvas of root.querySelectorAll('canvas')){
    const plane=slices.find(p=>canvas.id.endsWith(p));
    function pick(e){
      if(!solution||!canvas.coords)return;
      if(e.type==='pointermove'&&(locked||plane||e.pointerType==='touch'))return;
      const {a,b,dx,dy,nx,ny,row}=canvas.coords;
      const {i,j,z,ix,iy}=selection();
      let u=plane?(plane==='yz'?j:i):ix, v=plane?(plane==='xy'?j:z):iy;
      if(e.type==='keydown'){
        if(e.key==='Escape'){lock(false);return;}
        if(!e.key.startsWith('Arrow'))return;
        e.preventDefault();
        u=bound(u+(e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0),nx);
        v=row(bound(row(v)+(e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0),ny));
      }else{
        u=Math.floor((e.offsetX-a)/dx);v=row(Math.floor((e.offsetY-b)/dy));
        if(u<0||u>=nx||v<0||v>=ny)return;
        if(e.type==='click')lock(plane?true:!locked);
      }
      if(plane){
        const {x,y}=solution.grid;
        const east=plane==='yz'?ix:bound((x.origin+(u+.5)*x.pitch-s.x0)/s.dx,s.nx);
        const north=plane==='xz'?iy:bound((y.origin+((plane==='xy'?v:u)+.5)*y.pitch-s.y0)/s.dy,s.ny);
        if(plane!=='xy')$('layer').value=v;
        station=north*s.nx+east;
      }else station=v*s.nx+u;
      refresh();
    }
    for(const event of ['pointermove','click','keydown'])canvas.addEventListener(event,pick);
  }
  function save(blob,name){
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  }
  function csv(model){
    const {grid,results}=solution;
    const fields=model?'xmin_m,xmax_m,ymin_m,ymax_m,ztop_m,zbottom_m,smooth,sparse'+(solution.reference?',reference_center':''):'x_m,y_m,z_m,obs,smooth,smooth_residual,sparse,sparse_residual';
    const rows=model?grid.cells.map(({box},i)=>[...box,results.smooth.model[i],results.sparse.model[i],...(solution.reference?[solution.reference[i]]:[])].join(',')):
      Array.from(s.values,(v,i)=>[s.x0+i%s.nx*s.dx,s.y0+Math.floor(i/s.nx)*s.dy,s.z,v,
        results.smooth.predicted[i],results.smooth.residual[i],results.sparse.predicted[i],results.sparse.residual[i]].join(','));
    const header='# '+channels[s.key]+' · '+(model?prop():unit())+' · '+JSON.stringify(settings)+' · '+input.source.replace(/[\r\n]/g,' ');
    save(new Blob(['\uFEFF',[header,fields,...rows].join('\n')],{type:'text/csv;charset=utf-8'}),model?'三维物性网格.csv':'三维反演测点.csv');
  }
  $('png').onclick=()=>{
    const plots=[];
    exportPlots=plots;
    try{draw();}finally{exportPlots=null;}
    const out=document.createElement('canvas'), w=460,h=344;
    const {ctx:c}=LabCanvas(out,{width:3*w,height:3*(h+44)+112,scale:2});
    c.fillStyle='white';c.fillRect(0,0,out.width,out.height);
    c.fillStyle='#193447';c.font='bold 21px Microsoft YaHei';
    c.fillText(channels[s.key]+' · '+methods[method]+' 回算　'+$('depthRead').value+'　底深 '+settings.depth+' m　λ '+settings.strength,22,31);
    c.font='15px Microsoft YaHei';c.fillText([...$('scores').children].map(b=>b.textContent).join('　　 '),22,61);
    const {k}=selection(),[a,b,d,e]=solution.grid.cells[k].box;
    c.fillStyle='#436272';
    c.fillText('坐标单位 m　东西剖面 N = '+fmt((d+e)/2)+'　南北剖面 E = '+fmt((a+b)/2)+'　残差 = 回算 − 观测　百分比 = RMSE / 观测峰峰值'+
      (solution.reference&&$('outline').checked?'　虚线为正演边界（单元中心采样）':''),22,89);
    plots.forEach(({canvas,title},i)=>{
      const x=i%3*w,y=Math.floor(i/3)*(h+44)+112;
      c.fillStyle='#edf4f6';c.fillRect(x+12,y,w-24,30);
      c.fillStyle='#193447';c.font='bold 15px Microsoft YaHei';c.fillText(title,x+24,y+21);
      c.drawImage(canvas,x,y+34,w,h);
    });
    out.toBlob(blob=>save(blob,'三维反演对比.png'));
  };
  $('csv').onclick=()=>csv(false);$('voxel').onclick=()=>csv(true);
  $('lock').onclick=()=>lock(!locked);
  $('outline').onchange=$('unify').onchange=refresh;$('layer').oninput=refresh;
  $('key').onchange=channel;
  for(const id of ['depth','strength','inclination','declination'])$(id).oninput=dirty;
  $('run').onclick=run;
  $('stop').onclick=()=>{stop();state('已停止，可修改参数重新计算。');};
  new ResizeObserver(refresh).observe(root);
  async function open(transfer){
    if(transfer){install(transfer);return;}
    if(input){refresh();return;}
    const token=++revision;
    state('正在生成三维示例测网…');
    const F=window.ForwardPhysics;
    const result=await F.compute(F.example(3));
    if(token===revision)install({points:result.map,nx:result.settings.nx,key:'g',field:F.defaultField,model:result.settings,source:'示例 · 三维多体正演'});
  }
  return {open};
})();
