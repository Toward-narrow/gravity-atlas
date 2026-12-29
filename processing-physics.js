/* Data processing kernels. Coordinates are east, north, positive down. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.FieldProcessing=factory();
})(globalThis,()=>{
  'use strict';
  const mean=v=>v.reduce((s,x)=>s+x,0)/v.length;
  const subtract=(a,b)=>a.map((v,i)=>v-b[i]);

  function smooth({nx,ny,values},radius,median){
    return values.map((_,i)=>{
      const x=i%nx,y=Math.floor(i/nx);
      const sample=[];
      for(let j=Math.max(0,y-radius);j<=Math.min(ny-1,y+radius);j++){
        for(let l=Math.max(0,x-radius);l<=Math.min(nx-1,x+radius);l++)sample.push(values[j*nx+l]);
      }
      if(!median)return mean(sample);
      sample.sort((a,b)=>a-b);
      return (sample[Math.floor(sample.length/2)]+sample[Math.floor((sample.length-1)/2)])/2;
    });
  }

  // Centred least-squares trend. Rectangular axes are orthogonal after centring.
  function trend(points,model){
    const v=model.values,z0=mean(v);
    function term(key){
      const x=Float64Array.from(points,p=>p[key]),x0=mean(x);
      const centered=x.map(t=>t-x0);
      const slope=centered.reduce((s,t,i)=>s+t*(v[i]-z0),0)/centered.reduce((s,t)=>s+t*t,0);
      return centered.map(t=>slope*t);
    }
    const a=term('x'),b=model.ny>1?term('y'):null;
    return a.map((t,i)=>z0+t+(b?b[i]:0));
  }

  function derivative({frequency},kind){
    const {project}=frequency;
    if(kind==='dz')return project(k=>k);
    if(kind==='dzz')return project(k=>k*k);
    if(kind==='dy')return project((k,x,y)=>-y,false,true);
    const x=project((k,x)=>-x,true);
    if(kind==='dx')return x;
    const y=project((k,x,y)=>-y,false,true);
    const horizontal=x.map((v,i)=>Math.hypot(v,y[i]));
    if(kind==='horizontal')return horizontal;
    const z=project(k=>k);
    const tol=Math.max(...horizontal,...z.map(Math.abs))*1e-10;
    return horizontal.map((v,i)=>kind==='tilt'?
      (Math.hypot(v,z[i])<=tol?0:Math.atan2(z[i],v)*180/Math.PI):Math.hypot(v,z[i]));
  }

  // Induced magnetisation, transfer between two squared directional factors.
  // Combine the (+x,+y) and (+x,-y) quadrants in cosine/sine bases.
  function magnetic(model,{kind,inclination,declination,stability}){
    const rad=Math.PI/180,i=inclination*rad,d=declination*rad;
    const east=Math.cos(i)*Math.sin(d),north=Math.cos(i)*Math.cos(d),down=Math.sin(i);
    const {project,spectrum}=model.frequency;
    const weights=Array.from({length:4},()=>new Float64Array(spectrum.length));
    function factor(x,y){
      const u=east*x+north*y,r=down*down-u*u,b=2*down*u;
      const target=kind==='pole'?1:-((Math.sin(d)*x+Math.cos(d)*y)**2);
      const lambda=stability**2;
      const scale=target*(1+lambda)/(r*r+b*b+lambda);
      return [r*scale,-b*scale];
    }
    const out=project((k,x,y,j)=>{
      if(!k)return 1;
      const [a,b]=factor(x/k,y/k),[c,d]=factor(x/k,-y/k);
      weights[1][j]=-(b+d)/2;
      weights[2][j]=(d-b)/2;
      weights[3][j]=(c-a)/2;
      return (a+c)/2;
    });
    for(let n=1;n<4;n++){
      const part=project((k,x,y,j)=>weights[n][j],n&1,n&2);
      for(let j=0;j<out.length;j++)out[j]+=part[j];
    }
    return out;
  }

  // Complementary smooth filters. A cutoff wavelength gives half amplitude.
  function response(k,{kind,short,long,order}){
    const low=w=>1/(1+(k*w/(2*Math.PI))**(2*order));
    if(kind==='low')return low(short);
    if(kind==='high')return 1-low(short);
    return low(short)*(1-low(long));
  }
  function power(model){
    const {spectrum,k}=model.frequency;
    const count=Math.min(96,Math.max(model.nx,model.ny)-1);
    const limit=Math.max(...k);
    const bins=Array.from({length:count},(_,i)=>({k:(i+1)*limit/count,power:0,count:0}));
    for(let i=1;i<k.length;i++){
      const bin=bins[Math.max(0,Math.round(k[i]*count/limit)-1)];
      bin.power+=spectrum[i]**2;
      bin.count++;
    }
    for(const bin of bins)bin.power/=bin.count||1;
    return bins;
  }
  function run(model,points,op){
    const {values}=model;
    switch(op.group){
      case 'prepare':{
        if(op.kind==='mean'){const m=mean(values);return values.map(v=>v-m);}
        if(op.kind==='line')return subtract(values,trend(points,model));
        if(op.kind==='gravity')return values.map((v,i)=>v+(0.3086-.04193*op.density)*(-points[i].z-op.datum));
        if(op.kind==='base')return values.map((v,i)=>v-(points[i].base-op.reference));
        if(op.kind==='offset')return values.map(v=>v-op.offset);
        if(op.kind==='drift'){
          const span=points.at(-1).x-points[0].x;
          return values.map((v,i)=>v-op.offset*(points[i].x-points[0].x)/span);
        }
        return smooth(model,op.radius,op.kind==='median');
      }
      case 'continue':return model.run(op.h,op.gain);
      case 'separate':{
        const region=op.kind==='trend'?trend(points,model):op.kind==='average'?smooth(model,op.radius,false):model.run(op.height);
        return op.component==='regional'?region:subtract(values,region);
      }
      case 'derive':return derivative(model,op.kind);
      case 'magnet':return magnetic(model,op);
      case 'filter':return model.frequency.project(k=>response(k,op));
      default:throw Error('未知处理方法。');
    }
  }

  function gridScatter(samples,key){
    if(samples.length<3||samples.length>5000)throw Error('散点插值需要 3～5000 个测点。');
    const seen=new Set(),z=samples[0].z;
    for(const p of samples){
      const xy=p.x+','+p.y;
      if(seen.has(xy)||Math.abs(p.z-z)>1e-6)throw Error('散点须同高且坐标不重复。');
      seen.add(xy);
    }
    const xs=samples.map(p=>p.x),ys=samples.map(p=>p.y);
    const x0=Math.min(...xs),y0=Math.min(...ys),w=Math.max(...xs)-x0,h=Math.max(...ys)-y0;
    const a=samples[0],b=samples[1];
    if(!w||!h||!samples.some(p=>Math.abs((p.x-a.x)*(b.y-a.y)-(p.y-a.y)*(b.x-a.x))>1e-12*w*h))
      throw Error('共线测点请按剖面导入。');
    const n=Math.min(80,Math.max(16,Math.ceil(Math.sqrt(samples.length)*1.5)));
    const nx=Math.max(2,Math.round(n*w/Math.max(w,h))+1),ny=Math.max(2,Math.round(n*h/Math.max(w,h))+1);
    const points=Array.from({length:nx*ny},(_,i)=>{
      const x=x0+w*(i%nx)/(nx-1),y=y0+h*Math.floor(i/nx)/(ny-1);
      let sw=0,sv=0;
      for(const p of samples){
        const d2=(p.x-x)**2+(p.y-y)**2;
        if(!d2)return {x,y,z,[key]:p[key]};
        sw+=1/d2;sv+=p[key]/d2;
      }
      return {x,y,z,[key]:sv/sw};
    });
    return {points,nx,key,interpolated:samples.length};
  }

  // Read one profile or a complete rectangular grid. Do not silently fill holes.
  function parse(text,key,grid){
    const rows=text.replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.split(/[#%]/)[0].trim()).filter(Boolean);
    if(!rows.length)throw Error('文件中没有数据。');
    const split=s=>(/[,;，]/.test(s)?s.split(/[,;，](?=(?:[^"]*"[^"]*")*[^"]*$)/).map(v=>v.trim()):s.split(/\s+/)).map(v=>v.replace(/^"|"$/g,''));
    const first=split(rows[0]);
    const header=/^x(_m)?$/i.test(first[0])?split(rows.shift()).map(s=>s.toLowerCase()):null;
    const find=(...cols)=>header.findIndex(name=>cols.includes(name));
    const val={g:'gz_mgal',dt:'dt_nt',rtp:'rtp_nt'}[key];
    const fields=header?[find('x','x_m'),find('y','y_m'),find('z','z_m'),find(val,key,'value','anomaly')]:
      grid?[0,1,-1,2]:[0,-1,1,2];
    if(header&&(fields[3]<0||grid&&fields[1]<0))throw Error('请核对坐标列及通道列名。');
    const surface=header?find('surface_z_m'):-1;
    const synthetic=header&&find('clean_gz_mgal')>=0;
    const terrain=header&&key==='g' ? find('terrain_mgal') : -1;
    const meta=text.match(/F=([-+.\deE]+) nT, I=([-+.\deE]+)°, D=([-+.\deE]+)°/);
    const field=meta?{inclination:+meta[2],declination:+meta[3]}:undefined;
    const points=rows.map((row,i)=>{
      const cols=split(row);
      const [x,y,z,value]=fields.map(j=>j<0?0:cols[j]?Number(cols[j]):NaN);
      if(![x,y,z,value].every(Number.isFinite)||!header&&cols.length!==3)throw Error('数据第 '+(i+1)+' 行列数或数值无效。');
      const base=header?find('base_nt','base'):-1;
      const correction=terrain<0?0:cols[terrain]?Number(cols[terrain]):NaN;
      if(!Number.isFinite(correction))throw Error('地形引力列缺值或无效。');
      const ground=surface<0?undefined:cols[surface]?Number(cols[surface]):NaN;
      if(surface>=0&&!Number.isFinite(ground))throw Error('地表坐标列缺值或无效。');
      return {x,y,z,ground,[key]:value-correction,base:base>=0&&cols[base]?Number(cols[base]):undefined};
    });
    if(grid==='scatter')return gridScatter(points,key);
    if(!grid){
      if(points.some(p=>p.y!==points[0].y))throw Error('该文件包含多个 y 坐标。场图请选择网格，斜剖面请从正演直接转入反演。');
      const trace=surface>=0&&points.some(p=>p.ground!==0)?points.map(p=>[p.x,p.ground]).sort((a,b)=>a[0]-b[0]):undefined;
      return {points,nx:points.length,key,field,synthetic,surface:trace,reliefRemoved:terrain>=0};
    }
    points.sort((a,b)=>a.y-b.y||a.x-b.x);
    const nx=new Set(points.map(p=>p.x)).size,ny=new Set(points.map(p=>p.y)).size;
    if(ny<2||points.length!==nx*ny||points.some((p,i)=>i&&p.x===points[i-1].x&&p.y===points[i-1].y))throw Error('请提供完整矩形网格，每个坐标仅出现一次。');
    return {points,nx,key,field,synthetic,reliefRemoved:terrain>=0};
  }
  return {run,response,power,parse};
});
