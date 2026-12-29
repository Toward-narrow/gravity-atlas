/* Offline ablations and out-of-sample checks for the compact split hypothesis. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
global.window=global;
const F=global.ForwardPhysics=require('../forward-physics.js');
require('../forward-profile-model.js');
require('../inversion-physics.js');
require('../inversion-linked.js');
require('../inversion-boundary.js');
require('../inversion-focus.js');
const H=FocusedProfile,P=InversionPhysics,L=LinkedProfile,B=BoundaryProfile;
const base=path.resolve(__dirname,'../..'),dir=path.join(base,'重磁实验'),out=path.join(base,'output','聚焦与错断反演');
fs.mkdirSync(out,{recursive:true});
const save=(file,s)=>fs.writeFileSync(path.join(out,file),s);
const read=file=>fs.readFileSync(file,'utf8').replace(/^\ufeff/,'');
const csv=(file,rows)=>save(file,'\ufeff'+rows.map(row=>row.join(',')).join('\n'));
const num=(v,p=2)=>Number.isFinite(v)?v.toFixed(p):'—';
const pct=v=>num(100*v,1)+'%';
const table=rows=>[rows[0],rows[0].map(()=>'---'),...rows.slice(1)].map(row=>'| '+row.join(' | ')+' |').join('\n');
function survey(folder){
  const [g,m]=['grav','mag'].map(name=>read(path.join(folder,name+'.dat')).trim().split(/\r?\n/).map(s=>s.trim().split(/\s+/).map(Number)));
  assert.equal(g.length,m.length);
  return g.map(([x,z,grav],i)=>{
    assert.equal(m[i][0],x);assert.equal(m[i][1],z);
    return {x,z,grav,mag:m[i][2]};
  });
}

const stats=[['版本','方法','匹配 / 多余','同号 IoU','边界均距 m','P95 m','中心 x MAE m','中心 z MAE m','密度峰值 MAE','重力 RMSE mGal','磁场 RMSE nT']];
const cuts=[['版本','编号','原 x₀','估计 x₀','原倾角','估计倾角','原断距','估计断距','撤去后误差增加']];
const checks=[['版本','工况','实际条数','旧命中','旧误报','新命中','新误报','新漏检','新解 x₀ / m']];
const holds=[['版本','留出组','截距 x₀ / m','未切分误差','错断解误差']];
const strip=p=>({x:p.d,z:p.z,grav:p.g,mag:p.dt});
const intercept=(t,d)=>t.x-t.slope*(t.z+d.datum);
async function invert(d){
  const before=await B.solve(d.points,231,.035);
  const after=await H.solve(d.points,231,.035,undefined,before.seed);
  return {before,after};
}
function compare(name,mode,events,d,before,after){
  const assign=xs=>{
    const used=new Set();
    for(const x of xs){
      const q=events.filter(t=>!used.has(t)).sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
      if(q&&Math.abs(q.x-x)<=20)used.add(q);
    }
    return [used.size,xs.length-used.size,events.length-used.size];
  };
  const old=before.zones.filter(t=>t.score>=.8).map(t=>t.x),now=after.faults.map(t=>intercept(t,d));
  checks.push([name,mode,events.length,...assign(old).slice(0,2),...assign(now),now.map(x=>num(x,1)).join(' / ')||'—']);
  console.log(checks.at(-1).join(' '));
}
// Independently recompute held-out observations from fitted polygons.
// Fit background and RMS scales exclusively on training stations.
const holdError=H.holdError;
async function run(name,folder,file){
  const raw=survey(folder),d=P.fromPoints(raw),{before,after}=await invert(d);
  const model=JSON.parse(read(path.join(folder,file)));
  const {profile}=await F.compute(model);
  assert.equal(profile.length,87);
  profile.map(strip).forEach((p,i)=>Object.keys(p).forEach(k=>assert.ok(Math.abs(p[k]-raw[i][k])<1e-8)));
  const refs=L.truth(model).slice(0,6);
  const individual=[['方法','原编号','原面积','反演面积','水平偏差','垂直偏差','密度峰值偏差']];
  for(const [label,fit] of [['上版边界联合',before],['紧凑体不切分',after.intact],['聚焦错断联合',after]]){
    const {grid,model:values}=fit.grav,score=L.boundaryScore(model,grid,values,d.datum);
    const m=L.match(L.detect(grid,values,d.datum),refs,'grav',model.domain.width*.05);
    const rmse=key=>P.rms(fit[key].predicted.map((v,i)=>v-raw[i][key]));
    stats.push([name,label,m.hits+' / '+m.extra,pct(score.iou),num(score.mean),num(score.p95),num(m.x),num(m.z),num(m.value,3),num(rmse('grav'),6),num(rmse('mag'),4)]);
    for(const row of m.rows)individual.push([label,row.id,row.ref.area,row.target?.area,row.dx,row.dz,row.dv]);
  }
  csv(name+'各体对照.csv',individual);
  csv(name+'回算.csv',[['x','z','g','g旧','g连续','g新','磁','磁旧','磁连续','磁新'],...raw.map((p,i)=>[p.x,p.z,...['grav','mag'].flatMap(k=>[p[k],before[k].predicted[i],after.intact[k].predicted[i],after[k].predicted[i]])])]);
  after.faults.forEach((t,k)=>{
    const x=intercept(t,d),e=model.events.slice().sort((a,b)=>Math.abs(a.x-x)-Math.abs(b.x-x))[0];
    cuts.push([name,'D'+(k+1),e.x,num(x),e.dip,num(t.dip*Math.sign(t.slope||1),1),e.throw,num(Math.abs(t.throw)),pct(t.penalty)]);
  });
  save(name+'拟合参数.json',JSON.stringify({
    positions:'x,z 向下为正，米。throw 为右侧相对左侧的垂直错移，slope 为 dx/dz',
    ratio:after.ratio,phaseRad:after.phase,values:after.values,
    polygons:after.polygons.map(q=>q.map(([x,z])=>[x,z+d.datum])),
    faults:after.faults.map(t=>({...t,z:t.z+d.datum,x0:intercept(t,d)}))
  },null,2));
  compare(name,'原始 DAT',model.events,d,before,after);
  for(const [label,events,noise,seed] of [
    ['无断层',[]],['仅 F1',model.events.slice(0,1)],['仅 F2',model.events.slice(1)],
    ['向内移 30 m',model.events.map((e,i)=>({...e,x:e.x+(i?-30:30)}))],
    ['向外移 15 m',model.events.map((e,i)=>({...e,x:e.x+(i?15:-15)}))],
    ['噪声 1%',model.events,1],['噪声 3%',model.events,3],['噪声 5%',model.events,5],
    ['噪声 3% 换种子',model.events,3,97]]){
    const f=await F.compute({...model,events,noise:noise||0,seed:seed||7});
    const data=P.fromPoints(f.profile.map(strip)),q=await invert(data);
    compare(name,label,events,data,q.before,q.after);
  }
  for(let k=0;k<5;k++){
    const kept=raw.map((_,i)=>i).filter(i=>!i||i===raw.length-1||i%5!==k);
    const fit=await H.solve(kept.map(i=>d.points[i]),231,.035);
    holds.push([name,k+1,fit.faults.map(t=>num(intercept(t,d),1)).join(' / ')||'—',pct(holdError(fit.intact,d,kept)),pct(holdError(fit,d,kept))]);
  }
}
async function main(){
  await run('含层',dir,'线性同源六体_双断层.json');
  await run('无层',path.join(dir,'无层六体_双断层'),'无层六体_双断层.json');
  csv('优化对照.csv',stats);csv('断层估计.csv',cuts);csv('工况检验.csv',checks);csv('留站检验.csv',holds);
  const noisy=checks.filter(a=>a[1].includes('噪声'));
  const count=k=>noisy.reduce((s,a)=>s+a[k],0);
  const pictures=['含层','无层'].flatMap(name=>{
    const file=name+'聚焦前后对照.png';
    return fs.existsSync(path.join(out,file))?['!['+name+'原模型、上版与新版]('+file+')']:[];});
  const noiseText='加噪组共 '+count(2)+' 个原断层位置，上版中轴筛查命中 '+count(3)+' 个，严格断面检验通过且位置命中 '+count(5)+' 个。上版输出形状线索，新版检验带参数的局部断面，筛选强度不同。网页用虚线问号保留未通过错断检验的独立形状线索。没有橙色断面时，应同时查看边界联合，不能据此排除断层。';
  save('聚焦与错断复算.md',[
    '# 六体双断层 · 聚焦与错断联合反演',
    '原始试验只读取 87 站的 x、z、重力和磁异常。两场去均值并按各自 RMS 归一。沿用 231 m 底深、0.035 正则强度，耦合系数和相位由数据估计。先求解，再读取 JSON 核对原始正演、轮廓与断层。正演逐站差异均小于 10⁻⁸。',
    '## 新旧边界对照',table(stats),...pictures,
    '用同样的 240 × 96 输出网格、25% 物性峰值门槛及 1 m 评价栅格。统计六个浅体，深部标志层不参与评分。边界距离为同号边界像素的双向最近距离，P95 为第 95 百分位。中心按物性绝对值及面积加权，按同号且水平距离不超过测线长 5% 一对一配对。密度单位为 g/cm³。',
    '## 局部错断解',table(cuts),
    '每个紧凑体允许沿独立直线切分。切分位置、斜率、错移、形状和物性共同拟合，未指定断层数量、位置或倾角。先筛查错移达到拟合半厚 55% 的分区。逐条撤去并重拟合其他参数，要求两通道误差都上升、联合归一化 RMS 至少上升 10%、正则化目标也变差，并复核错移至少为半厚的 45%。不满足时删除证据较弱的切分再检验。另拟合整条剖面均连续的解作对照。',
    'x₀ 为拟合直线外推至 z=0 的横坐标，倾角单位为度，正负分别表示向右和向左倾斜，断距为垂直分量的绝对值，距离单位均为 m。误差增加为撤去单条并重新优化后的联合归一化 RMS 相对增幅。这一指标不等于断层存在的概率。',
    '## 变化工况',table(checks),noiseText,
    '按 x₀ 相差不超过 20 m 计为位置命中。上版使用错移指标 ≥0.80 的中轴位置，无断面参数。平移、增删断层后都重新正演。各档噪声使用相对乘性噪声，种子 7，换种子用 97。仅有单条或移位时会漏检，不能据此排除断层。',
    '## 五组留站回算',table(holds),
    '固定两个端点，将其余测点按序号轮流留出约五分之一。每次从头估参，用各自训练站的背景和标准化尺度预测留出站。百分比为两个通道归一化残差合并后的 RMS。没有切分时两种解相同。各轮截距漂移反映采样敏感性。',
    '## 解释限制',
    '两个场近似同源、物性比例一致，并假定异常体紧凑且尺度相近。新算法未恢复连续标志层。错断只描述局部，不能外推断层延深或连通性。模型样式及参数参考了本组算例，留站检验也来自同一测区。该结果不代表未知测区的准确率。',
    '在地球引力目录运行 `node scripts/check-focus.cjs` 可复算指标、拟合参数和逐站数据。'
  ].join('\n\n')+'\n');
  console.log(table(stats),table(cuts),table(holds));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
