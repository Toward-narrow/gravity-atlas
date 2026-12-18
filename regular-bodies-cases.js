/* Eight regular bodies. Central section y=1000; all coordinates SI except density g/cm3. */
(function(root,factory){const v=factory();if(typeof module==='object'&&module.exports)module.exports=v;else root.RegularBodies=v;})(typeof self!=='undefined'?self:globalThis,()=>{
const origin={x:2000,y:1000},density=1;
const circle=(r,z)=>Array.from({length:64},(_,i)=>[origin.x+r*Math.cos(i*2*Math.PI/64),z+r*Math.sin(i*2*Math.PI/64)]);
const points=p=>p.map(v=>[v[0]+origin.x,v[1]]);
const base={enabled:true,rho:density,x:2000,y:1000,z:200,sx:120,sy:600,sz:200,yaw:0};
const cases=[
 {id:'sphere',name:'球体',short:'R=50，D=100 m',note:'中心圆截面；二维等效无限水平圆柱。',body:{kind:'sphere',z:100,sx:100,sy:100,sz:100}},
 {id:'horizontal-cylinder',name:'水平圆柱体',short:'R=50，D=100，Lᵧ=600 m',note:'轴向沿 y；圆形截面作有限走向拉伸。',body:{kind:'polygon',z:100,sx:100,sz:100,sy:600,points:circle(50,100)}},
 {id:'vertical-step',name:'铅垂台阶',short:'顶80 / 底200，Lᵧ=1600 m',note:'x=0 为接触边；右侧在 x=1800 m 截断。',body:{kind:'box',x:2900,z:140,sx:1800,sy:1600,sz:120}},
 {id:'inclined-step',name:'倾斜台阶',short:'顶80 / 底240，倾角45°',note:'左界随深度向右倾；Lᵧ=1600 m，右端1800 m。',body:{kind:'polygon',x:2900,z:160,sx:1800,sy:1600,sz:160,points:points([[0,80],[1800,80],[1800,240],[160,240]])}},
 {id:'vertical-column-2d',name:'二度铅垂柱体',short:'宽120，顶70 / 底320 m',note:'二维 y 无限；三维对应体 Lᵧ=1000 m。',body:{kind:'box',z:195,sx:120,sy:1000,sz:250}},
 {id:'inclined-vein',name:'倾斜脉',short:'水平厚40，顶60 / 底320 m',note:'向右倾52.4°；顶部中心x=-90 m，Lᵧ=600 m。',body:{kind:'polygon',x:2010,z:190,sx:240,sy:600,sz:260,points:points([[-110,60],[-70,60],[130,320],[90,320]])}},
 {id:'vertical-cylinder',name:'铅垂圆柱体',short:'R=60，顶80 / 底320 m',note:'中心 X–Z 截面为矩形；三维为直立圆柱。',body:{kind:'cylinder',z:200,sx:120,sy:120,sz:240}},
 {id:'box',name:'直立长方体',short:'140×220，顶90 / 底290 m',note:'长宽为 x×y，矩形中心剖面。',body:{kind:'box',z:190,sx:140,sy:220,sz:200}}
];
function model(id,dimension=3,resolution=24){const entry=cases.find(c=>c.id===id)||cases[0],b={...base,...entry.body,id:entry.id,name:entry.name};if(dimension===2&&b.kind==='cylinder')b.kind='box';return {version:1,dimension,domain:{width:4000,north:2000,depth:600},observation:{xMin:1600,xMax:2400,yMin:600,yMax:1400},background:0,method:'standard',cell:10,resolution,nx:entry.id==='vertical-cylinder'?29:41,ny:entry.id==='vertical-cylinder'?29:41,obsHeight:0,noise:0,seed:7,profile:{x1:1600,y1:1000,x2:2400,y2:1000,n:201},bodies:[b]};}
function validation(resolution=24,voxel=false){const s=model('sphere',3,resolution);s.domain={width:4000,north:2000,depth:600};s.observation={xMin:1800,xMax:2200,yMin:800,yMax:1200};s.nx=s.ny=11;s.profile={x1:1800,y1:1000,x2:2200,y2:1000,n:201};if(voxel)s.bodies[0].kind='ellipsoid';return s;}
return {origin,cases,model,validation};
});
