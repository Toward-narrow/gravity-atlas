'use strict';
const assert=require('node:assert/strict');
const {prepare,parseProfile}=require('./continuation-physics.js');
function close(actual,expected,eps=1e-10){
  assert.ok(Math.abs(actual-expected)<eps,actual+' vs '+expected);
}
for(const [nx,ny,a,b] of [[31,1,3,0],[32,19,3,5],[11,12,0,3]]){
  const dx=14,dy=21,h=9;
  const points=Array.from({length:nx*ny},(_,i)=>{
    const x=i%nx,y=Math.floor(i/nx);
    const v=Math.cos(Math.PI*a*(x+.5)/nx)*Math.cos(Math.PI*b*(y+.5)/ny);
    return {x:x*dx,y:y*dy,z:-20,g:7+v};
  });
  const model=prepare(points,nx,'g');
  const expected=Math.exp(-Math.PI*h*Math.hypot(a/(nx*dx),b/(ny*dy)));
  assert.ok(model.regular);
  assert.deepEqual(model.run(0),model.values);
  model.run(h).forEach((value,i)=>close(value,7+expected*(points[i].g-7)));
  const down=model.run(-h,4),lambda=(4-Math.sqrt(15))**2;
  down.forEach((value,i)=>close(value,7+(1+lambda)*expected/(expected**2+lambda)*(points[i].g-7)));
  for(const height of [-1,-10,-20,-100,-1e4]){
    model.run(height,2).forEach((value,i)=>assert.ok(Math.abs(value-7)<=2*Math.abs(points[i].g-7)+1e-10));
  }
  if(ny===1){
    const reversed=prepare(points.reverse(),nx,'g');
    reversed.run(h).reverse().forEach((value,i)=>close(value,model.run(h)[i]));
  }
}
const terrain=parseProfile('# x z dt\n0, 0, 8\n2 -1 8\n5\t-2\t8\n9 -1 8','dt');
const model=prepare(terrain,terrain.length,'dt');
assert.equal(model.regular,false);
assert.equal(model.run(10).length,terrain.length);
assert.equal(model.rmse,0);
for(const h of [-1,0,10])model.run(h).forEach(v=>close(v,8));
assert.throws(()=>model.run(-model.depth));
assert.throws(()=>prepare([...terrain,terrain[3]],5,'dt'));
assert.throws(()=>parseProfile('1 2 bad','dt'));
assert.throws(()=>prepare([],0,'g'));
const irregular=Array.from({length:87},(_,i)=>{
  const x=i*8+Math.sin(i),z=-i*.7;
  return {x,z,g:(90-z)/((x-340)**2+(90-z)**2)};
});
const approx=prepare(irregular,87,'g');
assert.ok(approx.rmse<.0001);
assert.ok(Math.max(...approx.run(20))<Math.max(...approx.values));
assert.ok(Math.max(...approx.run(-5))>Math.max(...approx.values));
const up50=approx.run(50),down50=approx.run(-50);
assert.equal(approx.fitFor(-50).depth,75);
assert.equal(down50.length,irregular.length);
assert.ok(down50.every(Number.isFinite));
assert.deepEqual(approx.run(50),up50);
assert.deepEqual(approx.run(-50),down50);
assert.throws(()=>approx.run(-approx.maxDown-1));
console.log('Continuation profile, grid, stability and terrain tests passed.');
