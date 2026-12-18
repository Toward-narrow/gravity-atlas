const assert=require('node:assert/strict'),P=require('./forward-physics.js'),C=require('./body-comparison-cases.js');
let checks=0;const near=(a,b,t,s)=>{assert.ok(Math.abs(a-b)<t,`${s}: ${a} vs ${b}`);checks++;};
(async()=>{
const box=[-100,100,-150,150,200,400],obs=[73,-38,-25],rho=500,num=[0,0,0],n=64,d=[200/n,300/n,200/n];
for(let k=0;k<n;k++)for(let j=0;j<n;j++)for(let i=0;i<n;i++){const v=[-100+(i+.5)*d[0]-obs[0],-150+(j+.5)*d[1]-obs[1],200+(k+.5)*d[2]-obs[2]],f=P.G*1e5*rho*d[0]*d[1]*d[2]/Math.hypot(...v)**3;for(let c=0;c<3;c++)num[c]+=f*v[c];}
P.prismGravity(box,rho,...obs).forEach((g,i)=>near(g,num[i],1e-5,'independent volume integral '+i));
const poly=[[-100,200],[100,200],[100,400],[-100,400]],num2=[0,0],n2=300;
for(let j=0;j<n2;j++)for(let i=0;i<n2;i++){const v=[-100+(i+.5)*200/n2-73,200+(j+.5)*200/n2+25],f=2*P.G*1e5*rho*(200/n2)**2/(v[0]**2+v[1]**2);num2[0]+=f*v[0];num2[1]+=f*v[1];}
const p=P.polygonGravity(poly,rho,73,-25);near(p[0],num2[0],2e-6,'2D horizontal area integral');near(p[2],num2[1],2e-6,'2D vertical area integral');near(p[1],0,1e-16,'2D no along-strike acceleration');
const s=C.make('box','yaw',0).settings,a=P.compile(s).vectorAt(2080,2040,0)[0];s.bodies[0].yaw=90;const b=P.compile(s).vectorAt(1960,2080,0)[0];near(b[0],-a[1],1e-11,'rotate vector x');near(b[1],a[0],1e-11,'rotate vector y');near(b[2],a[2],1e-11,'rotate vector z');
for(const f of C.families)for(const v of C.configs(f.id)){const m=P.compile(v.settings);for(const xy of [[1800,1900],[2000,2000],[2230,2080]])near(m.vectorAt(...xy,0)[0][2],m.at(...xy,0)[0],1e-10,'old vertical kernel unchanged');const m2=P.compile(v.two);near(m2.vectorAt(1800,2000,0)[0][2],m2.at(1800,2000,0)[0],1e-10,'2D vertical unchanged');}
for(const f of ['step','column','vein','box']){const vs=C.configs(f);for(const v of vs)near(v.volume,vs[0].volume,1e-5,'controlled volume '+f);}
const cuts=C.configs('box').map(v=>P.bounds(v.two.bodies[0]));near(cuts[0][1]-cuts[0][0],140,1e-8,'0 degree section');near(cuts[1][1]-cuts[1][0],140*Math.SQRT2,1e-8,'45 degree true section');near(cuts[2][1]-cuts[2][0],360,1e-8,'90 degree section');
const sym=P.compile(C.make('box','yaw',0).settings);near(sym.vectorAt(2000,2000,0)[0][0],0,1e-10,'center horizontal x cancels');near(sym.vectorAt(2000,2000,0)[0][1],0,1e-10,'center horizontal y cancels');near(sym.vectorAt(2100,2000,0)[0][0],-sym.vectorAt(1900,2000,0)[0][0],1e-10,'opposite horizontal lobes');
const res=await P.computeVector(C.make('box','yaw',45).two);assert.ok(res.profile.every(p=>p.gy===0));checks++;console.log(JSON.stringify({checks,independent3D:num,independent2D:num2}));
})().catch(e=>{console.error(e);process.exitCode=1;});
