/* Run from any directory with Node. Uses original JSON and DAT pairs from 重磁实验. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
global.window=global;
const F=global.ForwardPhysics=require('../forward-physics.js');
const C=require('../continuation-physics.js'),T=require('../processing-physics.js');
require('../forward-profile-model.js');
require('../inversion-physics.js');
require('../inversion-linked.js');
require('../inversion-cases.js');
const P=InversionPhysics,L=LinkedProfile;
const base=path.resolve(__dirname,'../..'),out=path.join(base,'output','六体双断层复算');
fs.mkdirSync(out,{recursive:true});
const read=p=>fs.readFileSync(p,'utf8').replace(/^\ufeff/,'');
const write=(file,text)=>fs.writeFileSync(path.join(out,file),text);
const csv=(file,rows)=>write(file,'\ufeff'+rows.map(a=>a.join(',')).join('\n'));
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const num=(n,p=2)=>n.toFixed(p);
const rms=(fit,pts,f)=>P.rms(fit.predicted.map((v,i)=>v-pts[i][f]));
const jobs=[['含层','layer','','线性同源六体_双断层.json'],['无层','bare','无层六体_双断层','无层六体_双断层.json']];

// Compare signed masks on a common 1 m raster. No use of the recovered centres in the truth mask.
function overlap(model,grid,values,datum){
  const target=ForwardProfileModel.build(model,b=>b.id==='7'?0:b.rho-model.background);
  const layer=ForwardProfileModel.build(model,b=>b.id==='7'?b.rho-model.background:0);
  const cutoff=.25*Math.max(...values.map(Math.abs)),bottom=grid.maxDepth+datum;
  const cols=Array.from({length:grid.nx},(_,i)=>grid.cells.filter((_,j)=>j%grid.nx===i));
  let common=0,union=0,layerSum=0,area=0;
  for(let x=.5;x<model.domain.width;x++){
    const idx=Math.min(grid.nx-1,Math.floor(x*grid.nx/model.domain.width));
    const col=cols[idx],bands=target.column(x),bed=layer.column(x);
    for(let z=-124.5;z<bottom;z++){
      const k=col.findIndex(c=>z-datum>=c.top&&z-datum<c.bottom);
      const value=k<0?0:values[k*grid.nx+idx];
      const truth=bands.find(b=>z>=b.top&&z<b.bottom)?.value||0;
      const detected=Math.abs(value)>=cutoff?value:0;
      if(truth||detected)union++;
      if(truth*detected>0)common++;
      if(bed.some(b=>z>=b.top&&z<b.bottom)){layerSum+=value;area++;}
    }
  }
  return {iou:common/union,layer:area?layerSum/area:null};
}

async function acquire(model,dir){
  const {profile}=await F.compute(model);
  const errors=[],means={};
  for(const [key,name]of [['g','grav'],['dt','mag']]){
    const rows=T.parse(read(path.join(dir,name+'.dat')),key,false).points;
    assert.equal(rows.length,profile.length);
    assert.equal(rows.length,87);
    const max=Math.max(...rows.map((p,i)=>Math.max(...['x','z',key].map(k=>Math.abs(p[k]-profile[i][k])))));
    assert.ok(max<1e-9);errors.push(max);
    const processed=T.run(C.prepare(profile,profile.length,key),profile,{group:'prepare',kind:'mean'});
    means[key]=profile[0][key]-processed[0];
    profile.forEach((p,i)=>p[key+'Input']=processed[i]);
  }
  const data=P.fromPoints(profile.map(p=>({x:p.d,z:p.z,grav:p.gInput,mag:p.dtInput})));
  data.surface=model.terrain.points;
  P.projectField(data,model.field);
  data.linkRatio=model.field.strength/(400*Math.PI*model.linear.a)*data.factor;
  return {profile,errors,means,data};
}

const report=['# 六体双断层 · 原始数据复算与反演检验','',
'两版均使用各自 JSON 重新正演，逐站对比配套 grav.dat 和 mag.dat。保留 87 站的不等距 x 和实际高程，z 向下为正。两场分别去均值。原数据无噪声、未叠加地形引力，未重复作重力改正、平滑或延拓。','',
'**识别口径**　先从密度差解中提取同号四连通区，门槛为本解绝对峰值的 25%，不预设数量。再按同号且水平距离不超过 36.03 m 一对一配对。编号沿用原模型。原中心是断后各片多边形的面积重心，恢复中心以单元面积乘物性绝对值加权。平面位置和 z 偏差均取绝对值的平均数。密度偏差比较原物性差和反演区峰值。','',
'**形状**　对实际剖面使用 1 m 像素，计算六个浅体与阈值分区的同号交集面积除以并集面积。原标志层不作为第七个浅体。不同方法采用相同的观测、底深 231 m 与正则参数 0.035，但网格和约束不同。','',
'**先验**　同源解使用 Δρ = 25 Δκ、F = 50000 nT、I = 60°、D = 0° 和测线地形。两场按各自均方根归一，通过一个密度差模型共同拟合。网格求解不输入异常体数、轮廓与断层位置。选参参考了这两套合成模型，结果属于算例复算，不能直接代表其他测区精度。',''];
const stats=[['模型','方法','RMSE_mGal','RMSE_nT','匹配','其他区','水平MAE_m','深度MAE_m','峰值MAE_g_cm3','同号IoU']];
async function run([name,id,folder,file]){
  const dir=path.join(base,'重磁实验',folder),model=JSON.parse(read(path.join(dir,file)));
  assert.deepEqual(model,InversionCases[id]);
  const {profile,errors,means,data}=await acquire(model,dir);
  const results=await P.invert(data,Math.PI,231,.035,()=>{});
  const refs=L.truth(model).slice(0,6),rows={};
  report.push('## '+name+'模型','',
    '正演与原 DAT 的最大绝对偏差为 '+errors[0].toExponential(2)+' mGal 和 '+errors[1].toExponential(2)+' nT。扣除的均值分别为 '+num(means.g,7)+' mGal 和 '+num(means.dt,5)+' nT。','',
    '| 方法 | 重力 RMSE (mGal) | 磁法 RMSE (nT) | 匹配 / 多余 | 水平 MAE (m) | 深度 MAE (m) | 峰值 MAE (g/cm³) | 同号重合度 |',
    '|---|---:|---:|---:|---:|---:|---:|---:|');
  for(const [key,method]of Object.entries({smooth:'平滑 L2',sparse:'稀疏 IRLS',joint:'原组 Lasso',linked:'同源联合'})){
    const a=results.results.grav[key],b=results.results.mag[key],grid=a.grid||results.grid;
    const targets=L.detect(grid,a.model,data.datum),score=L.match(targets,refs,'grav',model.domain.width*.05);
    const {iou,layer}=overlap(model,grid,a.model,data.datum);
    const g=rms(a,data.points,'grav'),m=rms(b,data.points,'mag');
    rows[key]={...score,iou,layer,g,m};
    stats.push([name,method,g,m,score.hits,score.extra,score.x,score.z,score.value,iou]);
    report.push('| '+[method,num(g,6),num(m,4),score.hits+' / '+score.extra,num(score.x),num(score.z),num(score.value,3),num(100*iou,1)+'%'].join(' | ')+' |');
  }
  const before=rows.joint,after=rows.linked;
  assert.equal(after.hits,6);assert.equal(after.extra,0);
  assert.ok(after.z<before.z&&after.iou>before.iou&&after.g<before.g&&after.m<before.m);
  console.log(name,stats.slice(-2));
  if(after.layer!==null)report.push('','原标志层密度差为 +0.060 g/cm³，同源解在该层真实范围内的平均密度差为 '+num(after.layer,4)+' g/cm³。未恢复连续的错断标志层。');
  report.push('','### 逐体对照 · 同源联合解','',
    '| 编号 | 原 x | 反演 x | Δx | 原 z | 反演 z | Δz | 原 Δρ | 反演峰值 |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  const table=[['id','true_x_m','inv_x_m','dx_m','true_z_m','inv_z_m','dz_m','true_drho','inv_peak_drho']];
  for(const {ref:r,target:t,dx,dz}of after.rows){
    const vals=[r.x,t.x,dx,r.z,t.z,dz,r.grav,t.value];
    table.push([r.id,...vals]);report.push('| '+[r.id,...vals.map((v,i)=>num(v,i<6?2:3))].join(' | ')+' |');
  }
  csv(name+'逐体误差.csv',table);
  csv(name+'正演处理与回算.csv',[['x_m','z_m','gz_mGal','dt_nT','demean_g','demean_dt','old_g','old_dt','new_g','new_dt','new_minus_input_g','new_minus_input_dt'],
    ...profile.map((p,i)=>{
      const get=(f,k)=>results.results[f][k].predicted[i];
      return [p.x,p.z,p.g,p.dt,p.gInput,p.dtInput,get('grav','joint'),get('mag','joint'),get('grav','linked'),get('mag','linked'),get('grav','linked')-p.gInput,get('mag','linked')-p.dtInput];
    })]);
  const fit=await L.faultFit({...model,events:[]},data.points);
  report.push('','### 独立检验 · 已知断前模型','',
    '已知断前多边形和物性，假设两条正断层的倾角为 +65°、−65°，中间地块下落。清空原事件列表后，从测线三等分处和 14.41 m 初始断距出发，用两场拟合四个参数。检验与物性网格求解分开。','');
  model.events.forEach((e,i)=>{
    assert.ok(Math.abs(e.x-fit.params[2*i])<.01&&Math.abs(e.throw-fit.params[2*i+1])<.01);
    report.push('- F'+(i+1)+' 在 z = 0 处拟合 x = '+num(fit.params[2*i])+' m、垂直断距 '+num(fit.params[2*i+1])+' m，原值分别为 '+e.x+' m 和 '+e.throw+' m。');
  });
  report.push('','| 保留条件 | 重力 RMSE (mGal) | 磁法 RMSE (nT) |','|---|---:|---:|');
  for(const [key,label]of Object.entries({both:'双断层',withoutFirst:'移除 F1',withoutSecond:'移除 F2',neither:'无断层'}))
    report.push('| '+label+' | '+fit[key].map(v=>v.toPrecision(4)).join(' | ')+' |');
  report.push('','移除时其余参数固定。差值说明这两条断层会改变合成响应，不能证明其他几何模型无法拟合。','',
    '### 加噪复算','',
    '| 正演相对噪声 | 浅体匹配 | 多余区 | 水平 MAE (m) | 深度 MAE (m) |',
    '|---|---:|---:|---:|---:|');
  for(const noise of [1,3,5]){
    const {profile}=await F.compute({...model,noise});
    const pts=profile.map(p=>({x:p.d,z:p.z-data.datum,grav:p.g,mag:p.dt}));
    const grid=results.results.grav.linked.grid;
    const fit=L.linked(pts,grid,Math.PI,data.linkRatio,.035,{lambda:.25*(1+noise)});
    const score=L.match(L.detect(grid,fit.grav.model,data.datum),refs,'grav',model.domain.width*.05);
    report.push('| '+[noise+'%',score.hits,score.extra,num(score.x),num(score.z)].join(' | ')+' |');
  }
  report.push('','沿用原种子 7，采用网页相对乘性噪声，随已知噪声增强阻尼。每档为一次模拟。','');
}
(async()=>{
  for(const job of jobs)await run(job);
  csv('方法对比.csv',stats);
  write('六体双断层复算报告.md',report.join('\n'));
})().catch(e=>{console.error(e);process.exitCode=1;});
