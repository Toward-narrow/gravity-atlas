/* The joint section uses the same model, history, solver and file handlers as the detailed editor. */
'use strict';
window.mountJointStudio = function(api) {
  const P=window.ForwardPhysics, $=id=>document.getElementById(id);
  const icons={
    wave:'M2 12h4l4-9 4 18 4-9h4', layers:'m2 8 10-5 10 5-10 5z M2 12l10 5 10-5 M2 16l10 5 10-5',
    cube:'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10',
    sliders:'M3 6h6m4 0h8M3 12h12m4 0h2M3 18h3m4 0h11 M9 4v4h4V4zM15 10v4h4v-4zM6 16v4h4v-4z',
    folder:'M3 18V5h7l2 2h9v4M3 19l3-9h16l-3 9z', save:'M4 3h12l4 4v14H4z M8 3v6h8V3M8 21v-8h8v8',
    down:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5', plus:'M5 12h14M12 5v14',minus:'M5 12h14',
    undo:'M9 5 3 11l6 6M3 11h11q7 0 7 8',redo:'m15 5 6 6-6 6M21 11H10q-7 0-7 8',
    eye:'M2 12q10-15 20 0-10 15-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    off:'M3 3l18 18M9 5q8-2 13 7l-3 4M5 8l-3 4q6 9 13 6',
    copy:'M9 9h12v12H9zM5 15H3V3h12v2',trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7',
    expand:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',focus:'M2 12h6m8 0h6M12 2v6m0 8v6M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
    flag:'M5 21V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0',close:'M5 5l14 14M5 19 19 5',
    table:'M3 4h18v16H3z M3 9h18M3 14h18M10 9v11',back:'M10 5l-7 7 7 7m-7-7h18',
    line:'M3 5v15h18M6 14l4-5 4 3 6-8',map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16'
  };
  const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`;
  const btn=(id,k,title,label='')=>`<button type="button" id="js${id}" title="${title}" aria-label="${title}">${k?icon(k):''}${label}</button>`;
  const root=document.createElement('div');
  root.id='jointStudio';
  const el=id=>$('js'+id);
  const field=(id,label,unit,step='any')=>`<label>${label}<span><input type="number" step="${step}" id="js${id}"><small>${unit}</small></span></label>`;
  const home=document.querySelector('[data-atlas-mode]')?'#gravity':'index.html#gravity';
  root.innerHTML=`
    <div class="js-head">
      <a class="js-logo" href="${home}" title="返回实验室">${icon('wave')}重磁正演</a>
      <div class="js-nav"><strong>${icon('line')}联合剖面</strong>${btn('Advanced','layers','切换到完整建模与双列结果','高级建模') }${btn('Three','cube','切换到三维空间','三维空间')}</div>
      <div class="js-right">${btn('Open','folder','打开 JSON 模型','打开') }${btn('Save','save','保存模型 JSON','保存')}
      <details><summary>${icon('down')}导出 ﹀</summary><div class="js-menu">
      <button id="jsImage">当前剖面 PNG</button><button data-source="fwPairPNG">双列物性图 PNG</button>
      <button data-source="fwCSV">正演数据 CSV</button><button id="jsDiff" hidden>参考与残差 CSV</button><button data-source="g">重力 grav.dat</button>
      <button data-source="dt">磁法 mag.dat</button><button data-source="fwMatlab">重力 MATLAB 脚本</button></div></details></div>
    </div>
    <div class="js-body">
      <aside class="js-left">
        <div class="js-block"><h3>${icon('map')}测线与模型</h3>
        <div id="jsSurvey"></div>
        <div id="jsCoverage"><div class="js-rail"><i></i></div><span id="jsSpan"></span>
          <button id="jsFocus">聚焦测段</button></div>
        <select id="jsPreset" aria-label="载入示例"></select>
        ${btn('Ground','map','导入测点并调整地面','测点与地面')}</div>
        <div class="js-block"><h3>${icon('layers')}地质体 <small id="jsCount"></small>${btn('Add','plus','添加地质体','添加')}</h3>
        <div class="js-columns">名称 <span>Δρ / g·cm⁻³</span></div><div id="jsList"></div>
        <div class="js-row">${btn('Copy','copy','复制所选体','复制') }${btn('Remove','trash','删除所选体','删除')}</div></div>
        <div class="js-block"><h3>${icon('line')}测线数据</h3>
        <div id="jsInfo"></div>
        <div class="js-dat">
        ${['g','dt'].map(k=>`<div><button id="jsLoad${k}" title="导入三列 x、z、异常值，按测点原顺序排列">${icon('plus')}${k==='g'?'重力':'磁法'} DAT</button>
        <input hidden type="file" id="jsFile${k}" accept=".dat,.txt,.csv">
        ${btn('Clear'+k,'close','移除参考数据')}<small id="jsError${k}"></small></div>`).join('')}
        </div><button id="jsResidual" hidden>查看残差（正演 − 参考）</button>
        ${btn('Table','table','查看测点表','测点数据表') }
        <div class="js-row">${btn('Continue','line','将本次正演结果传至数据处理','数据处理')}
        ${btn('Invert','wave','将本次正演结果传至反演页','转入反演')}</div></div>
        <a class="js-return" href="${home}">${icon('back')}返回实验室</a>
      </aside>
      <section class="js-center">
        <div class="js-toolbar">
          ${btn('Left','layers','显示或收起模型列表','模型')}
          ${btn('Undo','undo','撤销 Ctrl+Z') }${btn('Redo','redo','重做 Ctrl+Shift+Z')}<i></i>
          ${btn('Fit','expand','恢复全剖面','全图') }${btn('Minus','minus','缩小') }<span id="jsScale"></span>${btn('Plus','plus','放大')}
          <i></i>${btn('Base','flag','冻结当前曲线，再修改模型进行对比','设为基准')}
          <select id="jsMode" aria-label="磁异常显示"><option value="dt">原始 ΔT</option><option value="rtp">化极 RTP</option></select>
          ${btn('Right','sliders','显示或收起属性','属性')}
        </div>
        <div id="jsChart"><canvas id="jsPlot"></canvas><canvas id="jsCursor" tabindex="0" aria-label="联合剖面，左右方向键查看测点，点击锁定，Esc 解锁"></canvas></div>
        <div class="js-strip">${btn('Pin','focus','锁定或释放测点')}<span id="jsRead"></span></div>
      </section>
      <aside class="js-side">
        <div class="js-block"><h3>${icon('sliders')}属性编辑<span id="jsKind"></span></h3>
          <div id="jsEmpty">添加地质体后可编辑物性与位置。</div>
          <div id="jsProps"><input id="jsName" maxlength="80" aria-label="地质体名称">
          <div class="js-physical">
          ${field('Rho','密度差 Δρ','g/cm³','0.01')}<input type="range" id="jsRhoRange" step=".01" aria-label="调整密度差">
          ${field('Chi','磁化率差 Δχ','SI','0.001')}<input type="range" id="jsChiRange" step=".001" aria-label="调整磁化率差"></div>
          <div id="jsDensity"></div></div>
        </div>
        <div id="jsShape" class="js-block"><h3>位置与尺寸</h3><div class="js-fields">
        ${field('X','中心 x','m') }${field('Z','中心 z','m') }${field('W','水平宽度','m') }${field('H','垂向高度','m')}</div></div>
        <div class="js-block"><h3>地磁场参数</h3><div class="js-fields">
        ${field('I','磁倾角 I','°') }${field('D','磁偏角 D','°') }${field('F','总强度 F','nT')}</div></div>
        <div class="js-block"><h3>计算设置</h3><div id="jsMethod"></div>
        <label class="js-auto"><input type="checkbox" id="jsAuto">修改后自动计算</label>
        ${btn('Run','wave','重新计算重力与磁异常','重新正演')}</div>
      </aside>
    </div>
    <div class="js-foot"><span id="jsStatus" role="status"></span><span id="jsHelp">滚轮缩放 · 拖动平移 · 单击锁定测点 · 拖动地质体调整位置</span></div>
    <div id="jsToast" role="status" hidden></div>
    <dialog id="jsDialog"><div class="js-row"><h3 id="jsTitle"></h3>${btn('Close','close','关闭')}</div><div id="jsContent"></div></dialog>`;
  document.body.append(root);
  const back=document.createElement('button');
  back.textContent='返回联合剖面';
  back.className='fw-primary';
  document.querySelector('.fw-bar').prepend(back);
  const plot=window.createJointPlot(el('Plot'),el('Cursor'),{select:api.select,move,read,scale:v=>el('Scale').textContent=v+'%'});
  let refs={},residual=false,stationKey;
  let compact=!new URLSearchParams(location.search).has('classic'), active=false,frame=0,toastTimer;
  function show(value) {
    compact=value;
    render();
    window.scrollTo(0,0);
    if(!value) api.render();
  }
  back.onclick=()=>show(true);
  el('Advanced').onclick=()=>show(false);
  el('Three').onclick=()=>document.querySelector('[data-fw-dimension="3"]').click();
  function toast(message){
    clearTimeout(toastTimer);
    el('Toast').textContent=message;
    el('Toast').hidden=false;
    toastTimer=setTimeout(()=>el('Toast').hidden=true,3200);
  }
  const source=id=>$(id)||document.querySelector(`[data-profile-dat="${id}"]`);
  for(const [key,id] of Object.entries({Open:'fwImport',Save:'fwSave',Undo:'fwUndo',Redo:'fwRedo',Copy:'fwDuplicate',Remove:'fwDelete',Continue:'fwContinue',Invert:'fwInvertProfile',Run:'fwCalculate'})){
    el(key).onclick=()=>$(id).click();
  }
  el('Preset').innerHTML=$('fwPreset').innerHTML;
  el('Preset').onchange=()=>{
    $('fwPreset').value=el('Preset').value;
    $('fwPreset').onchange();
    el('Preset').value='';
    plot.reset();
  };
  el('Auto').onchange=()=>{$('fwAuto').click(); render();};
  const menu=root.querySelector('details');
  document.addEventListener('click',e=>{if(!menu.querySelector('summary').contains(e.target))menu.open=false;});
  root.querySelectorAll('[data-source]').forEach(b=>b.onclick=()=>source(b.dataset.source).click());
  el('Diff').onclick=()=>{
    const columns=['g','dt'].filter(k=>refs[k]);
    const header=['x_m','z_m'];
    for(const k of columns){
      const name=k==='g'?'gz_mGal':'dT_nT';
      header.push('computed_'+name,'reference_'+name,'computed_minus_reference_'+name);
    }
    const rows=api.result().profile.map((p,i)=>{
      const values=[p.x,p.z];
      for(const k of columns){
        const value=refs[k].values[i];
        values.push(p[k],value,p[k]-value);
      }
      return values.join(',');
    });
    api.download([header.join(','),...rows].join('\r\n')+'\r\n','joint-residuals.csv','text/csv;charset=utf-8');
  };
  el('Image').onclick=()=>plot.export();
  el('Fit').onclick=()=>plot.reset();
  el('Focus').onclick=()=>{root.dataset.drawer='';plot.focusSurvey();};
  el('Ground').onclick=()=>{root.dataset.drawer='';api.groundEditor.open();};
  el('Plus').onclick=()=>plot.zoom(1.35);
  el('Minus').onclick=()=>plot.zoom(1/1.35);
  el('Mode').onchange=render;
  el('Pin').onclick=()=>plot.pin();
  el('Base').onclick=()=>{plot.baseline();render();};
  for(const side of ['Left','Right'])el(side).onclick=()=>{
    const k=side.toLowerCase();
    root.dataset.drawer=root.dataset.drawer===k?'':k;
  };
  root.addEventListener('click',e=>{
    if(e.target.closest('.js-head,#jsChart,.js-strip'))root.dataset.drawer='';
  });
  const dialog=el('Dialog'), content=el('Content');
  el('Close').onclick=()=>dialog.close();
  function openDialog(title){
    el('Title').textContent=title;
    content.replaceChildren();
    dialog.showModal();
  }
  el('Add').onclick=()=>{
    openDialog('添加地质体');
    for(const option of $('fwNewKind').options){
      const b=document.createElement('button');
      b.textContent=option.textContent.split(' /')[0]+(option.value==='cylinder'?'（柱体剖面）':'');
      b.onclick=()=>{dialog.close();$('fwNewKind').value=option.value;$('fwAdd').click();};
      content.append(b);
    }
  };
  const fmt=(n,d=4)=>Number(n.toFixed(d));
  el('Table').onclick=()=>{
    const rows=api.result().profile;
    openDialog('正演测点数据 · '+rows.length+' 点');
    content.innerHTML=`<table><thead><tr><th>站号</th><th>x / m</th><th>z / m</th><th>g_z / mGal</th><th>ΔT / nT</th><th>RTP / nT</th></tr></thead><tbody>${rows.map((p,i)=>`<tr><td>${i+1}</td>${[p.x,p.z,p.g,p.dt,p.rtp].map(v=>`<td>${fmt(v,6)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    content.querySelectorAll('tbody tr').forEach((row,i)=>row.onclick=()=>{dialog.close();root.dataset.drawer='';plot.locate(i);});
  };
  function transform(b,x,z,w,h){
    const [x0,x1,z0,z1]=P.bounds(b);
    if(b.kind==='polygon')b.points=b.points.map(([u,v])=>[x+(u-(x0+x1)/2)*w/(x1-x0),z+(v-(z0+z1)/2)*h/(z1-z0)]);
    Object.assign(b,{x,z,sx:w,sz:h});
    if(b.kind==='sphere')b.sy=b.sz=w;
  }
  function move(i,dx,dz){
    const s=P.clone(api.model()),b=s.bodies[i];
    const [l,r,t,bottom]=P.bounds(b);
    transform(b,(l+r)/2+dx,(t+bottom)/2+dz,r-l,bottom-t);
    api.commit(s,'地质体位置已更新。');
    render();
  }
  function edit(key,value){
    const s=P.clone(api.model()),b=s.bodies[api.selected()];
    try {
      if(key!=='Name'&&!Number.isFinite(value))throw Error('请输入有效数值。');
      if(key==='Name')b.name=value.trim()||'未命名地质体';
      if(key==='Rho')b.rho=+(s.background+value).toPrecision(15);
      if(key==='Chi'){b.chi=value;P.linkProperties(s,'chi');}
      if(['I','D','F'].includes(key)){
        s.field={...(s.field||P.defaultField),[{I:'inclination',D:'declination',F:'strength'}[key]]:value};
      }
      if(['X','Z','W','H'].includes(key)){
        const [l,r,t,d]=P.bounds(b);
        const box={X:(l+r)/2,Z:(t+d)/2,W:r-l,H:d-t,[key]:value};
        if(box.W<=0||box.H<=0)throw Error('尺寸必须大于 0。');
        transform(b,box.X,box.Z,box.W,box.H);
      }
      if(JSON.stringify(s)!==JSON.stringify(api.model()))api.commit(s);
    } catch(e){toast(e.message);}
    render();
  }
  for(const k of ['Name','Rho','Chi','X','Z','W','H','I','D','F']){
    const input=el(k);
    input.onchange=()=>edit(k,k==='Name'?input.value:input.valueAsNumber);
    input.onkeydown=e=>{
      if(e.key==='Escape'){input.value=input.defaultValue;input.blur();}
      if(e.key==='Enter')input.blur();
    };
    const slider=el(k+'Range');
    if(slider){
      slider.oninput=()=>input.value=slider.value;
      slider.onchange=()=>edit(k,slider.valueAsNumber);
    }
  }

  function read(p,i,pinned,key){
    el('Pin').setAttribute('aria-pressed',String(pinned));
    const parts=p?[ (pinned?'锁定 ':'测点 ')+(i+1),'x '+fmt(p.x,3)+' m','z '+fmt(p.z,3)+' m',
      (residual&&refs.g?'重力残差':'g_z')+' '+p.g.toFixed(5)+' mGal',
      (residual&&refs.dt?'磁法残差':key==='dt'?'ΔT':'RTP')+' '+p[key].toFixed(3)+' nT']:['移动鼠标查看测点读数'];
    el('Read').replaceChildren(...parts.map(value=>{
      const span=document.createElement('span');span.textContent=value;return span;
    }));
  }
  for(const k of ['g','dt']){
    const file=el('File'+k);
    el('Load'+k).onclick=()=>file.click();
    el('Clear'+k).onclick=()=>{delete refs[k];residual=false;render();};
    file.onchange=async()=>{
      try{
        const data=file.files[0];
        if(!data)return;
        if(data.size>2e6)throw Error('DAT 文件不能超过 2 MB。');
        const rows=(await data.text()).trim().split(/\r?\n/).filter(r=>r.trim());
        const stations=P.profileStations(api.model());
        if(rows.length!==stations.length)throw Error('点数不一致，需要 '+stations.length+' 行 x、z、异常值。');
        const values=rows.map((row,i)=>{
          const cols=row.trim().split(/\s*,\s*|\s+/);
          const [x,z,v]=cols.map(Number);
          if(cols.length!==3||cols.includes('')||![x,z,v].every(Number.isFinite))
            throw Error('第 '+(i+1)+' 行需要三列有效数字。');
          if(Math.abs(x-stations[i].x)>1e-5||Math.abs(z-stations[i].z)>1e-5)
            throw Error('第 '+(i+1)+' 站坐标不符，请检查站序和 z 方向。');
          return v;
        });
        refs[k]={name:data.name,values};
        residual=false;
        if(k==='dt')el('Mode').value='dt';
        render();
        toast('已核对 '+rows.length+' 点，绿色虚线为导入的参考曲线。');
      }catch(e){toast(e.message);}
      finally{file.value='';}
    };
  }
  el('Residual').onclick=()=>{residual=!residual;render();};
  function comparisons(stations,result){
    const signature=JSON.stringify(stations.map(p=>[p.x,p.z]));
    if(signature!==stationKey){
      if(Object.keys(refs).length)toast('测点坐标已改变，已移除参考数据。');
      refs={};residual=false;stationKey=signature;
    }
    const loaded=Object.keys(refs).length>0;
    el('Diff').hidden=el('Residual').hidden=!loaded;
    el('Diff').disabled=!result;
    el('Residual').textContent=residual?'返回曲线对比':'查看残差（正演 − 参考）';
    el('Residual').setAttribute('aria-pressed',String(residual));
    if(residual)el('Mode').value='dt';
    el('Mode').disabled=residual;
    for(const k of ['g','dt']){
      const ref=refs[k],button=el('Load'+k);
      el('Clear'+k).hidden=!ref;
      button.lastChild.textContent=ref?ref.name:(k==='g'?'重力':'磁法')+' DAT';
      button.title=ref?ref.name+' · 点击替换':'导入三列 x、z、'+(k==='g'?'重力 mGal':'原始 ΔT nT')+'，按测点原顺序排列';
      const error=el('Error'+k);
      error.textContent='';
      if(ref&&result){
        const sum=result.profile.reduce((a,p,i)=>a+(p[k]-ref.values[i])**2,0);
        error.textContent='RMSE '+Number(Math.sqrt(sum/stations.length).toPrecision(5))+(k==='g'?' mGal':' nT');
      }
    }
    return loaded;
  }
  function update(){
    frame=0;
    if(!active)return;
    const s=api.model(),sel=api.selected(),body=s.bodies[sel],f=s.field||P.defaultField;
    const stations=P.profileStations(s),ready=!$('fwCSV').disabled&&!!api.result();
    const result=ready?api.result():null;
    const [x0,x1]=window.ForwardTerrain.surveySpan(stations.map(p=>[p.x,p.z]));
    const range=P.sectionRange(s),left=Math.min(x0,range.x0),right=Math.max(x1,range.x1);
    const start=(x0-left)/(right-left)*100,percent=(x1-x0)/(right-left)*100;
    const rail=el('Coverage').querySelector('i');
    rail.style.left=(s.displayWest?100-start-percent:start)+'%';rail.style.width=percent+'%';
    el('Focus').hidden=percent>=99.999||!percent;
    el('Span').textContent='测段覆盖 '+fmt(percent,1)+'%';
    el('Survey').textContent=s.stationName||s.terrain?.name||(s.stations?'自定义测点':'水平测线');
    const info=document.createElement('small');
    info.textContent=(s.terrain?.mode?s.terrain.name:s.terrain?'地形剖面':'水平地面')+' · '+fmt(x0,3)+' ～ '+fmt(x1,3)+' m';
    el('Survey').append(info);
    el('Count').textContent=s.bodies.filter(b=>b.enabled).length+' / '+s.bodies.length;
    el('List').replaceChildren(...s.bodies.map((b,i)=>{
      const row=document.createElement('div'),rho=fmt(b.rho-s.background);
      row.className='js-item'+(sel===i?' current':'')+(b.enabled?'':' muted');
      row.innerHTML=`<button title="${b.enabled?'停用':'启用'}地质体">${icon(b.enabled?'eye':'off')}</button><button><b style="background:${plot.color(rho)}">${i+1}</b><span></span><em>${rho>0?'+':''}${rho}</em></button>`;
      row.querySelector('span').textContent=b.name;
      row.lastChild.title=b.name;
      row.firstChild.onclick=()=>{
        const n=P.clone(s);
        n.bodies[i].enabled=!b.enabled;
        api.commit(n);
      };
      row.lastChild.onclick=()=>api.select(i);
      return row;
    }));
    el('Empty').hidden=!!body;
    el('Props').hidden=el('Shape').hidden=!body;
    el('Remove').disabled=el('Copy').disabled=!body;
    el('Add').disabled=s.bodies.length>=20;
    el('Kind').textContent=body?({ellipsoid:'椭圆',box:'矩形',sphere:'圆形',polygon:'多边形',cylinder:'柱体'}[body.kind]||''):'';
    const values={I:f.inclination,D:f.declination,F:f.strength};
    if(body){
      const [l,r,t,d]=P.bounds(body);
      Object.assign(values,{Name:body.name,Rho:fmt(body.rho-s.background,10),Chi:P.susceptibility(body),X:fmt((l+r)/2),Z:fmt((t+d)/2),W:fmt(r-l),H:fmt(d-t)});
      el('H').disabled=body.kind==='sphere';
      el('Density').textContent=`ρ = ${fmt(body.rho)} g/cm³ · 背景 ${s.background}${s.linear?' · 线性约束已启用':''}`;
      for(const k of ['Rho','Chi']){
        const limit=Math.max(k==='Rho'?1.5:.25,Math.abs(values[k]));
        const input=el(k+'Range');
        input.min=-limit;input.max=limit;input.value=values[k];
      }
    }
    for(const [k,v] of Object.entries(values)){
      const input=el(k);
      input.defaultValue=v;
      if(document.activeElement!==input)input.value=v;
    }
    const xs=stations.map(p=>p.x);
    el('Info').innerHTML=`测点数量 <b>${stations.length} 点</b><br>水平跨度 <b>${fmt(Math.max(...xs)-Math.min(...xs),3)} m</b><br>坐标方向 <b>z 向下为正</b>`;
    el('Method').textContent=$('fwMethodNote').textContent;
    el('Auto').checked=$('fwAuto').checked;
    el('Table').disabled=el('Image').disabled=!ready;
    for(const id of ['Undo','Redo','Invert','Continue'])el(id).disabled=$('fw'+(id==='Invert'?'InvertProfile':id)).disabled;
    root.querySelectorAll('[data-source]').forEach(b=>b.disabled=source(b.dataset.source).disabled);
    const loaded=comparisons(stations,result);
    const base=plot.update(s,result,sel,el('Mode').value,refs,residual);
    el('Base').lastChild.textContent=base?'清除基准':'设为基准';
    el('Base').setAttribute('aria-pressed',String(base));
    el('Base').disabled=residual||(!ready&&!base);
    el('Help').textContent=residual?'残差 = 正演 − 参考 · 仅对已导入的通道作差':loaded?'绿色虚线为参考数据 · RMSE 为均方根误差 · 参考数据仅本次使用':base?'虚线为基准曲线 · 更换测点会清除基准':s.events?.some(e=>e.enabled)?'显示事件后几何 · 请在高级建模中编辑源几何':'滚轮缩放 · 拖动平移 · 单击锁定测点 · 拖动地质体调整位置';
  }
  function render(){
    const two=api.model().dimension===2;
    back.hidden=!two;
    active=two&&compact&&document.body.dataset.atlas==='forward';
    document.body.classList.toggle('js-active',active);
    if(active&&!frame)frame=requestAnimationFrame(update);
    if(!active&&dialog.open)dialog.close();
    return active;
  }
  function status(){
    el('Status').textContent=$('fwStatus').textContent;
    el('Status').classList.toggle('pending',$('fwStatus').classList.contains('fw-stale'));
  }
  new MutationObserver(status).observe($('fwStatus'),{childList:true,attributes:true});
  new MutationObserver(()=>{
    const msg=$('fwNotice').textContent;
    if(active&&msg!=='模型已更新。')toast(msg);
  }).observe($('fwNotice'),{childList:true});
  new MutationObserver(render).observe(document.body,{attributes:true,attributeFilter:['data-atlas']});
  window.addEventListener('keydown',e=>{
    if(!active||dialog.open)return;
    if(e.key==='Escape'){root.dataset.drawer='';menu.open=false;plot.unlock();}
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){e.preventDefault();$('fwSave').click();}
  });
  status();
  return {render,resetView:plot.reset};
};
