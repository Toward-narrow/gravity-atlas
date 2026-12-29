'use strict';
const assert=require('node:assert/strict');
global.window=global;
const F=global.ForwardPhysics=require('./forward-physics.js');
const processor=require('./processing-physics.js');
require('./inversion-physics.js');
require('./inversion-volume.js');
const P=InversionPhysics,V=VolumePhysics;
const close=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<eps,a+' != '+b);

async function profile(){
  const csv=['# F=50000 nT, I=60°, D=0°','x_m,y_m,z_m,gz_mGal,clean_gz_mGal,terrain_mGal,dt_nT',
    ...Array.from({length:20},(_,i)=>[10*i,0,-2*i,i+4,i+3,3,50-i].join(','))].join('\n');
  const line=P.parseCSV(csv),processed=processor.parse(csv,'g',false);
  close(line.factor,.75);
  assert.equal(line.angle,90);
  const grid=P.gridFor(line,120);
  assert.ok(grid.cells.some(c=>c.top<0));
  for(const [i,p] of line.points.entries()){
    close(p.grav,i+1);
    close(p.gravRef,i);
    close(processed.points[i].g,p.grav);
    for(const c of grid.cells)if(c.left<=p.x&&c.right>=p.x)assert.ok(p.z<c.top);
  }
  assert.throws(()=>P.parseCSV(csv.replace('4,3,3,50','4,3,,50')));
  assert.throws(()=>P.fromPoints(line.points.map(p=>({...p,x:0}))));
  assert.throws(()=>P.fromPoints(line.points.map(p=>({...p,mag:1,grav:1}))));
  const test=F.example(2);
  test.field={inclination:47,declination:35,strength:400*Math.PI};
  test.bodies=[{...test.bodies[0],chi:1,points:[[200,100],[400,100],[400,300],[200,300]]}];
  const {factor,angle}=P.projectField({channels:['mag']},test.field);
  const rect={left:200,right:400,top:100,bottom:300};
  const kernel=F.compile(test);
  for(const x of [0,200,310,450,710]){
    close(P.response({x,z:0},rect,'mag',2*angle*Math.PI/180)*factor,kernel.magneticAt(x,0,0)[0]);
  }
  const phase=2.2,data=P.example('bodies',phase,0);
  const fit=await P.invert(data,phase,500,.02,()=>{});
  for(const f of data.channels){
    const obs=data.points.map(p=>p[f]);
    for(const name of ['smooth','sparse','joint']){
      const r=fit.results[f][name];
      assert.ok(P.rms(obs.map((v,i)=>r.predicted[i]-v))<.2*P.rms(obs));
      assert.ok(r.model.every(Number.isFinite));
    }
  }
}

async function volume(){
  const settings=F.example(3);
  settings.field={inclination:54,declination:25,strength:48000};
  settings.nx=27;settings.ny=19;settings.obsHeight=48;
  const {map}=await F.compute(settings);
  const source={points:map,nx:settings.nx,key:'g',surfaceZ:0};
  for(const change of [{x:0},{z:20},{g:NaN}]){
    const points=map.slice();points[1]={...points[1],...change};
    assert.throws(()=>V.survey({...source,points}));
  }
  assert.throws(()=>V.survey({...source,points:map.slice(1)}));
  assert.throws(()=>V.survey({...source,points:map.map(p=>({...p,g:0}))}));
  const params={...settings.field,depth:848,strength:.006};
  await assert.rejects(V.invert(V.survey(source),params,()=>{},()=>true),/取消/);
  for(const key of ['g','dt','rtp']){
    const s=V.survey({...source,key});
    const {grid,results,stationCount}=await V.invert(s,params);
    assert.equal(stationCount,21*19);
    assert.ok(grid.cells.every(c=>c.box[4]>0));
    const direction=key==='rtp'?[0,0,1]:F.fieldDirection(settings.field);
    for(const fit of Object.values(results)){
      assert.ok(fit.rmse<.2*P.rms(s.values),key+' '+fit.rmse);
      close(fit.residual.reduce((a,b)=>a+b,0),0,1e-7);
      // Recompute directly without using the translated kernel, including unsampled stations.
      for(const index of [0,2,111,225,map.length-1]){
        const {x,y,z}=map[index];
        const pred=grid.cells.reduce((sum,{box},k)=>sum+fit.model[k]*(key==='g'?
          F.prismGz(box,1000,x,y,z):100*F.prismProjection(box,x,y,z,...direction)),fit.offset);
        close(pred,fit.predicted[index],1e-6);
        close(pred-s.values[index],fit.residual[index],1e-6);
      }
    }
  }
}
(async()=>{await profile();await volume();console.log('Profile, terrain, joint inversion and 3D full-grid predictions passed.');})()
  .catch(e=>{console.error(e);process.exitCode=1;});
