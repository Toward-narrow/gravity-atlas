'use strict';
const assert=require('node:assert/strict');
const P=require('./forward-physics.js');
const T=require('./forward-terrain.js');
let checks=0;
function near(actual,expected,tol=1e-9){
  assert.ok(Math.abs(actual-expected)<=tol,actual+' vs '+expected);
  checks++;
}
function model(dimension,kind='box'){
  const s=P.example(dimension);
  s.bodies=[{...s.bodies[0],x:1000,y:1000,z:400,sx:200,sy:200,sz:200,kind,chi:.01}];
  s.field={strength:50000,inclination:90,declination:0};
  return s;
}
function dt(s,x=1000,y=1000,z=0){
  return P.compile(s).magneticAt(x,y,z).reduce((a,b)=>a+b,0);
}

// Cross-check the projected potential Hessian against the independent
// attraction kernels. Only used for exterior points, never by the studio.
function numerical(s,x,y,z){
  const c=P.compile(s),u=P.fieldDirection(s.field),h=.02;
  const g=t=>c.vectorAt(x+t*u[0],y+t*u[1],z+t*u[2])[0].reduce((a,b,i)=>a+b*u[i],0);
  const b=s.bodies[0];
  return (g(h)-g(-h))/(2*h*P.G*1e5*1000*(b.rho-s.background))*
    b.chi*s.field.strength/(4*Math.PI);
}
(async()=>{
  const slab=model(2);
  near(dt(slab),500/Math.PI*(Math.atan(100/300)-Math.atan(100/500)));
  slab.field.inclination=0;
  near(dt(slab),0);
  near(dt(slab,1000,1000,400),500);
  slab.field.declination=90;
  near(dt(slab),-500/Math.PI*(Math.atan(100/300)-Math.atan(100/500)));
  const ball=model(3,'sphere');
  near(dt(ball),2*500/3*(100/400)**3);
  ball.field.inclination=0;
  near(dt(ball),-500/3*(100/400)**3);
  for(const d of [2,3]){
    for(const kind of ['polygon','box','cylinder','ellipsoid','sphere']){
      const m=model(d,kind);
      m.field={strength:46100,inclination:-37,declination:52};
      if(kind!=='sphere')m.bodies[0].yaw=33;
      m.resolution=6;
      for(const obs of [[815,956,-10],[1123,890,-33],[1081,1209,0]]){
        near(dt(m,...obs),numerical(m,...obs),.00001);
      }
      if(kind==='polygon'){
        const v=dt(m);
        m.bodies[0].points.reverse();
        near(dt(m),v);
      }
    }
    const s=model(d);
    const v=dt(s);
    s.bodies[0].rho=s.background;
    near(dt(s),v);
    near(P.compile(s).at(1000,1000,0)[0],0);
    s.bodies[0].chi=-.02;
    near(dt(s),-2*v);
    s.bodies[0].chi=0;
    near(dt(s),0);
    s.bodies[0].chi=.01;
    s.bodies[0].enabled=false;
    near(dt(s),0);
    s.bodies[0].enabled=true;
    s.field.strength=0;
    near(dt(s),0);
    assert.throws(()=>P.validate({...s,field:{...s.field,inclination:91}}));
    s.bodies[0].chi=NaN;
    assert.throws(()=>P.validate(s));
  }
  const cover=model(2),single=dt(cover);
  cover.bodies.push({...cover.bodies[0],id:'second',chi:.02});
  near(dt(cover),single*3);
  cover.overlap='replace';
  near(dt(cover),single*2);
  cover.method='legacy';
  cover.bodies[1].rho=cover.background;
  assert.ok(dt(cover)>0);
  cover.bodies[1].chi=0;
  near(dt(cover),0);
  const faulted=model(2);
  faulted.events=[{id:'f',name:'fault',type:'fault',enabled:true,targets:null,x:1000,dip:90,throw:80,side:'right'}];
  assert.ok(Math.abs(dt(faulted)-single)>1);
  near(dt(faulted),numerical(faulted,1000,1000,0),1e-6);
  for(const m of [P.example(2),P.example(3),T.example('layers'),T.example('bodies')]){
    m.nx=m.ny=11;
    const r=await P.compute(m);
    for(const p of [...r.map,...r.profile]){
      near(p.dt,p.magBy.reduce((a,b)=>a+b,0));
      near(p.dt,p.cleanDt);
    }
    assert.ok(r.profile.some(p=>Math.abs(p.dt)>1e-5));
  }
  const board=T.example('board');
  const raw=T.parsePoints(require('node:fs').readFileSync(require('node:path').join(__dirname,'topo.dat'),'utf8'));
  assert.deepEqual(board.terrain.points,raw);
  assert.deepEqual(P.profileStations(board).map(p=>[p.x,p.z]),raw);
  assert.equal(raw.length,87);
  assert.equal(board.domain.depth,200);
  assert.equal(board.displayWest,true);
  assert.deepEqual(board.bodies.map(b=>b.chi),[-.02,.02,-.02,.20,-.02,.06]);
  board.bodies.forEach((b,i)=>{
    near(b.rho-board.background,i%2?.8:-.5);
    assert.ok(!i || board.bodies[i-1].x>b.x);
    assert.ok(P.outline(b).every(([x,z])=>z-P.groundAt(raw,x)>=1));
  });
  const clean=await P.compute(board);
  // The linear preset changes gravity but leaves all original Δχ values intact.
  const linked=P.clone(board);
  linked.linear={a:5,b:2.5};
  P.linkProperties(linked,'chi');
  near(P.backgroundKappa(linked),.02);
  assert.deepEqual(linked.bodies.map(b=>b.rho),[2.5,2.7,2.5,3.6,2.5,2.9]);
  const paired=await P.compute(JSON.parse(JSON.stringify(linked)));
  const kernel=P.compile(linked);
  const factor=linked.field.strength/(4*Math.PI*P.G*1e8*linked.linear.a);
  for(const [i,p] of paired.profile.entries()){
    near(p.dt,clean.profile[i].dt);
    // At the pole the full response follows one vertical gravity derivative.
    const h=.005,g=d=>kernel.at(p.x,p.y,p.z+d).reduce((a,b)=>a+b,0);
    near(p.rtp,factor*(g(-2*h)-8*g(-h)+8*g(h)-g(2*h))/(12*h),1e-4);
  }
  assert.ok(paired.profile.some((p,i)=>Math.abs(p.g-clean.profile[i].g)>1e-4));
  linked.bodies[0].rho=3.1;
  assert.throws(()=>P.validate(linked),/线性约束/);
  P.linkProperties(linked);
  near(linked.bodies[0].chi,.1);
  for(const s of [model(3,'sphere'),P.example(2)]){
    s.linear={a:-10,b:3};
    s.bodies[0].enabled=false;
    P.linkProperties(s);
    for(const body of s.bodies)near(body.rho,s.linear.a*(body.chi+P.backgroundKappa(s))+s.linear.b);
    P.validate(s);
  }
  linked.linear.a=0;
  assert.throws(()=>P.linkProperties(linked),/a ≠ 0/);
  linked.linear.a=100;
  const beforeError=P.clone(linked.bodies);
  assert.throws(()=>P.linkProperties(linked,'chi'),/密度超出/);
  assert.deepEqual(linked.bodies,beforeError);
  linked.linear.a=.001;
  assert.throws(()=>P.linkProperties(linked),/磁化率差超出/);
  const noMag=P.clone(board);
  noMag.bodies.forEach(b=>b.chi=0);
  const other=await P.compute(noMag);
  clean.profile.forEach((p,i)=>{
    near(p.g,other.profile[i].g);
    near(other.profile[i].dt,0);
    near(p.dt,p.magBy.reduce((a,b)=>a+b,0));
    near(p.g,p.by.reduce((a,b)=>a+b,0));
  });
  assert.ok(Math.max(...clean.profile.map(p=>p.dt))>1000);
  // Compare the pole channel against a separate vertical-field model,
  // including noisy, uneven stations and both 3-D magnetic kernels.
  const legacy=model(2);
  legacy.method='legacy';
  legacy.overlap='replace';
  for(const sample of [board,faulted,legacy,model(3,'sphere'),model(3)]){
    const s=P.clone(sample);
    s.field={strength:46750,inclination:27,declination:-31};
    s.nx=s.ny=11;
    s.noise=2;
    const before=JSON.stringify(s),r=await P.compute(s);
    assert.equal(JSON.stringify(s),before);
    const vertical=await P.compute({...s,field:{...s.field,inclination:90,declination:0}});
    for(const channel of ['profile','map']){
      r[channel].forEach((p,i)=>{
        const v=vertical[channel][i];
        near(p.rtp,v.dt);
        near(p.cleanRtp,v.cleanDt);
        near(p.cleanRtp,p.rtpBy.reduce((a,b)=>a+b,0));
        near(p.g,v.g);
        near(v.rtp,v.dt);
        assert.deepEqual(p.rtpBy,v.magBy);
      });
    }
    assert.ok(r.profile.some(p=>Math.abs(p.dt-p.rtp)>1e-6));
  }
  const alongStrike=await P.compute({...board,field:{strength:50000,inclination:0,declination:0}});
  alongStrike.profile.forEach((p,i)=>{
    near(p.dt,0);
    near(p.rtp,clean.profile[i].rtp);
  });
  console.log('Gravity/magnetics checks passed:',checks);
})().catch(err=>{console.error(err);process.exitCode=1;});
