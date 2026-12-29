/* Focused joint profile inversion. Geometry, field values and numerical
   regularisation only. A split is a local hypothesis, never a prescribed event. */
'use strict';
window.FocusedProfile=(()=>{
  const P=window.InversionPhysics,L=window.LinkedProfile,B=window.BoundaryProfile,F=window.ForwardPhysics;
  const C=P.clamp,vec=n=>new Float64Array(n);
  const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const median=a=>a.slice().sort((x,y)=>x-y)[a.length>>1];
  function dot(a,b){
    let v=0;
    for(let i=0;i<a.length;i++)v+=a[i]*b[i];
    return v;
  }

  // Positive orientation, exterior stations. Reuse edge log and angle for
  // both the integrated gravitational potential derivative and magnetic tensor.
  function field(parts,points,phase){
    const n=points.length,out=vec(n*2),u=Math.cos(phase/2),v=Math.sin(phase/2);
    for(const poly of parts)for(let j=0;j<poly.length;j++){
      const [x,z]=poly[j],[X,Z]=poly[(j+1)%poly.length];
      const dx=X-x,dz=Z-z,l=dx*dx+dz*dz;
      if(l<1e-18)continue;
      const t=u*dx+v*dz,m=u*dz-v*dx;
      for(let i=0;i<n;i++){
        const a=x-points[i].x,b=z-points[i].z,c=a+dx,d=b+dz;
        const r=c*c+d*d,s=a*a+b*b,k=a*dz-b*dx;
        const angle=Math.atan2(k,a*c+b*d),log=Math.log(r),delta=(log-Math.log(s))*.5;
        out[i]-=dx*(log-2+2*((a*dx+b*dz)*delta+k*angle)/l)*(F.G*1e8);
        out[i+n]-=200*m*(t*delta+m*angle)/l;
      }
    }
    return out;
  }

  const unit=Array.from({length:20},(_,j)=>[Math.cos(Math.PI*j/10),Math.sin(Math.PI*j/10)]);
  function geometry(p){
    const [x,z,lw,lh,,tilt,skew,bend,jump,slope,cut]=p,w=Math.exp(lw),h=Math.exp(lh);
    const poly=unit.map(([a,b])=>[x+w*a,z+h*(b*(1+skew*a)+tilt*a+bend*(a*a-.25))]);
    if(!jump)return [poly];
    // Cut the undeformed body, then translate both parts along the plane.
    const side=([a,b])=>a-x-cut*w-slope*(b-z);
    const parts=[[],[]];
    for(let j=0;j<poly.length;j++){
      const a=poly[j],b=poly[(j+1)%poly.length],s=side(a),t=side(b);
      if(s<=0)parts[0].push(a);
      if(s>=0)parts[1].push(a);
      if(s*t<0){
        const q=[a[0]+s/(s-t)*(b[0]-a[0]),a[1]+s/(s-t)*(b[1]-a[1])];
        parts[0].push(q);parts[1].push(q);
      }
    }
    return parts.map((part,i)=>part.map(([a,b])=>[a+(i-.5)*slope*jump*h,b+(i-.5)*jump*h]));
  }
  function problem(ctx){
    const {points,ratio,phase,depth,spacing,scale,strength}=ctx,n=points.length;
    // Suppress small satellite peaks of the same sign before fitting compact bodies.
    const initial=ctx.initial.filter((q,k,a)=>!a.some(t=>t!==q&&t[4]*q[4]>0&&
      Math.abs(t[0]-q[0])<spacing*.6&&t[2]>q[2])).map(p=>p.slice(0,8).concat(0,0,0));
    const typical=median(initial.map(q=>Math.exp(q[2])));
    const width=C(Math.sqrt(spacing/3*typical),typical*.75,typical*1.25);
    const obs=['grav','mag'].map(key=>points.map(p=>p[key]));
    const means=obs.map(mean),r=obs.map((v,f)=>P.rms(v.map(t=>t-means[f])));
    const y=Float64Array.from(obs.flatMap((v,f)=>v.map(t=>(t-means[f])/r[f])));
    const surface=points.map(p=>[p.x,p.z]);
    function valid(p){
      for(const poly of geometry(p)){
        if(poly.length<3||F.area(poly)<=0)return false;
        for(let j=0;j<poly.length;j++){
          const [x,z]=poly[j],[xx,zz]=poly[(j+1)%poly.length];
          if(z>depth||z<=F.groundAt(surface,x)+spacing*.002)return false;
          for(const s of points)if((s.x-x)*(s.x-xx)<0&&z+(zz-z)*(s.x-x)/(xx-x)<=s.z)return false;
        }
      }
      return true;
    }
    function column(p){
      const a=field(geometry(p),points,phase);
      for(let f=0;f<2;f++){
        const avg=mean(a.subarray(f*n,(f+1)*n)),factor=p[4]*(f?ratio:1)/r[f];
        for(let i=f*n;i<(f+1)*n;i++)a[i]=(a[i]-avg)*factor;
      }
      return a;
    }
    // Equal-contrast initial response estimates the contrast scale from both channels.
    const seedFields=initial.map(column);
    const amplitude=P.rms(y.map((_,i)=>seedFields.reduce((s,f)=>s+f[i],0)));
    if(!(amplitude>1e-12))throw Error('初始紧凑体响应不足。');
    const contrast=scale/amplitude;
    let reg=strength*.5;
    function penalty(p,k){
      const [x,z,lw,lh,d,tilt,skew,bend,jump,slope,cut]=p,t=initial[k];
      const area=lw+lh-Math.log(width*width/1.65);
      return [(x-t[0])*5/spacing,(z-t[1])*10/spacing,
        area*6,(lw-lh-Math.log(1.7))*3,(d-Math.sign(t[4])*contrast)/contrast*2,
        tilt*2.5,skew*3,bend*3,jump*1.8,slope*1.8,cut*2].map(v=>v*reg);
    }
    function evaluate(params){
      const fields=params.map(column),residual=vec(2*n+params.length*11);
      for(let i=0;i<2*n;i++)residual[i]=-y[i];
      fields.forEach((f,k)=>{
        for(let i=0;i<2*n;i++)residual[i]+=f[i];
        residual.set(penalty(params[k],k),2*n+k*11);
      });
      return {params,residual,fields,loss:dot(residual,residual)};
    }
    function derivative(state,k,p,step){
      const v=vec(state.residual.length),a=column(p),b=state.fields[k];
      for(let i=0;i<2*n;i++)v[i]=(a[i]-b[i])/step;
      const pen=penalty(p,k);
      for(let i=0;i<11;i++){
        const j=2*n+k*11+i;
        v[j]=(pen[i]-state.residual[j])/step;
      }
      return v;
    }
    function normal(state){
      const D=[],ids=[];
      for(const [k,q] of state.params.entries()){
        for(let j=0;j<(q[8]?11:8);j++){
          const h=j<2?spacing*1e-5:j===4?scale*1e-5:1e-5;
          const p=q.slice();p[j]+=h;
          D.push(derivative(state,k,p,h));ids.push([k,j]);
        }
      }
      const A=D.map(a=>Float64Array.from(D,b=>dot(a,b)));
      return {D,A,ids,b:D.map(a=>-dot(a,state.residual))};
    }
    function move(state,ids,d){
      const params=state.params.map(q=>q.slice());
      ids.forEach(([k,j],i)=>params[k][j]+=d[i]);
      for(const [k,q] of params.entries()){
        const sign=Math.sign(initial[k][4]);
        q[2]=C(q[2],Math.log(width*.45),Math.log(width*1.85));
        q[3]=C(q[3],Math.log(width*.25),Math.log(width*1.15));
        q[4]=sign*C(q[4]*sign,scale*.12,scale*3.5);
        q[6]=C(q[6],-.55,.55);q[7]=C(q[7],-.8,.8);
        q[8]=C(q[8],-1.9,1.9);q[9]=C(q[9],-1.25,1.25);q[10]=C(q[10],-.75,.75);
      }
      return params;
    }
    async function fit(params,count,mult,pause){
      reg=strength*.5*mult;
      let state=evaluate(params),lambda=.001;
      for(let iter=0;iter<count;iter++){
        if(iter%4===0)await pause();
        const {A,b,ids}=normal(state);
        let done=true;
        for(let retry=0;retry<7;retry++){
          const change=L.cholesky(A.map((a,i)=>a.map((t,j)=>t*(i===j?1+lambda:1))),b);
          const p=move(state,ids,change);
          for(const q of p)if(!valid(q)){
            const old=q[1];while(q[1]<old+spacing*.25&&!valid(q))q[1]+=spacing*.01;
          }
          if(p.every(valid)){
            const next=evaluate(p);
            if(next.loss<state.loss){
              done=next.loss>state.loss*.999995;
              state=next;lambda=Math.max(1e-7,lambda*.3);break;
            }
          }
          lambda*=8;
        }
        if(done)break;
      }
      return state;
    }
    return {initial,fit,valid,r};
  }

  const close=p=>p.slice(0,8).concat(0,0,0);
  function describe(p,penalty){
    const [x,z,lw,lh,,,,,j,slope,cut]=p;
    const w=Math.exp(lw),h=Math.exp(lh);
    return {x:x+w*cut,z,slope,dip:90-Math.atan(Math.abs(slope))*180/Math.PI,
      throw:j*h,penalty,halfHeight:h,halfWidth:w};
  }
  async function solve(input,depth,strength,pause=async()=>{},seed=null){
    const points=input.map(({x,z,grav,mag})=>({x,z,grav,mag}));
    const sample=points.length<=221?points:Array.from({length:221},(_,i)=>points[Math.round(i*(points.length-1)/220)]);
    const ctx=seed?{...seed,points}:{...B.setup(sample,depth,strength),points};
    const u=problem(ctx),n=points.length;
    if(2*sample.length<=11*u.initial.length+4)throw Error('测点数不足以比较错断模型。');
    let message='按重磁数据拟合紧凑体与局部错移…';
    const fit=(p,it=18,mult=1)=>u.fit(p,it,mult,()=>pause(message));
    // Small nonzero jump initializes the two-sided Jacobian. The sign, slope
    // and point of intersection are free parameters for every source.
    const start=u.initial.map(p=>{
      const q=p.slice();q[8]=.05;
      for(let i=0;i<10&&!u.valid(q);i++){q[2]-=.12;q[3]-=.12;}
      if(!u.valid(q))throw Error('初始分区与测线冲突。');
      return q;
    });
    const coarse=await fit(start,10,4);
    const full=await fit(coarse.params);
    // A vertical separation of 0.55 half-heights is a screening threshold,
    // not geological resolution. We re-fit every retained split below.
    const selected=full.params.map(p=>Math.abs(p[8])>=.55?p:close(p));
    const rms=s=>P.rms(s.residual.subarray(0,2*n));
    message='联合调整物性、断面与两侧边界…';
    let current=await fit(selected);
    const discarded=[];
    let faults=[];
    // Backward elimination. Removing a cut reoptimizes all other model
    // parameters. Require a relative data penalty as well as an objective gain.
    while(true){
      const checks=[];
      for(const [k,p] of current.params.entries()){
        if(!p[8])continue;
        message='撤去候选断面并重新拟合 · 第 '+(checks.length+1)+' 处';
        const without=await fit(current.params.map((q,i)=>i===k?close(q):q),16);
        const penalty=rms(without)/Math.max(1e-12,rms(current))-1;
        const byField=[0,n].map(b=>P.rms(without.residual.subarray(b,b+n))/Math.max(1e-12,P.rms(current.residual.subarray(b,b+n)))-1);
        checks.push({without,zone:{...describe(p,penalty),byField},weak:penalty<.10||byField.some(v=>v<=0)||without.loss<=current.loss||Math.abs(p[8])<.45});
      }
      const rejected=checks.filter(a=>a.weak).sort((a,b)=>a.without.loss-b.without.loss)[0];
      if(!rejected){faults=checks.map(t=>t.zone);break;}
      discarded.push(rejected.zone);
      current=rejected.without;
    }
    if(!Number.isFinite(current.loss)||rms(current)>.22||!current.params.every(u.valid))
      throw Error('紧凑体错断模型未稳定收敛，请比较边界联合解。');
    function result(state){
      const parts=state.params.flatMap(p=>geometry(p).map(q=>({q,p})));
      const polygons=parts.map(t=>t.q);
      const {grid,model}=B.raster(ctx,{polygons,params:parts.map(t=>t.p)});
      const prediction=(f,key)=>points.map((p,i)=>p[key]+state.residual[f*n+i]*u.r[f]);
      return {polygons,values:parts.map(t=>t.p[4]),ratio:ctx.ratio,phase:ctx.phase,error:rms(state),
        grav:{grid,model,predicted:prediction(0,'grav')},
        mag:{grid,model:model.map(d=>d*ctx.ratio),predicted:prediction(1,'mag')}};
    }
    message='回算连续岩体对照组…';
    let intact=current;
    if(faults.length){
      const noCut=current.params.map(close);
      const first=await fit(noCut);
      const second=await fit(start.map(close),10,4);
      const alternative=await fit(second.params);
      intact=alternative.loss<first.loss?alternative:first;
      if(intact.loss<=current.loss||rms(intact)<=rms(current)){
        discarded.push(...faults);faults=[];current=intact;
      }
    }
    return {...result(current),faults,discarded,intact:result(intact)};
  }
  // Prediction outside the fit. Neither offset nor normalization uses the
  // values at withheld stations, and the empirical coupling is re-estimated.
  function holdError(sol,d,kept){
    const n=d.points.length,pred=vec(n*2);
    sol.polygons.forEach((poly,k)=>{
      const a=field([poly],d.points,sol.phase);
      a.forEach((v,i)=>pred[i]+=v*sol.values[k]*(i>=n?sol.ratio:1));
    });
    const residual=[],train=new Set(kept);
    for(const [f,key] of ['grav','mag'].entries()){
      const obs=d.points.map(p=>p[key]),dif=obs.map((v,i)=>pred[f*n+i]-v);
      const avg=a=>kept.reduce((s,i)=>s+a[i],0)/kept.length,m=avg(obs),bias=avg(dif);
      const scale=P.rms(kept.map(i=>obs[i]-m));
      dif.forEach((v,i)=>{if(!train.has(i))residual.push((v-bias)/scale);});
    }
    return P.rms(residual);
  }
  async function validate(points,depth,strength,progress){
    const results=[];
    for(let k=0;k<5;k++){
      const kept=points.map((_,i)=>i).filter(i=>i===0||i===points.length-1||i%5!==k);
      await progress(k+1);
      try{
        const fit=await solve(kept.map(i=>points[i]),depth,strength,()=>progress(k+1));
        results.push({faults:fit.faults,continuous:holdError(fit.intact,{points},kept),split:holdError(fit,{points},kept)});
      }catch(e){
        await progress(k+1);
        results.push({error:e.message});
      }
    }
    return results;
  }
  return {field,geometry,solve,validate,holdError};
})();