/* Offline workspace for 2D profiles and horizontal 3D survey grids. */
'use strict';
(()=>{
  const P=window.ContinuationPhysics,F=window.FieldProcessing;
  const root=document.createElement('section');
  root.id='continuationLab';
  root.innerHTML=`
    <div class="ct-head">
      <h1>数据处理</h1>
      <select id="ctSource" aria-label="数据来源">
        <option value="demo">示例 · 多源异常网格</option>
        <option value="profile">示例 · 双体剖面</option>
        <option value="forward">当前正演结果</option>
        <option value="file" hidden></option>
      </select>
      <button id="ctImport" aria-haspopup="dialog">导入数据</button>
      <dialog id="ctImportBox">
        <h2>导入重磁数据</h2>
        <p>坐标单位为米，z 向下为正。支持无表头三列数据，也可读取正演导出的 CSV。请按文件选择通道。</p>
        <select id="ctShape" aria-label="文件类型"><option value="line">剖面 · x，z，异常值</option><option value="map">网格 · x，y，异常值</option><option value="scatter">水平散点 · x，y，异常值（插值）</option></select>
        <p>带表头文件可用 x_m、y_m、z_m 和 value，磁测还可附加 base_nT 基站列。网格须水平等距且完整。散点按距离平方反比插值至外接矩形，凸包外为外推。</p>
        <select id="ctImportKey" aria-label="文件通道">
          <option value="g">重力 g_z · mGal</option>
          <option value="dt">总场磁异常 ΔT · nT</option>
          <option value="rtp">化极 RTP · nT</option>
        </select>
        <div class="ct-row"><button id="ctCancel">取消</button><button id="ctChoose">选择 DAT / CSV / TXT</button></div>
      </dialog>
      <input type="file" id="ctFile" hidden accept=".dat,.csv,.txt">
        <div class="ct-seg" id="ctChannels">
          <button data-key="g">重力 g<sub>z</sub></button>
          <button data-key="dt">磁法 ΔT</button>
          <button data-key="rtp">化极 RTP</button>
        </div>
      <div class="ct-spacer"></div>
      <button id="ctFigure" aria-haspopup="dialog" hidden>延拓成图</button><button id="ctPNG">导出 PNG</button><button id="ctCSV">导出 CSV</button>
    </div>
    <div id="ctError" role="alert" hidden></div>
    <div class="ct-flow panel">
      <strong>处理流程</strong><div id="ctSteps"></div>
      <button id="ctUndo" title="撤销上一步">↶ 撤销</button><button id="ctRedo" title="重做">↷ 重做</button>
    </div>
    <div class="ct-work">
      <aside class="panel" id="ctControls">
        <div class="ct-row"><h2 id="ctTool">上下延拓</h2><button class="ct-jump" id="ctShowPlot">查看结果 ↓</button><button id="ctReset">重置参数</button></div>
        <p id="ctData"></p>
        <div id="ctOptions"></div>
        <div id="ctContinue">
        <div class="ct-seg" id="ctDirections">
          <button data-dir="1">↑ 向上延拓</button><button data-dir="-1">↓ 向下延拓</button>
        </div>
        <div class="ct-row"><label for="ctDistance" id="ctLabel">上延高度</label>
          <span><input id="ctDistance" type="number" step="any" min="0"> m</span></div>
        <input id="ctRange" type="range" min="0" step="any" aria-labelledby="ctLabel">
        <div id="ctPresets"></div>
        <div id="ctStability">
          <div class="ct-row"><label for="ctLevel" id="ctLevelLabel"></label>
          <select id="ctLevel"><option value="0">强</option><option value="1" selected>中</option><option value="2">弱</option></select></div>
        </div>
        </div>
        <div id="ctSpectrum" hidden>
          <div class="ct-row"><b>功率谱 · dB</b><span>滤波响应</span></div>
          <canvas id="ctPower" aria-label="径向平均功率谱，单击调整截止波长"></canvas>
          <small id="ctProbe">点击频谱设置截止波长</small>
        </div>
        <div id="ctNote"></div>
        <div id="ctMethod"></div>
        <div id="ctDatBox" hidden>
          <button id="ctDAT">导出 DAT</button>
          <small id="ctDatNote"></small>
        </div>
        <button id="ctApply">应用这一步</button>
        <div class="ct-transfer"><button id="ctInvert"></button><small id="ctTransferNote"></small><button id="ctPair" hidden>重磁联合反演 →</button><small id="ctPairNote"></small></div>
        <button id="ctLevelLine" hidden>调平到最高测点并等距采样</button>
        <div class="ct-stats" id="ctStats"></div>
      </aside>
      <article class="panel" id="ctCharts">
        <div class="ct-row ct-heading"><div><span id="ctStatus"></span><h2 id="ctTitle"></h2></div>
          <label id="ctContourBox"><input id="ctContours" type="checkbox" checked> 等值线</label><div class="ct-seg"><button data-mode="compare">对比</button><button data-mode="diff">差值</button><button data-mode="swipe">卷帘</button></div>
        </div>
        <label id="ctSwipeBox" hidden>输入 <input type="range" min="0" max="100" value="50" id="ctSwipe" aria-label="卷帘位置"> 结果</label>
        <div id="ctRead"></div>
        <canvas id="ctPlot" tabindex="0" aria-label="异常对比图，可用方向键逐点查看，单击锁定，Esc 解锁"></canvas>
        <div class="ct-bottom"><span id="ctHelp"></span><button class="ct-jump" id="ctShowControls">调参数 ↑</button><button id="ctPin" aria-pressed="false">锁定测点</button></div>
      </article>
    </div>
    <details class="panel" id="ctTheory"><summary>计算原理与适用范围</summary>
      <p>点“应用这一步”保存结果并用作下一步输入。切换工具不会自动叠加预览。可在流程中回到任一步，继续应用将替换该步之后的分支。各数据源和通道分别保留本次打开期间的步骤。数值差为结果减当前输入，导数等不同单位的结果单独标度。</p>
      <p>预处理按测点窗口取中值或均值，趋势拟合使用实际水平坐标。简单布格改正采用 (0.3086 − 0.04193ρ)H，H 为相对基准的高程，ρ 为 g/cm³。日变改正扣除同步基站值与基准读数之差。请确认输入尚未作过相应改正。</p>
      <p>导数按向东 x、向北 y、向下 z 计算，垂向一阶与二阶分别乘以 k、k²。解析信号振幅为三方向梯度的模，倾斜角为垂向导数与水平总梯度的反正切。剖面假设沿东西方向且走向无限延伸。起伏或非等距剖面可用等效源重算到最高测点的水平面，最多取 1024 点。</p>
      <p>磁场转换使用感应磁化假设，倾角向下为正、偏角从北顺时针。化极目标为竖直磁化，化赤目标为保持偏角的水平磁化。按两个方向因子平方之比作阻尼转换，保留均值。正演的 RTP 通道来自竖直磁化模型重算，可用来对照频域转换。</p>
      <p>区域场可用上延、窗口均值或线性趋势估计，局部场为输入减区域场。频谱图按径向波数分箱，对镜像频谱的系数平方求平均，以非直流峰值为 0 dB。低通振幅为 1 / [1 + (λ截止 / λ)²ⁿ]，高通取互补，带通组合两个截止波长。边界处理和信噪比会影响短波结果。</p>
      <p>水平等距剖面按无限走向二维场处理。三维模型使用完整平面网格，图中的剖面取自当前选中的网格行。两侧作偶对称镜像，用离散余弦变换计算频谱。边界附近和大距离延拓受测区范围影响更大。</p>
      <p>设 h 为距离的绝对值，k 为水平角波数的模，a = exp(−kh)。上延乘以 a，下延使用 (1 + λ)a / (a² + λ)，其中 λ = 1 / (G + √(G² − 1))²，G 为最大频谱增益。零频分量保持不变。</p>
      <p>不等距、起伏地形或超过 1024 点的剖面采用二维等效源法。在观测点下方布设最多 256 个线源，用 t / (Δx² + t²) 核拟合去均值异常，t 为源与测点的垂直距离。加入阻尼求解后，沿每个测点竖直平移并恢复均值。拟合误差为原测点的均方根误差。零距离直接返回原始值，非零距离包含拟合误差。</p>
      <p>延拓区间应无场源。下延会放大噪声，阻尼或增益限制无法保证结果真实。起伏测线下延时，等效源深度至少为下延距离的 1.5 倍，必要时用输入数据重新拟合。实际场源埋深仍需独立判断。正演输入使用含所设噪声的合成值。若正演含地形引力，先逐站扣除已知地形项，再进入处理流程。仅将已应用的当前通道送入反演。滤波或场源分离后的物性代表所选频带或分量。</p>
    </details>`;
  document.querySelector('main').append(root);
  const el=id=>root.querySelector('#ct'+id);
  const labels={g:'重力异常 g_z',dt:'总场磁异常 ΔT',rtp:'化极磁异常 RTP'};
  const fmt=v=>v===0?'0':Math.abs(v)<.001||Math.abs(v)>=1e5?v.toExponential(2):String(+v.toPrecision(4));
  const dist=v=>String(+v.toFixed(3));
  const clamp=(v,max)=>Math.max(0,Math.min(max,v));
  const select=(attr,value)=>root.querySelectorAll('[data-'+attr+']').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[attr]===String(value))));
  const plot=el('Plot');
  const groups=['prepare','continue','derive','magnet','separate','filter'];
  const titles=['数据预处理','上下延拓','导数计算','磁场转换','场源分离','频谱滤波'];
  const methods={
    prepare:{median:'中值去噪',average:'滑动平均',mean:'去均值',line:'去线性趋势',offset:'扣除基准值',drift:'线性漂移校正',gravity:'自由空气与简单布格改正',base:'基站日变改正'},
    derive:{dz:'垂向一阶导数',dzz:'垂向二阶导数',dx:'东西向导数',dy:'南北向导数',horizontal:'水平总梯度',analytic:'解析信号振幅',tilt:'倾斜角'},
    magnet:{pole:'化极 RTP',equator:'化赤 RTE'},
    separate:{height:'上延分离',trend:'线性趋势分离',average:'窗口平均分离'},
    filter:{low:'低通 · 保留长波',high:'高通 · 保留短波',band:'带通 · 提取波段'}
  };
  let source,data,file,model,channel='g',unit,dir=1,distance,mode='compare',level=1;
  let output,diff,col,row,locked=false,frame=0,hit=[],lastForward;
  let tool=1,params,history,preview,saved=false,problem='',op,outputUnit,compatible,swipe=.5;
  const histories=new WeakMap(),examples=new Map();
  const gain=()=>[2,4,10][level],damping=()=>[.1,.01,.001][level];
  const group=()=>groups[tool];
  const action=()=>preview.title;
  const current=()=>history.entries[history.index];
  const isContinue=()=>op.group==='continue';
  const shift=()=>isContinue()?op.h:0;
  const unitOf=key=>key==='g'?'mGal':'nT';
  const titleOf=key=>labels[key]||key;
  function example(grid){
    const nx=grid?81:201,ny=grid?61:1,points=[];
    const bodies=grid?[[570,920,220,-1.45],[1170,680,130,1.8],[1540,1080,250,1.1],[860,420,95,-.65]]:
      [[650,0,180,-1.5],[1210,0,90,2]];
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const x=i*(grid?25:10),y=j*25;
      let g=0,dt=0,rtp=0;
      for(const [cx,cy,d,a] of bodies){
        const u=(x-cx)/d,v=(y-cy)/d,r=1+u*u+v*v;
        g+=a/r**(grid?1.5:1);
        const power=grid?2.5:2;
        rtp+=70*Math.abs(a)*((grid?3:2)-r)/r**power;
        dt+=70*Math.abs(a)*((grid?3:2)*(.8-.6*u)**2-r)/r**power;
      }
      points.push({x,y,z:0,g,dt,rtp});
    }
    return {points,nx};
  }
  function forward(){
    const result=window.ForwardLab?.getResult();
    return result&&!document.getElementById('fwCSV').disabled?result:null;
  }

  function load(name,key=channel){
    const result=forward();
    let next,identity,field;
    if(name==='forward'){
      if(!result)throw Error('请先在重磁正演中完成计算。');
      next=result.map.length?{points:result.map,nx:result.settings.nx}:{points:result.profile,nx:result.profile.length};
      if(key==='g'&&result.settings.reliefDatum!==undefined){
        next.points=next.points.map(p=>({...p,g:p.g-p.terrainGz}));
        next.reliefRemoved=true;
      }
      identity=result;
      field=result.settings.field||{inclination:60,declination:0};
    }else if(name==='file'){
      next=identity=file;
      key=file.key;field=file.field;
    }else{
      if(!examples.has(name))examples.set(name,example(name==='demo'));
      next=identity=examples.get(name);
      field={inclination:Math.asin(.8)*180/Math.PI,declination:90};
    }
    const byKey=histories.get(identity)||{};
    const chain=byKey[key]||{index:0,entries:[{...next,unit:unitOf(key),title:next.reliefRemoved?'已扣地形引力':next.interpolated?'散点插值':'原始数据',tag:key}]};
    const input=chain.entries[chain.index];
    const prepared=P.prepare(input.points,input.nx,key,.01);
    byKey[key]=chain;histories.set(identity,byKey);
    history=chain;history.field=field;source=name;channel=key;
    if(location.hash.startsWith('#continuation=')){
      window.history.replaceState(window.history.state,'',name==='forward'?'#continuation='+key:'#continuation');
    }
    lastForward=name==='forward'?result:null;
    el('Source').value=name;
    el('Error').hidden=true;
    activate(input,prepared);
  }
  function activate(input,prepared){
    data=input;
    model=prepared||P.prepare(data.points,data.nx,channel,.01);
    unit=data.unit;
    col=Math.floor(model.nx/2);row=Math.floor(model.ny/2);
    pin(false);saved=false;flow();
    reset();
  }
  function reset(){
    const {nx,dx,ny,dy}=model,span=dx*(nx-1);
    const min=Math.max(.001,2*Math.max(dx,ny>1?dy:0)),max=Math.max(min*2,span,dy*(ny-1));
    const wave=+dist(Math.max(min,max*.18));
    params={kind:Object.keys(methods[group()]||{})[0],radius:2,offset:0,datum:0,density:2.67,
      reference:data.points[0].base??0,component:'local',height:+dist(span*.08),order:2,
      short:wave,long:+dist(Math.max(min*1.6,max*.48)),min,max,
      inclination:+(history.field?.inclination??60).toFixed(3),declination:history.field?.declination??0,stability:.1};
    dir=1;mode='compare';level=1;distance=+dist(span*.06);
    if(!model.regular&&modelDamping!==.01)model=P.prepare(data.points,data.nx,channel,.01);
    modelDamping=.01;
    renderOptions();sync();
  }
  let modelDamping=.01;
  function switchTool(index){
    tool=index;
    el('Error').hidden=true;
    if(group()==='magnet'&&source!=='file'&&channel!=='dt')load(source,'dt');
    else reset();
    document.querySelectorAll('[data-process]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.process===index)));
  }
  function renderOptions(){
    const g=group(),p=params;
    el('Tool').textContent=titles[tool];
    el('Options').hidden=g==='continue';
    el('Continue').hidden=g!=='continue';
    el('Spectrum').hidden=g!=='filter'||!model.regular;
    if(g==='continue')return;
    const available={...methods[g]};
    if(channel!=='g'||data.tag!=='g')delete available.gravity;
    if(data.tag!=='dt')delete available.base;
    if(model.ny>1)delete available.drift;
    if(model.ny===1)delete available.dy;
    let html='';
    function options(key,label,list){
      html+='<label>'+label+'<select data-param="'+key+'">'+Object.entries(list).map(([v,t])=>'<option value="'+v+'" '+(String(p[key])===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label>';
    }
    function number(key,label,min,max,step=1,range=true){
      const attrs=' min="'+min+'" max="'+max+'" step="'+step+'" value="'+p[key]+'" aria-label="'+label+'"';
      html+='<div><label class="ct-row">'+label+'<input type="number" data-param="'+key+'"'+attrs+'></label>'+
        (range?'<input type="range" data-slider="'+key+'"'+attrs+'>':'')+'</div>';
    }
    options('kind','处理方法',available);
    if(['median','average'].includes(p.kind))number('radius','窗口半径 / 点',1,8);
    if(['offset','drift'].includes(p.kind))number('offset',(p.kind==='drift'?'终点漂移':'基准值')+' / '+unit,-1e8,1e8,'any',false);
    if(p.kind==='gravity'){
      number('density','密度 / g·cm⁻³',0,5,.01);
      number('datum','基准高程 / m',-1e5,1e5,'any',false);
    }
    if(p.kind==='base')number('reference','基准读数 / nT',-1e8,1e8,'any',false);
    if(g==='magnet'){
      number('inclination','磁倾角 I / °',-90,90,.001);
      number('declination','磁偏角 D / °',-180,180,.001);
      number('stability','阻尼系数',.01,.5,.01);
    }
    if(g==='separate'){
      options('component','输出分量',{local:'局部场',regional:'区域场'});
      if(p.kind==='height')number('height','上延高度 / m',0,p.max,.001);
    }
    if(g==='filter'){
      number('short',p.kind==='band'?'短波端 / m':'截止波长 / m',p.min,p.max,.001);
      if(p.kind==='band')number('long','长波端 / m',p.min,p.max,.001);
      number('order','滤波阶数',1,8);
    }
    el('Options').innerHTML=html;
  }
  function changeParam(key,v){
    params[key]=v;
    if(key==='kind')renderOptions();
    for(const node of el('Options').querySelectorAll('[data-param],[data-slider]')){
      if((node.dataset.slider||node.dataset.param)===key&&node!==document.activeElement)node.value=v;
    }
    queue();
  }
  el('Options').oninput=e=>{
    const node=e.target,key=node.dataset.slider||node.dataset.param;
    if(node.tagName==='SELECT')changeParam(key,node.value);
    else if(node.value!==''&&node.validity.valid)changeParam(key,node.valueAsNumber);
  };
  el('Options').onfocusout=e=>{
    const node=e.target;
    if(node.type==='number')node.value=params[node.dataset.param];
  };
  function sync(){

    const {regular,dx,dy,nx,ny}=model;
    const span=dx*(nx-1);
    const max=dir===1?span*.5:model.maxDown;
    const limit=Math.floor(max*1000)/1000;
    distance=clamp(distance,limit);
    select('key',channel);select('dir',dir);select('mode',mode);
    root.querySelectorAll('[data-key]').forEach(b=>b.disabled=source==='file'&&b.dataset.key!==channel);
    el('Label').textContent=dir===1?'上延高度':'下延深度';
    el('Distance').max=el('Range').max=limit;
    el('Distance').value=el('Range').value=distance;
    el('Range').step=.001;
    const presets=[0,.1,.25,.5,1].map(f=>Math.min(limit,+dist(+(limit*f).toPrecision(2))));
    if(limit>=50&&!presets.includes(50)){
      const nearest=[1,2,3].sort((a,b)=>Math.abs(presets[a]-50)-Math.abs(presets[b]-50))[0];
      presets[nearest]=50;
    }
    el('Presets').replaceChildren(...presets.map(value=>{
      const b=document.createElement('button');
      b.textContent=value+' m';
      b.onclick=()=>setDistance(value);
      return b;
    }));
    el('Stability').hidden=regular&&dir===1;
    el('LevelLabel').textContent=regular?'稳定性约束':'等效源阻尼';
    el('Level').value=level;
    el('Data').textContent=ny>1?nx+' × '+ny+' 网格 · 间距 '+dist(dx)+' × '+dist(dy)+' m':
      nx+' 个测点 · 水平跨度 '+dist(span)+' m';
    if(history.entries[0].interpolated)el('Data').textContent+=' · '+history.entries[0].interpolated+' 点插值，测区外缘谨慎解读';
    queue();
  }
  function setDistance(value){
    distance=+dist(clamp(value,+el('Distance').max));
    el('Distance').value=el('Range').value=distance;
    queue();
  }
  function queue(){
    saved=false;
    if(!frame)frame=requestAnimationFrame(update);
  }
  function describe(){
    const g=group(),p=params;
    op={group:g,kind:p.kind};
    const keys={median:['radius'],average:['radius'],offset:['offset'],drift:['offset'],gravity:['density','datum'],base:['reference']};
    for(const key of keys[p.kind]||[])op[key]=p[key];
    if(g==='separate'){
      op.component=p.component;
      if(p.kind==='height')op.height=p.height;
    }
    if(g==='filter')Object.assign(op,{short:p.short,long:p.long,order:p.order});
    if(g==='magnet')Object.assign(op,{inclination:p.inclination,declination:p.declination,stability:p.stability});
    const {regular}=model;
    outputUnit=unit;
    let title=methods[g]?.[p.kind],note='',method='',warn=false;
    problem='';
    if(g==='continue'){
      op={group:g,h:dir*distance,gain:gain(),damping:damping()};
      const {depth,rmse}=regular?{}:model.fitFor(op.h);
      if(!regular)op.sourceDepth=depth;
      title=(dir===1?'上延 ':'下延 ')+dist(distance)+' m';
      method=regular?'频域延拓 · 镜像边界'+(dir<0?' · 增益上限 '+gain()+'×':''):
        '二维等效源 · 阻尼 '+damping()+' · 布源深度 '+dist(depth)+' m · 拟合误差 '+fmt(rmse)+' '+unit;
      warn=dir<0;
      note=warn?'下延可能放大噪声。请从小距离开始，避免穿过场源。':'高度越大，短波异常衰减越快。锁定峰值处的测点，再拖动滑块观察变化。';
    }else if(g==='prepare'){
      note={median:'取邻域中值，压制孤立尖峰。窗口过大会削弱窄小异常。',average:'在相邻测点间做等权平均，边界处使用可用测点。',mean:'减去全区算术平均值，将异常的平均值移到零。',line:'最小二乘拟合直线或平面，保留偏离趋势的部分。',offset:'每个测点扣除相同的参考读数。',drift:'按 x 从起点到终点线性扣除漂移量，适合匀速单测线。',gravity:'用 −z 作为高程。密度设为零时仅作自由空气改正，已改正的异常请勿重复处理。',base:'从测值中扣除同时刻基站相对基准的变化量。'}[p.kind];
      if(p.kind==='base'&&!data.points.every(q=>Number.isFinite(q.base)))problem='请选择含同步 base_nT 列的总场磁测 CSV。';
      if(p.kind==='gravity'&&(source==='forward'||history.entries[0].synthetic||history.entries[0].reliefRemoved||history.entries.slice(0,history.index+1).some(s=>s.op?.kind==='gravity')))
        problem='当前已是合成异常或已做重力改正，请勿重复改正。';
      if(p.kind==='gravity')method='改正量 = (0.3086 − 0.04193ρ) × 相对高程';
    }else if(g==='derive'){
      outputUnit=p.kind==='tilt'?'°':unit+(p.kind==='dzz'?'/m²':'/m');
      note=p.kind==='tilt'?'倾斜角接近零的区域可辅助追踪边缘。':'导数增强短波细节，也会放大高频噪声。可先低通滤波再计算。';
      method='x 向东 · z 向下'+(model.ny>1?' · y 向北':' · 假设沿走向不变');
    }else if(g==='magnet'){
      title=p.kind==='pole'?'化极 RTP':'化赤 RTE';
      note='假设感应磁化。磁偏角从正北顺时针量取，磁倾角向下为正。';
      warn=Math.abs(p.inclination)<20;
      if(warn)note='低磁倾角下转换可能不稳定，建议提高阻尼并检查条带噪声。';
      method='I = '+p.inclination+'° · D = '+p.declination+'° · 阻尼 '+p.stability;
      if(data.tag!=='dt')problem='磁场转换需要原始 ΔT 通道。请切换通道或回到转换前的步骤。';
    }else if(g==='separate'){
      title=p.component==='local'?'局部场':'区域场';
      method=methods[g][p.kind]+(p.kind==='height'?' · '+p.height+' m':'');
      note='输入 = 区域场 + 局部场。切换输出分量，可检查同一分离尺度下的长波和短波异常。';
    }else{
      title=title.split(' · ')[0]+'滤波';
      method=(p.kind==='band'?p.short+'–'+p.long:p.short)+' m · '+p.order+' 阶';
      note='点击频谱可调整截止波长。蓝色代表输入功率，橙线表示各波段的保留比例。';
      if(p.kind==='band'&&p.long<=p.short)problem='长波端必须大于短波端。';
    }
    if(['median','average'].includes(p.kind))method+=(method?' · ':'')+(2*p.radius+1)+' 点窗口';
    const needsPlane=!regular&&['magnet','derive','filter'].includes(g);
    if(needsPlane&&!problem)problem='该运算需要水平等距采样。可先按最高测点调平，原测线保留在流程中。';
    el('LevelLine').hidden=regular||!(needsPlane||g==='prepare');
    if(data.tag==='derivative'&&(g==='derive'||g==='magnet'||g==='continue'||g==='separate'&&p.kind==='height'))problem='请先在流程中选回重磁异常数据。';
    el('Note').classList.toggle('ct-warn',warn||!!problem);
    el('Note').textContent=problem||note;
    el('Method').textContent=method;
    return {title,method,op,unit:outputUnit};
  }
  function flow(){
    const {entries,index}=history;
    el('Steps').replaceChildren(...entries.map((s,i)=>{
      const b=document.createElement('button');
      b.textContent=(i?'› '+i+'  ':'')+s.title;
      b.title=s.method||s.title;
      b.setAttribute('aria-current',String(i===index));
      b.classList.toggle('ct-future',i>index);
      b.onclick=()=>go(i);
      return b;
    }));
    const active=el('Steps').querySelector('[aria-current=true]');
    el('Steps').scrollLeft=active.offsetLeft;
    el('Undo').disabled=index===0;
    el('Redo').disabled=index===entries.length-1;
  }
  function go(index){
    history.index=index;
    activate(current());
    saved=true;
    update();
  }
  function commit(entry){
    const prepared=P.prepare(entry.points,entry.nx,channel);
    history.entries.splice(++history.index,Infinity,entry);
    activate(entry,prepared);
    saved=true;
    update();
  }
  el('Undo').onclick=()=>go(history.index-1);
  el('Redo').onclick=()=>go(history.index+1);
  el('Apply').onclick=()=>{
    update();
    if(problem||saved)return;
    const points=data.points.map((p,i)=>({...p,z:p.z-shift(),[channel]:output[i]}));
    const tag=op.group==='magnet'?op.kind:op.group==='derive'?'derivative':data.tag;
    commit({...preview,points,nx:model.nx,tag});
  };
  el('LevelLine').onclick=()=>{
    const points=model.level();
    commit({title:'测线调平',tag:data.tag,unit,points,nx:points.length,
      method:'等效源 · z = '+dist(points[0].z)+' m · 拟合误差 '+fmt(model.rmse)+' '+unit,op:{group:'level',damping:modelDamping}});
    saved=false;update();
  };
  function update(){
    cancelAnimationFrame(frame);frame=0;
    if(document.body.dataset.atlas!=='continuation')return;
    preview=describe();
    if(saved){
      problem='';
      el('Note').textContent=history.index?'当前结果已保存为下一步输入。选择上方工具或调整参数开始新的预览。':'已回到原始数据。选择处理工具开始预览。';
      el('Note').classList.remove('ct-warn');
      el('Method').textContent=data.method||'';
    }
    if(saved||problem){
      op={group:'input'};
      outputUnit=unit;
      preview={title:data.title,method:data.method||'',unit,op};
      output=model.values;
    }else{
      output=F.run(model,data.points,op);
      if(!output.every(Number.isFinite)){
        problem='计算超出数值范围，请调整参数或检查输入。';
        el('Note').textContent=problem;
        output=model.values;outputUnit=unit;
      }
    }
    compatible=unit===outputUnit;
    diff=compatible?output.map((v,i)=>v-model.values[i]):null;
    const single=!!problem||saved;
    if(!compatible||single||model.ny===1&&mode==='swipe')mode='compare';
    select('mode',mode);
    root.querySelector('[data-mode=diff]').disabled=!compatible||single;
    root.querySelector('[data-mode=swipe]').disabled=!compatible||model.ny===1||single;
    el('SwipeBox').hidden=mode!=='swipe';
    el('ContourBox').hidden=model.ny===1;
    el('Apply').disabled=single;
    el('Apply').textContent=saved?'选择工具或调参继续':'应用这一步  →';
    el('CSV').disabled=el('PNG').disabled=!!problem;
    syncDat();
    transferStatus();
    el('Title').textContent=titleOf(channel)+' · '+action();
    el('Status').textContent=problem?'仅输入':saved?(history.index?'已应用':'原始'):'预览';
    el('Status').classList.toggle('ct-saved',saved);
    el('Stats').textContent='结果范围  '+fmt(Math.min(...output))+' 至 '+fmt(Math.max(...output))+' '+outputUnit;
    if(!el('Spectrum').hidden)drawPower();
    redraw();
  }
  function paired(){
    if(model.ny>1||source==='file'||!['g','dt'].includes(data.tag))return null;
    const chains=histories.get(source==='forward'?lastForward:examples.get(source));
    if(!chains?.g?.index||!chains.dt?.index)return null;
    const g=chains.g.entries[chains.g.index],dt=chains.dt.entries[chains.dt.index];
    if(g.tag!=='g'||dt.tag!=='dt'||g.points.length!==dt.points.length||
      g.points.some((p,i)=>['x','y','z'].some(k=>Math.abs(p[k]-dt.points[i][k])>1e-6)))return null;
    return chains;
  }
  function transferStatus(){
    const isMap=model.ny>1;
    const invalid= !['g','dt','rtp','pole'].includes(data.tag)||unit!==unitOf(channel)
      ?'仅支持 g_z、ΔT 或化极异常。请在流程中回到兼容步骤。'
      : isMap ? Math.min(model.nx,model.ny)<3?'测网每轴至少 3 点。':''
      : model.nx<9||model.nx>2001?'剖面需要 9～2001 个测点。':'';
    const pair=paired();
    el('Pair').hidden=!!invalid||!pair;
    el('PairNote').textContent=invalid||isMap||source==='file'||!['g','dt'].includes(data.tag)?'':
      pair?'使用两通道各自已应用的结果，测点与高程一致。':'重力和 ΔT 各应用一步且测点与高程一致后，可联合反演。';
    el('Invert').disabled=!!invalid;
    el('Invert').textContent='转入'+(isMap?'三维':'剖面')+'反演 →';
    el('TransferNote').textContent=invalid||('发送当前通道「'+data.title+'」'+(saved?'。':'。预览未应用，需先点击上方按钮才会带入。'));
  }

  el('Invert').onclick=el('Pair').onclick=e=>{
    const base=history.entries[0];
    if(source==='forward'&&forward()!==lastForward){
      error(Error('正演模型已更新，请重新载入当前正演结果。'));return;
    }
    const key=data.tag==='pole'?'rtp':data.tag;
    const points=data.points.map(p=>({x:p.x,y:p.y??0,z:p.z,[key]:p[channel]}));
    const pair=e.currentTarget===el('Pair')?paired():null;
    if(pair)for(const k of ['g','dt']){
      const h=pair[k], entry=h.entries[h.index];
      if(!entry.points.some(p=>p[k]!==entry.points[0][k])){error(Error('重磁联合需要两个通道均有空间变化。'));return;}
      points.forEach((p,i)=>p[k]=entry.points[i][k]);
    }
    const trace=h=>h.entries.slice(0,h.index+1).map(s=>s.title+(s.method?'（'+s.method+'）':'')).join(' → ');
    const steps=pair?'重力 '+trace(pair.g)+' · ΔT '+trace(pair.dt):trace(history);
    LabShell.sendInversion({processed:true,volume:model.ny>1,nx:model.nx,key,points,joint:!!pair,
      canFitFaults:!!pair&&[pair.g,pair.dt].every(h=>h.entries.slice(1,h.index+1).every(e=>e.op?.group==='prepare'&&['mean','offset'].includes(e.op.kind))),
      model:source==='forward'?lastForward.settings:undefined,
      field:history.field,surface:base.surface,reliefRemoved:pair?pair.g.entries[0].reliefRemoved:base.reliefRemoved,
      source:el('Source').selectedOptions[0].textContent+' · '+steps,
      approximate:!!base.interpolated||history.index>0});
  };
  function drawPower(){
    const bins=F.power(model),peak=Math.max(...bins.map(b=>b.power))||1;
    const {ctx:c,w,h}=LabCanvas(el('Power'));
    if(!w)return;
    const scale=2*Math.PI/bins.at(-1).k;
    const n=bins.length;
    c.font='10px Segoe UI';c.fillStyle=muted;
    const width=w-29,base=h-20;
    for(const db of [0,30,60,90]){
      const y=8+(base-8)*db/90;
      c.fillStyle=muted;c.fillText(-db,0,y+3);
      c.fillStyle='#dfe8ef';c.fillRect(25,y,width,1);
    }
    c.fillStyle='#6297cd';
    bins.forEach((b,i)=>{
      const height=(base-8)*clamp(1+Math.log10(b.power/peak)/9,1);
      c.fillRect(25+i*width/n,base-height,Math.max(1,width/n-1),height);
    });
    c.beginPath();c.strokeStyle=amber;c.lineWidth=2;
    for(let i=0;i<=width;i++)c.lineTo(25+i,base-(base-8)*F.response(i/width*bins.at(-1).k,params));
    c.stroke();c.fillStyle=muted;
    c.fillText('长波',25,h-3);c.textAlign='right';c.fillText('短波  '+dist(scale)+' m',w-3,h-3);
    const probe=e=>{
      const t=clamp((e.offsetX-25)/width,1);
      return +dist(Math.max(params.min,Math.min(params.max,scale/t)));
    };
    el('Power').onpointermove=e=>el('Probe').textContent='截止波长  '+probe(e)+' m · 点击设置';
    el('Power').onclick=e=>{
      const v=probe(e);
      changeParam(params.kind==='band'&&v>(params.short+params.long)/2?'long':'short',v);
    };
  }
  function pin(value){
    locked=value;
    el('Pin').textContent=value?'解除锁定':'锁定测点';
    el('Pin').setAttribute('aria-pressed',String(value));
  }

  const ink='#1c344c',muted='#536980',teal='#007c7e',amber='#bb5724';
  const stops=[[38,62,132],[35,122,177],[110,197,208],[246,248,241],[254,205,127],[231,108,66],[156,34,63]];
  function color(t){
    const u=clamp(3+t*3,6),i=Math.min(5,Math.floor(u));
    return 'rgb('+stops[i].map((v,j)=>Math.round(v+(stops[i+1][j]-v)*(u-i))).join(',')+')';
  }
  // Paint complete cells once per result and interpolate colour between cell centres.
  const rasters=new WeakMap();
  function raster(arr,limit,nx,ny){
    const cached=rasters.get(arr);
    if(cached?.limit===limit)return cached.tile;
    const tile=document.createElement('canvas');
    tile.width=nx;tile.height=ny;
    const ctx=tile.getContext('2d');
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      ctx.fillStyle=color(arr[j*nx+i]/limit);
      ctx.fillRect(i,ny-1-j,1,1);
    }
    rasters.set(arr,{limit,tile});
    return tile;
  }
  // Marching squares in sample coordinates. Resolve saddles at the cell centre.
  function isolines(arr,limit,nx,ny){
    const rasterInfo=rasters.get(arr);
    if(rasterInfo.paths)return rasterInfo.paths;
    const paths=[new Path2D(),new Path2D()];
    for(let n=-4;n<=4;n++){
      const cut=n*limit/5,path=paths[n===0?1:0];
      for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
        const a=i+nx*j,x=i+.5,y=ny-j-.5;
        const u=arr[a],v=arr[a+1],w=arr[a+nx+1],t=arr[a+nx];
        if(Math.max(u,v,w,t)<cut||Math.min(u,v,w,t)>=cut)continue;
        const hits=[];
        if((u<cut)!==(v<cut))hits.push([x+(cut-u)/(v-u),y]);
        if((v<cut)!==(w<cut))hits.push([x+1,y-(cut-v)/(w-v)]);
        if((w<cut)!==(t<cut))hits.push([x+(cut-t)/(w-t),y-1]);
        if((t<cut)!==(u<cut))hits.push([x,y-(cut-u)/(t-u)]);
        if(hits.length===4&&(u<cut)!==((u+v+w+t)/4<cut))hits.unshift(hits.pop());
        for(let l=0;l<hits.length;l+=2){
          path.moveTo(...hits[l]);path.lineTo(...hits[l+1]);
        }
      }
    }
    rasterInfo.paths=paths;
    return paths;
  }
  function draw(canvas,exporting=false){
    const {nx,ny,values,dx,dy}=model,grid=ny>1,delta=mode==='diff';
    const {points}=data,idx=row*nx+col,p=points[idx];
    const width=exporting?1160:canvas.clientWidth;
    if(!width)return;
    const narrow=width<570;
    const single=saved||!!problem,curtain=mode==='swipe',wide=single||curtain;
    const top=exporting?92:0;
    const mapH=grid?Math.min(wide?365:264,width*(wide?.63:.36))+62:0;
    const lineH=grid?(narrow?208:204):narrow?248:301;
    const total=top+mapH+lineH+(!compatible?(grid?166:210):!grid&&isContinue()?145:0);
    if(!exporting)canvas.style.height=total+'px';
    const {ctx:c}=LabCanvas(canvas,{width,height:total,scale:exporting?2:undefined});
    const areas=[];
    function text(t,x,y,size=12,fill=muted,align='left',bold=false){
      c.font=(bold?'600 ':'')+size+'px "Segoe UI","Microsoft YaHei",sans-serif';
      c.fillStyle=fill;c.textAlign=align;c.textBaseline='middle';c.fillText(t,x,y);
    }
    function line(x,y,x1,y1,stroke,lw=1,dash=[]){
      c.strokeStyle=stroke;c.lineWidth=lw;c.setLineDash(dash);c.beginPath();c.moveTo(x,y);c.lineTo(x1,y1);c.stroke();c.setLineDash([]);
    }
    c.fillStyle='white';c.fillRect(0,0,width,total);
    if(exporting){
      text(el('Title').textContent+'  /  '+outputUnit,12,17,18,ink,'left',true);
      text(el('Source').selectedOptions[0].textContent.slice(0,45)+'    '+el('Data').textContent+'    '+preview.method,12,47,13);
      text(('处理流程   '+history.entries.slice(0,history.index+1).map(s=>s.title).join(' → ')).slice(-115),12,70,12);
    }
    if(grid){
      const other=delta?diff:output;
      const peak=arr=>Math.max(...arr.map(Math.abs))||1;
      const limits=[peak(values),peak(other)];
      if(compatible&&!delta)limits.fill(Math.max(...limits));
      const gap=narrow?10:28,slot=wide?width:(width-gap)/2;
      const ratio=Math.min((slot-(narrow?2:68))/(nx*dx),(mapH-65)/(ny*dy));
      const mw=nx*dx*ratio,mh=ny*dy*ratio;
      const y=top+29+(mapH-65-mh)/2;
      const cxLabel=history.index?'本步输入':data.interpolated?'插值场':'原始场';
      const resultLabel=delta?'差值场':single?'当前场':'处理结果';
      for(const [side,arr] of [values,other].entries()){
        if(wide&&side)break;
        const center=slot/2+side*(slot+gap);
        const x=center-mw/2;
        const caption=curtain?cxLabel+'    │    处理结果':single?resultLabel:side?resultLabel:cxLabel;
        text(caption,center,top+12,13,ink,'center',true);
        function paint(field,limit){
          c.drawImage(raster(field,limit,nx,ny),x,y,mw,mh);
          if(!el('Contours').checked)return;
          const paths=isolines(field,limit,nx,ny);
          c.save();c.translate(x,y);c.scale(mw/nx,mh/ny);
          c.lineWidth=(narrow?.45:.8)/Math.max(mw/nx,mh/ny);
          c.strokeStyle='#23385255';c.stroke(paths[0]);
          c.strokeStyle='#20334b80';c.stroke(paths[1]);c.restore();
        }
        paint(arr,limits[side]);
        if(curtain){
          c.save();c.beginPath();c.rect(x+swipe*mw,y,(1-swipe)*mw,mh);c.clip();
          paint(other,limits[1]);c.restore();
          line(x+swipe*mw,y,x+swipe*mw,y+mh,'white',4);
          line(x+swipe*mw,y,x+swipe*mw,y+mh,teal,2);
          c.fillStyle=teal;c.beginPath();c.arc(x+swipe*mw,y+mh*.32,11,0,Math.PI*2);c.fill();
          text('↔',x+swipe*mw,y+mh*.32,15,'white','center',true);
        }
        c.strokeStyle='#34495c55';c.lineWidth=1;c.strokeRect(x,y,mw,mh);
        const cx=x+(col+.5)*mw/nx,cy=y+(ny-row-.5)*mh/ny;
        for(const [stroke,lw] of [['#ffffffcc',3],[ink,1]]){
          line(x,cy,x+mw,cy,stroke,lw);
          line(cx,y,cx,y+mh,stroke,lw,[4,3]);
          c.strokeStyle=stroke;c.lineWidth=lw;c.beginPath();c.arc(cx,cy,4,0,Math.PI*2);c.stroke();
        }
        if(!narrow){
          text('北 ↑',x-6,y+6,11,ink,'right');
          text(dist(points.at(-1).y),x-6,y+23,10,muted,'right');
          text(dist(points[0].y),x-6,y+mh-5,10,muted,'right');
        }
        areas.push({x,y,w:mw,h:mh,map:true});
      }
      const separate=delta||!compatible;
      for(let j=0;j<(separate?2:1);j++){
        const center=separate?slot/2+j*(slot+gap):width/2;
        const bar=Math.min((separate?slot:width)*(narrow?.36:.48),320);
        const left=center-bar/2,by=top+mapH-17;
        const gradient=c.createLinearGradient(left,0,left+bar,0);
        stops.forEach((v,i)=>gradient.addColorStop(i/6,'rgb('+v.join(',')+')'));
        c.fillStyle=gradient;c.fillRect(left,by-4,bar,8);
        const caption='±'+fmt(limits[j])+' '+(j?outputUnit:unit);
        if(narrow&&separate)text(caption,center,by+12,10,muted,'center');
        else{
          text('−'+fmt(limits[j]),left-6,by,11,muted,'right');
          text(fmt(limits[j])+' '+(j?outputUnit:unit),left+bar+6,by,11);
        }
      }
    }
    const offset=row*nx;
    const original=values.subarray(offset,offset+nx);
    const changed=(delta?diff:output).subarray(offset,offset+nx);
    const z=points.slice(offset,offset+nx).map(q=>q.z);
    const x0=points[offset].x,x1=points[offset+nx-1].x;
    const left=narrow?56:69,right=width-(narrow?20:35);
    const X=x=>left+(right-left)*(x-x0)/(x1-x0);
    function profile(top,height,series,title,axis,reverse){
      const all=series.flatMap(s=>Array.from(s.a));
      let low=Math.min(...all),high=Math.max(...all);
      if(!reverse){low=Math.min(low,0);high=Math.max(high,0);}
      const pad=(high-low||1)*.1;
      low-=pad;high+=pad;
      const y=top+36,h=height-67;
      const Y=v=>y+h*(reverse?v-low:high-v)/(high-low);
      text(title,1,top+14,narrow?11:13,ink,'left',true);
      let end=width-4;
      for(const s of [...series].reverse()){
        text(s.name,end,top+14,narrow?11:12,s.color,'right',true);
        end-=c.measureText(s.name).width+5;
        line(end-21,top+14,end,top+14,s.color,2.4,s.dash);
        end-=narrow?29:41;
      }
      const count=reverse?2:4,ticks=narrow?3:6;
      for(let j=0;j<=count;j++){
        const v=low+(high-low)*j/count;
        text(fmt(v),left-7,Y(v),11,muted,'right');
        line(left,Y(v),right,Y(v),'#e1e9ee');
      }
      for(let i=0;i<=ticks;i++){
        const v=x0+(x1-x0)*i/ticks,x=X(v);
        line(x,y,x,y+h,'#e1e9ee');
        text(fmt(v),x,y+h+16,11,muted,i===ticks?'right':'center');
      }
      if(low<0&&high>0)line(left,Y(0),right,Y(0),'#aabcc9');
      for(const s of series){
        c.beginPath();
        s.a.forEach((v,i)=>{
          const x=X(points[offset+i].x);
          if(i)c.lineTo(x,Y(v));else c.moveTo(x,Y(v));
        });
        c.strokeStyle=s.color;c.lineWidth=s.dash?1.8:2.5;
        c.lineJoin='round';c.setLineDash(s.dash||[]);c.stroke();c.setLineDash([]);
        if(!s.dash&&!reverse){
          c.lineTo(right,Y(0));c.lineTo(left,Y(0));c.closePath();
          c.fillStyle=s.color+'10';c.fill();
        }
      }
      const cx=X(p.x);
      line(cx,y,cx,y+h,'#425c72',1,[4,3]);
      for(const s of series){
        c.beginPath();c.arc(cx,Y(s.a[col]),4,0,Math.PI*2);
        c.fillStyle=s.color;c.fill();c.strokeStyle='white';c.lineWidth=1.5;c.stroke();
      }
      text(axis,1,y+h+16,11);
      areas.push({x:left,y,w:right-left,h});
    }
    const input={a:original,color:'#526786',dash:[6,4],name:'输入'};
    const result={a:changed,color:delta?amber:teal,name:delta?'结果 − 输入':'结果'};
    const caption=(grid?'y = '+dist(p.y)+' m':'剖面')+' / ';
    profile(top+mapH,lineH,single||delta?[result]:compatible?[input,result]:[input],caption+unit,'x / m',false);
    if(!compatible)profile(top+mapH+lineH,grid?166:210,[result],'输出 / '+outputUnit,'x / m',false);
    else if(!grid&&isContinue())profile(top+lineH,145,[
      {a:z,color:'#526786',name:'观测线',dash:[6,4]},
      {a:z.map(v=>v-shift()),color:teal,name:'延拓线'}
    ],'深度 z / m','x / m',true);
    if(!exporting)hit=areas;
  }
  function redraw(){
    const i=row*model.nx+col,p=data.points[i];
    const items=[[model.ny>1?'x, y / m':'x, z / m',dist(p.x)+', '+dist(model.ny>1?p.y:p.z)],['输入 / '+unit,fmt(model.values[i])],['结果 / '+outputUnit,fmt(output[i])],
      compatible?['差值 / '+unit,(diff[i]>0?'+':'')+fmt(diff[i])]:['测点序号',i+1]];
    el('Read').innerHTML=items.map(([label,v])=>'<div>'+label+'<strong>'+v+'</strong></div>').join('');
    el('Help').textContent=(mode==='swipe'?'拖动图中分界线':model.ny>1?'移动到场图切换剖面':'移动到曲线查看读数')+' · 单击锁定 · 方向键选点';
    draw(plot);
  }
  let drag=null;
  function setSwipe(v){
    swipe=clamp(v,1);el('Swipe').value=swipe*100;
    draw(plot);
  }
  el('Swipe').oninput=e=>setSwipe(+e.target.value/100);
  plot.onpointerdown=e=>{
    const a=hit[0];
    if(mode==='swipe'&&a&&Math.abs(e.offsetX-a.x-swipe*a.w)<22&&e.offsetY>=a.y&&e.offsetY<=a.y+a.h){
      drag=a;plot.setPointerCapture(e.pointerId);
    }
  };
  plot.onpointercancel=()=>drag=null;
  plot.onpointerup=()=>{if(drag)setTimeout(()=>drag=null,0);};
  function point(e){
    const rect=plot.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
    const a=hit.find(r=>x>=r.x-4&&x<=r.x+r.w+4&&y>=r.y-4&&y<=r.y+r.h+4);
    if(!a)return false;
    const {nx,ny}=model,t=clamp((x-a.x)/a.w,1);
    const old=row*nx+col;
    if(a.map){
      row=clamp(ny-1-Math.floor(ny*(y-a.y)/a.h),ny-1);
      col=clamp(Math.floor(t*nx),nx-1);
    }else{
      const pts=data.points,v=pts[0].x+t*(pts[nx-1].x-pts[0].x);
      col=0;
      for(let i=1;i<nx;i++)if(Math.abs(pts[i].x-v)<Math.abs(pts[col].x-v))col=i;
    }
    if(old!==row*nx+col&&!frame)redraw();
    return true;
  }
  plot.onpointermove=e=>{if(drag)setSwipe((e.offsetX-drag.x)/drag.w);else if(!locked&&e.pointerType!=='touch')point(e);};
  plot.onclick=e=>{if(drag)return;if(locked)pin(false);else if(point(e))pin(true);};
  plot.onkeydown=e=>{
    if(e.key==='Escape')pin(false);
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    col=clamp(col+(e.key==='ArrowRight')-(e.key==='ArrowLeft'),model.nx-1);
    row=clamp(row+(e.key==='ArrowUp')-(e.key==='ArrowDown'),model.ny-1);
    if(!frame)redraw();
  };

  function error(e){
    el('Error').hidden=false;
    el('Error').textContent=e.message+' 仍显示之前的数据。';
    el('Source').value=source;
  }
  el('Contours').onchange=()=>draw(plot);
  el('ShowPlot').onclick=()=>el('Charts').scrollIntoView({block:'start'});
  el('ShowControls').onclick=()=>el('Controls').scrollIntoView({block:'start'});
  el('Pin').onclick=()=>pin(!locked);
  el('Reset').onclick=reset;
  el('Source').onchange=e=>{
    try{load(e.target.value);}catch(err){error(err);}
  };
  el('Import').onclick=()=>{
    el('ImportKey').value=channel;
    el('ImportBox').showModal();
  };
  el('Cancel').onclick=()=>el('ImportBox').close();
  el('Choose').onclick=()=>{
    el('ImportBox').close();
    el('File').click();
  };
  el('File').onchange=async e=>{
    const f=e.target.files[0],key=el('ImportKey').value;
    if(!f)return;
    e.target.value='';
    try{
      if(f.size>2e6)throw Error('文件超过 2 MB。');
      const parsed=F.parse(await f.text(),key,el('Shape').value==='line'?false:el('Shape').value);
      P.prepare(parsed.points,parsed.nx,key);
      file=parsed;
      const option=el('Source').querySelector('[value=file]');
      option.hidden=false;option.textContent=f.name;
      load('file');
    }catch(err){error(err);}
  };
  root.querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>{
    if(channel===b.dataset.key)return;
    const previous={dir,distance,level,mode};
    load(source,b.dataset.key);
    if(group()==='continue'){
      ({dir,distance,level,mode}=previous);
      if(!model.regular&&level!==1){
        modelDamping=damping();
        model=P.prepare(data.points,data.nx,channel,modelDamping);
      }
      sync();
    }
  });
  root.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;update();});
  root.querySelectorAll('[data-dir]').forEach(b=>b.onclick=()=>{
    const next=+b.dataset.dir;
    if(dir!==next){
      dir=next;
      // Keep the same offset when comparing upward and downward continuation.
      sync();
    }
  });
  el('Level').onchange=e=>{
    level=+e.target.value;modelDamping=damping();
    if(!model.regular)model=P.prepare(data.points,data.nx,channel,damping());
    sync();
  };
  el('Range').oninput=e=>setDistance(+e.target.value);
  el('Distance').oninput=e=>{
    const input=e.target;
    if(input.value&&input.validity.valid){
      distance=+dist(+input.value);el('Range').value=distance;queue();
    }
  };
  el('Distance').onchange=e=>setDistance(+e.target.value||0);
  el('Distance').onblur=()=>el('Distance').value=distance;
  function syncDat(){
    const step=saved?data.op:op;
    const eligible=!problem&&model.ny===1&&step?.group==='continue'&&
      (data.tag==='g'||data.tag==='dt')&&!!step.h;
    el('DatBox').hidden=!eligible;
    el('Figure').hidden=!eligible;
    if(!eligible)return;
    const original=history.entries[0].points;
    const same=original.length===model.nx&&original.every((p,i)=>p.x===data.points[i].x);
    const name=(step.h>0?'up_':'dw_')+(data.tag==='g'?'grav':'mag')+'.dat';
    el('DAT').textContent='导出 DAT · '+name;
    el('DAT').dataset.filename=name;
    el('DAT').disabled=!same;
    el('DatNote').textContent=same?
      '原始 x、z 与'+(step.h>0?'上延':'下延')+dist(Math.abs(step.h))+' m 场值（'+unit+'） · 无表头':
      '调平已改变原始测点位置，请导出 CSV 或返回原始剖面。';
  }
  const figure=window.ContinuationFigure.mount(root,download);
  el('Figure').onclick=()=>{
    update();
    if(el('Figure').hidden)return;
    const index=history.index-(saved?1:0);
    const input=history.entries[index];
    try{
      figure.open({points:input.points,key:channel,original:index===0,step:saved?data.op:op,
        reverse:source==='forward'?!!lastForward.settings.displayWest:undefined});
    }catch(e){error(e);}
  };
  el('DAT').onclick=()=>{
    update();
    if(el('DatBox').hidden||el('DAT').disabled)return;
    const rows=history.entries[0].points.map((p,i)=>[p.x,p.z,output[i]].join('\t'));
    download(new Blob([rows.join('\r\n')+'\r\n'],{type:'text/plain;charset=utf-8'}),'dat',el('DAT').dataset.filename);
  };
  function download(blob,ext,filename){
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download=filename||labels[channel]+'_'+action().replaceAll(' ','')+'.'+ext;
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  }
  el('CSV').onclick=()=>{
    update();
    const chain=history.entries.slice(1,history.index+1);
    if(history.entries[0].interpolated)chain.unshift({title:'散点插值',op:{group:'IDW',power:2,count:history.entries[0].interpolated}});
    if(!saved)chain.push(preview);
    const recipe=JSON.stringify(chain.map(s=>({title:s.title,parameters:s.op})));
    const quote=s=>'"'+s.replaceAll('"','""')+'"';
    const header=['x_m','y_m','z_m','target_z_m','input_'+channel+'_'+unit,'result_'+outputUnit,'difference_'+unit,'upward_m','method','steps_json'];
    const rows=data.points.map((p,i)=>[p.x,p.y??'',p.z,p.z-shift(),model.values[i],output[i],compatible?diff[i]:'',shift(),
      isContinue()?(model.regular?'DCT':'equivalent_sources'):op.group,i===0?quote(recipe):''].join(','));
    download(new Blob(['\uFEFF',header.join(','),'\n',rows.join('\n')],{type:'text/csv;charset=utf-8'}),'csv');
  };
  el('PNG').onclick=()=>{
    update();
    const canvas=document.createElement('canvas');
    draw(canvas,true);canvas.toBlob(blob=>download(blob,'png'));
  };
  LabShell.bind('continuation',{
    tool:switchTool,selected:()=>tool,
    enter(){
      const result=forward();
      const requested=location.hash.split('=')[1];
      try{
        if(result&&(!model||requested&&source!=='forward'||source==='forward'&&lastForward!==result||requested&&requested!==channel)){
          load('forward',Object.hasOwn(labels,requested)?requested:channel);
        }else if(!model)load('demo');
        else if(source==='forward'&&!result)load('demo');
        else update();
      }catch(e){if(!model)load('demo');error(e);}
    },
    leave:figure.close,resize:update
  });
})();
