/* Horizontal survey, east/north/down in metres. No forward body or clean field enters this solver. */
'use strict';
window.VolumePhysics = (() => {
  const F = window.ForwardPhysics, P = window.InversionPhysics;

  function survey({points, nx, key, surfaceZ}) {
    if (!Array.isArray(points) || !['g','dt','rtp'].includes(key)) throw Error('请选择重力、ΔT 或化极场。');
    const ny = points.length / nx;
    if (![nx,ny].every(n => Number.isInteger(n) && n >= 3 && n <= 128))
      throw Error('三维反演需要 3 × 3 至 128 × 128 的完整水平测网。');
    const {x:x0,y:y0,z} = points[0];
    const dx = (points[nx-1].x-x0)/(nx-1), dy = (points.at(-1).y-y0)/(ny-1);
    if (![dx,dy].every(d => Number.isFinite(d) && d > 0) || points.some((p,i) =>
      ![p.x,p.y,p.z,p[key]].every(Number.isFinite) || Math.abs(p.z-z)>1e-6 ||
      Math.abs(p.x-x0-i%nx*dx)>dx*1e-5 || Math.abs(p.y-y0-Math.floor(i/nx)*dy)>dy*1e-5))
      throw Error('需要有限、同高、等间隔的测值，按先东后北排列，不得缺点或重复。');
    const values = Float64Array.from(points,p=>p[key]);
    if (Math.max(...values) === Math.min(...values)) throw Error('该通道没有空间变化，无法约束地下物性。请检查通道或模型。');
    const roof=Number.isFinite(surfaceZ)?Math.max(z,surfaceZ):z;
    return {nx,ny,x0,y0,z,roof,dx,dy,values,key};
  }

  // Cell pitches are integer multiples of the station spacing. Cache a single
  // translation-invariant response per offset and depth, including off-grid centres.
  function geometry(s,depth) {
    const axis = (count,step,start) => {
      const stride = Math.ceil((count-1)/16), n = Math.ceil((count-1)/stride);
      const pitch = stride*step, origin = start+((count-1)*step-n*pitch)/2;
      return {n,stride,pitch,origin,size:count+(n-1)*stride};
    };
    const x=axis(s.nx,s.dx,s.x0), y=axis(s.ny,s.dy,s.y0);
    const nx=x.n, ny=y.n, nz=8, dz=(depth+s.z-s.roof)/(nz+.2);
    if(!(dz>0))throw Error('底界须低于地表，请增加相对观测面的网格底深。');
    const cells=Array.from({length:nx*ny*nz},(_,k)=>{
      const i=k%nx, j=Math.floor(k/nx)%ny, l=Math.floor(k/(nx*ny));
      const left=x.origin+i*x.pitch, front=y.origin+j*y.pitch, top=s.roof+(l+.2)*dz;
      return {box:[left,left+x.pitch,front,front+y.pitch,top,top+dz],
        offset:l*x.size*y.size+(ny-1-j)*y.stride*x.size+(nx-1-i)*x.stride};
    });
    return {x,y,nx,ny,nz,dz,cells};
  }

  async function invert(s,{depth,strength,inclination,declination},progress=()=>{},cancelled=()=>false) {
    if (![depth,strength].every(v=>Number.isFinite(v)&&v>0)) throw Error('底深和正则强度必须是有限正数。');
    const gravity=s.key==='g', dir=s.key==='rtp'?[0,0,1]:F.fieldDirection({inclination,declination});
    if (!gravity && !dir.every(Number.isFinite)) throw Error('请填写有效的地磁倾角和偏角。');
    const pause=async (message,percent)=>{
      progress(message,percent);
      await new Promise(resolve=>setTimeout(resolve,0));
      if(cancelled()) throw Error('计算已取消。');
    };
    const grid=geometry(s,depth), {x,y,nx,ny,nz,cells}=grid;
    const kernel=new Float64Array(x.size*y.size*nz);
    for(let l=0;l<nz;l++){
      await pause('计算长方体响应 · 第 '+(l+1)+' 层',2+l*3);
      const box=cells[l*nx*ny].box;
      for(let j=0;j<y.size;j++) for(let i=0;i<x.size;i++){
        const a=s.x0+(i-(nx-1)*x.stride)*s.dx, b=s.y0+(j-(ny-1)*y.stride)*s.dy;
        // 1 g/cm³ = 1000 kg/m³. μ0/(4π) × 10⁹ = 100 nT per A/m.
        kernel[(l*y.size+j)*x.size+i]=gravity ? F.prismGz(box,1000,a,b,s.z) : 100*F.prismProjection(box,a,b,s.z,...dir);
      }
    }
    const indices=n=>Array.from({length:Math.min(21,n)},(_,i)=>Math.round(i*(n-1)/Math.min(20,n-1)));
    const sample=indices(s.ny).flatMap(j=>indices(s.nx).map(i=>({value:s.values[j*s.nx+i],index:j*x.size+i})));
    const cols=cells.map(c=>Float64Array.from(sample,p=>kernel[c.offset+p.index]));
    const op=P.operator(sample,grid,'value',0,cols);
    async function fit(options,label,start,portion){
      const iterator=P.steps([op],grid,options);
      for(;;){
        const next=iterator.next();
        if(next.done)return next.value[0];
        await pause(label+' · '+next.value+' / '+options.iterations,start+portion*next.value/options.iterations);
      }
    }
    const smooth=await fit({smooth:.8*strength,ridge:.3*strength,iterations:144},'平滑 L2',26,24);
    let sparse=smooth;
    const peak=Math.max(...smooth.map(Math.abs))||1;
    for(let i=0;i<5;i++){
      const weight=sparse.map(v=>peak/Math.hypot(v,peak*(.45*.72**i+.03)));
      sparse=await fit({start:[sparse],weight,smooth:.12*strength,ridge:.18*strength,iterations:72},
        '稀疏 IRLS · '+(i+1)+' / 5 轮',50+8*i,8);
    }
    const results={};
    for(const [name,solution] of Object.entries({smooth,sparse})){
      await pause('全测网回算',name==='smooth'?91:96);
      const model=op.physical(solution), predicted=new Float64Array(s.values.length);
      for(let k=0;k<cells.length;k++){
        const {offset}=cells[k], m=model[k];
        for(let j=0;j<s.ny;j++){
          const base=offset+j*x.size;
          for(let i=0;i<s.nx;i++)predicted[j*s.nx+i]+=m*kernel[base+i];
        }
      }
      const offset=s.values.reduce((a,v,i)=>a+v-predicted[i],0)/predicted.length;
      for(let i=0;i<predicted.length;i++)predicted[i]+=offset;
      const residual=predicted.map((v,i)=>v-s.values[i]);
      const rmse=P.rms(residual);
      if(!Number.isFinite(rmse))throw Error('计算超出范围，请检查测网坐标、场值与底深。');
      results[name]={model,predicted,residual,rmse,offset};
    }
    return {grid,results,stationCount:sample.length};
  }
  return {survey,geometry,invert};
})();
