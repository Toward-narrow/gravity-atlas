/* node scripts/check-boundary.cjs
   Blind passes receive only four numeric columns and common numerical controls.
   Ground truth is opened for scoring, forward controls and the known-slope baseline. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
global.window=global;
const F=global.ForwardPhysics=require('../forward-physics.js');
require('../forward-profile-model.js');
require('../inversion-physics.js');
require('../inversion-linked.js');
require('../inversion-boundary.js');
const P=InversionPhysics,L=LinkedProfile,B=BoundaryProfile;
const base=path.resolve(__dirname,'../..'),dir=path.join(base,'重磁实验'),out=path.join(base,'output','重磁边界联合反演');
fs.mkdirSync(out,{recursive:true});
const save=(file,s)=>fs.writeFileSync(path.join(out,file),s);
const read=file=>fs.readFileSync(file,'utf8').replace(/^\ufeff/,'');
const csv=(file,rows)=>save(file,'\ufeff'+rows.map(row=>row.join(',')).join('\n'));
const num=(v,p=2)=>Number.isFinite(v)?v.toFixed(p):'—';
const pct=v=>num(100*v,1)+'%';
const table=rows=>[rows[0],rows[0].map(()=>'---'),...rows.slice(1)].map(row=>'| '+row.join(' | ')+' |').join('\n');
const measurements=[['版本','方法','浅体匹配','额外区','IoU','边界均距_m','边界P95_m','中心X_MAE_m','中心Z_MAE_m','重力RMSE_mGal','磁场RMSE_nT']];
const controls=[['版本','试验','原断层数','候选数','命中','误报','漏检','候选中心_m','候选指标']];
const rows=[['版本','方法','识别 / 多余','同号 IoU','边界均距 m','边界 P95 m','中心 x / z MAE m','重力 RMSE mGal','磁场 RMSE nT']];
const notes=[],bands=[],cut=.8;
function survey(folder){
  const [g,m]=['grav','mag'].map(name=>read(path.join(folder,name+'.dat')).trim().split(/\r?\n/).map(s=>s.trim().split(/\s+/).map(Number)));
  assert.equal(g.length,m.length);
  return g.map(([x,z,grav],i)=>{
    assert.equal(m[i][0],x);assert.equal(m[i][1],z);
    return {x,z,grav,mag:m[i][2]};
  });
}
function solve(data){
  return B.solve(data.points,Math.round((data.points.at(-1).x-data.points[0].x)*.32),.035);
}
function screen(name,label,fit,model){
  const events=model.events,used=new Set(),candidates=fit?.zones.filter(t=>t.score>=cut)||[];
  for(const t of candidates){
    const e=events.filter(q=>!used.has(q)).sort((a,b)=>Math.abs(a.x-t.x)-Math.abs(b.x-t.x))[0];
    if(e&&Math.abs(e.x-t.x)<=20)used.add(e);
  }
  controls.push([name,label,events.length,candidates.length,used.size,candidates.length-used.size,events.length-used.size,
    candidates.map(t=>num(t.x,1)).join(' / ')||'—',candidates.map(t=>num(t.score)).join(' / ')||'—']);
  console.log(controls.at(-1).join(' '));
}
async function run(name,folder,json){
  const raw=survey(folder),d=P.fromPoints(raw),blind=await solve(d);
  const model=JSON.parse(read(path.join(folder,json)));
  const {profile}=await F.compute(model);
  const errors=raw.map(({x,z,grav,mag},i)=>{
    const p=profile[i];
    assert.ok(Math.abs(p.d-x)<1e-7&&Math.abs(p.z-z)<1e-7);
    return [Math.abs(p.g-grav),Math.abs(p.dt-mag)];
  });
  const err=[0,1].map(i=>Math.max(...errors.map(a=>a[i])));
  assert.ok(err.every(v=>v<1e-9));
  const refs=L.truth(model).slice(0,6),tolerance=model.domain.width*.05;
  const grid=P.gridFor(d,231,72,24);
  const known=P.projectField(P.fromPoints(raw),model.field);
  const old=L.linked(d.points,grid,2*known.angle*Math.PI/180,known.factor*model.field.strength/(400*Math.PI*model.linear.a),.035);
  const estimated=L.linked(d.points,grid,blind.phase,blind.ratio,.035);
  const byBody=[['方法','编号','原中心x','反演中心x','水平偏差','原中心z','反演中心z','深度偏差','原面积','反演面积','原密度差','反演峰值']];
  for(const [method,fit] of [['原同源联合',old],['观测估参网格',estimated],['边界联合',blind]]){
    const a=fit.grav,g=a.grid||grid;
    const s=L.boundaryScore(model,g,a.model,d.datum),m=L.match(L.detect(g,a.model,d.datum),refs,'grav',tolerance);
    const [rg,rm]=['grav','mag'].map(f=>P.rms(fit[f].predicted.map((v,i)=>v-d.points[i][f])));
    rows.push([name,method,m.hits+' / '+m.extra,pct(s.iou),num(s.mean),num(s.p95),num(m.x)+' / '+num(m.z),num(rg,6),num(rm,4)]);
    measurements.push([name,method,m.hits,m.extra,s.iou,s.mean,s.p95,m.x,m.z,rg,rm]);
    m.rows.forEach(({id,ref:r,target:t,dx,dz})=>byBody.push([method,id,r.x,t?.x,dx,r.z,t?.z,dz,r.area,t?.area,r.grav,t?.value]));
  }
  csv(name+'逐体.csv',byBody);
  csv(name+'逐站.csv',[['x_m','z_m','观测_mGal','旧解_mGal','新解_mGal','观测_nT','旧解_nT','新解_nT'],
    ...raw.map((p,i)=>[p.x,p.z,p.grav,old.grav.predicted[i],blind.grav.predicted[i],p.mag,old.mag.predicted[i],blind.mag.predicted[i]])]);
  save(name+'边界.json',JSON.stringify({ratio:blind.ratio,phaseRad:blind.phase,datum:d.datum,
    polygonsXZ:blind.polygons.map(q=>q.map(([x,z])=>[x,z+d.datum])),zones:blind.zones.map(t=>({...t,z:t.z+d.datum}))},null,2));
  notes.push(name+'重新正演和 DAT 的逐站最大差为 '+err[0].toExponential(2)+' mGal、'+err[1].toExponential(2)+' nT。观测估计的有效比例为 '+num(blind.ratio,4)+' (A/m)/(g/cm³)，相位为 '+num((blind.phase*180/Math.PI+360)%360)+'°。');
  screen(name,'原始 DAT',blind,model);
  const trials=await B.repeat(d.points,231,.035);
  const hits=B.stability(blind.zones.filter(t=>t.score>=cut),trials,cut,model.domain.width*.03);
  notes.push(name+'保留端点，轮流去掉每五个中间测点中的一组，五次中 '+trials.filter(Boolean).length+' 次出解。按测线长 3% 的水平容差一对一复核，'+hits.map((n,i)=>'C'+(i+1)+' 复现 '+n+'/5').join('，')+'。复现只表示对抽站的稳定程度。');
  for(const [i,t] of blind.zones.filter(t=>t.score>=cut).entries()){
    const e=model.events.slice().sort((a,b)=>Math.abs(a.x-t.x)-Math.abs(b.x-t.x))[0];
    const z=t.z+d.datum,x=e.x+z/Math.tan(e.dip*Math.PI/180);
    bands.push([name,'C'+(i+1),num(t.score),num(t.x),num(z),num(e.x),num(t.x-e.x),num(x),num(t.x-x)]);
  }
  for(const [label,events,noise,seed] of [
    ['无断层',[]],['仅 F1',model.events.slice(0,1)],['仅 F2',model.events.slice(1)],
    ['平移双断层',model.events.map((e,j)=>({...e,x:e.x+(j?-30:30)}))],
    ['噪声 1%',model.events,1],['噪声 3%',model.events,3],['噪声 5%',model.events,5],
    ['噪声 3% 换种子',model.events,3,97]]){
    const variant={...model,events,noise:noise||0,seed:seed||7};
    const forward=await F.compute(variant);
    const points=forward.profile.map(({d:x,z,g:grav,dt:mag})=>({x,z,grav,mag}));
    let fit;
    try{fit=await solve(P.fromPoints(points));}
    catch(e){notes.push(name+' '+label+' 未出解，计为无候选。'+e.message);}
    screen(name,label,fit,variant);
  }
}
async function main(){
  await run('含层',dir,'线性同源六体_双断层.json');
  await run('无层',path.join(dir,'无层六体_双断层'),'无层六体_双断层.json');
  csv('方法对比.csv',measurements);csv('断层对照.csv',controls);
  const b=[['版本','候选','指标','候选 x','评估 z','原 x₀','差 x₀','同深原 x','同深差'],...bands];
  csv('候选定位.csv',b);
  save('复算报告.md',[
    '# 重磁边界联合反演与断层候选检验',
    '两组各 87 站。新解只接收 grav.dat、mag.dat 中的 x、z、重力和磁异常，保留不等距站位和高程。按通道去均值、均方根归一，拟合后补回常量背景。先完成求解，再读取对应 JSON 计算真值和构造对照。底深按测线长度的 32% 取整为 231 m，正则强度 0.035。',
    '## 边界恢复',table(rows),
    '原同源联合使用真实物性斜率与地磁方向。观测估参网格沿用原 72 × 24 网格和算法，改用观测估计的耦合系数与相位。新版用等效源估计两场耦合，从聚焦网格同号分区初始化，联合拟合紧凑体的 24 顶点连续轮廓、物性和局部形变，未指定体数和断层数。回算使用多边形解析核，形状评价使用网页导出的 240 × 96 网格。边界规则化牺牲了部分数据拟合精度。',
    '同一 1 m 像素栅格，取各解绝对峰值的 25%，仅统计六个浅体，排除原标志层。IoU 为同号交集面积除以并集面积。取四邻域边界像素，双向查找最近同号边界，合并距离求均值及 95 分位。中心按同号且水平偏差不超过测线长度 5% 一对一匹配。物性反演模型并未恢复连续标志层。',
    ...notes,'## 局部错移与断层候选',table(b),
    '坐标和差值单位为 m。候选 x 是局部错移的中轴，原 x₀ 是 z = 0 处断层截距。另按候选中轴深度 z 计算原断层位置，差值均为候选减原值。两种偏差都不能解释为独立反演的断层面误差。',
    '错移指标为中轴形变 tanh 项的无量纲绝对系数乘以宽厚比。阈值为 0.80，未指定候选数量。旧版网格没有盲检步骤，旧版的断前模型拟合不参与评分。',table(controls),
    '按候选与原断层 x₀ 相差不超过 20 m 一对一计数。筛选和位置判定门槛都是实验约定。平移试验将 F1 右移 30 m、F2 左移 30 m。乘性噪声沿用网页生成器，默认种子 7，换种子一行为 97。每行仅一次模拟。只保留一条断层时，断层作用后的整个剖面也会改变。',
    '## 解释范围','两场须近似同源、比例统一，几何先验为有限数量的紧凑体。选参、形状指标和阈值参考过这两组合成算例。已隔离求解输入，但这不是独立测区验证。倾斜、界面弯曲或相邻岩体也能造成错移信号。候选带只能用于排查，不能确认断层、断距或倾角。',
    '在地球引力目录下运行 `node scripts/check-boundary.cjs` 可复算表格与边界坐标。'
  ].join('\n\n')+'\n');
  console.log(table(rows));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
