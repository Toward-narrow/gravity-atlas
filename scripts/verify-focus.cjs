/* Analytic kernels, independent raster, separation of solver and truth data. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
global.window=global;
const F=global.ForwardPhysics=require('../forward-physics.js');
require('../inversion-physics.js');
require('../inversion-linked.js');
require('../inversion-boundary.js');
require('../inversion-focus.js');
const H=FocusedProfile,P=InversionPhysics;
const points=Array.from({length:27},(_,i)=>({x:i*4-35,z:-3+Math.sin(i)}));
for(const shear of [-1,0,.6]){
  const parts=H.geometry([24,29,Math.log(18),Math.log(9),.6,.2,-.1,.03,shear,-.44,.25]);
  assert.equal(parts.length,shear?2:1);
  for(const angle of [0,.33,Math.PI,-1.2]){
    const v=H.field(parts,points,angle);
    points.forEach(({x,z},i)=>{
      const gravity=parts.reduce((s,q)=>s+F.polygonGz(q,1000,x,z),0);
      const mag=parts.reduce((s,q)=>s+100*F.polygonProjection(q,1,x,z,Math.cos(angle/2),Math.sin(angle/2)),0);
      assert.ok(Math.abs(v[i]-gravity)<1e-10);
      assert.ok(Math.abs(v[i+points.length]-mag)<1e-9);
    });
  }
}
async function test(){
  const folder=path.resolve(__dirname,'../../重磁实验');
  const read=key=>fs.readFileSync(path.join(folder,key+'.dat'),'utf8').trim().split(/\r?\n/).map(line=>line.trim().split(/\s+/).map(Number));
  const mag=read('mag');
  const d=P.fromPoints(read('grav').map(([x,z,grav],i)=>({x,z,grav,mag:mag[i][2]})));
  const sol=await H.solve(d.points,231,.035);
  assert.equal(sol.faults.length,2);
  assert.ok(sol.error<sol.intact.error);
  assert.ok(sol.faults.every(t=>t.byField.every(v=>v>0)&&t.penalty>=.1));
  assert.equal(LinkedProfile.detect(sol.grav.grid,sol.grav.model).length,6);
  assert.equal(sol.grav.model.length,240*96);
  for(const key of ['grav','mag'])assert.ok(sol[key].predicted.every(Number.isFinite));
  const testPoints=d.points.map((p,i)=>({...p,x:p.x+53,grav:p.grav+1.5,mag:p.mag-180,
    gravRef:i*100,magRef:-i*200}));
  const shifted=await H.solve(testPoints,231,.035);
  assert.equal(shifted.faults.length,sol.faults.length);
  shifted.faults.forEach((t,i)=>{
    assert.ok(Math.abs(t.x-sol.faults[i].x-53)<.3);
    assert.ok(Math.abs(t.throw-sol.faults[i].throw)<.3);
  });
  console.log('Split kernels, DAT-only fitting, cut removal and coordinate/background shifts passed.');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
