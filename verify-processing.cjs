'use strict';
const assert=require('node:assert/strict');
const P=require('./continuation-physics.js');
const F=require('./processing-physics.js');
function close(x,y){
  assert.ok(Math.abs(x-y)<1e-9,x+' vs '+y);
}
for(const ny of [1,13]){
  const nx=25,dx=3,dy=2,kx=2*Math.PI/(dx*nx),ky=ny===1?0:3*Math.PI/(dy*ny);
  const pts=Array.from({length:nx*ny},(_,i)=>{
    const x=(i%nx+.5)*dx,y=(Math.floor(i/nx)+.5)*dy;
    const g=2+Math.cos(kx*x)*Math.cos(ky*y);
    return {x,y,z:0,g};
  });
  const model=P.prepare(pts,nx,'g');
  const run=(group,kind,params={})=>F.run(model,pts,{group,kind,...params});
  const x=run('derive','dx'),y=run('derive','dy'),z=run('derive','dz'),zz=run('derive','dzz');
  const gradient=run('derive','horizontal');
  const pole=run('magnet','pole',{inclination:90,declination:20,stability:.1});
  const wave={short:2*Math.PI/Math.hypot(kx,ky),order:2};
  const low=run('filter','low',wave),high=run('filter','high',wave);
  const regional=run('separate','height',{height:12,component:'regional'});
  const local=run('separate','height',{height:12,component:'local'});
  const tilt=run('derive','tilt');
  pts.forEach((p,i)=>{
    close(x[i],-kx*Math.sin(kx*p.x)*Math.cos(ky*p.y));
    close(y[i],-ky*Math.sin(ky*p.y)*Math.cos(kx*p.x));
    close(z[i],Math.hypot(kx,ky)*(p.g-2));
    close(zz[i],(kx*kx+ky*ky)*(p.g-2));
    close(gradient[i],Math.hypot(x[i],y[i]));
    assert.ok(Math.abs(tilt[i])<=90);
    close(low[i]+high[i],p.g);
    close(high[i],.5*(p.g-2));
    close(pole[i],p.g);
    close(regional[i]+local[i],p.g);
  });
  const plane=pts.map(p=>({...p,g:5+2*p.x-4*p.y}));
  F.run(P.prepare(plane,nx,'g'),plane,{group:'prepare',kind:'line'}).forEach(v=>close(v,0));
}
const survey=F.parse('x_m,z_m,dt_nT,base_nT\n0,0,20,10\n2,-3,21,11\n5,-1,22,12','dt',false);
const irregular=P.prepare(survey.points,survey.nx,'dt');
F.run(irregular,survey.points,{group:'prepare',kind:'base',reference:10}).forEach(v=>close(v,20));
const level=irregular.level();
assert.ok(P.prepare(level,level.length,'dt').regular);
assert.ok(level.every(p=>p.z===-3));
const grid=F.parse('2 2 4\n1 2 3\n2 1 2\n1 1 1','g',true);
assert.deepEqual(grid.points.map(p=>p.g),[1,2,3,4]);
assert.throws(()=>F.parse('1 1 1\n1 1 1\n2 2 4\n2 1 3','g',true));
const scatter=F.parse('0 0 1\n0 1 2\n1 1 3','g','scatter');
close(scatter.points[0].g,1);
close(scatter.points.at(-1).g,3);
assert.ok(P.prepare(scatter.points,scatter.nx,'g').regular);
console.log('Processing checks passed.');
