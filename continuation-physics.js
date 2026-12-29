/* Potential fields in metres, z positive down. Positive h means upward. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.ContinuationPhysics=factory();
})(globalThis,()=>{
  'use strict';
  const vector=n=>new Float64Array(n);

  // Orthonormal DCT-II: Fourier modes of an even extension at the cell edges.
  function basis(n,trig=Math.cos){
    return Array.from({length:n},(_,k)=>{
      const row=vector(n),scale=Math.sqrt((k?2:1)/n);
      for(let i=0;i<n;i++)row[i]=scale*trig(Math.PI*k*(i+.5)/n);
      return row;
    });
  }
  function transform(data,nx,ny,bx,by,inverse){
    function pass(input,B,stride,lines){
      const out=vector(input.length),n=B.length;
      for(let l=0;l<lines;l++){
        const start=stride===1?l*n:l;
        for(let k=0;k<n;k++){
          const row=B[k],idx=start+k*stride;
          if(inverse){
            const v=input[idx];
            for(let i=0;i<n;i++)out[start+i*stride]+=v*row[i];
          }else{
            let sum=0;
            for(let i=0;i<n;i++)sum+=input[start+i*stride]*row[i];
            out[idx]=sum;
          }
        }
      }
      return out;
    }
    const rows=pass(data,bx,1,ny);
    return ny===1?rows:pass(rows,by,nx,nx);
  }
  function spectral(values,nx,ny,dx,dy,sign){
    const bx=basis(nx),by=ny===1?null:basis(ny);
    const spectrum=transform(values,nx,ny,bx,by,false);
    const k=spectrum.map((_,i)=>Math.PI*Math.hypot((i%nx)/(nx*dx),Math.floor(i/nx)/(ny*dy)));
    const kx=spectrum.map((_,i)=>Math.PI*(i%nx)/(nx*dx)*sign);
    const ky=spectrum.map((_,i)=>Math.PI*Math.floor(i/nx)/(ny*dy));
    let sx,sy;
    function project(weight,oddX=false,oddY=false){
      if(oddY&&ny===1)return vector(nx);
      if(oddX&&!sx)sx=basis(nx,Math.sin);
      if(oddY&&!sy)sy=basis(ny,Math.sin);
      const filtered=spectrum.map((v,i)=>v*weight(k[i],kx[i],ky[i],i));
      return transform(filtered,nx,ny,oddX?sx:bx,oddY?sy:by,true);
    }
    function predict(h,gain){
      // Normalised damped inverse. Preserve DC, bound the maximum response by gain.
      const lambda=1/(gain+Math.sqrt(gain*gain-1))**2;
      return transform(spectrum.map((v,i)=>{
        const a=Math.exp(-Math.abs(h)*k[i]);
        return v*(h>=0?a:(1+lambda)*a/(a*a+lambda));
      }),nx,ny,bx,by,true);
    }
    return {predict,frequency:{spectrum,k,project}};
  }

  // Solve (AᵀA + λI)q = Aᵀd using in-place Cholesky on the lower triangle.
  function fit(A,d,lambda){
    const n=A[0].length,L=Array.from({length:n},()=>vector(n)),q=vector(n);
    for(let i=0;i<A.length;i++){
      const row=A[i];
      for(let j=0;j<n;j++){
        q[j]+=row[j]*d[i];
        for(let k=0;k<=j;k++)L[j][k]+=row[j]*row[k];
      }
    }
    for(let j=0;j<n;j++){
      L[j][j]+=lambda;
      for(let k=0;k<=j;k++){
        let s=L[j][k];
        for(let m=0;m<k;m++)s-=L[j][m]*L[k][m];
        L[j][k]=k===j?Math.sqrt(s):s/L[k][k];
      }
      for(let k=0;k<j;k++)q[j]-=L[j][k]*q[k];
      q[j]/=L[j][j];
    }
    for(let j=n-1;j>=0;j--){
      for(let k=j+1;k<n;k++)q[j]-=L[k][j]*q[k];
      q[j]/=L[j][j];
    }
    return q;
  }
  function equivalent(points,values,dx,damping,minDepth=0){
    // Vertical derivatives of 2D logarithmic potentials beneath the survey.
    const n=Math.min(points.length,256),depth=Math.max(minDepth,2.5*dx*(points.length-1)/(n-1));
    const sources=Array.from({length:n},(_,j)=>points[Math.round(j*(points.length-1)/(n-1))]);
    const mean=values.reduce((s,v)=>s+v,0)/values.length;
    function kernel(p,s,h){
      const t=s.z+depth-p.z+h;
      return depth*t/((p.x-s.x)**2+t*t);
    }
    const A=points.map(p=>sources.map(s=>kernel(p,s,0)));
    const q=fit(A,values.map(v=>v-mean),damping);
    function predict(h,targets=points){
      return Float64Array.from(targets,p=>{
        let v=mean;
        for(let i=0;i<n;i++)v+=q[i]*kernel(p,sources[i],h);
        return v;
      });
    }
    const rmse=Math.sqrt(predict(0).reduce((sum,v,i)=>sum+(v-values[i])**2,0)/points.length);
    return {predict,rmse,depth};
  }

  function prepare(points,nx,key,damping=.01){
    const ny=points.length/nx;
    if(!Number.isInteger(nx)||nx<2||!Number.isInteger(ny)||ny<1||nx>5000||ny>128||ny>1&&nx>128)
      throw Error('需要 2～5000 个剖面测点或不超过 128 × 128 的规则网格。');
    if(!points.every(p=>[p.x,p.z,p[key]].every(Number.isFinite)&&(ny===1||Number.isFinite(p.y))))
      throw Error('坐标或异常值缺失，请检查数据。');
    const first=points[0],step=(points[nx-1].x-first.x)/(nx-1),dx=Math.abs(step);
    const dy=ny>1?points[nx].y-first.y:1;
    if(!(dx>0&&dy>0)||points.some((p,i)=>i%nx&&step*(p.x-points[i-1].x)<=0))
      throw Error('测点 x 坐标需严格递增或递减，不能重复或折返。');
    const flat=points.every((p,i)=>Math.abs(p.z-first.z)<1e-6&&
      Math.abs(p.x-first.x-i%nx*step)<dx*1e-5&&
      (ny===1||Math.abs(p.y-first.y-Math.floor(i/nx)*dy)<dy*1e-5));
    if(ny>1&&!flat)throw Error('场图必须是水平等间距网格。');
    if(!(damping>0))throw Error('阻尼必须为正。');
    const values=Float64Array.from(points,p=>p[key]);
    const regular=flat&&nx<=1024;
    const model=regular?spectral(values,nx,ny,dx,dy,Math.sign(step)):equivalent(points,values,dx,damping);
    // Keep the equivalent layer below the target without changing the observation coordinates.
    // Refit from the original profile for each deeper target, never from a previous forecast.
    const maxDown=Math.max(dx*(nx-1)*.2,regular?0:.7*model.depth);
    let deep;
    function fitFor(h){
      if(regular||h>=-model.depth/1.5)return model;
      if(-h>maxDown)throw Error('下延距离超出当前测线的估计范围。');
      const depth=-1.5*h;
      if(deep?.depth!==depth)deep=equivalent(points,values,dx,damping,depth);
      return deep;
    }
    return {values,nx,ny,dx,dy,regular,maxDown,fitFor,depth:model.depth,rmse:model.rmse,frequency:model.frequency,
      level(){
        if(regular)throw Error('已为水平等距采样。');
        const z=Math.min(...points.map(p=>p.z)),count=Math.min(nx,1024);
        const targets=Array.from({length:count},(_,i)=>({x:first.x+i*step*(nx-1)/(count-1),z,y:first.y}));
        const fitted=model.predict(0,targets);
        return targets.map((p,i)=>({...p,[key]:fitted[i]}));
      },
      run(h,gain=4){
        if(!Number.isFinite(h)||!Number.isFinite(gain)||gain<1)throw Error('请检查延拓距离和增益。');
        if(h===0)return values.slice();
        return regular?model.predict(h,gain):fitFor(h).predict(h);
      }};
  }
  function parseProfile(text,key){
    const points=[];
    for(const [i,line] of text.split(/\r?\n/).entries()){
      const row=line.split(/[#%]/)[0].trim();
      if(!row)continue;
      const cols=row.split(/\s*[,;，]\s*|\s+/).map(v=>v.trim());
      if(cols.length!==3||cols.some(v=>!v||!Number.isFinite(Number(v))))
        throw Error('第 '+(i+1)+' 行应为 x、z、异常值三列数字。');
      const [x,z,value]=cols.map(Number);
      points.push({x,z,[key]:value});
    }
    return points;
  }
  return {prepare,parseProfile};
});
