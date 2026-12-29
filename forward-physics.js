/* Gravity and magnetic forward kernels. Coordinates: east x, north y, depth z (positive down).
 * UI density: absolute g/cm^3. Kernels use SI, return downward g_z in mGal.
 * Prism formula: Nagy et al., safe log/atan as documented by Choclo.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./forward-geology.js'));
  else root.ForwardPhysics=factory(root.ForwardGeology);
})(typeof self!=='undefined'?self:globalThis,geology=>{
'use strict';
const G=6.67430e-11, SCALE=G*1e5, clone=v=>JSON.parse(JSON.stringify(v));
const examplePoints=[[[200,240],[500,240],[500,370],[740,370],[740,760],[200,760]],[[1020,150],[1320,150],[1450,470],[850,470]],[[1590,460],[1860,600],[1670,900],[1400,760]]];
function example(dimension=3){return {version:1,dimension,domain:{width:2000,north:2000,depth:1000},background:2.6,method:'standard',cell:10,resolution:10,nx:41,ny:41,obsHeight:0,noise:0,seed:7,profile:{x1:0,y1:1000,x2:2000,y2:1000,n:101},bodies:examplePoints.map((points,i)=>({id:'body-'+(i+1),name:['低密度阶梯体','高密度梯形体','倾斜异常体'][i],kind:'polygon',rho:[2,3.6,3.3][i],enabled:true,points:clone(points),x:1000,y:1000,z:500,sx:400,sy:[650,850,550][i],sz:400,yaw:0}))};}
function area(p){return p.reduce((a,v,i)=>{const w=p[(i+1)%p.length];return a+v[0]*w[1]-w[0]*v[1];},0)/2;}
function inside(p,x,z){let yes=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j],cross=(x-a[0])*(b[1]-a[1])-(z-a[1])*(b[0]-a[0]);if(Math.abs(cross)<1e-7&&x>=Math.min(a[0],b[0])-1e-9&&x<=Math.max(a[0],b[0])+1e-9&&z>=Math.min(a[1],b[1])-1e-9&&z<=Math.max(a[1],b[1])+1e-9)return true;if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
function cross(a,b,c){return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
function validatePolygon(p,limit=64){if(!Array.isArray(p)||p.length<3||p.length>limit)throw Error('多边形需要 3～'+limit+' 个顶点。');p.forEach(v=>{if(!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite))throw Error('顶点必须为有限的 x、z 数字。');});if(Math.abs(area(p))<1)throw Error('多边形面积过小或顶点退化。');for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];if(Math.hypot(a[0]-b[0],a[1]-b[1])<.01)throw Error('相邻顶点不能重合。');for(let j=i+1;j<p.length;j++){if(j===i+1||(i===0&&j===p.length-1))continue;const c=p[j],d=p[(j+1)%p.length],q=[cross(a,b,c),cross(a,b,d),cross(c,d,a),cross(c,d,b)];if(q[0]*q[1]<=0&&q[2]*q[3]<=0&&Math.max(a[0],b[0])>=Math.min(c[0],d[0])&&Math.max(c[0],d[0])>=Math.min(a[0],b[0])&&Math.max(a[1],b[1])>=Math.min(c[1],d[1])&&Math.max(c[1],d[1])>=Math.min(a[1],b[1]))throw Error('多边形边界不能自交或相互接触。');}}}
function bounds(b){if(b.kind==='polygon')return [Math.min(...b.points.map(p=>p[0])),Math.max(...b.points.map(p=>p[0])),Math.min(...b.points.map(p=>p[1])),Math.max(...b.points.map(p=>p[1]))];return [b.x-b.sx/2,b.x+b.sx/2,b.z-b.sz/2,b.z+b.sz/2];}
function outline(b){if(b.kind==='polygon')return b.points;if(b.kind==='box'||b.kind==='cylinder')return [[b.x-b.sx/2,b.z-b.sz/2],[b.x+b.sx/2,b.z-b.sz/2],[b.x+b.sx/2,b.z+b.sz/2],[b.x-b.sx/2,b.z+b.sz/2]];return Array.from({length:64},(_,i)=>[b.x+b.sx/2*Math.cos(i*2*Math.PI/64),b.z+b.sz/2*Math.sin(i*2*Math.PI/64)]);}
function validateCoordinates(points,ordered=false) {
  if (!Array.isArray(points) || points.length < 2 || points.length > 5000) {
    throw Error('测线需要 2～5000 个测点。');
  }
  points.forEach((point, i) => {
    if (!Array.isArray(point) || point.length !== 2 ||
        !point.every(value => Number.isFinite(value) && Math.abs(value) <= 20000)) {
      throw Error('第 '+(i+1)+' 个测点须有两列 x、z 坐标（±20000 m 内）。');
    }
    if (ordered && i && point[0] <= points[i-1][0]) throw Error('折线的 x 坐标须递增且不能重复。');
  });
  return points;
}

const validateTerrain=points=>validateCoordinates(points,true);
function sectionRange(s) {
  const x0=s.dimension===2?(s.domain.xMin??0):0;
  const y0=s.terrain?Math.min(0,...s.terrain.points.map(p=>p[1])):0;
  return {x0, x1:x0+s.domain.width, y0, y1:s.domain.depth};
}

function groundAt(points, x) {
  if (x <= points[0][0]) return points[0][1];
  if (x >= points.at(-1)[0]) return points.at(-1)[1];
  let lo=0, hi=points.length-1;
  while (hi-lo > 1) {
    const mid = Math.floor((lo+hi)/2);
    if (points[mid][0] <= x) lo=mid;
    else hi=mid;
  }
  const [a,b]=[points[lo],points[hi]];
  return a[1]+(x-a[0])/(b[0]-a[0])*(b[1]-a[1]);
}

// An outline and the survey surface are both piecewise linear.
function belowTerrain(outline, terrain, clearance) {
  const covers = (x,z) => z-groundAt(terrain,x) >= clearance-1e-8;
  return outline.every(([x,z],i) => {
    if (!covers(x,z)) return false;
    const [nextX,nextZ] = outline[(i+1)%outline.length];
    const lo = Math.min(x,nextX), hi = Math.max(x,nextX);
    return terrain.every(([px,pz]) => px <= lo || px >= hi ||
      z+(nextZ-z)*(px-x)/(nextX-x)-pz >= clearance-1e-8);
  });
}

function profileStations(s) {
  const p=s.profile;
  if(s.stations){
    let d=0;
    return s.stations.map(([x,z],i)=>{
      if(i)d+=Math.abs(x-s.stations[i-1][0]);
      return {x,y:p.y1,z:z-s.obsHeight,d};
    });
  }
  if (s.terrain) {
    const points=s.terrain.points, first=points[0][0];
    return points.map(([x,z]) => ({x,y:p.y1,z:z-s.obsHeight,d:x-first}));
  }
  const length=Math.hypot(p.x2-p.x1,p.y2-p.y1);
  return Array.from({length:p.n},(_,i) => {
    const t=i/(p.n-1);
    return {x:p.x1+t*(p.x2-p.x1),y:p.y1+t*(p.y2-p.y1),z:-s.obsHeight,d:t*length};
  });
}

function validate(s){
 if(!s||s.version!==1||![2,3].includes(s.dimension))throw Error('不是受支持的正演模型 JSON（version=1）。');
 if(s.reliefDatum!==undefined){
  if(!s.terrain||s.dimension!==2||s.method!=='standard')throw Error('地形引力需要标准二维方法和地表节点。');
  if(!Number.isFinite(s.reliefDatum)||Math.abs(s.reliefDatum)>20000)throw Error('地形基准 z 须在 ±20000 m 内。');
 }
 if(s.clipGround!==undefined&&typeof s.clipGround!=='boolean')throw Error('地表裁切设置无效。');
 if(s.overlap!==undefined&&(s.dimension!==2||!['add','replace'].includes(s.overlap)))throw Error('未知的二维重叠处理方式。');
 if(s.title!==undefined&&(typeof s.title!=='string'||s.title.length>100))throw Error('图件标题无效。');
 if(s.fault!==undefined){
  const f=s.fault;
  if(s.dimension!==2||!f||!Array.isArray(f.trace)||f.trace.length!==2||
     !f.trace.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))||
     !Number.isFinite(f.downthrow)||f.downthrow<=0)throw Error('断层图示参数无效。');
 }
 const finite=(v,lo,hi,name)=>{if(!Number.isFinite(v)||v<lo||v>hi)throw Error(name+'须在 '+lo+'～'+hi+' 之间。');};
 if(s.field!==undefined){
   if(!s.field)throw Error('缺少地磁场参数。');
   finite(s.field.strength,0,100000,'地磁总强度 F（nT）');
   finite(s.field.inclination,-90,90,'磁倾角 I（°）');
   finite(s.field.declination,-180,180,'磁偏角 D（°）');
 }
 if(!s.domain||!s.profile)throw Error('缺少模型范围或测线参数。');
 if(s.stations!==undefined){if(s.dimension!==2)throw Error('自定义测点用于二维剖面。');validateCoordinates(s.stations);}
 if(s.events!==undefined){if(s.dimension!==2)throw Error('地质事件用于二维剖面。');if(!geology)throw Error('未加载地质事件模块。');geology.validate(s.events,validateTerrain);}
 if(s.dimension===2&&s.domain.xMin!==undefined)finite(s.domain.xMin,-20000,20000,'剖面左边界 x');
 if(s.terrain!==undefined){
  if(!s.terrain||s.dimension!==2)throw Error('起伏测线须使用二维模型。');
  validateTerrain(s.terrain.points);
  if(typeof s.terrain.name!=='string'||s.terrain.name.length>150)throw Error('测点文件名称无效。');
  finite(s.domain.width,1,20000,'剖面宽度');
  const range=sectionRange(s);
  if(s.terrain.points[0][0]<range.x0||s.terrain.points.at(-1)[0]>range.x1+1e-8)throw Error('导入测点超出了剖面宽度。');
  finite(range.y1,Math.max(...s.terrain.points.map(p=>p[1]))+1,40000,'模型底界 z');
  finite(s.domain.north,100,20000,'南北范围');
 }else if(s.dimension===2&&(s.clipGround||s.stations||s.domain.xMin!==undefined)){
  finite(s.domain.width,1,20000,'剖面宽度');finite(s.domain.depth,1,40000,'模型底界 z');finite(s.domain.north,100,20000,'南北范围');
 }else for(const k of ['width','north','depth'])finite(s.domain[k],100,20000,'空间范围');
 const range=sectionRange(s);finite(s.background,0,10,'背景密度');finite(s.obsHeight,0,20000,'观测高度');finite(s.noise,0,50,'噪声百分比');finite(s.seed,0,1e9,'噪声种子');
 if(!['standard','legacy'].includes(s.method))throw Error('未知二维计算方法。');if(![10,20,40].includes(s.cell)||![6,10,16,24].includes(s.resolution))throw Error('不支持的网格精度。');
 for(const k of ['nx','ny']){finite(s[k],11,101,'网格点数');if(!Number.isInteger(s[k]))throw Error('网格点数必须为整数。');}finite(s.profile.n,2,501,'剖面点数');if(!Number.isInteger(s.profile.n))throw Error('剖面点数必须为整数。');
 const fixedSurvey=s.terrain||s.stations;
 if(!fixedSurvey)for(const k of ['x1','x2'])finite(s.profile[k],range.x0,range.x1,'测线东坐标');for(const k of ['y1','y2'])finite(s.profile[k],0,s.domain.north,'测线北坐标');if(s.dimension===2&&!fixedSurvey&&(Math.abs(s.profile.x2-s.profile.x1)<1||s.profile.y2!==s.profile.y1))throw Error('二维剖面须沿 x 方向且长度至少 1 m。');if(!fixedSurvey&&Math.hypot(s.profile.x2-s.profile.x1,s.profile.y2-s.profile.y1)<1)throw Error('测线起终点不能重合。');
 if(s.observation){for(const k of ['xMin','xMax'])finite(s.observation[k],0,s.domain.width,'观测东坐标');for(const k of ['yMin','yMax'])finite(s.observation[k],0,s.domain.north,'观测北坐标');if(s.observation.xMax<=s.observation.xMin||s.observation.yMax<=s.observation.yMin)throw Error('观测窗口范围无效。');}
 if(s.contactConfig!==undefined){
  const c=s.contactConfig;
  if(!c||!Array.isArray(c.contacts)||!c.contacts.length||c.contacts.length>19||
     !Array.isArray(c.beds)||c.beds.length!==c.contacts.length+1||
     !c.contacts.every(p=>p&&Number.isFinite(p.topX)&&Number.isFinite(p.bottomX)&&
       Array.isArray(p.knots)&&p.knots.length<=60&&p.knots.every(k=>Array.isArray(k)&&k.length===2&&k.every(Number.isFinite)))||
     !c.beds.every(b=>b&&typeof b.name==='string'&&b.name.length<=80&&Number.isFinite(b.contrast)))throw Error('地层界线配置无效。');
 }
 if(s.horizonConfig!==undefined){
  const h=s.horizonConfig;
  if(!h||!Array.isArray(h.interfaces)||!h.interfaces.length||h.interfaces.length>19||!Array.isArray(h.beds)||h.beds.length!==h.interfaces.length+1||!h.beds.every(b=>b&&typeof b.name==='string'&&Number.isFinite(b.contrast)))throw Error('折线层界设置无效。');
  h.interfaces.forEach(validateTerrain);
 }
 if(!Array.isArray(s.bodies)||s.bodies.length>20)throw Error('最多支持 20 个异常体。');
 if(s.linear!==undefined)checkLinear(s);
 for(const b of s.bodies){if(!b||!['polygon','box','sphere','ellipsoid','cylinder'].includes(b.kind))throw Error('不支持的异常体类型。');if(typeof b.name!=='string'||b.name.length>80||typeof b.enabled!=='boolean')throw Error('异常体名称或开关无效。');finite(b.rho,0,10,'绝对密度');finite(susceptibility(b),-1,1,'磁化率差 Δχ（SI）');for(const k of ['x','y','z'])finite(b[k],-20000,40000,'中心坐标');for(const k of ['sx','sy','sz'])finite(b[k],1,20000,'尺寸');finite(b.yaw,-360,360,'走向角');if(b.kind==='sphere'&&(b.sx!==b.sy||b.sx!==b.sz))throw Error('球体的三个直径必须相等。');if(b.kind==='polygon')validatePolygon(b.points,b.surfaceContact===true?(s.terrain?.points.length||0)+256:64);const [x0,x1,z0,z1]=bounds(b);const clearance=s.dimension===2&&b.kind==='polygon'&&b.surfaceContact===true?0:1;if((!s.clipGround||s.dimension===3)&&(x0<range.x0-1e-8||x1>range.x1+1e-8||z1>range.y1+1e-8||(!s.terrain&&z0<clearance)))throw Error('地质体须在模型范围内，顶面须满足最小埋深 '+clearance+' m。');if(s.terrain&&!s.clipGround&&!belowTerrain(outline(b),s.terrain.points,clearance))throw Error('「'+b.name+'」须全体位于局部地表下方，最浅埋深 '+clearance+' m。');if(s.dimension===3){const c=(x0+x1)/2,ax=Math.max(c-x0,x1-c),ay=b.sy/2,r=b.yaw*Math.PI/180,ex=Math.abs(Math.cos(r))*ax+Math.abs(Math.sin(r))*ay,ey=Math.abs(Math.sin(r))*ax+Math.abs(Math.cos(r))*ay;if(c-ex<0||c+ex>s.domain.width||b.y-ey<0||b.y+ey>s.domain.north)throw Error('旋转后的三维异常体超出水平模型范围，请缩小尺寸或移动位置。');}}
 return s;
}
// Integral of log(u^2+h^2), with the continuous h=0 limit.
function logPrimitive(u,h){if(h<1e-12)return u===0?0:u*Math.log(u*u)-2*u;return u*Math.log(u*u+h*h)-2*u+2*h*Math.atan(u/h);}
function orientedGz(points,rho,x,z){let sum=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz);if(Math.abs(dx)<1e-14)continue;const ax=a[0]-x,az=a[1]-z,t=(ax*dx+az*dz)/L,h=Math.abs(ax*dz-az*dx)/L;sum-=dx*(logPrimitive(t+L,h)-logPrimitive(t,h))/L;}return SCALE*rho*sum;}
function polygonGz(points,rho,x,z){return orientedGz(points,rho,x,z)*Math.sign(area(points));}

// Traverse ground left to right and datum right to left. Keep winding signed:
// ridges add background rock, valleys remove it, even for zero net area.
function reliefKernel(s){
 const z=s.reliefDatum;
 if(z===undefined)return null;
 const p=s.terrain.points;
 if(p.every(v=>v[1]===z))return ()=>0;
 const boundary=[...p,[p.at(-1)[0],z],[p[0][0],z]];
 return point=>orientedGz(boundary,s.background*1000,point.x,point.z);
}
function safeLog(a,b,c,r){if(a>=0)return r+a===0?0:Math.log(r+a);const q=b*b+c*c;return q===0?-Math.log(-2*a):Math.log(q/(r-a));}
function prismGz(box,rho,x,y,z){let sum=0;for(let i=0;i<2;i++)for(let j=0;j<2;j++)for(let k=0;k<2;k++){const a=box[i]-x,b=box[2+j]-y,c=box[4+k]-z,r=Math.hypot(a,b,c),den=c*r,num=a*b,angle=den!==0?Math.atan(num/den):Math.sign(num)*Math.PI/2;const v=a*safeLog(b,a,c,r)+b*safeLog(a,b,c,r)-c*angle;sum+=(i+j+k)%2===0?v:-v;}return SCALE*rho*sum;}
// Cyclic coordinate permutations retain the original, independently checked kernel.
function prismGravity(b,rho,x,y,z){return [prismGz([b[2],b[3],b[4],b[5],b[0],b[1]],rho,y,z,x),prismGz([b[4],b[5],b[0],b[1],b[2],b[3]],rho,z,x,y),prismGz(b,rho,x,y,z)];}
function polygonGravity(p,rho,x,z){return [polygonGz(p.map(v=>[-v[1],v[0]]),rho,-z,x),0,polygonGz(p,rho,x,z)];}
function hasDeformation(s){return Boolean(s.dimension===2&&(s.clipGround||s.overlap==='replace'||s.events?.some(e=>e.enabled)));}
const geometryCache=new WeakMap();
function resolvedOutlines(s,reuse=false){
  if(!hasDeformation(s))return s.bodies.map(b=>b.enabled?[outline(b)]:[]);
  let result=reuse?geometryCache.get(s):null;
  if(!result){
    if(!geology)throw Error('未加载地质事件模块。');
    result=geology.resolve(s,{outline,sectionRange,belowTerrain});
    if(reuse)geometryCache.set(s,result);
  }
  return result;
}
function matlabModel(s){
  const next=clone(s);
  if(!hasDeformation(s))return next;
  const parts=resolvedOutlines(s);
  next.sourceBodyCount=s.bodies.length;
  next.bodies=s.bodies.flatMap((b,i)=>parts[i].map((points,j)=>({
    ...b,kind:'polygon',id:b.id+'-'+j,points,sourceIndex:i+1
  })));
  delete next.events;
  delete next.clipGround;
  delete next.overlap;
  return next;
}
// Induced magnetization only. u = (east, north, down). Return the projection
// u·B_anom in nT. F Δχ/(4π) absorbs μ0 and the field unit conversion.
const defaultField=Object.freeze({strength:50000,inclination:60,declination:0});
const susceptibility=b=>b.chi===undefined ? .01:b.chi;
// Absolute susceptibility is κ0 + chi. The background shares the same line.
function backgroundKappa(s){
  const {a,b}=s.linear||{};
  if(!Number.isFinite(a)||a===0||!Number.isFinite(b))throw Error('请填写有限的 a、b，双向换算要求 a ≠ 0。');
  const k=(s.background-b)/a;
  if(!Number.isFinite(k))throw Error('背景磁化率超出数值范围，请调整 a、b。');
  return k;
}
function checkLinear(s){
  backgroundKappa(s);
  for(const body of s.bodies){
    if(!Number.isFinite(body?.chi)||!Number.isFinite(body.rho)||
       Math.abs(body.rho-s.background-s.linear.a*body.chi)>1e-10)
      throw Error('模型物性与线性约束不一致，请检查密度和磁化率差。');
  }
}
// Called on a draft only. Keep the original SI values on geometry-only edits.
function linkProperties(s,keep='rho'){
  if(s.linear===undefined)return s;
  backgroundKappa(s);
  const {a}=s.linear;
  const updates=s.bodies.map(body=>{
    let {chi,rho}=body;
    if(keep==='chi'){
      chi=susceptibility(body);
      rho=+(s.background+a*chi).toPrecision(15);
    }else if(chi===undefined||Math.abs(rho-s.background-a*chi)>1e-13){
      chi=+((rho-s.background)/a).toPrecision(15);
    }
    if(!Number.isFinite(rho)||rho<0||rho>10)
      throw Error(body.name+'的密度超出 0 至 10 g/cm³，请调整斜率或磁化率差。');
    if(!Number.isFinite(chi)||Math.abs(chi)>1)
      throw Error(body.name+'的磁化率差超出 −1 至 1 SI，请调整斜率或密度。');
    return {chi,rho};
  });
  updates.forEach((values,i)=>Object.assign(s.bodies[i],values));
  return s;
}
function fieldDirection(field=defaultField){
  const i=field.inclination*Math.PI/180,d=field.declination*Math.PI/180;
  const clean=v=>Math.abs(v)<1e-15?0:v;
  return [Math.cos(i)*Math.sin(d),Math.cos(i)*Math.cos(d),Math.sin(i)].map(clean);
}
function magneticKernel(s,active,geometry,sources) {
  const field=s.field||defaultField,[east,north,down]=fieldDirection(field);
  const factors=s.bodies.map(b=>field.strength*susceptibility(b)/(4*Math.PI));
  // Model-based reduction to the pole: both induced magnetization and
  // total-field projection become vertical at the same physical receiver.
  const empty=()=>s.bodies.map(()=>0);
  if(s.dimension===2 && s.method==='legacy'){
    // Same unit-strike point cells and last-body-wins rule as the gravity sum.
    return (x,y,z,pole=false)=>{
      const by=empty();
      for(const p of sources){
        const dx=p.x-x,dz=p.z-z,r2=dx*dx+dz*dz;
        if(!r2)throw Error('兼容点核的测点与网格中心重合，请改用标准二维边界积分。');
        by[p.index]+=factors[p.index]*s.cell**2*(3*(pole?dz:dx*east+dz*down)**2/r2-1)/(r2*Math.sqrt(r2));
      }
      return by;
    };
  }
  if(s.dimension===2){
    const parts=active.flatMap(b=>geometry[b.index].map(points=>({
      index:b.index,points,sign:Math.sign(area(points))
    }))).filter(p=>factors[p.index]!==0);
    return (x,y,z,pole=false)=>{
      const by=empty();
      // Use one common air-side sample for all bodies at an outcrop.
      const onFace=parts.some(({points})=>points.some(([ax,az],i)=>{
        const [bx,bz]=points[(i+1)%points.length];
        return x>=Math.min(ax,bx)-1e-9&&x<=Math.max(ax,bx)+1e-9&&
          z>=Math.min(az,bz)-1e-9&&z<=Math.max(az,bz)+1e-9&&
          Math.abs((x-ax)*(bz-az)-(z-az)*(bx-ax))<=1e-9*Math.hypot(bx-ax,bz-az);
      }));
      if(onFace)z-=.001;
      for(const {points,index,sign} of parts){
        by[index]+=factors[index]*polygonProjection(points,sign,x,z,pole?0:east,pole?1:down);
      }
      return by;
    };
  }
  const rotated=sources.map(q=>({...q,u:q.c*east+q.s*north,v:-q.s*east+q.c*north}));
  return (x,y,z,pole=false)=>{
    const by=empty();
    for(const q of rotated){
      const {b,u,v}=q,f=factors[b.index];
      if(!f)continue;
      if(b.kind==='sphere'){
        const dx=x-b.x,dy=y-b.y,dz=z-b.z,r=Math.hypot(dx,dy,dz);
        const radial=(pole?dz:dx*east+dy*north+dz*down)/r;
        by[b.index]=f*(4*Math.PI/3)*(b.sx/(2*r))**3*(3*radial**2-1);
      }else{
        const dx=x-q.cx,dy=y-b.y,lx=q.cx+q.c*dx+q.s*dy,ly=b.y-q.s*dx+q.c*dy;
        let sum=0;
        for(const box of q.vectorBoxes||q.boxes)sum+=prismProjection(box,lx,ly,z,pole?0:u,pole?0:v,pole?1:down);
        by[b.index]=f*sum;
      }
    }
    return by;
  };
}

// Infinite strike: integrate the directional derivative of -2 log(r)
// on each edge. Tangential integral = log(r2/r1), normal integral = angle.
function polygonProjection(points,sign,x,z,u,w){
  let sum=0,turn=0;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1];
    const ax=a[0]-x,az=a[1]-z,bx=b[0]-x,bz=b[1]-z;
    const t=u*dx+w*dz,n=u*dz-w*dx;
    const angle=Math.atan2(ax*bz-az*bx,ax*bx+az*bz);
    turn+=angle;
    if(!n)continue;
    const logRatio=Math.log((bx*bx+bz*bz)/(ax*ax+az*az))/2;
    sum-=2*n*(t*logRatio+n*angle)/(dx*dx+dz*dz);
  }
  // Subsurface receivers inside the body also see the local μ0 M term in B.
  return sign*sum+(Math.abs(turn)>Math.PI ? 4*Math.PI : 0);
}

// Project the integrated Hessian of 1/r directly onto the local field.
// Source bounds minus receiver coordinates; upper-upper-upper has sign +.
function prismProjection(box,x,y,z,u,v,w){
  let sum=0;
  for(let i=0;i<2;i++)for(let j=0;j<2;j++)for(let k=0;k<2;k++){
    const a=box[i]-x,b=box[j+2]-y,c=box[k+4]-z,r=Math.hypot(a,b,c);
    const zz=-Math.atan(a*b/(c*r));
    if(!u&&!v){sum+=(i+j+k)%2?zz:-zz;continue;}
    const xx=a?-Math.atan(b*c/(a*r)):0,yy=b?-Math.atan(a*c/(b*r)):0;
    const value=u*u*xx+v*v*yy+w*w*zz+2*(u*v*safeLog(c,a,b,r)+
      u*w*safeLog(b,a,c,r)+v*w*safeLog(a,b,c,r));
    sum+=(i+j+k)%2?value:-value;
  }
  return sum;
}
function compile(s){validate(s);const rho=b=>(b.rho-s.background)*1000,active=s.bodies.map((b,index)=>({...b,index})).filter(b=>b.enabled);let cells=0;
 if(s.dimension===2&&s.method==='legacy'){
 const terrain=s.terrain?.points,range=sectionRange(s),h=s.cell;
 const z0=terrain?Math.min(...terrain.map(p=>p[1])):0;
 if(Math.ceil(s.domain.width/h)*Math.ceil((range.y1-z0)/h)>250000)throw Error('兼容模式网格过大，请增大单元尺寸或缩小模型范围。');
 const sources=[],geometry=resolvedOutlines(s),outlines=active.map(b=>geometry[b.index]);
 for(let x=range.x0+h/2;x<range.x1;x+=h){
   const ground=terrain?groundAt(terrain,x):0;
   for(let z=z0+h/2;z<range.y1;z+=h){
     if(z<=ground)continue;
     let hit=null;
     for(let i=0;i<active.length;i++)if(outlines[i].some(p=>inside(p,x,z)))hit=active[i];
     if(hit&&(rho(hit)!==0||susceptibility(hit)!==0))sources.push({x,z,rho:rho(hit),index:hit.index});
   }
 }
 // Keep the original depth-major summation order for MATLAB compatibility.
 sources.sort((a,b)=>a.z-b.z||a.x-b.x);cells=sources.length;
 return {cells,magneticAt:magneticKernel(s,active,geometry,sources),at(x,y,z){const by=s.bodies.map(()=>0);for(const c of sources){if(!c.rho)continue;const d=Math.hypot(c.x-x,c.z-z);if(d===0)throw Error('兼容点核的测点与网格中心重合，请改用标准二维边界积分。');by[c.index]+=6.67e-11*1e5*c.rho*(c.z-z)/d**3*h*h;}return by;},vectorAt(x,y,z){const by=s.bodies.map(()=>[0,0,0]);for(const c of sources){const dx=c.x-x,dz=c.z-z,d=Math.hypot(dx,dz);if(d===0)throw Error('兼容点核的测点与网格中心重合，请改用标准二维边界积分。');const f=6.67e-11*1e5*c.rho*h*h/d**3;by[c.index][0]+=f*dx;by[c.index][2]+=f*dz;}return by;}};
 }
 if(s.dimension===2){
  const geometry=resolvedOutlines(s);
  return {
    magneticAt:magneticKernel(s,active,geometry),
    cells:geometry.reduce((n,parts)=>n+parts.length,0),
    at(x,y,z){
      const by=s.bodies.map(()=>0);
      for(const b of active)for(const p of geometry[b.index])by[b.index]+=polygonGz(p,rho(b),x,z);
      return by;
    },
    vectorAt(x,y,z){
      const by=s.bodies.map(()=>[0,0,0]);
      for(const b of active)for(const p of geometry[b.index]){
        const v=polygonGravity(p,rho(b),x,z);
        by[b.index][0]+=v[0];by[b.index][2]+=v[2];
      }
      return by;
    }
  };
 }
 const sources=active.map(b=>{const q={b,rho:rho(b),boxes:[],c:Math.cos(b.yaw*Math.PI/180),s:Math.sin(b.yaw*Math.PI/180)};if(b.kind==='sphere'){cells++;return q;}const [x0,x1,z0,z1]=bounds(b);q.cx=(x0+x1)/2;
 if(b.kind==='box'){q.boxes.push([x0,x1,b.y-b.sy/2,b.y+b.sy/2,z0,z1]);}
 else {const n=s.resolution,dx=(x1-x0)/n,dz=(z1-z0)/n,ny=b.kind==='polygon'?1:n,dy=b.sy/ny;for(let k=0;k<n;k++)for(let j=0;j<ny;j++)for(let i=0;i<n;i++){const x=x0+(i+.5)*dx,y=b.y-b.sy/2+(j+.5)*dy,z=z0+(k+.5)*dz;let accept;if(b.kind==='polygon')accept=inside(b.points,x,z);else {const rr=((x-b.x)/(b.sx/2))**2+((y-b.y)/(b.sy/2))**2;accept=b.kind==='cylinder'?rr<=1:rr+((z-b.z)/(b.sz/2))**2<=1;}if(accept)q.boxes.push([x-dx/2,x+dx/2,y-dy/2,y+dy/2,z-dz/2,z+dz/2]);}}
 // Vertical cylinder cells form full stacks: merge only for the new vector path.
 // This preserves their exact union and leaves existing scalar calculations intact.
 if(b.kind==='cylinder'){const stacks=new Map();for(const box of q.boxes){const key=box.slice(0,4).join(',');if(!stacks.has(key))stacks.set(key,box.slice());else{const a=stacks.get(key);a[4]=Math.min(a[4],box[4]);a[5]=Math.max(a[5],box[5]);}}q.vectorBoxes=[...stacks.values()];}
 cells+=q.boxes.length;return q;});
 return {cells,magneticAt:magneticKernel(s,active,null,sources),at(x,y,z){const by=s.bodies.map(()=>0);for(const q of sources){const b=q.b;if(b.kind==='sphere'){const d=Math.hypot(x-b.x,y-b.y,z-b.z),r=b.sx/2;by[b.index]=SCALE*q.rho*4*Math.PI/3*r**3*(b.z-z)/Math.max(r,d)**3;}else {const dx=x-q.cx,dy=y-b.y,lx=q.cx+q.c*dx+q.s*dy,ly=b.y-q.s*dx+q.c*dy;let sum=0;for(const box of q.boxes)sum+=prismGz(box,q.rho,lx,ly,z);by[b.index]=sum;}}return by;},vectorAt(x,y,z){const by=s.bodies.map(()=>[0,0,0]);for(const q of sources){const b=q.b;if(b.kind==='sphere'){const d=Math.hypot(x-b.x,y-b.y,z-b.z),r=b.sx/2,f=SCALE*q.rho*4*Math.PI/3*r**3/Math.max(r,d)**3;by[b.index]=[f*(b.x-x),f*(b.y-y),f*(b.z-z)];}else{const dx=x-q.cx,dy=y-b.y,lx=q.cx+q.c*dx+q.s*dy,ly=b.y-q.s*dx+q.c*dy,v=[0,0,0];for(const box of (q.vectorBoxes||q.boxes)){const a=prismGravity(box,q.rho,lx,ly,z);for(let k=0;k<3;k++)v[k]+=a[k];}by[b.index]=[q.c*v[0]-q.s*v[1],q.s*v[0]+q.c*v[1],v[2]];}}return by;}};
}
function noise(i,seed){let v=Math.sin((i+1)*127.1+seed*311.7)*43758.5453;return 2*(v-Math.floor(v))-1;}
async function compute(s,progress=()=>{},cancelled=()=>false){const start=Date.now(),model=compile(s),count=s.dimension===3?s.nx*s.ny:0,stations=profileStations(s),total=count+stations.length;if(model.cells*total>12000000)throw Error('当前模型与观测网格组合超过计算限额，请降低三维离散精度或观测网格点数。');const map=[],profile=[],sum=a=>a.reduce((v,w)=>v+w,0);let done=0;
 const vertical=Math.abs((s.field||defaultField).inclination)===90;
 function magneticSample(x,y,z,i){
   const magBy=model.magneticAt(x,y,z),cleanDt=sum(magBy);
   const rtpBy=vertical?magBy:model.magneticAt(x,y,z,true),cleanRtp=sum(rtpBy);
   // Share relative noise so comparison isolates the change in field direction.
   const multiplier=1+s.noise/100*noise(i,s.seed+104729);
   return {magBy,cleanDt,dt:cleanDt*multiplier,rtpBy,cleanRtp,rtp:cleanRtp*multiplier};
 }
 for(let j=0;j<(s.dimension===3?s.ny:0);j++){for(let i=0;i<s.nx;i++){const o=s.observation||{xMin:0,xMax:s.domain.width,yMin:0,yMax:s.domain.north},x=o.xMin+i*(o.xMax-o.xMin)/(s.nx-1),y=o.yMin+j*(o.yMax-o.yMin)/(s.ny-1),by=model.at(x,y,-s.obsHeight),clean=sum(by);map.push({x,y,z:-s.obsHeight,...magneticSample(x,y,-s.obsHeight,j*s.nx+i),clean,g:clean*(1+s.noise/100*noise(j*s.nx+i,s.seed)),by});done++;}if(j%3===0){if(cancelled())throw Error('已取消旧计算');progress(done/total);await new Promise(r=>setTimeout(r,0));}}
 const relief=reliefKernel(s);
 for(let i=0;i<stations.length;i++){
  const point=stations[i],by=model.at(point.x,point.y,point.z),geology=sum(by);
  const terrainGz=relief?relief(point):0,clean=geology+terrainGz;
  profile.push({...point,...magneticSample(point.x,point.y,point.z,count+i),...(relief?{terrainGz,geology}:{}),clean,g:clean*(1+s.noise/100*noise(count+i,s.seed)),by});done++;if(i%25===0){if(cancelled())throw Error('已取消旧计算');progress(done/total);await new Promise(r=>setTimeout(r,0));}}
 progress(1);return {map,profile,cells:model.cells,elapsed:Date.now()-start,settings:clone(s),method:s.dimension===2?(s.method==='legacy'?'MATLAB 兼容 · 单位走向厚度点核':'无限走向二维 · 多边形边界积分'):'有限三维 · 棱柱 / 球体解析核'};
}
async function computeVector(s,progress=()=>{},cancelled=()=>false){const model=compile(s),map=[],profile=[],stations=profileStations(s),total=(s.dimension===3?s.nx*s.ny:0)+stations.length;if(model.cells*total>12000000)throw Error('三分量模型超出计算限额，请降低精度或网格数。');let done=0;const sample=(x,y,z=-s.obsHeight)=>{const by=model.vectorAt(x,y,z),v=[0,0,0];for(const a of by)for(let k=0;k<3;k++)v[k]+=a[k];return {x,y,z,gx:v[0],gy:v[1],gz:v[2]};};for(let j=0;j<(s.dimension===3?s.ny:0);j++){for(let i=0;i<s.nx;i++){const o=s.observation||{xMin:0,xMax:s.domain.width,yMin:0,yMax:s.domain.north};map.push(sample(o.xMin+i*(o.xMax-o.xMin)/(s.nx-1),o.yMin+j*(o.yMax-o.yMin)/(s.ny-1)));}done+=s.nx;if(cancelled())throw Error('计算已取消');progress(done/total);await new Promise(r=>setTimeout(r,0));}for(let i=0;i<stations.length;i++){const {x,y,z}=stations[i];profile.push(sample(x,y,z));if(i%30===0){if(cancelled())throw Error('计算已取消');progress((done+i)/total);await new Promise(r=>setTimeout(r,0));}}progress(1);return {settings:clone(s),cells:model.cells,map,profile,units:'mGal',noiseApplied:false};}
return {G,defaultField,fieldDirection,susceptibility,backgroundKappa,linkProperties,example,clone,area,inside,outline,bounds,validate,validatePolygon,polygonGz,polygonProjection,prismGz,prismProjection,prismGravity,polygonGravity,compile,compute,computeVector,validateTerrain,validateCoordinates,sectionRange,groundAt,profileStations,resolvedOutlines,hasDeformation,matlabModel};
});
