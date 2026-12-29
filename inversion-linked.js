/* Common density parameter for a known linear contrast relation.
   Only station geometry, two observed fields and the petrophysical slope enter the fit. */
'use strict';
window.LinkedProfile=(()=>{
  const P=window.InversionPhysics;
  const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const dot=(a,b)=>{let v=0;for(let j=0;j<a.length;j++)v+=a[j]*b[j];return v;};
  function cholesky(A,b){
    const x=Float64Array.from(b);
    for(let i=0;i<A.length;i++){
      for(let j=0;j<=i;j++){
        let v=A[i][j];
        for(let k=0;k<j;k++)v-=A[i][k]*A[j][k];
        if(i===j&&!(v>0))throw Error('矩阵病态，请增大正则强度。');
        A[i][j]=i===j?Math.sqrt(v):v/A[j][j];
      }
      for(let j=0;j<i;j++)x[i]-=A[i][j]*x[j];
      x[i]/=A[i][i];
    }
    for(let i=x.length-1;i>=0;i--){
      for(let j=i+1;j<x.length;j++)x[i]-=A[j][i]*x[j];
      x[i]/=A[i][i];
    }
    return x;
  }

  function linked(points,grid,phase,ratio,strength,{power=.9,rounds=5,lambda=.25}={}){
    if(!Number.isFinite(ratio)||!ratio)throw Error('同源反演需要非零磁化强度与密度差之比。');
    const cells=grid.cells, n=points.length,N=2*n, b=new Float64Array(N);
    const fields=['grav','mag'],factors=[],means=[];
    for(const [f,key] of fields.entries()){
      const d=points.map(p=>p[key]),m=mean(d),r=P.rms(d.map(v=>v-m));
      if(!r)throw Error('同源反演需要两个有效通道。');
      means.push(m);factors.push(r);
      d.forEach((v,i)=>b[f*n+i]=(v-m)/r);
    }
    const raw=cells.map(cell=>{
      const a=new Float64Array(N);
      for(let i=0;i<n;i++){
        a[i]=P.response(points[i],cell,'grav',phase);
        a[n+i]=P.response(points[i],cell,'mag',phase)*ratio;
      }
      return a;
    });
    const cols=raw.map(a=>{
      const c=a.slice();
      for(let f=0;f<2;f++){
        const m=mean(a.subarray(f*n,(f+1)*n));
        for(let i=f*n;i<(f+1)*n;i++)c[i]=(a[i]-m)/factors[f];
      }
      return c;
    });
    const depth=cells.map((c,i)=>{
      const dz=c.bottom-c.top,dx=c.right-c.left;
      return ((Math.floor(i/grid.nx)+1.5)*dz/dx)**power*dx/dz;
    });
    const model=new Float64Array(cells.length);
    let weights=depth.map(d=>d*d),damp=0;
    // Solve in data space. Reweight the model variance to focus coherent anomalies.
    for(let pass=0;pass<rounds;pass++){
      const A=Array.from({length:N},()=>new Float64Array(N));
      for(let k=0;k<cols.length;k++){
        const a=cols[k];
        for(let i=0;i<N;i++){
          const v=a[i]*weights[k],row=A[i];
          for(let j=0;j<=i;j++)row[j]+=v*a[j];
        }
      }
      if(!pass)damp=A.reduce((s,row,i)=>s+row[i],0)/N*(strength*lambda)**2;
      for(let i=0;i<N;i++)A[i][i]+=damp;
      const u=cholesky(A,b);
      for(let k=0;k<cols.length;k++)model[k]=weights[k]*dot(cols[k],u);
      const peak=Math.max(...model.map(Math.abs))||1;
      weights=depth.map((d,k)=>d*d*Math.hypot(model[k]/peak,.25*.5**pass));
    }
    const out={};
    for(const [f,key] of fields.entries()){
      const fit=points.map((p,i)=>raw.reduce((s,col,k)=>s+model[k]*col[f*n+i],0));
      const offset=means[f]-mean(fit);
      out[key]={offset,predicted:fit.map(v=>v+offset),model:f?model.map(v=>v*ratio):model};
    }
    return out;
  }

  // Signed components on the recovered mesh; no number or location of bodies supplied.
  function detect(grid,model,datum=0,level=.25){
    const {cells,nx}=grid, peak=Math.max(...model.map(Math.abs));
    const seen=new Uint8Array(model.length),targets=[];
    if(!peak)return targets;
    for(let i=0;i<model.length;i++){
      if(seen[i]||Math.abs(model[i])<peak*level)continue;
      const sign=Math.sign(model[i]), stack=[i];
      let x=0,z=0,mass=0,area=0,value=0,count=0;
      while(stack.length){
        const k=stack.pop();
        if(k<0||k>=model.length||seen[k]||sign*model[k]<peak*level)continue;
        seen[k]=1;count++;
        const c=cells[k],a=(c.right-c.left)*(c.bottom-c.top),w=a*Math.abs(model[k]);
        x+=w*(c.left+c.right)/2;z+=w*(c.top+c.bottom)/2;area+=a;mass+=w;
        if(Math.abs(model[k])>Math.abs(value))value=model[k];
        stack.push(k-nx,k+nx);
        if(k%nx)stack.push(k-1);
        if(k%nx!==nx-1)stack.push(k+1);
      }
      targets.push({x:x/mass,z:z/mass+datum,value,area,count});
    }
    return targets.sort((a,b)=>a.x-b.x);
  }
  // Area centroids after all geological events. Validation only.
  function truth(model){
    const F=window.ForwardPhysics;
    return F.resolvedOutlines(model).map((parts,i)=>{
      let twice=0,x=0,z=0;
      for(const p of parts){
        const sign=Math.sign(F.area(p));
        for(let j=0;j<p.length;j++){
          const [a,b]=p[j],[c,d]=p[(j+1)%p.length],w=sign*(a*d-b*c);
          twice+=w;x+=(a+c)*w;z+=(b+d)*w;
        }
      }
      const body=model.bodies[i];
      return {id:i+1,x:x/(3*twice),z:z/(3*twice),area:twice/2,
        grav:body.rho-model.background,mag:F.susceptibility(body)*(model.field||F.defaultField).strength/(400*Math.PI)};
    }).filter(t=>t.area>0);
  }

  function match(targets,refs,field,tolerance){
    const assigned=new Map(), used=new Set(),pairs=[];
    for(const r of refs)for(const t of targets){
      const distance=Math.abs(t.x-r.x);
      if(distance<=tolerance&&r[field]*t.value>0)pairs.push({r,t,distance});
    }
    for(const {r,t} of pairs.sort((a,b)=>a.distance-b.distance)){
      if(assigned.has(r)||used.has(t))continue;
      assigned.set(r,t);used.add(t);
    }
    const rows=refs.map(r=>{
      const t=assigned.get(r);
      return t?{id:r.id,ref:r,target:t,dx:t.x-r.x,dz:t.z-r.z,dv:t.value-r[field]}:{id:r.id,ref:r};
    });
    const hits=rows.filter(row=>row.target);
    const mae=k=>hits.length?mean(hits.map(row=>Math.abs(row[k]))):NaN;
    return {rows,hits:hits.length,extra:targets.length-hits.length,x:mae('dx'),z:mae('dz'),value:mae('dv')};
  }

  // Separate constrained experiment. The prior contains undeformed polygons,
  // properties, and two assumed dips and sides, never the true x or throw.
  async function faultFit(prior,points,progress=()=>{},cancelled=()=>false){
    const F=window.ForwardPhysics,stations=F.profileStations(prior);
    if(prior.events?.length||stations.length!==points.length)throw Error('断层检验需变形前模型和配准测点。');
    const span=stations.at(-1).x-stations[0].x,x0=stations[0].x;
    const fields=['grav','mag'];
    const obs=fields.map(key=>points.map(p=>p[key]));
    const scales=obs.map(v=>P.rms(v.map(t=>t-mean(v))));
    function evaluate(params,active=[0,1]){
      const events=active.map(i=>({id:'f'+i,name:'F'+(i+1),type:'fault',targets:null,enabled:true,
        x:params[2*i],throw:params[2*i+1],dip:i?-65:65,side:i?'left':'right'}));
      const kernel=F.compile({...prior,events});
      const residual=[],rmse=[];
      fields.forEach((_,f)=>{
        const diff=stations.map(({x,y,z},i)=>(f?kernel.magneticAt(x,y,z):kernel.at(x,y,z)).reduce((a,b)=>a+b,0)-obs[f][i]);
        const bias=mean(diff),centered=diff.map(d=>d-bias);
        rmse.push(P.rms(centered));
        residual.push(...centered.map(d=>d/scales[f]));
      });
      return {params,rmse,residual,loss:dot(residual,residual)};
    }
    let p=[x0+span/3,.02*span,x0+2*span/3,.02*span],best=evaluate(p),damping=.01;
    const start=p.slice();
    for(let iter=0;iter<16&&best.loss>1e-16;iter++){
      progress(iter+1);
      await new Promise(resolve=>setTimeout(resolve,0));
      if(cancelled())throw Error('已取消');
      const jac=p.map((v,i)=>{
        const q=p.slice(),h=.02;q[i]=v+h;
        return evaluate(q).residual.map((r,j)=>(r-best.residual[j])/h);
      });
      const H=jac.map((a,i)=>jac.map((b,j)=>dot(a,b)*(i===j?1+damping:1)+(i===j?1e-12:0)));
      const delta=cholesky(H,jac.map(a=>-dot(a,best.residual)));
      const q=p.map((v,i)=>P.clamp(v+P.clamp(delta[i],-span*.07,span*.07),i%2?0:x0,i%2?span*.1:x0+span));
      const next=evaluate(q);
      if(next.loss<best.loss&&q[0]<q[2]){best=next;p=q;damping=Math.max(1e-7,damping*.3);}
      else damping*=10;
    }
    return {start,params:p,both:best.rmse,neither:evaluate(p,[]).rmse,
      withoutFirst:evaluate(p,[1]).rmse,withoutSecond:evaluate(p,[0]).rmse};
  }

  // Validation only for the six-body benchmarks. Compare both methods at
  // 1 m pixel centres, independently of the mesh spacing or viewport.
  function boundaryScore(model,grid,values,datum,level=.25){
    const target=window.ForwardProfileModel.build(model,b=>b.id==='7'?0:b.rho-model.background);
    const cutoff=level*Math.max(...values.map(Math.abs));
    const width=Math.ceil(model.domain.width),top=Math.floor(Math.min(...model.terrain.points.map(p=>p[1])));
    const height=Math.ceil(Math.max(model.domain.depth,grid.maxDepth+datum))-top;
    const a=new Int8Array(width*height),b=new Int8Array(width*height);
    let intersection=0,union=0;
    for(let i=0;i<width;i++){
      const x=i+.5,col=Math.min(grid.nx-1,Math.floor(x*grid.nx/model.domain.width)),bands=target.column(x);
      let k=col;
      for(let j=0;j<height;j++){
        const z=top+j+.5,p=j*width+i;
        while(k<values.length&&z-datum>=grid.cells[k].bottom)k+=grid.nx;
        const value=k<values.length&&z-datum>=grid.cells[k].top?values[k]:0;
        a[p]=Math.sign(bands.find(band=>z>=band.top&&z<band.bottom)?.value||0);
        b[p]=Math.abs(value)>=cutoff?Math.sign(value):0;
        if(a[p]||b[p])union++;
        if(a[p]*b[p]>0)intersection++;
      }
    }
    function edges(mask){
      const out=[[],[]];
      mask.forEach((v,i)=>{
        if(!v)return;
        if(!((i+1)%width)||!(i%width)||[i-1,i+1,i-width,i+width].some(k=>mask[k]!==v))
          out[v>0?1:0].push([i%width,Math.floor(i/width)]);
      });
      return out;
    }
    const e=edges(a),f=edges(b);
    function distances(from,to){
      return from.flatMap((group,s)=>group.map(([x,z])=>{
        let best=Infinity;
        for(const q of to[s])best=Math.min(best,(q[0]-x)**2+(q[1]-z)**2);
        return Math.sqrt(best);
      }));
    }
    const ds=distances(e,f).concat(distances(f,e)).sort((u,v)=>u-v);
    return {iou:intersection/union,mean:mean(ds),p95:ds[Math.floor(.95*ds.length)]};
  }

  return {linked,detect,cholesky,truth,match,faultFit,boundaryScore};
})();
