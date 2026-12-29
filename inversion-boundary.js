/* Two-field profile inversion using only x, z, gz, dT. The fitted coupling
   contains projection and magnetisation direction, not absolute susceptibility. */
'use strict';
window.BoundaryProfile=(()=>{
  const P=window.InversionPhysics,L=window.LinkedProfile,F=window.ForwardPhysics;
  const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const dot=(a,b)=>{let t=0;for(let i=0;i<a.length;i++)t+=a[i]*b[i];return t;};
  const center=a=>{const m=mean(a);return a.map(v=>v-m);};
  const vec=n=>new Float64Array(n);
  const median=a=>a.slice().sort((u,v)=>u-v)[a.length>>1];
  const C=P.clamp;
  // Learn two effective coefficients of the 2-D magnetic Hessian. Start
  // with a gravity-only equivalent source. Then eliminate the source update
  // from a joint linearisation by solving in observation space.
  function coupling(points,grid,strength){
    const n=points.length,g=center(points.map(p=>p.grav)),m=center(points.map(p=>p.mag));
    const rg=P.rms(g),rm=P.rms(m);
    if(!(rg>0&&rm>0))throw Error('需要两个有效通道。');
    const basis=grid.cells.map((c,k)=>{
      const scale=(1+k/grid.nx)**.8/(c.bottom-c.top);
      const col=(f,phase,r)=>center(Float64Array.from(points,p=>P.response(p,c,f,phase)*scale/r));
      return [col('grav',0,rg),col('mag',Math.PI,rm),col('mag',Math.PI/2,rm)];
    });
    let a=0,b=0,err=1;
    for(let iter=0;iter<3;iter++){
      const size=iter?2*n:n,A=Array.from({length:size},()=>vec(size));
      const columns=basis.map(([u,v,w])=>{
        const d=vec(size);d.set(u);
        if(iter)for(let i=0;i<n;i++)d[i+n]=a*v[i]+b*w[i];
        for(let i=0;i<size;i++){
          const row=A[i],s=d[i];for(let j=0;j<=i;j++)row[j]+=s*d[j];
        }
        return d;
      });
      const ridge=mean(A.map((row,i)=>row[i]))*(strength*(iter ? .6 : .15))**2;
      A.forEach((row,i)=>row[i]+=ridge);
      const rhs=vec(size);
      for(let i=0;i<n;i++){rhs[i]=g[i]/rg;if(iter)rhs[i+n]=m[i]/rm;}
      const u=L.cholesky(A,rhs),v=vec(n),w=vec(n);
      for(const [k,col] of columns.entries()){
        const d=dot(col,u);
        for(let i=0;i<n;i++){v[i]+=basis[k][1][i]*d;w[i]+=basis[k][2][i]*d;}
      }
      // Whiten residual and Jacobian with the same triangular factor.
      function white(x,start=0){
        const y=vec(size);y.set(x,start);
        if(iter)for(let i=0;i<size;i++){
          for(let j=0;j<i;j++)y[i]-=A[i][j]*y[j];
          y[i]/=A[i][i];
        }
        return y;
      }
      const x=white(v,iter?n:0),y=white(w,iter?n:0),z=white(iter?rhs:m.map(t=>t/rm));
      const xx=dot(x,x),xy=dot(x,y),yy=dot(y,y),xz=dot(x,z),yz=dot(y,z),det=xx*yy-xy*xy;
      if(!(det>0))throw Error('无法估计两场的耦合关系。');
      a+=(xz*yy-yz*xy)/det;b+=(yz*xx-xz*xy)/det;
      if(!iter)err=P.rms(m.map((t,i)=>t/rm-a*v[i]-b*w[i]));
    }
    return {ratio:Math.hypot(a,b),phase:Math.atan2(b,-a),err};
  }

  // A compact body is bounded by two curves sharing endpoints. The step
  // and lateral spread vary independently. No plane or dip is imposed.
  function outline(p){
    const [x,z,lw,lh,,tilt,skew,bend,step,spread]=p,w=Math.exp(lw),h=Math.exp(lh);
    return Array.from({length:24},(_,j)=>{
      const t=j*Math.PI/12,u=Math.cos(t);
      return [x+w*(u+spread*Math.tanh(5*u)),z+h*(Math.sin(t)*(1+skew*u)+tilt*u+bend*(u*u-.25)+step*Math.tanh(5*u))];
    });
  }
  function response(points,p,angle){
    const q=outline(p),d=p[4],u=Math.cos(angle/2),w=Math.sin(angle/2),g=[],m=[];
    for(const {x,z} of points){
      g.push(F.polygonGz(q,1000*d,x,z));
      m.push(100*d*F.polygonProjection(q,1,x,z,u,w));
    }
    return [center(g),center(m)];
  }
  function setup(points,depth,strength){
    const grid=P.gridFor({points},depth,72,24);
    const {ratio,phase,err}=coupling(points,P.gridFor({points},depth,48,14),strength);
    if(!(err<.45&&ratio>0))throw Error('两场的同源性不足，请使用组 Lasso 联合解。');
    const seed=L.linked(points,grid,phase,ratio,strength,{power:0.95,lambda:Math.max(.25,err*8)});
    const targets=L.detect(grid,seed.grav.model);
    if(!targets.length || targets.length>12)throw Error('未得到 1–12 个紧凑异常区，请改用网格解。');
    const spacing=(points.at(-1).x-points[0].x)/(targets.length+1);
    const scale=median(targets.map(t=>Math.abs(t.value)));
    const initial=targets.map(t=>{
      const width=C(Math.sqrt(t.area*1.5/Math.PI),.16*spacing,.42*spacing);
      const h=width/1.5;
      return [t.x,t.z,Math.log(width),Math.log(h),Math.sign(t.value)*scale,0,0,0,0,0];
    });
    return {points,depth,strength,ratio,phase,err,initial,spacing,scale};
  }

  async function refine(ctx,pause){
    const {points,initial,spacing,scale,ratio,phase,depth,strength}=ctx,n=points.length;
    const iterations=16,reg=strength*.6,shape=1.5,free=10;
    const obs=['grav','mag'].map(f=>center(points.map(p=>p[f]))),r=obs.map(P.rms);
    const evalBody=p=>response(points,p,phase).flatMap((v,f)=>v.map(t=>t*(f?ratio:1)/r[f]));
    const y=obs.flatMap((v,f)=>v.map(t=>t/r[f]));
    const surface=points.map(p=>[p.x,p.z]);
    const prior=p=>p.flatMap((q,k)=>{
      const [x,z,lw,lh,d,tilt,skew,bend,step,spread]=q,t=initial[k];
      return [(x-t[0])/spacing*6,(z-t[1])/spacing*16,(Math.log(F.area(outline(q))/Math.PI)-t[2]-t[3])*4,
        (lw-lh-Math.log(shape))*2,(d-t[4])/scale,tilt*2,skew*2,bend*2,step*1.5,spread*3].map(v=>v*reg);
    });
    function evaluate(p){
      const fields=p.map(evalBody),residual=y.map((v,i)=>fields.reduce((s,f)=>s+f[i],-v)).concat(prior(p));
      return {p,residual,fields,loss:dot(residual,residual)};
    }
    // Vertices and station abscissas cover all knots of both linear curves.
    function valid(q){
      const poly=outline(q);
      if(!poly.every(([x,z])=>z<=depth&&z>F.groundAt(surface,x)))return false;
      for(let j=0;j<poly.length;j++){
        const [x,z]=poly[j],[xx,zz]=poly[(j+1)%poly.length];
        for(const p of points)if((p.x-x)*(p.x-xx)<0&&z+(zz-z)*(p.x-x)/(xx-x)<=p.z)return false;
      }
      return true;
    }
    for(const q of initial){
      for(let j=0;j<8&&!valid(q);j++){q[2]-=.15;q[3]-=.15;}
      if(!valid(q))throw Error('初始边界超出深度范围，请检查测点与底深。');
    }
    let state=evaluate(initial),lambda=.003;
    for(let iter=0;iter<iterations;iter++){
      await pause('联合拟合连续边界 · 第 '+(iter+1)+' / '+iterations+' 轮');
      const {p,residual,fields}=state;
      const D=[];
      for(const [k,q] of p.entries())for(let j=0;j<free;j++){
        const h=j<2?spacing*1e-5:j===4?scale*1e-5:1e-5;
        const v=q.slice();v[j]+=h;
        const trial=p.slice();trial[k]=v;
        const gradient=evalBody(v).map((s,i)=>(s-fields[k][i])/h);
        D.push(gradient.concat(prior(trial).map((s,i)=>(s-residual[2*n+i])/h)));
      }
      const H=D.map(a=>D.map(b=>dot(a,b))),rhs=D.map(a=>-dot(a,residual));
      let accepted=false;
      for(let retry=0;retry<7;retry++){
        const dp=L.cholesky(H.map((row,i)=>row.map((v,j)=>v*(i===j?1+lambda:1)+(i===j?1e-16:0))),rhs);
        const trial=p.map((q,k)=>{
          const t=q.map((v,j)=>j<free?v+dp[k*free+j]:v),s=Math.sign(initial[k][4]);
          t[2]=C(t[2],Math.log(spacing*.07),Math.log(spacing*.55));
          t[3]=C(t[3],Math.log(spacing*.05),Math.log(spacing*.4));
          t[4]=s*C(t[4]*s,scale*.15,scale*3);
          t[9]=C(t[9],-.15,.5);t[6]=C(t[6],-.7,.7);
          return t;
        });
        if(trial.every(valid)){
          const next=evaluate(trial);
          if(next.loss<state.loss){
            accepted=true;state=next;lambda=Math.max(1e-7,lambda*.35);break;
          }
        }
        lambda*=7;
      }
      if(!accepted){if(!iter)throw Error('边界迭代未能下降，保留网格解。');break;}
    }
    const fits=obs.map((v,f)=>{
      const diff=state.residual.slice(f*n,(f+1)*n).map(t=>t*r[f]);
      return {rmse:P.rms(diff),predicted:points.map((p,i)=>p[f?'mag':'grav']+diff[i])};
    });
    return {params:state.p,polygons:state.p.map(outline),fits,loss:state.loss};
  }


  function raster(ctx,fit){
    const grid=P.gridFor({points:ctx.points},ctx.depth,240,96);
    const model=vec(grid.cells.length);
    fit.polygons.forEach((q,j)=>{
      const xs=q.map(pt=>pt[0]),lo=Math.min(...xs),hi=Math.max(...xs);
      grid.cells.forEach((c,i)=>{
        const x=(c.left+c.right)/2;
        if(x>=lo&&x<=hi&&F.inside(q,x,(c.top+c.bottom)/2))model[i]+=fit.params[j][4];
      });
    });
    return {grid,model};
  }


  // This dimensionless shape indicator is a screening rule, not a probability.
  // Long, stepped sources are more conspicuous than a simple linear tilt.
  function indicators(params){
    return params.map(([x,z,lw,lh,,,,,step,spread])=>{
      const halfWidth=Math.exp(lw)*(1+spread*Math.tanh(5)),halfHeight=Math.exp(lh);
      return {x,z,halfHeight,halfWidth,step,score:Math.abs(step)*halfWidth/halfHeight};
    }).sort((a,b)=>a.x-b.x);
  }
  async function solve(input,depth,strength,pause=async()=>{}){
    const points=input.map(({x,z,grav,mag})=>({x,z,grav,mag}));
    const sample=points.length<=221?points:Array.from({length:221},(_,i)=>points[Math.round(i*(points.length-1)/220)]);
    await pause('由重力和磁场估计有效耦合系数…');
    const ctx=setup(sample,depth,strength);
    if(2*sample.length<=10*ctx.initial.length+4)throw Error('独立观测不足以约束分区边界。');
    ctx.points=points;
    const seed={...ctx,initial:ctx.initial.map(q=>q.slice())};
    const fit=await refine(ctx,pause);
    const {grid,model}=raster(ctx,fit);
    if(!model.some(Boolean)||!Number.isFinite(fit.loss)||fit.loss>points.length*.1)
      throw Error('紧凑同源体拟合不足，保留网格解。');
    return {grav:{grid,model,...fit.fits[0]},mag:{grid,model:model.map(d=>d*ctx.ratio),...fit.fits[1]},
      seed,values:fit.params.map(p=>p[4]),ratio:ctx.ratio,phase:ctx.phase,err:ctx.err,polygons:fit.polygons,zones:indicators(fit.params)};
  }


  // Leave out interleaved stations without changing the line endpoints or datum.
  // A reappearance rate measures sampling sensitivity, not probability of faulting.
  async function repeat(points,depth,strength,progress=async()=>{}){
    const trials=[];
    for(let k=0;k<5;k++){
      const sub=points.filter((_,i)=>!i||i===points.length-1||i%5!==k);
      await progress(k+1);
      try{
        const fit=await solve(sub,depth,strength,()=>progress(k+1));
        trials.push(fit.zones);
      }catch(error){
        await progress(k+1);
        trials.push(null);
      }
    }
    return trials;
  }
  function stability(items,trials,threshold,tolerance){
    const counts=items.map(()=>0);
    for(const trial of trials){
      const pairs=[];
      for(const [i,t] of items.entries())for(const q of trial||[]){
        const distance=Math.abs(t.x-q.x);
        if(q.score>=threshold&&distance<=tolerance)pairs.push({i,q,distance});
      }
      const assigned=new Set(),used=new Set();
      for(const {i,q} of pairs.sort((a,b)=>a.distance-b.distance)){
        if(assigned.has(i)||used.has(q))continue;
        counts[i]++;assigned.add(i);used.add(q);
      }
    }
    return counts;
  }

  return {coupling,setup,refine,response,raster,solve,indicators,repeat,stability};
})();
