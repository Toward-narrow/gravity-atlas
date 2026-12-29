const assert=require('node:assert/strict'),fs=require('node:fs'),P=require('./forward-physics.js'),T=require('./traditional-2d-physics.js');
let checks=0;function near(a,b,t,label){assert.ok(Math.abs(a-b)<=t,`${label}: ${a} vs ${b}`);checks++;}
(async()=>{
const m=P.example(2);m.method='legacy';m.profile.n=41;const r=await P.compute(m),ref=fs.readFileSync(require('node:path').join(__dirname,'data/forward-reference-profile.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(s=>Number(s.split(',')[2]));const err=Math.max(...r.profile.map((p,i)=>Math.abs(p.g-ref[i])));near(err,0,1e-14,'original MATLAB 41-point baseline');
// Published Harmonica example: upward observation 30 -> depth -30.
const prism=[-34,5,-18,14,146,345];for(const [x,value]of [[-40,.06552],[0,.06629],[40,.06174]])near(P.prismGz(prism,2670,x,0,-30),value,5e-6,'published Harmonica prism');
const box=[-100,100,-150,150,200,400],density=500;let numeric=0,n=60,dx=200/n,dy=300/n,dz=200/n;
for(let k=0;k<n;k++)for(let j=0;j<n;j++)for(let i=0;i<n;i++){const x=-100+(i+.5)*dx-73,y=-150+(j+.5)*dy+38,z=200+(k+.5)*dz+25;numeric+=P.G*1e5*density*dx*dy*dz*z/Math.hypot(x,y,z)**3;}
near(P.prismGz(box,density,73,-38,-25),numeric,1e-5,'independent 3-D volume quadrature');
near(P.prismGz(box,density,73,38,0),P.prismGz(box,density,-73,-38,0),1e-12,'prism symmetry');
near(P.prismGz(box,density,0,0,0),-P.prismGz(box,-density,0,0,0),1e-12,'density sign');
const rectangle=[[-100,200],[100,200],[100,400],[-100,400]];let integration=0;
for(let j=0;j<200;j++)for(let i=0;i<200;i++){const x=-100+(i+.5),z=200+(j+.5);integration+=2*P.G*1e5*density*z/(x*x+z*z);}
near(P.polygonGz(rectangle,density,0,0),integration,2e-6,'independent infinite-strike 2-D integral');near(P.polygonGz([...rectangle].reverse(),density,0,0),P.polygonGz(rectangle,density,0,0),1e-12,'orientation invariance');
const classical=T.polygon(rectangle,density,0,0);
near(classical.total,integration,2e-6,'signed triangle method vs independent area quadrature');
near(T.polygon([...rectangle].reverse(),density,83,31).total,P.polygonGz(rectangle,density,83,-31),1e-12,'signed triangles with reversed winding and raised station');
assert.deepEqual(T.rayLayers(classical.edges,Math.PI/2).map(({top,bottom,winding})=>({top,bottom,winding})),[{top:0,bottom:200,winding:0},{top:200,bottom:400,winding:1}]);checks++;
const concave=[[0,100],[200,100],[200,200],[90,200],[90,300],[200,300],[200,400],[0,400]];
const sliced=T.rayLayers(T.polygon(concave,density,150,0).edges,Math.PI/2);
assert.deepEqual(sliced.map(({positive,negative,winding})=>[positive.length,negative.length,winding]),[[2,2,0],[2,1,1],[1,1,0],[1,0,1]]);checks++;
const radial=T.polygon([[0,100],[200,100],[200,300],[0,300]],density,0,0).edges[3];
assert.equal(T.rayIntersection(radial,Math.PI/2),null);near(radial.integral,0,0,'a radial edge contributes zero');
const graticule=T.preparePlate(rectangle,0,72,30,4);
const reading=T.plateAt(graticule,density,0,true);
near(reading.total,classical.total,0.002,'graticule vs signed triangles');
near(reading.equivalent,reading.cells.reduce((sum,n)=>sum+n,0)/16,0,'graticule detail sums to the full reading');
near(T.plateAt(graticule,-density,0).total,-reading.total,0,'graticule density sign');
const sphere={...P.example().bodies[0],kind:'sphere',x:1000,y:1000,z:300,sx:200,sy:200,sz:200,rho:3.1};const s=P.example();s.bodies=[sphere];const analytic=P.G*1e5*500*(4*Math.PI/3*100**3)/300**2;near(P.compile(s).at(1000,1000,0)[0],analytic,1e-12,'sphere analytic');s.bodies.push({...sphere,rho:2.1});near(P.compile(s).at(800,1000,0).reduce((a,b)=>a+b),0,1e-12,'linear superposition');
const b={...sphere,kind:'box',sx:240,sy:400,sz:200,yaw:0};s.bodies=[b];const v0=P.compile(s).at(1130,1070,0)[0];b.yaw=90;near(P.compile(s).at(930,1130,0)[0],v0,1e-12,'rotation equivalence');
for(const point of [[-100,-150,0],[100,150,0],[0,0,200],[100,0,200]]){assert.ok(Number.isFinite(P.prismGz(box,500,...point)));checks++;}
assert.throws(()=>P.validatePolygon([[0,0],[100,100],[0,100],[100,0]]));checks++;assert.throws(()=>P.validate({...P.example(),nx:NaN}));checks++;assert.throws(()=>P.validate({...P.example(),bodies:[{...sphere,z:50}]}));checks++;
const nstate=P.example(2);nstate.noise=5;const n1=await P.compute(nstate),n2=await P.compute(nstate);assert.deepEqual(n1.profile,n2.profile);checks++;assert.ok(n1.profile.every(p=>Math.abs(p.g-p.clean)<=Math.abs(p.clean)*.050000001));checks++;
const Terrain = require('./forward-terrain.js');
const raw = Terrain.parsePoints(fs.readFileSync(require('node:path').join(__dirname,'topo.dat'),'utf8'));
assert.deepEqual(Terrain.parsePoints('\uFEFFx_m,z_m\n46.7,7.5D0\n-20,-30.2 # high ground'),[[-20,-30.2],[46.7,7.5]]);checks++;
assert.throws(()=>Terrain.parsePoints('3 4\n3 5'),/不能重复/);checks++;
assert.throws(()=>Terrain.parsePoints('1,,3\n2,4'),/第 1 行/);checks++;
{
  const survey=P.example(2);
  survey.stations=raw.slice().reverse();
  const before=await P.compute(survey);
  const plan={...Terrain.planGround(survey),mode:'follow',left:-100,right:2000,offset:12,
    extra:[[-100,0],[300,100],[1200,-40],[2000,0]]};
  Terrain.setGround(survey,survey.stations,plan);
  const saved=JSON.parse(JSON.stringify(survey));
  assert.deepEqual(saved.stations,raw.slice().reverse());checks++;
  assert.equal(saved.terrain.points.length,raw.length+3);checks++;
  assert.deepEqual(Terrain.groundLine(saved.stations,Terrain.planGround(saved)),saved.terrain.points);checks++;
  for(const [x,z] of raw)near(P.groundAt(saved.terrain.points,x)-z,12,1e-10,'survey clearance');
  assert.deepEqual((await P.compute(saved)).profile.map(p=>p.g),before.profile.map(p=>p.g));checks++;
  Terrain.setGround(saved,saved.stations,{...plan,mode:'flat',level:10});
  assert.deepEqual(saved.terrain.points,[[-100,10],[2000,10]]);checks++;
  assert.deepEqual(P.profileStations(saved).map(p=>[p.x,p.z]),raw.slice().reverse());checks++;
  assert.deepEqual(Terrain.groundLine(raw,{...plan,mode:'custom',custom:[[0,2],[500,8]]}),
    [[-100,2],[0,2],[500,8],[2000,8]]);checks++;
  assert.throws(()=>Terrain.groundLine(raw,{...plan,right:500}),/包含全部测点/);checks++;
  assert.throws(()=>Terrain.groundLine([[0,1],[0,2],[100,3]],plan),/不同测点高度/);checks++;
}
const custom=Terrain.modelFromPoints([[-20,-30],[15,-4],[60,-70]],'rough.dat');
custom.bodies=[{...P.example(2).bodies[0],points:[[-16,-5],[59,-5],[59,20],[-16,20]]}];
assert.throws(()=>P.validate(custom),/局部地表/);checks++;
custom.bodies[0].points=[[-16,8],[59,8],[59,20],[-16,20]];
custom.obsHeight=5;
const customResult=await P.compute(custom),customVector=await P.computeVector(custom);
assert.deepEqual(customResult.profile.map(p=>[p.x,p.z,p.d]),[[-20,-35,0],[15,-9,35],[60,-75,80]]);checks++;
for(const [i,p] of customResult.profile.entries())near(p.g,customVector.profile[i].gz,1e-12,'scalar/vector terrain stations');
const flatCustom=Terrain.modelFromPoints([[0,0],[20.7,0],[300,0]],'flat.dat');
flatCustom.bodies=Terrain.makeLayers(flatCustom,{x1:0,x2:300,dip:5,burial:75,beds:[{name:'dipping bed',thickness:20,contrast:.5}]});
near(P.bounds(flatCustom.bodies[0])[3],100,1e-12,'bed clips against model base');
P.validate(flatCustom);checks++;
{
  const model=P.example(2);
  model.reliefDatum=0;
  model.stations=[[50,-100],[150,-100]];
  model.terrain={name:'平地',points:[[0,0],[200,0]]};
  near((await P.compute(model)).profile[0].terrainGz,0,0,'flat datum');
  const ridge=[[0,0],[50,-30],[100,0]],valley=[[100,0],[150,30],[200,0]];
  model.terrain.points=[...ridge,...valley.slice(1)];
  for(const p of (await P.compute(model)).profile){
    const attraction=poly=>P.polygonGz(poly,model.background*1000,p.x,p.z);
    near(p.terrainGz,attraction(ridge)-attraction(valley),1e-10,'signed relief across datum');
    near(p.clean-p.terrainGz,p.by.reduce((a,b)=>a+b,0),1e-10,'remove relief');
  }
}

// Integrate the infinite-strike area kernel independently: integrate z
// analytically between paired edge intersections, then integrate over x.
function integratedGz(points, contrast, station) {
  const edges=points.map((a,i)=>[a,points[(i+1)%points.length]]);
  const xs=points.map(p=>p[0]);
  const splits=station.x>Math.min(...xs)&&station.x<Math.max(...xs)?[station.x]:[];
  const breaks=[...new Set([...xs,...splits])].sort((a,b)=>a-b);
  function slice(x) {
    const z=edges.flatMap(([a,b])=>(a[0]>x)!==(b[0]>x)?[a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])]:[])
      .sort((a,b)=>a-b);
    const dx2=(x-station.x)**2;
    let sum=0;
    for(let i=0;i<z.length;i+=2){
      sum+=Math.log((dx2+(z[i+1]-station.z)**2)/(dx2+(z[i]-station.z)**2));
    }
    return sum;
  }
  let sum=0;
  for(let i=1;i<breaks.length;i++){
    const a=breaks[i-1],b=breaks[i],width=b-a;
    // At a surface station the slice integral can have a logarithmic
    // endpoint singularity. Stretch x = x_station ± width*u^4 there.
    const end=a===station.x?a:b===station.x?b:null;
    const integrand=end===null?u=>width*slice(a+width*u):u=>{
      const x=end+(end===a?1:-1)*width*u**4;
      return x===end?0:4*width*u**3*slice(x);
    };
    function gauss(lo,hi) {
      const midpoint=(lo+hi)/2,offset=(hi-lo)/(2*Math.sqrt(3));
      return (hi-lo)/2*(integrand(midpoint-offset)+integrand(midpoint+offset));
    }
    function adaptive(lo,hi,total,level) {
      const mid=(lo+hi)/2,left=gauss(lo,mid),right=gauss(mid,hi);
      if(level===0||Math.abs(left+right-total)<2e-8*(hi-lo))return left+right;
      return adaptive(lo,mid,left,level-1)+adaptive(mid,hi,right,level-1);
    }
    sum+=adaptive(0,1,gauss(0,1),16);
  }
  return P.G*1e8*contrast*sum;
}
let terrainError=0;
for(const kind of ['bodies','layers']){
  const model=Terrain.example(kind),result=await P.compute(model);
  assert.deepEqual(result.profile.map(p=>[p.x,p.z]),raw);checks++;
  assert.equal(model.bodies.length,kind==='bodies'?6:7);checks++;
  assert.equal(model.domain.depth,100);checks++;
  assert.ok(result.profile.every(p=>Number.isFinite(p.g)));checks++;
  assert.ok(model.bodies.every((b,i)=>Math.sign(b.rho-model.background)===(i%2?1:-1)));checks++;
  const cover=kind==='bodies'?50:0;
  for(const body of model.bodies){
    const edges=body.points.map((a,i)=>[a,body.points[(i+1)%body.points.length]]);
    for(const [[a,za],[b,zb]] of edges){
      assert.ok(za-P.groundAt(raw,a)>=cover-1e-8);
      for(const [x,z] of raw){
        if(x>Math.min(a,b)&&x<Math.max(a,b))assert.ok(za+(zb-za)*(x-a)/(b-a)-z>=cover-1e-8);
      }
    }
  }
  checks++;
  for(const p of result.profile){
    const independent=model.bodies.reduce((sum,b)=>sum+integratedGz(b.points,b.rho-model.background,p),0);
    terrainError=Math.max(terrainError,Math.abs(independent-p.g));
  }
}
near(terrainError,0,1e-8,'topo.dat models against independent 2-D area integration');
const lateral=Terrain.example('layers');
for(const [i,b] of lateral.bodies.entries()){
  const {contacts}=lateral.contactConfig;
  const left=contacts[i-1];
  const right=contacts[i];
  const x0=left?.topX??0,x1=right?.topX??720.567;
  assert.ok(b.points.some(([x,z])=>x===x0&&Math.abs(z-P.groundAt(raw,x0))<1e-10));
  assert.ok(b.points.some(([x,z])=>x===x1&&Math.abs(z-P.groundAt(raw,x1))<1e-10));
  if(right){
    const same=(point,list)=>list.some(p=>p[0]===point[0]&&p[1]===point[1]);
    for(const point of [[right.topX,P.groundAt(raw,right.topX)],...right.knots,[right.bottomX,100]]){
      assert.ok(same(point,b.points)&&same(point,lateral.bodies[i+1].points));
    }
  }
  checks++;
}
const crossed=P.clone(lateral.contactConfig);
crossed.contacts[0].knots[0][0]=200;
assert.throws(()=>Terrain.makeContactLayers(lateral,crossed.contacts,crossed.beds),/不能交叉/);checks++;
lateral.method='legacy';
const legacyTerrain=await P.compute(lateral),legacyTerrainVector=await P.computeVector(lateral);
assert.deepEqual(legacyTerrain.profile.map(p=>[p.x,p.z]),raw);checks++;
assert.ok(legacyTerrain.profile.every((p,i)=>Number.isFinite(p.g)&&Math.abs(p.g-legacyTerrainVector.profile[i].gz)<1e-12));checks++;
// A route may be irregular, revisit x, and extend past the source domain.
const free=P.example(2);
free.bodies=[{...free.bodies[0],points:[[450,180],[550,180],[550,260],[450,260]]}];
free.stations=[[530,-20],[-70,10],[530,20],[492,-32]];free.obsHeight=5;
const freeResult=await P.compute(free);
assert.deepEqual(freeResult.profile.map(p=>[p.x,p.z,p.d]),
  [[530,-25,0],[-70,5,600],[530,15,1200],[492,-37,1238]]);checks++;
for(const p of freeResult.profile)near(p.g,P.polygonGz(free.bodies[0].points,-600,p.x,p.z),1e-12,'custom station kernel');

const geology=P.clone(free);
const fault={id:'f',name:'断层',type:'fault',enabled:true,targets:['body-1'],x:500,dip:90,throw:20,side:'right'};
geology.events=[fault];
const displaced=await P.compute(geology),solid=P.resolvedOutlines(geology)[0];
near(solid.reduce((sum,p)=>sum+P.area(p),0),8000,1e-8,'fault preserves area in the interior');
// A second fault previews the first event's geometry. Stroke the perimeter
// including fault steps, never the strip seams shared by two polygons.
const {contours}=require('./forward-geology.js');
const perimeter=rings=>rings.reduce((sum,p)=>sum+p.reduce((length,[x,z],i)=>{
  const [u,v]=p[(i+1)%p.length];
  return length+Math.hypot(u-x,v-z);
},0),0);
const firstSnapshot=JSON.stringify(solid);
near(perimeter(contours(solid)),400,1e-8,'partial seam after fault');
assert.equal(JSON.stringify(solid),firstSnapshot);checks++;
const twice=P.resolvedOutlines({...geology,events:[fault,{...fault,id:'f2',x:525,throw:30}]})[0];
near(perimeter(contours(twice)),460,1e-8,'two fault steps');
const apart=P.resolvedOutlines({...geology,events:[{...fault,throw:100}]})[0];
assert.equal(contours(apart).length,2);checks++;
near(perimeter(contours(apart)),520,1e-8,'disconnected blocks');
const diagonal=[[[0,0],[4,0],[4,4]],[[0,0],[2,2],[0,4]],[[2,2],[4,4],[0,4]]];
near(perimeter(contours(diagonal)),16,1e-8,'subdivided diagonal seam');
const blockA=[[450,180],[500,180],[500,260],[450,260]];
const blockB=[[500,200],[550,200],[550,280],[500,280]];
for(const p of displaced.profile){
  near(p.g,P.polygonGz(blockA,-600,p.x,p.z)+P.polygonGz(blockB,-600,p.x,p.z),1e-12,'fault applies before compute');
}
const erosion={id:'e',name:'侵蚀',type:'erosion',enabled:true,targets:null,points:[[0,220],[2000,220]]};
const fold={id:'w',name:'褶皱',type:'fold',enabled:true,targets:null,points:[[400,0],[500,-20],[600,0]]};
const source=JSON.stringify(geology.bodies);
const before={...geology,events:[erosion,fault]},after={...geology,events:[fault,erosion]};
const areaOf=model=>P.resolvedOutlines(model)[0].reduce((sum,p)=>sum+P.area(p),0);
near(areaOf(before),4000,1e-8,'erosion then fault');
near(areaOf(after),5000,1e-8,'fault then erosion');
near(areaOf({...geology,events:[fold]}),8000,1e-8,'fold preserves area in the interior');
assert.equal(JSON.stringify(geology.bodies),source);checks++;
const restored=await P.compute({...geology,events:[{...fault,enabled:false}]});
assert.deepEqual(restored.profile,freeResult.profile);checks++;
const unaffected=await P.compute({...geology,events:[{...fault,targets:['other-body']}]});
assert.deepEqual(unaffected.profile,freeResult.profile);checks++;
const exported=P.matlabModel(geology);
assert.equal(exported.events,undefined);
assert.equal(exported.sourceBodyCount,1);
assert.ok(exported.bodies.every(b=>b.sourceIndex===1));checks++;

const customGround=P.clone(free);
customGround.clipGround=true;
customGround.terrain={name:'editable surface',points:[[0,200],[2000,240]]};
near(areaOf(customGround),5000,1e-8,'final surface clips the source area');
assert.deepEqual((await P.compute(customGround)).profile.map(p=>[p.x,p.z]),freeResult.profile.map(p=>[p.x,p.z]));checks++;
const layers=Terrain.horizonLayers(P.example(2),[[[0,220],[1100,300],[2000,210]],[[0,600],[700,550],[2000,600]]],
  [{name:'A',contrast:.8},{name:'B',contrast:-.5},{name:'C',contrast:.3}]);
near(layers.reduce((sum,b)=>sum+Math.abs(P.area(b.points)),0),2000000,1e-8,'independent horizons fill the section');
const overlap=P.clone(free);
const insert={...P.clone(free.bodies[0]),id:'insert',rho:3.6,points:[[470,200],[510,200],[510,250],[470,250]]};
overlap.bodies.push(insert);
overlap.overlap='replace';
const overlay=P.resolvedOutlines(overlap);
near(overlay[0].reduce((sum,p)=>sum+P.area(p),0),6000,1e-8,'replacement cuts the host rock');
near(overlay[1].reduce((sum,p)=>sum+P.area(p),0),2000,1e-8,'replacement retains the embedded body');
for(const p of (await P.compute(overlap)).profile){
  const body=P.polygonGz(insert.points,1000,p.x,p.z);
  near(p.by[1],body,1e-12,'absolute inserted density');
  near(p.by[0]+p.by[1],P.polygonGz(free.bodies[0].points,-600,p.x,p.z)+1.6*body,1e-12,'replacement physical superposition');
}
const continuity=Terrain.example('layers');
const faultSlope=(530-340)/(100-P.groundAt(raw,340));
continuity.events=[{...fault,targets:null,x:340-faultSlope*P.groundAt(raw,340),
  dip:Math.atan(1/faultSlope)*180/Math.PI,throw:30,extendBeds:true}];
const sectionArea=continuity.bodies.reduce((sum,b)=>sum+Math.abs(P.area(b.points)),0);
near(P.resolvedOutlines(continuity).flat().reduce((sum,p)=>sum+P.area(p),0),
  sectionArea,1e-6,'continuous beds fill the section after faulting');
const results={checks,terrain_max_error_mGal:terrainError,legacy_max_error_mGal:err,prism_independent_error_mGal:Math.abs(P.prismGz(box,density,73,-38,-25)-numeric),sphere_peak_mGal:analytic};console.log(results);
})().catch(e=>{console.error(e);process.exitCode=1;});
