/* Controls for the survey, surface and event history of the same 2-D model. */
'use strict';
window.mountForwardSection=function(section,{groundEditor,getModel,commit,redraw,plot,editPoint,stopDrawing,resetView}){
  const P=window.ForwardPhysics,T=window.ForwardTerrain,$=id=>document.getElementById(id);
  const card=$('fwEditorCard'),canvas=$('fwEditor');
  const tabs=document.createElement('div');
  tabs.className='fw-section-tabs fw-2d';
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','剖面编辑');
  tabs.innerHTML=`
    <button data-section-mode="body" aria-pressed="true">地质体</button>
    <button data-section-mode="surface" aria-pressed="false">地表</button>
    <button data-section-mode="stations" aria-pressed="false">测点</button>
    <button data-section-mode="layers" aria-pressed="false">地层</button>
    <button data-section-mode="events" aria-pressed="false">地质事件</button>
    <button data-section-mode="result" aria-pressed="false">计算几何</button>`;
  card.querySelector('.fw-title').after(tabs);
  const dock=document.createElement('div');
  dock.id='fwEventDock';
  dock.className='fw-event-dock fw-2d';
  dock.hidden=true;
  dock.innerHTML=`
    <div class="fw-event-dock-top">
      <div><strong id="fwEventFocus"></strong><small id="fwEventEffect"></small></div>
      <div class="fw-event-stage" role="group" aria-label="事件前后视图">
        <button data-event-stage="before">应用前</button>
        <button data-event-stage="after">应用后</button>
        <button data-event-stage="overlay" aria-pressed="true">前后叠加</button>
      </div>
    </div>
    <div class="fw-event-quick" role="group" aria-label="添加地质事件">
      <button data-new-event="fault">＋断层</button><button data-new-event="fold">＋褶皱</button><button data-new-event="erosion">＋侵蚀</button>
      <span id="fwEventInstruction"></span>
    </div>`;
  canvas.before(dock);
  const panel=document.createElement('div');
  panel.className='fw-section-panels fw-2d';
  panel.innerHTML=`
    <div id="fwCoordinatesPanel" class="fw-section-panel" hidden>
      <div class="fw-view-tools">
        <label>坐标格式<select id="fwCoordinateSign"><option value="z">x, z（向下为正）</option><option value="h">x, 高程（向上为正）</option></select></label>
        <button id="fwCoordinatesImport">导入坐标</button><button id="fwPlanGround">测点与地面</button>
        <input id="fwCoordinatesFile" hidden type="file" accept=".dat,.csv,.txt,text/plain,text/csv">
        <button id="fwGroundFromStations">用测点生成地表并计入引力</button><button id="fwStationsFollow">沿地表布站</button>
        
      </div>
      <div class="fw-view-tools">
        <label><input id="fwRelief" type="checkbox">计入地形引力</label>
        <label>基准 z / m（向下为正）<input id="fwReliefDatum" type="number" step="any" min="-20000" max="20000" value="0"></label>
      </div>
      <p class="fw-hint" id="fwReliefHint"></p>
      <div class="fw-point-card">
        <div class="fw-view-tools"><strong id="fwPointIndex"></strong><button id="fwPointPrev">上一点</button><button id="fwPointNext">下一点</button></div>
        <div class="fw-fields"><label>水平 x / m<input id="fwPointX" type="number" step="any"></label><label>基准 z / m<input id="fwPointZ" type="number" step="any"></label></div>
      </div>
      <details class="fw-section-generator" id="fwCoordinateTable"><summary>精确坐标表</summary>
        <label id="fwCoordinatesLabel" for="fwCoordinatesText"></label><textarea id="fwCoordinatesText" rows="5" spellcheck="false"></textarea>
        <button id="fwCoordinatesApply" class="fw-primary">应用坐标</button>
      </details>
      <p class="fw-hint" id="fwCoordinatesHint"></p>
      <details id="fwStationGenerator" class="fw-section-generator">
        <summary>批量布站</summary>
        <div class="fw-fields">
          <label>起点 x / m<input id="fwSurveyFrom" type="number" step="any"></label>
          <label>终点 x / m<input id="fwSurveyTo" type="number" step="any"></label>
          <label>站数<input id="fwSurveyCount" type="number" min="2" max="5000" step="1"></label>
          <label>布站方式<select id="fwSurveyStyle"><option value="level">水平等距</option><option value="surface">沿地表水平等距</option></select></label>
          <label>水平测线的 z / m<input id="fwSurveyLevel" type="number" step="any" value="0"></label>
        </div>
        <button id="fwStationsEven">生成测点</button>
      </details>
    </div>
    <div id="fwLayerPanel" class="fw-section-panel" hidden></div>
    <div id="fwEventsPanel" class="fw-section-panel" hidden>
      <div class="fw-event-response">
        <div><select id="fwEventChannel" aria-label="本步响应类型"><option value="g">本步重力响应 · mGal</option><option value="dt">本步磁法响应 · nT</option></select><div class="fw-response-key"><span>应用前</span><span>应用后</span></div><small id="fwEventResponseValue"></small></div>
        <canvas id="fwEventResponse" aria-label="事件应用前后重力或磁法响应，灰虚线为应用前，绿线为应用后"></canvas>
      </div>
      <div class="fw-view-tools"><span id="fwEventLabel"></span><input id="fwEventPreview" type="checkbox" checked hidden></div>
      <div id="fwEventList"></div>
      <div class="fw-fields">
        <label>事件类型<select id="fwEventType"><option value="fault">断层错动</option><option value="fold">褶皱变形</option><option value="erosion">侵蚀截切</option></select></label>
        <label>名称<input id="fwEventName" maxlength="80"></label>
        <label class="fw-full">作用对象<select id="fwEventScope"><option value="all">模型中的全部地质体</option><option value="choose">指定地层或异常体</option></select></label>
        <div class="fw-full" id="fwEventTargetsLabel" hidden>
          <div id="fwTargetChecks" class="fw-target-checks"></div><select id="fwEventTargets" multiple hidden></select>
        </div>
      </div>
      <div class="fw-fields" id="fwFaultFields">
        <label>z = 0 处的 x / m<input id="fwFaultX" type="number" step="any"></label>
        <label>视倾角 / °<input id="fwFaultDip" type="number" step="any" value="60"></label>
        <label>移动侧<select id="fwFaultSide"><option value="right">右侧</option><option value="left">左侧</option></select></label>
        <label>垂直错距 / m<input id="fwFaultThrow" type="number" step="any" value="30"></label>
        <div class="fw-full"><button id="fwSketchFault">在剖面上点两点定位</button></div>
        <label class="fw-full fw-option" id="fwFaultExtendLabel"><input id="fwFaultExtend" type="checkbox" checked>延拓连续岩性带后再错动</label>
        <p class="fw-hint fw-full">正倾角向右下倾，负倾角向左下倾。垂直错距为正时，指定一侧沿断层面下移。</p>
      </div>
      <details id="fwEventCurveForm" hidden><summary>精确折点坐标</summary>
        <label id="fwEventCurveLabel" for="fwEventCurve"></label>
        <textarea id="fwEventCurve" rows="4" spellcheck="false"></textarea>
      </details>
      <div class="fw-actions">
        <button class="fw-primary" id="fwEventApply">添加事件</button>
        <button id="fwEventCancel" hidden>取消编辑</button>
      </div>
      <p class="fw-hint">事件从上到下执行。地质体页编辑源几何，正演使用事件后的几何。</p>
    </div>
    <p id="fwSectionStatus" class="fw-hint" role="status"></p>`;
  canvas.after(panel);
  dock.querySelector('.fw-event-stage').append($('fwEventApply'));
  $('fwLayerPanel').append($('fwTerrainSettings'));
  const bar=section.querySelector('.fw-bar'),blank=document.createElement('button');
  blank.id='fwBlankSection';
  blank.textContent='新建空白剖面';
  bar.insertBefore(blank,$('fwUndo'));
  const groundButton=document.createElement('button');
  groundButton.className='fw-2d';groundButton.id='fwGroundEditor';groundButton.textContent='测点与地面';
  bar.insertBefore(groundButton,blank);
  groundButton.onclick=$('fwPlanGround').onclick=()=>groundEditor.open();
  blank.onclick=()=>{
    stopDrawing();resetView();
    const model=P.example(2);
    model.domain={xMin:0,width:800,north:2000,depth:300};
    model.profile={x1:0,x2:800,y1:1000,y2:1000,n:21};
    model.bodies=[];
    model.clipGround=true;
    if(commit(model,'已新建空白剖面，可分别编辑地表和测点。'))setMode('surface');
  };

  let mode='body',editing=null,gesture=null,coordsKey='',eventKey='',viewRangeKey='',seenEvents=false,serial=0;
  let traceDraft=null;
  const say=message=>{$('fwSectionStatus').textContent=message;};
  const keyOf=points=>JSON.stringify(points);
  const readNumber=id=>{
    const value=$(id).value.trim();
    if(!value||!Number.isFinite(Number(value)))throw Error('请填写有效数值。');
    return Number(value);
  };
  function bodyName(e){return e.name+' · '+({fault:'断层',fold:'褶皱',erosion:'侵蚀'})[e.type];}
  function coordinates(model,which=mode){
    if(which==='surface'){
      const {x0,x1}=P.sectionRange(model);
      return model.terrain?.points||[[x0,0],[x1,0]];
    }
    return model.stations||P.profileStations(model).map(p=>[p.x,p.z+model.obsHeight]);
  }

  function applyCoordinates(points,which=mode,derive=false){
    try{
      const model=P.clone(getModel());
      let expanded=false;
      if(which==='surface'){
        const stations=coordinates(model,'stations');
        model.clipGround=true;
        const range=P.sectionRange(model);
        const x0=Math.min(range.x0,points[0][0]),x1=Math.max(range.x1,points.at(-1)[0]);
        model.domain.xMin=x0;
        model.domain.width=x1-x0;
        const deepest=Math.max(...points.map(p=>p[1]));
        expanded=x0!==range.x0||x1!==range.x1||model.domain.depth<=deepest;
        if(model.domain.depth<=deepest)model.domain.depth=deepest+1;
        model.terrain={name:'自定义地表',points};
        model.stations=stations;
      }else{
        if(model.terrain?.mode==='follow'){
          const plan=T.planGround(model),[a,b]=T.surveySpan(points);
          plan.left=Math.min(plan.left,a);plan.right=Math.max(plan.right,b);
          T.setGround(model,points,plan);
        }else model.stations=points;
        delete model.stationName;
      }
      if(derive)model.reliefDatum=model.reliefDatum??0;
      const ok=commit(model,which==='surface'?'地表已更新，测点位置保持原样。':'测点坐标已更新。');
      if(ok)say('已应用 '+points.length+(which==='surface'?' 个地表节点。':' 个测点。')+(expanded?' 剖面范围已扩展以容纳新地表。':''));
      else say($('fwNotice').textContent);
      return ok;
    }catch(error){say(error.message);return false;}
  }

  function readPoints(text,which=mode){
    const points=T.parsePoints(text.replace(/^\s*x(?:_m)?[\s,;]+(?:h|高程)(?:_m)?\s*$/im,''),which==='surface');
    return $('fwCoordinateSign').value==='h'?points.map(([x,z])=>[x,-z]):points;
  }
  $('fwCoordinatesApply').onclick=()=>{
    try{applyCoordinates(readPoints($('fwCoordinatesText').value));}
    catch(error){say(error.message);}
  };
  $('fwCoordinateSign').onchange=()=>{coordsKey='';syncCoordinates();};
  $('fwCoordinatesImport').onclick=()=>$('fwCoordinatesFile').click();
  $('fwCoordinatesFile').onchange=async()=>{
    const input=$('fwCoordinatesFile'),file=input.files[0],which=mode;
    if(!file)return;
    try{
      if(file.size>2e6)throw Error('坐标文件不能超过 2 MB。');
      const points=readPoints(await file.text(),which);
      if(which==='stations')groundEditor.open({points,fileName:file.name.slice(0,150)});
      else applyCoordinates(points,which);
    }catch(error){say(error.message);}
    finally{input.value='';}
  };
  $('fwGroundFromStations').onclick=()=>{
    const points=coordinates(getModel(),'stations').slice().sort((a,b)=>a[0]-b[0]);
    const ground=[];
    for(const p of points){
      const last=ground.at(-1);
      if(last?.[0]===p[0]){
        if(last[1]!==p[1])return say('同一 x 有不同高程，请单独导入地表。');
      }else ground.push(p);
    }
    if(ground.length<2)return say('至少需要两个不同的水平坐标。');
    if(applyCoordinates(ground,'surface',true))resetView();
  };
  function updateRelief(){
    const model=P.clone(getModel());
    if($('fwRelief').checked)model.reliefDatum=$('fwReliefDatum').valueAsNumber;
    else delete model.reliefDatum;
    if(!commit(model,'已更新地形引力设置。')){syncCoordinates();say($('fwNotice').textContent);}
  }
  $('fwRelief').onchange=updateRelief;
  $('fwReliefDatum').onchange=updateRelief;
  $('fwStationsFollow').onclick=()=>{
    const model=P.clone(getModel());
    if(model.terrain?.mode&&model.stations){
      const points=model.stations.map(([x])=>[x,P.groundAt(model.terrain.points,x)]);
      if(model.terrain.mode==='follow')model.terrain.offset=0;
      model.stations=points;
      if(commit(model,'已保留各站 x 并按地面布站。'))say('已更新 '+points.length+' 个测点的基准 z，整体上移量保持不变。');
    }else if(!model.terrain){
      const points=coordinates(model,'stations').map(([x])=>[x,0]);
      applyCoordinates(points,'stations');
    }else{
      delete model.stations;delete model.stationName;delete model.terrain.mode;delete model.terrain.offset;
      if(commit(model,'已沿地表节点布站。'))say('已按 '+model.terrain.points.length+' 个地表节点布站。');
    }
  };
  function generatedStations(){
      const s=getModel(),x0=readNumber('fwSurveyFrom'),x1=readNumber('fwSurveyTo');
      const count=readNumber('fwSurveyCount'),level=readNumber('fwSurveyLevel');
      if(!Number.isInteger(count)||count<2||count>5000)throw Error('站数须为 2～5000 的整数。');
      if(x0===x1)throw Error('批量布站的起点和终点须有不同的 x。');
      const ground=$('fwSurveyStyle').value==='surface';
      const stations=Array.from({length:count},(_,i)=>{
        const x=x0+(x1-x0)*i/(count-1);
        return [x,ground?(s.terrain?P.groundAt(s.terrain.points,x):0):level];
      });
      return stations;
  }
  $('fwStationsEven').onclick=()=>{try{applyCoordinates(generatedStations(),'stations');}catch(error){say(error.message);}};
  let activePoint=0,pointPreview=null;
  const pointControls=['X','Z'].map((axis,i)=>window.ForwardRange.attach('fwPoint'+axis,()=>{
    const r=P.sectionRange(getModel()),w=r.x1-r.x0,d=r.y1-r.y0;
    return i?[r.y0-d*.15,r.y1+d*.15,'any']:[r.x0-w*.1,r.x1+w*.1,'any'];
  },()=>editActivePoint(false),()=>editActivePoint(true)));
  const surveyControls=[['fwSurveyFrom',0],['fwSurveyTo',0],['fwSurveyLevel',1],['fwSurveyCount',2]]
    .map(([id,i])=>window.ForwardRange.attach(id,()=>{
      const r=P.sectionRange(getModel());
      return [[r.x0,r.x1,'any'],[r.y0,r.y1,'any'],[2,501,1]][i];
    },redraw));
  function refreshPoint(){
    if(!['surface','stations'].includes(mode))return;
    const points=coordinates(getModel());
    activePoint=Math.min(points.length-1,Math.max(0,activePoint));
    const [x,z]=points[activePoint];
    $('fwPointIndex').textContent=(mode==='stations'?'测点 ':'地表节点 ')+(activePoint+1)+' / '+points.length;
    $('fwPointX').value=x;$('fwPointZ').value=z;
    $('fwPointPrev').disabled=activePoint===0;$('fwPointNext').disabled=activePoint===points.length-1;
    pointControls.forEach(control=>control.sync());
  }
  function editActivePoint(save){
    if(!['surface','stations'].includes(mode))return;
    try{
      const points=P.clone(coordinates(getModel()));
      points[activePoint]=[readNumber('fwPointX'),readNumber('fwPointZ')];
      if(mode==='surface'){
        const point=points[activePoint];
        points.sort((a,b)=>a[0]-b[0]);
        if(save)activePoint=points.indexOf(point);
      }
      pointPreview=save?null:points;
      if(save&&!applyCoordinates(points))refreshPoint();
      redraw();
    }catch(error){pointPreview=null;say(error.message);redraw();}
  }
  $('fwPointPrev').onclick=()=>{activePoint--;refreshPoint();redraw();};
  $('fwPointNext').onclick=()=>{activePoint++;refreshPoint();redraw();};
  function stationDraft(){
    if(mode!=='stations'||!$('fwStationGenerator').open)return null;
    try{return generatedStations();}catch{return null;}
  }
  $('fwStationGenerator').ontoggle=redraw;
  $('fwSurveyStyle').onchange=()=>{
    $('fwSurveyLevel').disabled=$('fwSurveyStyle').value==='surface';
    surveyControls.forEach(control=>control.sync());
    redraw();
  };


  function recordEventList(){
    const model=getModel(),events=model.events||[];
    const key=keyOf([events,editing]);
    if(key===eventKey)return;
    eventKey=key;
    const action=(t,fn,disabled=false)=>{
      const b=document.createElement('button');
      b.textContent=t;b.onclick=fn;b.disabled=disabled;
      return b;
    };
    const rows=events.map((event,i)=>{
      const row=document.createElement('div');
      row.className='fw-event-row'+(editing===event.id?' fw-event-active':'');
      row.dataset.eventId=event.id;
      row.ondragover=e=>{if(draggedEvent){e.preventDefault();row.classList.add('fw-event-drop');}};
      row.ondragleave=()=>row.classList.remove('fw-event-drop');
      row.ondrop=e=>{e.preventDefault();row.classList.remove('fw-event-drop');const from=events.findIndex(f=>f.id===draggedEvent);if(from>=0&&from!==i)moveEvent(from,i-from);draggedEvent=null;};
      const check=document.createElement('input');
      check.type='checkbox';check.checked=event.enabled;
      check.setAttribute('aria-label','启用 '+event.name);
      check.onchange=()=>changeEvents(events=>{events[i].enabled=check.checked;});
      const grip=action('⠿',()=>loadEvent(event));
      grip.className='fw-event-grip';grip.draggable=true;grip.title='拖动重排事件';
      grip.ondragstart=e=>{draggedEvent=event.id;e.dataTransfer.setData('text/plain',event.id);e.dataTransfer.effectAllowed='move';};
      grip.ondragend=()=>{draggedEvent=null;for(const item of $('fwEventList').children)item.classList.remove('fw-event-drop');};
      const choose=action(bodyName(event),()=>loadEvent(event));
      choose.className='fw-event-choose';choose.setAttribute('aria-pressed',String(editing===event.id));
      const note=document.createElement('small');
      note.textContent=event.type==='fault'?(event.side==='right'?'右侧':'左侧')+' · '+event.dip+'° · '+event.throw+' m':event.points.length+' 个折点';
      choose.append(note);
      row.append(grip,check,choose,
        action('↑',()=>moveEvent(i,-1),i===0),action('↓',()=>moveEvent(i,1),i===events.length-1),
        action('删除',()=>changeEvents(events=>events.splice(i,1))));
      return row;
    });
    $('fwEventList').replaceChildren(...rows);
    $('fwEventLabel').textContent=events.length?events.filter(e=>e.enabled).length+' 个启用事件':'';
  }

  function changeEvents(fn){
    const model=P.clone(getModel());
    model.events??=[];
    fn(model.events);
    if(!model.events.length)delete model.events;
    if(!commit(model,'事件顺序已更新。'))say($('fwNotice').textContent);
  }
  const moveEvent=(i,step)=>changeEvents(events=>{
    const [item]=events.splice(i,1);
    events.splice(i+step,0,item);
  });

  let stage='overlay',presentation=null,presentationFrame=0,miniTimer=0,miniRevision=0;
  let loadedSnapshot='',eventGesture=null,draggedEvent=null;
  const E=window.ForwardEventView;
  const names={fault:'断层错动',fold:'褶皱变形',erosion:'侵蚀截切'};
  const sliders=['X','Dip','Throw'].map((key,i)=>window.ForwardRange.attach('fwFault'+key,()=>{
    const s=getModel(),r=P.sectionRange(s);
    return [[r.x0-s.domain.width/4,r.x1+s.domain.width/4,'any'],[-90,90,1],[-Math.max(20,(r.y1-r.y0)/2),Math.max(20,(r.y1-r.y0)/2),'any']][i];
  }));
  function refreshSliders(){sliders.forEach(control=>control.sync());}
  function rules(){
    const type=$('fwEventType').value;
    $('fwEventInstruction').textContent=type==='fault'?
      '拖紫色手柄调位置、倾角和错距。':type==='fold'?
      '拖动青色折点修改垂直位移，双击线段插点。':'拖动棕色折点调整切除边界，双击线段插点。';
  }
  function drawTargets(){
    const select=$('fwEventTargets');
    $('fwTargetChecks').replaceChildren(...Array.from(select.options,o=>{
      const label=document.createElement('label'),check=document.createElement('input');
      check.type='checkbox';check.checked=o.selected;
      check.onchange=()=>{o.selected=check.checked;queuePresentation();};
      label.append(check,document.createTextNode(o.text));
      return label;
    }));
  }
  function configureEventFields(reset=false){
    const type=$('fwEventType').value;
    $('fwFaultFields').hidden=type!=='fault';
    if(type!=='fault')traceDraft=null;
    $('fwFaultExtendLabel').hidden=!getModel().contactConfig;
    $('fwEventCurveForm').hidden=type==='fault';
    $('fwEventTargetsLabel').hidden=$('fwEventScope').value==='all';
    $('fwEventCurveLabel').textContent=type==='fold'?'折线 x, 垂直位移（m），正值下沉':'侵蚀界面 x, z（m），删除界面上方部分';
    if(reset&&type!=='fault'){
      const {x0,x1,y0,y1}=P.sectionRange(getModel());
      const center=(x0+x1)/2,dz=Math.max(2,(y1-y0)*.13);
      const points=type==='fold'?[[x0,0],[center,-dz],[x1,0]]:
        [[x0,y0+dz*1.6],[center,y0+dz],[x1,y0+dz*1.6]];
      $('fwEventCurve').value=points.map(p=>p.join(', ')).join('\n');
    }
    rules();
  }
  function loadEvent(event,type){
    editing=event?.id??null;
    loadedSnapshot=keyOf(event);
    const range=P.sectionRange(getModel());
    $('fwEventName').value=event?.name||'';
    $('fwEventType').value=event?.type||type||'fault';
    $('fwEventScope').value=event?.targets?'choose':'all';
    for(const option of $('fwEventTargets').options)option.selected=Boolean(event?.targets?.includes(option.value));
    $('fwFaultX').value=event?.x??(range.x0+range.x1)/2;
    $('fwFaultDip').value=event?.dip??60;
    $('fwFaultSide').value=event?.side||'right';
    $('fwFaultThrow').value=event?.throw??Math.min(30,Math.max(2,(range.y1-range.y0)*.16));
    $('fwFaultExtend').checked=event?.extendBeds??!event;
    $('fwEventApply').textContent=event?'保存参数':'加入事件序列';
    $('fwEventCancel').hidden=!event;
    $('fwEventCancel').textContent='恢复已保存参数';
    traceDraft=null;
    configureEventFields(!event);
    if(event?.points)$('fwEventCurve').value=event.points.map(p=>p.join(', ')).join('\n');
    refreshSliders();drawTargets();
    recordEventList();
    queuePresentation();
  }
  function currentEvent(){
    const model=getModel(),current=model.events?.find(e=>e.id===editing),type=$('fwEventType').value;
    const targets=$('fwEventScope').value==='all'?null:Array.from($('fwEventTargets').selectedOptions,o=>o.value);
    if(!targets?.length&&targets!==null)throw Error('请选择至少一个作用对象。');
    const event={id:current?.id||'preview',type,name:$('fwEventName').value.trim()||names[type],
      enabled:current?.enabled??true,targets};
    if(type==='fault'){
      let dip=readNumber('fwFaultDip');
      if(Math.abs(dip)<1)dip=Math.sign(dip||1);
      Object.assign(event,{x:readNumber('fwFaultX'),dip,throw:readNumber('fwFaultThrow'),
        side:$('fwFaultSide').value,extendBeds:Boolean(model.contactConfig&&$('fwFaultExtend').checked)});
    }else event.points=T.parsePoints($('fwEventCurve').value);
    return event;
  }
  function writeGesture(event){
    if(event.type==='fault'){
      $('fwFaultX').value=event.x;$('fwFaultDip').value=event.dip;$('fwFaultThrow').value=event.throw;
    }else $('fwEventCurve').value=event.points.map(p=>p.join(', ')).join('\n');
    refreshSliders();
    queuePresentation();
  }
  function saveEvent(){
    const model=P.clone(getModel()),list=model.events||[];
    try{
      const event=currentEvent(),index=list.findIndex(e=>e.id===editing);
      const cached=editing;
      if(index<0){event.id='event-'+Date.now()+'-'+serial++;list.push(event);}
      else{
        const previous=list[index];
        if(Object.keys(event).every(k=>keyOf(event[k])===keyOf(previous[k]))&&Object.keys(previous).every(k=>k in event)){
          queuePresentation();return;
        }
        list[index]=event;
      }
      model.events=list;
      editing=event.id;
      if(commit(model,(index<0?'已添加':'已更新')+event.name+'。')){
        say(event.enabled?'已更新计算模型 · 可用撤销恢复。':'事件已保存，当前已停用。');
        loadEvent(event);
      }else{
        editing=cached;
        say($('fwNotice').textContent);
      }
    }catch(error){say(error.message);}
  }

  function queuePresentation(){
    if(mode!=='events')return;
    if(!presentationFrame)presentationFrame=setTimeout(()=>{
      presentationFrame=0;
      if(mode==='events')updatePresentation();
    },16);
  }
  function miniSamples(sample){
    const s=P.clone(sample);
    const pts=P.profileStations(s);
    if(pts.length>101){
      s.stations=Array.from({length:101},(_,i)=>{
        const p=pts[Math.round(i*(pts.length-1)/100)];
        return [p.x,p.z+s.obsHeight];
      });
    }
    s.noise=0;
    return s;
  }
  function miniCurve(a,b){
    const channel=$('fwEventChannel').value,magnetic=channel==='dt';
    const el=$('fwEventResponse'),c=el.getContext('2d');
    const w=el.width=Math.max(200,el.clientWidth),h=el.height=85;
    const d=a.length;
    const all=[0,...a.map(p=>p[channel]),...b.map(p=>p[channel])];
    const lo=Math.min(...all),hi=Math.max(...all),span=Math.max(hi-lo,.0001);
    const X=i=>12+i*(w-24)/Math.max(1,d-1),Y=y=>7+(hi-y)*(h-19)/span;
    c.fillStyle='#0c1924';c.fillRect(0,0,w,h);
    c.strokeStyle='#294050';c.beginPath();c.moveTo(12,Y(0));c.lineTo(w-12,Y(0));c.stroke();
    for(const [pts,color,dash] of [[a,'#91aabc',[5,4]],[b,'#72ddc1',[]]]){
      c.strokeStyle=color;c.lineWidth=1.6;c.setLineDash(dash);c.beginPath();
      pts.forEach((p,i)=>i?c.lineTo(X(i),Y(p[channel])):c.moveTo(X(i),Y(p[channel])));
      c.stroke();c.setLineDash([]);
    }
    const peak=Math.max(...a.map((v,i)=>Math.abs(v[channel]-b[i][channel])));
    $('fwEventResponseValue').textContent='最大变化 '+(peak<1e-6?'< 0.000001':peak.toPrecision(3))+(magnetic?' nT':' mGal')+' · '+a.length+' 站预览';
  }
  $('fwEventChannel').onchange=queuePresentation;
  function updatePresentation(){
    const s=getModel(),events=s.events||[];
    const index=events.findIndex(e=>e.id===editing);
    const previous=events.slice(0,index<0?events.length:index);
    clearTimeout(miniTimer);
    const rev=++miniRevision;
    try{
      const event=currentEvent(),before={...s,events:previous},after={...s,events:[...previous,event]};
      if(after.events.length>20)throw Error('事件数量已达上限。');
      P.validate(after);
      const beforeShapes=P.resolvedOutlines(before,true),afterShapes=P.resolvedOutlines(after,true);
      const eq=keyOf(beforeShapes)===keyOf(afterShapes);
      presentation={source:s,event,beforeShapes,afterShapes,stage,active:eventGesture?.handle?.id};
      $('fwEventFocus').textContent=event.name+' · '+(index<0?'新事件预览':'第 '+(index+1)+' 步');
      $('fwEventEffect').textContent=!event.enabled?'此事件已停用':eq?'当前参数下，计算几何保持原样':
        '叠加时，灰虚线表示本步应用前的轮廓，彩色区域表示本步应用后的模型。';
      $('fwEventResponseValue').textContent='正在更新本步响应…';
      redraw();
      miniTimer=setTimeout(async()=>{
        try{
          const cancelled=()=>rev!==miniRevision||mode!=='events';
          const [a,b]=await Promise.all([before,after].map(s=>P.compute(miniSamples(s),undefined,cancelled)));
          if(!cancelled())miniCurve(a.profile,b.profile);
        }catch(e){if(rev===miniRevision&&mode==='events')$('fwEventResponseValue').textContent=e.message;}
      },105);
    }catch(error){
      presentation=null;
      $('fwEventFocus').textContent='事件参数待完善';
      $('fwEventEffect').textContent=error.message;
      $('fwEventResponseValue').textContent='输入有效参数后显示本步响应。';
      redraw();
    }
  }

  for(const button of dock.querySelectorAll('[data-event-stage]'))button.onclick=()=>{
    stage=button.dataset.eventStage;
    for(const b of dock.querySelectorAll('[data-event-stage]'))b.setAttribute('aria-pressed',String(b===button));
    if(presentation)presentation.stage=stage;
    redraw();
  };
  for(const button of dock.querySelectorAll('[data-new-event]'))button.onclick=()=>loadEvent(null,button.dataset.newEvent);
  $('fwEventType').onchange=()=>{configureEventFields(true);queuePresentation();};
  $('fwEventScope').onchange=()=>{configureEventFields();queuePresentation();};
  $('fwEventCancel').onclick=()=>loadEvent(getModel().events?.find(e=>e.id===editing));
  $('fwEventPreview').onchange=()=>{stage=$('fwEventPreview').checked?'overlay':'before';queuePresentation();};
  $('fwSketchFault').onclick=()=>{traceDraft=[];say('请在画布内从浅到深点两点，随后可修改数值和错距。');canvas.focus();redraw();};
  $('fwEventApply').onclick=saveEvent;
  $('fwEventsPanel').addEventListener('input',e=>{
    if(e.target.matches('#fwEventName,#fwFaultX,#fwFaultDip,#fwFaultThrow,#fwEventCurve'))queuePresentation();
  });
  $('fwEventsPanel').addEventListener('change',e=>{
    if(e.target.matches('#fwFaultX,#fwFaultDip,#fwFaultThrow,#fwFaultSide,#fwFaultExtend')){
      if(editing)saveEvent();else queuePresentation();
    }
  });

  function eventHit(e,a){
    if(!presentation)return false;
    const [x,y]=pixel(e),event=presentation.event,handle=E.nearest(event,a,[x,y]);
    if(handle){
      eventGesture={event,handle,start:world(e,a),frame:a,modified:false};
      canvas.setPointerCapture(e.pointerId);
      return true;
    }
    const match=(getModel().events||[]).filter(f=>f.id!==editing&&E.distance(f,a,[x,y])<9).at(-1);
    if(match){loadEvent(match);return true;}
    if(event.type==='fault'&&E.distance(event,a,[x,y])<9){
      eventGesture={event,handle:{id:'move'},start:world(e,a),frame:a,modified:false};
      canvas.setPointerCapture(e.pointerId);
      return true;
    }
    return false;
  }
  function moveEventHandle(e){
    if(!eventGesture){canvas.style.cursor=presentation&&E.nearest(presentation.event,plot(),pixel(e))?'grab':'crosshair';return;}
    const g=eventGesture;
    if(!g.modified&&Math.hypot(...world(e,g.frame).map((v,i)=>v-g.start[i]))<.01)return;
    g.modified=true;
    writeGesture(E.drag(g.event,g.frame,g.handle,g.start,world(e,g.frame)));
  }
  function removeEventPoint(e){
    const event=presentation?.event,a=plot();
    if(!event||event.type==='fault'||event.points.length<3)return;
    const hit=E.nearest(event,a,pixel(e));
    if(!hit)return;
    writeGesture({...event,points:event.points.filter((_,i)=>i!==hit.id)});
    if(editing)saveEvent();
  }
  function insertEventPoint(e){
    const v=presentation?.event,a=plot();
    if(!v||v.type==='fault'||E.distance(v,a,pixel(e))>14)return false;
    const g=E.geometry(v,a),[x,z]=world(e);
    if(v.points.some(p=>Math.abs(p[0]-x)<.001))return true;
    writeGesture({...v,points:[...v.points,[x,z-(g.base||0)]].sort((a,b)=>a[0]-b[0])});
    if(editing)saveEvent();
    return true;
  }
  function syncCoordinates(){
    if(!['surface','stations'].includes(mode))return;
    const model=getModel(),points=coordinates(model);
    const standard=model.method==='standard',active=model.reliefDatum!==undefined;
    $('fwGroundFromStations').disabled=!standard;
    $('fwRelief').disabled=!standard||!model.terrain;
    $('fwRelief').checked=active;
    $('fwReliefDatum').disabled=!active;
    $('fwReliefDatum').value=model.reliefDatum??0;
    $('fwReliefHint').textContent=standard?
      '生成地表会用测点原始坐标替换绿线并裁切地质体，不含测点上移高度。之后两者独立编辑。仅计算首末地表节点间相对基准面的岩石增减，密度取背景 '+model.background+' g/cm³，走向无限。':
      '请先切换到标准二维方法，才能叠加地形引力。';
    const h=$('fwCoordinateSign').value==='h';
    const key=mode+h+keyOf(points);
    if(key!==coordsKey){
      coordsKey=key;
      $('fwCoordinatesText').value=points.map(([x,z])=>x+', '+(h?-z:z)).join('\n');
    }
    const surface=mode==='surface';
    $('fwCoordinatesLabel').textContent=surface?'地表节点（每行一对坐标，'+points.length+' 个）':'测点坐标（每行一对坐标，'+points.length+' 个，保留行序）';
    for(const id of ['fwStationsFollow','fwStationGenerator'])$(id).hidden=surface;
    $('fwStationsFollow').textContent=model.terrain&&!model.terrain.mode?'按全部地表节点重新布站':'保留各站 x，按地面布站';
    $('fwCoordinatesHint').textContent=surface?'在图中单击加点、拖动改位置、右击删点。地表按 x 连接，修改地表时保留测点。':
      model.terrain?.mode==='follow'?'贴合模式下地面会跟随基准测点。若需同一 x 有多种高度，请先选择独立地形或水平地面。':
      '在图中加点、拖动或删除。可以为同一 x 配置多个高程，空间设置中的整体上移量会从输入 z 扣除。';
  }

  function setMode(next){
    if(next===mode)return;
    stopDrawing();
    mode=next;
    canvas.style.cursor='';
    eventGesture=null;
    if(mode==='events'&&!editing&&getModel().events?.length)loadEvent(getModel().events.at(-1));
    gesture=null;
    pointPreview=null;
    traceDraft=null;
    say('');
    sync();
    redraw();
  }
  tabs.querySelectorAll('button').forEach(button=>button.onclick=()=>setMode(button.dataset.sectionMode));
  function sync(){
    const model=getModel(),range=P.sectionRange(model);
    if(model.dimension!==2)mode='body';
    const eventPresent=Boolean(model.events?.length);
    if(eventPresent&&!seenEvents&&mode==='body'){mode='events';loadEvent(model.events.at(-1));}
    seenEvents=eventPresent;
    card.dataset.sectionMode=mode;
    section.dataset.sectionMode=mode;
    tabs.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.sectionMode===mode)));
    $('fwCoordinatesPanel').hidden=!['surface','stations'].includes(mode);
    $('fwEventsPanel').hidden=mode!=='events';
    dock.hidden=mode!=='events';
    $('fwLayerPanel').hidden=mode!=='layers';
    if(mode==='layers')$('fwTerrainSettings').open=true;
    syncCoordinates();
    refreshPoint();
    const buttons=$('fwEventTargets'),choices=Array.from(buttons.selectedOptions,o=>o.value);
    buttons.replaceChildren(...model.bodies.map(b=>new Option(b.name,b.id,false,choices.includes(b.id))));
    const saved=model.events?.find(e=>e.id===editing);
    if(editing&&keyOf(saved)!==loadedSnapshot)loadEvent(saved);
    drawTargets();
    const rangeKey=range.x0+':'+range.x1;
    if(viewRangeKey!==rangeKey){
      viewRangeKey=rangeKey;
      $('fwSurveyFrom').value=range.x0;
      $('fwSurveyTo').value=range.x1;
      $('fwSurveyCount').value=model.profile.n;
      surveyControls.forEach(control=>control.sync());
      if(editing===null)loadEvent(null);
    }
    $('fwFaultExtendLabel').hidden=!model.contactConfig;
    recordEventList();
    queuePresentation();
  }

  function pixel(e){const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];}
  function pointHit(points,e){
    const a=plot(),[px,py]=pixel(e),offset=mode==='stations'?getModel().obsHeight:0;
    let index=-1,best=9;
    points.forEach(([x,z],i)=>{
      const d=Math.hypot(a.X(x)-px,a.Y(z-offset)-py);
      if(d<best){best=d;index=i;}
    });
    return index;
  }
  function world(e,frame=plot()){
    const raw=mode==='events'?frame.inv(...pixel(e)):editPoint(e,frame);
    if(mode==='stations')raw[1]+=getModel().obsHeight;
    return raw.map(v=>+v.toFixed(7));
  }
  function down(e){
    if(mode==='body')return false;
    const a=plot();
    if(e.button!==0||!a)return true;
    const [px,py]=pixel(e);
    if(px<a.left||px>a.left+a.pw||py<a.top||py>a.top+a.ph)return true;
    if(mode==='events'){if(traceDraft)markFaultPoint(world(e));else eventHit(e,a);return true;}
    if(mode==='result'||mode==='layers')return true;
    const points=P.clone(coordinates(getModel()));
    let index=pointHit(points,e);
    let modified=false;
    if(index<0){
      const p=world(e);
      if(mode==='surface'&&points.some(q=>q[0]===p[0])){say('地表同一个 x 只能有一个节点。可拖动原节点。');return true;}
      index=points.length;
      points.push(p);
      modified=true;
    }
    activePoint=index;
    if(!modified)refreshPoint();
    gesture={points,index,modified,frame:a};
    canvas.setPointerCapture(e.pointerId);
    redraw();
    return true;
  }
  function move(e){
    if(mode==='body')return false;
    if(mode==='events'){if(!traceDraft)moveEventHandle(e);return true;}
    if(!gesture)return true;
    const next=world(e,gesture.frame);
    gesture.points[gesture.index]=next;
    say('x = '+next[0]+' m · z = '+(mode==='stations'?+(next[1]-getModel().obsHeight).toFixed(7):next[1])+' m');
    gesture.modified=true;
    redraw();
    return true;
  }
  function up(cancel=false){
    if(mode==='body')return false;
    if(mode==='events'&&eventGesture){
      const g=eventGesture;eventGesture=null;
      if(cancel)writeGesture(g.event);
      else if(g.modified&&editing)saveEvent();
      else queuePresentation();
      return true;
    }
    if(gesture){
      const {points,modified}=gesture;
      gesture=null;
      if(!cancel&&modified){
        const current=points[activePoint];
        if(mode==='surface')points.sort((a,b)=>a[0]-b[0]);
        activePoint=Math.max(0,points.indexOf(current));
        applyCoordinates(points,mode);
      }
      redraw();
    }
    return true;
  }
  function remove(e){
    if(mode==='body')return false;
    if(mode==='events'){removeEventPoint(e);return true;}
    if(['result','layers'].includes(mode))return true;
    const points=P.clone(coordinates(getModel())),i=pointHit(points,e);
    if(i>=0&&points.length>2){points.splice(i,1);applyCoordinates(points);}
    else if(i>=0)say('请至少保留两个点。');
    return true;
  }
  function markFaultPoint(point){
    if(traceDraft.length===2)traceDraft=[];
    traceDraft.push(point);
    if(traceDraft.length===2){
      const [[a,za],[b,zb]]=[...traceDraft].sort((a,b)=>a[1]-b[1]);
      const dz=zb-za,dx=b-a;
      let dip=Math.atan2(dz,dx)*180/Math.PI;
      if(dip>90)dip-=180;
      if(Math.abs(dip)<1){traceDraft.pop();say('两点的深度差过小，请选择第二个点。');return;}
      $('fwFaultX').value=+(a-dx*za/dz).toFixed(6);
      $('fwFaultDip').value=+dip.toFixed(6);
      traceDraft=null;refreshSliders();queuePresentation();
      say('已读取断层位置与倾角。可以拖动手柄继续调整。');
    }
    redraw();
  }
  function draftPoints(which){return mode===which?(gesture?.points||pointPreview):null;}

  return {sync,down,move,up,remove,draftPoints,
    mode:()=>mode,setMode,lockedRange:()=>gesture?.frame.range||eventGesture?.frame.range,faultDraft:()=>traceDraft,
    presentation:()=>mode==='events'&&presentation?.source===getModel()?presentation:null,insertEventPoint,queuePresentation,
    selectedPoint:()=>activePoint,stationDraft,
    effective:()=>mode==='result'||mode==='events'&&$('fwEventPreview').checked};
};
