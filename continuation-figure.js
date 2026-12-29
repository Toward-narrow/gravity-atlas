/* Self-contained, offline SVG. Both preview and PNG are drawn from this same vector figure. */
'use strict';
window.ContinuationFigure=(()=>{
  const P=window.ContinuationPhysics;
  const ink='#142f49',muted='#49627a',line='#d6e0e8',up='#007e83',down='#bd4c23';
  const names={g:['垂向重力异常','g_z','mGal','grav'],dt:['总场磁异常','ΔT','nT','mag']};
  const num=v=>String(+v.toPrecision(5));
  const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  function scale(lo,hi,n,pad=.07){
    const gap=(hi-lo||Math.max(Math.abs(hi),1))*(hi===lo ? .5 : pad);
    const a=lo-gap,b=hi+gap;
    const ideal=(b-a)/n,unit=10**Math.floor(Math.log10(ideal));
    const step=[1,2,2.5,5,10].find(f=>f*unit>=ideal)*unit;
    const ticks=[];
    for(let i=0,k=Math.ceil(a/step);i<=n+2&&(k+i)*step<=b;i++)ticks.push((k+i)*step);
    return {a,b,ticks};
  }
  function prepare(points,key,step){
    const m=P.prepare(points,points.length,key,step.damping);
    const d=Math.abs(step.h);
    const canDown=d<=m.maxDown||step.h<0;
    const fields={base:m.values,up:m.run(d,step.gain),down:canDown?m.run(-d,step.gain):null};
    if(Object.values(fields).some(v=>v&&!v.every(Number.isFinite)))throw Error('延拓值超出范围，请调整距离。');
    return {key,fields,regular:m.regular};
  }
  function render({points,step,sets,original},{view,reverse,markers,context,base,uniform}){
    const d=Math.abs(step.h),both=view==='both',pair=sets.length===2;
    const keys=both?['up','down']:[view];
    const colors={base:ink,up,down};
    const labels={base:original?'原场':'输入场',up:'上延 '+d+' m',down:'下延 '+d+' m'};
    const W=1240,L=105,R=1188,ph=pair?282:340,top=157;
    const zTop=top+(ph+75)*sets.length,zh=142,H=zTop+zh+127;
    const svg=[];
    const title=(pair?'重磁异常':names[sets[0].key][0])+(both?'上下延拓对比':view==='up'?'上延':'下延')+'剖面';
    const txt=(s,x,y,size=16,color=ink,anchor='start',weight=400)=>svg.push(
      `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(s)}</text>`);
    function rule(x,y,u,v,c=line,w=1,dash=''){
      svg.push(`<path d="M${x} ${y}L${u} ${v}" stroke="${c}" stroke-width="${w}" stroke-dasharray="${dash||'none'}"/>`);
    }
    function dot(x,y,r,stroke,fill='white',w=1.5){
      svg.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`);
    }
    svg.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Microsoft YaHei, Noto Sans CJK SC, Arial, sans-serif"><title>${esc(title)} · ${d} m</title><rect width="100%" height="100%" fill="white"/>`);
    const xs=points.map(p=>p.x),zs=points.map(p=>p.z),xmin=Math.min(...xs),xmax=Math.max(...xs);
    const X=x=>L+(reverse?xmax-x:x-xmin)/(xmax-xmin)*(R-L);
    const xt=scale(xmin,xmax,9,0).ticks;
    const accent=both?ink:colors[view];
    rule(49,31,49,86,accent,6);
    txt(title+'  ·  '+d+' m',69,53,30,ink,'start',700);
    txt([context,points.length+' 个测点','x = '+xmin+' ～ '+xmax+' m'].filter(Boolean).join('     /     '),70,84,16,muted);
    const visible=base?['base',...keys]:keys;
    let xx=R;
    for(const k of [...visible].reverse()){
      const width=k==='base'?labels.base.length*18:75+String(d).length*10;
      xx-=width;
      txt(labels[k],xx,59,17,colors[k],'start',600);
      rule(xx-53,53,xx-12,53,colors[k],k==='base'?2.4:3,k==='base'?'7 4':'');
      if(k!=='base'&&markers)dot(xx-32,53,3.2,colors[k]);
      xx-=84;
    }
    rule(46,102,1194,102,'#b4c7d4',1.3);
    function grid(y,h,values,invert=false){
      const {a,b,ticks}=scale(Math.min(...values),Math.max(...values),invert?5:7,invert ? .09 : .11);
      const Y=v=>y+(invert?v-a:b-v)/(b-a)*h;
      for(const x of xt)rule(X(x),y,X(x),y+h,line);
      for(const v of ticks){
        rule(L,Y(v),R,Y(v),v===0?'#99afbf':line,v===0?1.5:1);
        const t=String(+v.toPrecision(10));
        txt(t.length>9?v.toExponential(2):t,L-14,Y(v)+5,15,muted,'end');
      }
      svg.push(`<rect x="${L}" y="${y}" width="${R-L}" height="${h}" fill="none" stroke="#bccdda"/>`);
      return Y;
    }
    function curve(values,Y,k,width,dots){
      const path=Array.from(values,(v,i)=>(i?'L':'M')+X(xs[i]).toFixed(2)+' '+Y(v).toFixed(2)).join('');
      svg.push(`<path d="${path}" fill="none" stroke="${colors[k]}" stroke-width="${width}" stroke-dasharray="${k==='base'?'8 5':'none'}" stroke-linecap="round" stroke-linejoin="round"/>`);
      if(dots)values.forEach((v,i)=>dot(X(xs[i]),Y(v),points.length>180?1.3:2.55,colors[k],'white',1.45));
    }
    sets.forEach(({key,fields},idx)=>{
      const y=top+idx*(ph+75);
      const [name,symbol,unit]=names[key];
      const label=key==='g'?'g<tspan dy="5" font-size="14">z</tspan>':symbol;
      svg.push(`<text x="${L}" y="${y-17}" fill="${ink}" font-size="20" font-weight="600">${name}   ${label}<tspan dy="${key==='g'?-5:0}" font-weight="400" fill="${muted}" font-size="17">  / ${unit}</tspan></text>`);
      const extent=k=>num(Math.min(...fields[k]))+' ～ '+num(Math.max(...fields[k]));
      const scaleKeys=uniform?['base','up','down']:visible;
      const Y=grid(y,ph,scaleKeys.flatMap(k=>Array.from(fields[k])));
      if(both){
        txt('上延  '+extent('up')+' '+unit,R-310,y-17,16,up,'end',600);
        txt('下延  '+extent('down')+' '+unit,R,y-17,16,down,'end',600);
      }else{
        const v=fields[view],lo=Math.min(...v),hi=Math.max(...v);
        txt('最小值  '+num(lo)+'     /     最大值  '+num(hi)+'  '+unit,R,y-17,16,accent,'end',600);
      }
      for(const x of xt)txt(String(+x.toPrecision(10)),X(x),y+ph+22,14,muted,'middle');
      if(base)curve(fields.base,Y,'base',2.2,false);
      for(const k of [...keys].reverse())curve(fields[k],Y,k,3,markers);
    });
    txt('观测与延拓位置    z / m',L,zTop-17,19,ink,'start',600);
    txt('虚线为观测位置　·　z 向下为正',R,zTop-17,16,muted,'end');
    const levels={base:zs,up:zs.map(z=>z-d),down:zs.map(z=>z+d)};
    const Yz=grid(zTop,zh,['base',...keys].flatMap(k=>levels[k]),true);
    curve(zs,Yz,'base',2.2,false);
    for(const k of keys)curve(levels[k],Yz,k,2.5,false);
    for(const x of xt)txt(String(+x.toPrecision(10)),X(x),zTop+zh+25,15,muted,'middle');
    txt('水平坐标  x / m',(R+L)/2,H-68,18,ink,'middle',600);
    rule(46,H-48,1194,H-48,'#b4c7d4',1.2);
    const method=sets[0].regular?'频域延拓 · 镜像边界'+(view==='up'?'':' · 增益上限 '+step.gain+'×'):'二维等效源法 · 阻尼 '+step.damping;
    txt(method,48,H-19,15,muted);
    txt((view==='up'?'':'下延可能放大噪声     /     ')+(reverse?'x 从左至右递减':'x 从左至右递增'),1192,H-19,15,muted,'end');
    svg.push('</svg>');
    const file=(both?'up_dw':view==='up'?'up':'dw')+'_'+(pair?'grav_mag':names[sets[0].key][3]);
    return {svg:svg.join(''),W,H,file};
  }
  function mount(root,download){
    const box=document.createElement('dialog');
    box.id='ctFigureBox';
    box.setAttribute('aria-labelledby','cfTitle');
    box.innerHTML=`
      <div class="cf-bar"><h2 id="cfTitle">延拓场图</h2>
        <div class="ct-seg"><button data-cf="up">上延</button><button data-cf="down">下延</button><button data-cf="both">上下对比</button></div>
        <button id="cfPair"></button><input id="cfFile" type="file" hidden accept=".dat,.txt,.csv">
        <button id="cfClose" aria-label="关闭成图预览">×</button></div>
      <div class="cf-row"><input id="cfContext" maxlength="24" placeholder="测线或模型名称（选填）" aria-label="测线或模型名称">
        <label><input id="cfReverse" type="checkbox">x 递减</label>
        <label><input id="cfBase" type="checkbox" checked>叠加输入场</label>
        <label><input id="cfMarkers" type="checkbox" checked>测点标记</label>
        <label><input id="cfUniform" type="checkbox">上下延拓共用纵轴范围</label>
      </div>
      <div id="cfError" role="alert" hidden></div>
      <div id="cfPage" tabindex="0" role="button" aria-label="切换场图比例" title="单击放大或还原"></div>
      <div class="cf-bar"><small id="cfNote"></small><button id="cfSVG">导出 SVG</button><button id="cfPNG">导出高清 PNG</button></div>`;
    root.append(box);
    const el=id=>box.querySelector('#cf'+id);
    const buttons=[...box.querySelectorAll('[data-cf]')];
    let input,view,page,session=0;
    function error(e){
      el('Error').hidden=false;
      el('Error').textContent=e.message;
    }
    function draw(){
      const {sets,step}=input;
      const allowDown=!!sets[0].fields.down;
      for(const b of buttons){
        b.disabled=b.dataset.cf!=='up'&&!allowDown;
        b.setAttribute('aria-pressed',String(b.dataset.cf===view));
      }
      el('Uniform').parentElement.hidden=!allowDown||view==='both';
      el('Base').parentElement.hidden=view==='both';
      el('Pair').hidden=!input.original;
      el('Pair').textContent=sets.length>1?'移除第二通道':sets[0].key==='g'?'＋ 导入原磁场':'＋ 导入原重力场';
      el('Pair').title='选择同一测线的原始三列数据，按相同参数联合成图';
      page=render(input,{view,context:el('Context').value.trim(),base:view==='both'||el('Base').checked,
        uniform:allowDown&&el('Uniform').checked,markers:el('Markers').checked,reverse:el('Reverse').checked});
      el('Page').innerHTML=page.svg;
      el('Note').textContent=page.file+'.png · '+page.W*3+' × '+page.H*3+' px'+
        (!allowDown?'　当前距离超过下延上限':view==='both'?'　上下延拓共用同一输入场':'');
    }
    for(const b of buttons)b.onclick=()=>{view=b.dataset.cf;draw();};
    for(const n of box.querySelectorAll('.cf-row input'))n.oninput=draw;
    el('Page').onclick=()=>el('Page').classList.toggle('cf-zoom');
    el('Page').onkeydown=e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();el('Page').click();}
    };
    el('Close').onclick=()=>box.close();
    box.addEventListener('keydown',e=>e.stopPropagation());
    box.onclose=()=>{session++;input=page=null;el('Page').replaceChildren();};
    el('Pair').onclick=()=>{
      el('Error').hidden=true;
      if(input.sets.length>1){input.sets=[input.primary];draw();}
      else el('File').click();
    };
    el('File').onchange=async e=>{
      const f=e.target.files[0],ticket=session;
      e.target.value='';
      if(!f)return;
      try{
        if(f.size>2e6)throw Error('文件超过 2 MB。');
        const text=await f.text();
        if(ticket!==session)return;
        const key=input.primary.key==='g'?'dt':'g';
        const {points}=window.FieldProcessing.parse(text,key,false);
        if(points.length!==input.points.length||points.some((p,i)=>Math.abs(p.x-input.points[i].x)>1e-6||Math.abs(p.z-input.points[i].z)>1e-6))
          throw Error('两通道的测点数量、顺序及 x、z 坐标需一致。请选同一测线的原始场文件。');
        const second=prepare(points,key,input.step);
        input.sets=key==='g'?[second,input.primary]:[input.primary,second];
        el('Error').hidden=true;draw();
      }catch(e){error(e);}
    };
    const blobFor=s=>new Blob([s],{type:'image/svg+xml;charset=utf-8'});
    el('SVG').onclick=()=>download(blobFor(page.svg),'svg',page.file+'.svg');
    el('PNG').onclick=async()=>{
      const {svg,W,H,file}=page;
      const image=new Image(),url=URL.createObjectURL(blobFor(svg));
      el('PNG').disabled=true;
      try{
        image.src=url;
        await image.decode();
        const canvas=document.createElement('canvas');
        canvas.width=W*3;canvas.height=H*3;
        canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
        const blob=await new Promise(resolve=>canvas.toBlob(resolve));
        if(!blob)throw Error('生成图片失败，请尝试 SVG。');
        download(blob,'png',file+'.png');
      }catch(e){error(e);}
      finally{URL.revokeObjectURL(url);el('PNG').disabled=false;}
    };
    function open({points,key,step,original,reverse}){
      const primary=prepare(points,key,step);
      input={points,step,original,primary,sets:[primary]};
      view=step.h>0?'up':'down';
      el('Error').hidden=true;
      el('Page').classList.remove('cf-zoom');
      if(reverse!==undefined)el('Reverse').checked=reverse;
      draw();box.showModal();
    }
    return {open,close:()=>box.close()};
  }
  return {mount};
})();
