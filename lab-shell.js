/* Shared navigation and route lifecycle. Classic scripts keep file:// support. */
'use strict';
window.LabShell=(()=>{
  const body=document.body, host=document.currentScript.dataset.page;
  const integrated=host==='index',routed=integrated||host==='forward';
  const pages={
    gravity:['重力实验','M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18'],
    magnetic:['磁场时光机','M3 4v9a9 9 0 0 0 18 0V4h-5v9a4 4 0 0 1-8 0V4zM3 8h5m8 0h5'],
    survey:['测线设计','M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16'],
    forward:['重磁正演','m2 8 10-5 10 5-10 5z M2 12l10 5 10-5 M2 16l10 5 10-5'],
    continuation:['数据处理','M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4h4v4H7zM13 10h4v4h-4zM9 16h4v4H9z'],
    inversion:['重磁反演','M3 4v16h18M6 14l4-6 4 4 7-8']
  };
  const resources={'regular-bodies':'规则体图册','body-comparisons':'三分量对比','survey-report':'测线解译报告'};
  const steps={
    gravity:[['全球重力场','.workspace'],['物理因素','.factor-lab'],['贡献与剖面','.analysis-grid'],['矢量与自转','.below'],['纬度曲线','.latitude-panel']],
    magnetic:[['北极迁移','.mag-hero'],['年份控制','.mag-timeline'],['地磁曲线','.mag-analysis'],['自定义系数','.mag-extra'],['模型说明','.mag-extra:last-child']],
    survey:[['地下模型','#svModel'],['测网编辑','#svDesign'],['平面图对比','#svCompare'],['测线解译','#svInterpret'],['预算与导出','#svSummary'],['计算说明','.sv-details']],
    continuation:['数据预处理','上下延拓','导数计算','磁场转换','场源分离','频谱滤波'].map(s=>[s,'#ctControls']),
    inversion:[['反演参数','#inv-modes'],['反演结果','#inv-line:not([hidden]) #inv-modelComparison, #inv-volume:not([hidden]) #vm-fit'],['对照分析','#inv-line:not([hidden]) #inv-review, #inv-volume:not([hidden]) #vm-model'],['观测与回算','#inv-line:not([hidden]) .comparison, #inv-volume:not([hidden]) #vm-fit'],['计算原理','#inversionLab .methods']],
    forward:[['模型与文件','.fw-bar'],['磁性与约束','.fw-magnetic'],['几何编辑','.fw-grid'],['剖面对比','#fwCurveCard'],['导出','.fw-export']],
    'regular-bodies':[['实验设置','.screen-head'],['二维验证','#rbPage2'],['三维场图','#rbPage3']],
    'body-comparisons':[['实验设置','.screen-head'],['台阶','#bcPage-step'],['水平圆柱','#bcPage-horizontal-cylinder'],['铅垂柱','#bcPage-column'],['脉状体','#bcPage-vein'],['长方体','#bcPage-box'],['解读','.answer-box']]
  };
  const kernel=['gravity-spatial','forward-geology','forward-physics'];
  const manifest={
    gravity:['land','physics','vendor/astronomy','geoid-data','elevation-samples','factors','app','upgrade','world-factors','data/terrain-overview','terrain','data/global-field-data','global-field'],
    magnetic:['land','data/igrf14-data','magnetic-physics','magnetic'],
    survey:['survey-physics','survey','survey-designer'],
    forward:[...kernel,'forward-terrain','matlab/forward-matlab-source','regular-bodies-cases','traditional-2d-physics','traditional-2d','forward-controls','forward-event-view','forward-ground','forward-section','joint-plot','joint-studio','forward'],
    continuation:['continuation-physics','processing-physics','continuation-figure','continuation'],
    inversion:[...kernel,'forward-profile-model','inversion-physics','inversion-linked','inversion-boundary','inversion-focus','inversion-cases','inversion-volume','processing-physics','inversion-layout','inversion-maps','inversion']
  };
  const scripts=new Map(), hooks={};
  if(host==='forward')for(const name of kernel)scripts.set(name,Promise.resolve());
  function script(file){
    if(!scripts.has(file))scripts.set(file,new Promise((resolve,reject)=>{
      const node=document.createElement('script');
      node.src=file+'.js';
      node.onload=resolve;
      node.onerror=()=>{scripts.delete(file);node.remove();reject(Error('无法加载 '+file+'.js'));};
      document.head.append(node);
    }));
    return scripts.get(file);
  }
  async function load(name){
    for(const file of manifest[name])await script(file);
  }
  function route(){
    const hash=location.hash.slice(1).split('=')[0];
    if(hash==='processing')return 'continuation';
    if(host==='forward')return ['continuation','inversion'].includes(hash)?hash:'forward';
    if(hash.startsWith('sv'))return 'survey';
    return Object.hasOwn(pages,hash)?hash:'magnetic';
  }
  const svg=path=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  const nav=document.createElement('div');
  nav.id='labBar';
  nav.innerHTML=`<div class="lab-top">
    <a class="lab-brand" href="index.html#magnetic">${svg('M2 12h4l4-9 4 18 4-9h4')}重磁实验室</a>
    <nav aria-label="实验室切换">${Object.entries(pages).map(([k,[label,icon]])=>`<button data-atlas-mode="${k}">${svg(icon)}${label}</button>`).join('')}</nav>
    <button class="lab-search" aria-label="搜索功能与图册">${svg('M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6')}<span>搜索功能</span><kbd>Ctrl K</kbd></button>
    <details><summary>图册与报告 ▾</summary><div>${Object.entries(resources).map(([k,v])=>`<a href="${k}.html">${v}</a>`).join('')}</div></details>
    </div><div class="lab-steps"></div>`;
  const theory=document.getElementById('theoryBtn');
  if(theory)nav.querySelector('.lab-top').append(theory);
  body.prepend(nav);
  const items=nav.querySelector('.lab-steps'),menu=nav.querySelector('details');
  const notice=document.createElement('div');
  notice.id='labNotice';notice.setAttribute('role','status');notice.hidden=true;nav.after(notice);
  const dialog=document.createElement('dialog');
  dialog.id='labSearch';
  dialog.innerHTML='<form method="dialog"><input type="search" placeholder="查找实验、工具、图册…" aria-label="搜索功能" autocomplete="off"><button type="button" aria-label="关闭搜索">×</button></form><div></div>';
  body.append(dialog);
  const input=dialog.querySelector('input'),list=dialog.querySelector('div');
  let active='',epoch=0,resizeId=0,pendingStep=null,scrollId=0;
  function go(name,i){
    if(Object.hasOwn(resources,name)&&name!==host){
      location.href=name+'.html'+(i==null?'':'?section='+i);
      return;
    }
    if(name===active&&i!=null){jump(i);return;}
    if(!integrated&&!(host==='forward'&&['forward','continuation','inversion'].includes(name))){
      if(name===host){window.scrollTo(0,0);return;}
      location.href='index.html'+(i==null?'':'?section='+i)+'#'+name;
      return;
    }
    pendingStep=i;
    if(name===active){window.scrollTo(0,0);return;}
    location.hash=name;
  }
  function jump(i){
    const target=steps[active]?.[i];
    if(!target)return;
    if(active==='continuation'){
      hooks[active]?.tool(i);
      window.scrollTo(0,0);
      return;
    }
    if(active==='forward'&&body.classList.contains('js-active'))document.getElementById('jsAdvanced').click();
    const node=document.querySelector(target[1]);
    if(node?.tagName==='DETAILS')node.open=true;
    if(!i)window.scrollTo(0,0);
    else node?.scrollIntoView({block:'start'});
  }
  function highlight(){
    scrollId=0;
    let current=0;
    if(active==='continuation')return;
    const edge=nav.offsetHeight+55;
    for(const [i,[,selector]] of (steps[active]||[]).entries()){
      const node=document.querySelector(selector);
      if(node?.offsetWidth&&node.getBoundingClientRect().top<=edge)current=i;
    }
    for(const [i,node] of [...items.children].entries())node.setAttribute('aria-current',i===current?'location':'false');
  }
  function sectionLinks(name){
    items.replaceChildren();
    for(const [i,[label]] of (steps[name]||[]).entries()){
      const button=document.createElement('button');
      button.textContent=label;
      if(name==='continuation'){
        button.dataset.process=i;
        button.setAttribute('aria-pressed',String(i===hooks[name]?.selected()));
      }
      button.onclick=()=>jump(i);items.append(button);
    }
    highlight();
  }
  function search(){
    const query=input.value.toLowerCase().trim();
    list.replaceChildren();
    for(const [name,title] of [...Object.entries(pages).map(([k,[v]])=>[k,v]),...Object.entries(resources)]){
      const labels=[title,...(steps[name]||[]).map(([s])=>title+'  /  '+s)];
      labels.forEach((text,i)=>{
        const extra=name==='continuation'?['','改正 去噪 中值 调平','上延 下延 向上延拓 向下延拓','梯度 倾角','化极 化赤 rtp','区域场 剩余场 趋势','低通 高通 带通 功率谱'][i]:'';
        if(query?!(text+' '+extra).toLowerCase().includes(query):i>0)return;
        const b=document.createElement('button');
        b.textContent=text;b.onclick=()=>{dialog.close();go(name,i?i-1:null);};list.append(b);
      });
    }
    if(!list.children.length)list.textContent='没有匹配项，请尝试“测网”或“剖面”。';
  }
  function openSearch(){menu.open=false;input.value='';search();dialog.showModal();input.focus();}
  input.oninput=search;
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.querySelector('form').onsubmit=e=>{e.preventDefault();list.firstElementChild?.click();};
  nav.querySelector('.lab-search').onclick=openSearch;
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openSearch();}
    if(e.key==='Escape')menu.open=false;
    if(dialog.open&&['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault();
      const nodes=[input,...list.children],i=nodes.indexOf(document.activeElement);
      nodes[(i+nodes.length+(e.key==='ArrowDown'?1:-1))%nodes.length].focus();
    }
  });
  document.addEventListener('click',e=>{if(!menu.contains(e.target))menu.open=false;});
  nav.querySelectorAll('[data-atlas-mode]').forEach(b=>b.onclick=()=>go(b.dataset.atlasMode));
  window.addEventListener('scroll',()=>{if(!scrollId)scrollId=requestAnimationFrame(highlight);},{passive:true});
  window.addEventListener('resize',()=>{
    cancelAnimationFrame(resizeId);
    resizeId=requestAnimationFrame(()=>hooks[active]?.resize?.());
  });
  async function activate(){
    const name=routed?route():host,version=++epoch;
    const url=new URL(location.href);
    const step=!active&&url.searchParams.has('section')?Number(url.searchParams.get('section')):pendingStep;
    pendingStep=null;
    if(name!==active)hooks[active]?.leave?.();
    active=name;
    if(routed)body.dataset.atlas=name;
    nav.querySelectorAll('[data-atlas-mode]').forEach(b=>{
      const selected=b.dataset.atlasMode===name;
      b.setAttribute('aria-pressed',String(selected));
      if(selected&&b.parentElement.scrollWidth>b.parentElement.clientWidth)b.parentElement.scrollLeft=b.offsetLeft-16;
    });
    if(routed){
      document.title=pages[name][0]+' · 重磁实验室';
      body.setAttribute('aria-busy','true');
      notice.textContent='正在载入'+pages[name][0]+'…';notice.hidden=false;
      try{
        if(host!=='forward'||name!=='forward')await load(name);
        if(version!==epoch)return;
        const foot=document.querySelector('main>footer');
        if(foot)foot.parentNode.append(foot);
        const info={
          gravity:['WGS‑84 多因素重力实验','参考场与局部理想化模型'],
          magnetic:['IGRF-14 地磁场','2030 年后为情景外推'],
          survey:['测线设计与采样比较','合成场 · 2000 × 2000 × 1000 m'],
          forward:['重磁正演','二维与三维模型'],
          continuation:['重磁数据处理与转换','z 向下为正 · 距离单位 m'],
          inversion:['重磁反演','二维剖面与三维测网反演']
        };
        foot?.querySelectorAll('span').forEach((el,i)=>el.textContent=info[name][i]||'');
        body.removeAttribute('aria-busy');notice.hidden=true;
        hooks[name]?.enter?.();
        if(host==='forward'&&name==='forward')window.ForwardLab.render();
      }catch(e){
        if(version!==epoch)return;
        notice.textContent=e.message+'。请检查本地文件后重试。';
        const retry=document.createElement('button');retry.textContent='重试';retry.onclick=activate;notice.append(retry);
        return;
      }
    }
    sectionLinks(name);
    if(step!=null&&Number.isInteger(step))jump(step);
    else if(!routed||host==='forward'&&location.hash==='#fwCurveCard')return;
    else if(name==='survey'&&location.hash.startsWith('#sv'))document.getElementById(location.hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0,0);
  }
  if(routed)window.addEventListener('hashchange',activate);
  async function sendInversion(transfer){
    if(document.fullscreenElement)await document.exitFullscreen();
    history.pushState({forwardProfile:transfer},'','#inversion=forward');
    window.dispatchEvent(new Event('hashchange'));
  }
  const api={load,sendInversion,bind(name,handlers){hooks[name]=handlers;}};
  queueMicrotask(activate);
  return api;
})();
