/* Build editable geological polygons and load the bundled topo.dat cases offline. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./forward-physics.js'));
  else root.ForwardTerrain = factory(root.ForwardPhysics);
})(globalThis, function (physics) {
  'use strict';

  function parsePoints(text,ordered=true) {
    const number = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eEdD][+-]?\d+)?$/;
    const points = [];
    for (const [i, raw] of text.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
      const row = raw.split(/[#%]/, 1)[0].trim();
      if (!row) continue;
      if (!points.length && /^x(?:_m)?[\s,;]+z(?:_m)?$/i.test(row)) continue;
      const fields = row.includes(',') ? row.split(',').map(col => col.trim()) :
        row.includes(';') ? row.split(';').map(col => col.trim()) : row.split(/\s+/);
      if (fields.length !== 2 || !fields.every(v => number.test(v))) {
        throw Error('第 '+(i+1)+' 行应为两个数值 x、z，单位为米。');
      }
      points.push(fields.map(v => Number(v.replace(/[dD]/, 'e'))));
    }
    return ordered?physics.validateTerrain(points.sort((a,b)=>a[0]-b[0])):physics.validateCoordinates(points);
  }

  function modelFromPoints(points, name, template) {
    physics.validateTerrain(points);
    const model = template ? physics.clone(template) : physics.example(2);
    if (!template) model.bodies = [];
    const extents = model.bodies.map(physics.bounds);
    const xMin = Math.min(points[0][0], ...extents.map(b => b[0]));
    const xMax = Math.max(points.at(-1)[0], ...extents.map(b => b[1]));
    const deepestStation = Math.max(...points.map(p => p[1]));
    const depth = Math.max(Math.ceil(deepestStation + 100), ...extents.map(b => b[3]));
    model.dimension = 2;
    model.terrain = {name, points:physics.clone(points)};
    model.domain = {xMin,width:Math.max(1,xMax-xMin),north:model.domain.north,depth};
    model.obsHeight = 0;
    model.profile = {x1:points[0][0],x2:points.at(-1)[0],y1:model.profile.y1,
      y2:model.profile.y1,n:Math.min(points.length,501)};
    delete model.observation;
    delete model.stations;
    return physics.validate(model);
  }

  // Survey coordinates keep acquisition order. Only the ground line is sorted by x.
  function surveySpan(stations){
    const xs=stations.map(p=>p[0]);
    return [Math.min(...xs),Math.max(...xs)];
  }
  function baseStations(model){
    return model.stations||model.terrain?.points||physics.profileStations(model).map(p=>[p.x,0]);
  }
  function trackLine(stations,offset){
    const line=[];
    for(const [x,z] of stations.slice().sort((a,b)=>a[0]-b[0])){
      const v=z+offset;
      if(x===line.at(-1)?.[0]){
        if(v!==line.at(-1)[1])throw Error('同一 x 有不同测点高度，建议选择水平地面或独立地形。');
      }else line.push([x,v]);
    }
    if(line.length<2)throw Error('贴合测点至少需要两个不同的 x。');
    return line;
  }
  function fillEnds(line,left,right){
    const result=line.slice();
    if(left<line[0][0])result.unshift([left,line[0][1]]);
    if(right>line.at(-1)[0])result.push([right,line.at(-1)[1]]);
    return result;
  }
  function groundLine(stations,options){
    const {mode,left,right}=options;
    if(!(right-left>=1&&right-left<=20000))throw Error('剖面宽度须在 1～20000 m 之间。');
    const [a,b]=surveySpan(stations);
    if(a<left-1e-8||b>right+1e-8)throw Error('剖面左右界需要包含全部测点。');
    let line;
    if(mode==='flat'){
      line=[[left,options.level],[right,options.level]];
    }else if(mode==='follow'){
      const fixed=trackLine(stations,options.offset);
      const extras=options.extra.filter(([x])=>x>=left&&x<=right&&(x<a||x>b));
      line=fillEnds(fixed.concat(extras).sort((a,b)=>a[0]-b[0]),left,right);
    }else{
      const p=options.custom;
      physics.validateTerrain(p);
      line=groundSamples({terrain:{points:p}},left,right);
    }
    return physics.validateTerrain(line);
  }
  function planGround(model){
    const stations=baseStations(model),[a,b]=surveySpan(stations);
    const range=physics.sectionRange(model),left=Math.min(a,range.x0),right=Math.max(b,range.x1);
    const custom=model.terrain?.points||[[left,0],[right,0]];
    const mode=model.terrain?.mode||(!model.terrain?'flat':!model.stations?'follow':'custom');
    return {mode,left,right,custom:physics.clone(custom),level:mode==='flat'?custom[0][1]:0,
      offset:model.terrain?.offset??0,
      extra:mode==='follow'?custom.filter(([x])=>x<a||x>b).map(p=>p.slice()):[]};
  }
  function setGround(model,stations,plan){
    const points=groundLine(stations,plan);
    const name={flat:'水平地面',follow:'贴合测点',custom:'独立地形'}[plan.mode];
    model.stations=physics.clone(stations);
    model.terrain={name,points:physics.clone(points),mode:plan.mode};
    if(plan.mode==='follow')model.terrain.offset=plan.offset;
    model.domain.xMin=plan.left;
    model.domain.width=plan.right-plan.left;
    model.domain.depth=Math.max(model.domain.depth,Math.max(...points.map(p=>p[1]))+1);
    return model;
  }

  function groundSamples(s, a, b) {
    if (!s.terrain) return [[a,0],[b,0]];
    const points=s.terrain.points;
    return [[a,physics.groundAt(points,a)], ...points.filter(p => p[0]>a && p[0]<b),
      [b,physics.groundAt(points,b)]];
  }

  function body(s, id, name, rho, points) {
    const [x0,x1,z0,z1]=physics.bounds({kind:'polygon',points});
    return {
      id,name,rho,points,kind:'polygon',enabled:true,
      x:(x0+x1)/2,y:s.domain.north/2,z:(z0+z1)/2,
      sx:Math.max(1,x1-x0),sy:100,sz:Math.max(1,z1-z0),yaw:0
    };
  }

  function clipBottom(points, bottom) {
    const clipped=[];
    points.forEach((a,i) => {
      const b=points[(i+1)%points.length];
      if (a[1]<=bottom) clipped.push(a);
      if ((a[1]<bottom && b[1]>bottom) || (a[1]>bottom && b[1]<bottom)) {
        clipped.push([a[0]+(b[0]-a[0])*(bottom-a[1])/(b[1]-a[1]),bottom]);
      }
    });
    return clipped;
  }

  function makeLayers(s, {x1,x2,dip,burial,beds}, idPrefix='bed-'+Date.now()) {
    const range=physics.sectionRange(s);
    if (!(Number.isFinite(x1) && Number.isFinite(x2) && range.x0<=x1 && x2<=range.x1 && x1<x2)) {
      throw Error('地层左右边界须位于剖面内，且左边界 x 小于右边界 x。');
    }
    if (!Number.isFinite(dip) || Math.abs(dip)>=90 || !Number.isFinite(burial) || burial<1) {
      throw Error('倾角须介于 −90° 与 90° 之间，最小垂直埋深至少为 1 m。');
    }
    const slope=Math.tan(dip*Math.PI/180);
    const drop=slope*(x2-x1);
    let top=Math.max(...groundSamples(s,x1,x2).map(([x,z]) => z+burial-slope*(x-x1)));
    const layers=[];
    beds.forEach(({name,thickness,contrast},i) => {
      if (!Number.isFinite(thickness) || thickness<=0 || !Number.isFinite(contrast)) {
        throw Error('第 '+(i+1)+' 层需填写正的垂厚与有效的密度差。');
      }
      const floor=top+thickness;
      const points=clipBottom([[x1,top],[x2,top+drop],[x2,floor+drop],[x1,floor]],range.y1);
      if (points.length>=3 && Math.abs(physics.area(points))>=1) {
        const rho=+(s.background+contrast).toPrecision(14);
        layers.push(body(s,idPrefix+'-'+(i+1),name,rho,points));
      }
      top=floor;
    });
    if (!layers.length) throw Error('当前地层位于模型底界以外，或截面面积过小。');
    return layers;
  }

  // Each interface starts on the measured surface and ends at z = model depth.
  // Intermediate knots allow each contact to bend independently.
  function makeContactLayers(s, contacts, beds) {
    const {x0,x1,y1:bottom}=physics.sectionRange(s);
    const ground=x=>s.terrain?physics.groundAt(s.terrain.points,x):0;
    if (!contacts.length || beds.length!==contacts.length+1) {
      throw Error('地层数量须等于界线数加 1。');
    }
    function onSection(contact,i) {
      const {topX,bottomX,knots=[]}=contact;
      const line=[[topX,ground(topX)],...knots,[bottomX,bottom]];
      if (line.some(([x,z],j)=>!Number.isFinite(x)||!Number.isFinite(z)||
          x<=x0||x>=x1||(j>0&&z<=line[j-1][1]))) {
        throw Error('界线 '+(i+1)+' 的 x 须在剖面左右界以内，折点 z 须从地表到底界依次递增。');
      }
      return line;
    }
    const internal=contacts.map(onSection);
    const sides=[[[x0,ground(x0)],[x0,bottom]],...internal,[[x1,ground(x1)],[x1,bottom]]];
    for (let i=1;i<sides.length;i++) {
      const a=sides[i-1],b=sides[i];
      if (a[0][0]>=b[0][0] || a.at(-1)[0]>=b.at(-1)[0]) {
        throw Error('界线的上端和下端都须按从左到右排列。');
      }
      const aByDepth=a.map(([x,z])=>[z,x]),bByDepth=b.map(([x,z])=>[z,x]);
      const sharedTop=Math.max(a[0][1],b[0][1]);
      const depths=[...aByDepth,...bByDepth].map(p=>p[0]).filter(z=>z>=sharedTop);
      if (depths.some(z=>physics.groundAt(aByDepth,z)>=physics.groundAt(bByDepth,z))) {
        throw Error('界线不能交叉或接触，请调整折点。');
      }
    }
    return beds.map(({name,contrast},i)=>{
      const left=sides[i],right=sides[i+1];
      if (!Number.isFinite(contrast)) throw Error('第 '+(i+1)+' 带须填写有效密度差。');
      const surface=groundSamples(s,left[0][0],right[0][0]);
      const points=[...surface,...right.slice(1),...left.slice(1).reverse()];
      const b=body(s,'topo-bed-'+(i+1),name,+(s.background+contrast).toPrecision(14),points);
      b.surfaceContact=true;
      return b;
    });
  }

  const illustratedContacts=[
    {topX:58.5,bottomX:10,knots:[[49,0],[31,40],[17,76]]},
    {topX:155,bottomX:91,knots:[[135,0],[112,40],[98,78]]},
    {topX:296,bottomX:248,knots:[[285,0],[263,41],[251,80]]},
    {topX:426,bottomX:352,knots:[[402,0],[381,40],[362,80]]},
    {topX:555,bottomX:477,knots:[[526,0],[500,40],[484,80]]},
    {topX:645,bottomX:565,knots:[[612,0],[589,40],[573,80]]}
  ];

  function horizonLayers(s,interfaces,beds) {
    if(!interfaces.length||beds.length!==interfaces.length+1)throw Error('岩层数须等于内部界面数加 1。');
    const {x0,x1,y1}=physics.sectionRange(s);
    const top=groundSamples(s,x0,x1);
    const limits=[top,...interfaces.map(points=>physics.validateTerrain(points)),[[x0,y1],[x1,y1]]];
    let last=0;
    return beds.map(({name,contrast},i)=>{
      const a=limits[i],b=limits[i+1];
      const knots=[...new Set([x0,x1,...a.map(v=>v[0]),...b.map(v=>v[0])])]
        .filter(x=>x>=x0&&x<=x1).sort((x,y)=>x-y);
      if(knots.some(x=>physics.groundAt(a,x)>=physics.groundAt(b,x)-1e-8)){
        throw Error('第 '+(i+1)+' 层的上下边界相交，请按从浅到深填写界面。');
      }
      const border=(line)=>[[x0,physics.groundAt(line,x0)],...line.filter(p=>p[0]>x0&&p[0]<x1),
        [x1,physics.groundAt(line,x1)]];
      const layer=body(s,'horizon-'+last++,name,+(s.background+contrast).toPrecision(14),
        [...border(a),...border(b).reverse()]);
      layer.surfaceContact=true;
      return layer;
    });
  }

  // Exact rows of the supplied topo.dat, embedded for file:// and offline use.
  const bundledText = "0\t-14.042\n5.71453\t-15.485\n12.4915\t-16.484\n17.4179\t-17.136\n21.5807\t-18.847\n31.6172\t-21.104\n34.8156\t-21.618\n40.7884\t-24.362\n70.4859\t-24.756\n107.258\t-28.654\n112.258\t-31.047\n118.59\t-32.709\n128.74\t-36.347\n137.398\t-38.188\n143.61\t-39.801\n155.218\t-40.595\n160.148\t-42.136\n167.606\t-47.136\n174.828\t-50.697\n185.344\t-52.406\n196.116\t-52.392\n205.463\t-51.154\n214.638\t-46.489\n219.303\t-45.494\n226.546\t-44.401\n237.271\t-42.952\n250.414\t-40.377\n257.932\t-39.422\n264.568\t-38.547\n269.973\t-37.576\n276.164\t-36.086\n283.964\t-35.022\n291.804\t-31.889\n299.909\t-29.202\n307.159\t-26.71\n321.217\t-26.715\n352.312\t-29.265\n365.113\t-31.683\n371.449\t-32.895\n378.825\t-35.719\n384.096\t-37.692\n390.438\t-39.815\n395.121\t-42.267\n405.541\t-44.763\n413.698\t-48.001\n420.471\t-48.878\n430.53\t-52.364\n437.527\t-53.874\n442.865\t-55.05\n450.684\t-55.737\n458.284\t-56.479\n463.287\t-56.75\n469.145\t-57.036\n479.802\t-57.606\n487.536\t-59.305\n496.028\t-61.121\n503.466\t-63.032\n508.843\t-63.938\n515.889\t-65.492\n524.672\t-68.143\n530.307\t-68.727\n537.83\t-70.404\n543.952\t-71.902\n551.105\t-72.211\n559.675\t-73.485\n565.271\t-75.859\n570.286\t-75.77\n578.2\t-78.131\n583.487\t-78.315\n592.631\t-81.672\n601.605\t-83.528\n609.251\t-87.735\n618.515\t-90.498\n627.083\t-92.201\n635.261\t-94.875\n644.248\t-98.205\n654.705\t-103.188\n666.333\t-109.449\n673.055\t-111.302\n678.959\t-112.604\n685.055\t-113.929\n692.1\t-115.626\n696.708\t-117.276\n703.797\t-119.574\n709.973\t-120.602\n715.316\t-124.462\n720.567\t-123.415";

  function example(kind) {
    const s=modelFromPoints(parsePoints(bundledText),'topo.dat');
    if(kind==='board'){
      // Keep every original station in its original east-positive coordinates.
      // The board is viewed from the high-x end. Geometry is a sketch fit in metres.
      s.title='起伏测线六异常体 · 重磁正演';
      s.displayWest=true;
      s.domain.depth=200;
      s.field={...physics.defaultField};
      const bodies=[
        // x, z, full width, full height, Δχ in SI (ordered as drawn)
        [660,-76,48,42,-.02],
        [576,-40,56,34, .02],
        [486,-23,48,28,-.02],
        [390, -5,54,30, .20],
        [300,  7,48,30,-.02],
        [208, 17,50,32, .06]
      ];
      s.bodies=bodies.map(([x,z,sx,sz,chi],i)=>({
        id:'board-'+(i+1),name:(i+1)+' 号体',kind:'ellipsoid',enabled:true,
        x,y:s.profile.y1,z,sx,sy:100,sz,yaw:0,rho:i%2?3.4:2.1,chi
      }));
      return physics.validate(s);
    }
    s.domain.depth=100;
    if (kind==='layers') {
      const beds=Array.from({length:7},(_,i)=>({name:'第 '+(i+1)+' 带',contrast:i%2?.8:-.5}));
      s.contactConfig={contacts:physics.clone(illustratedContacts),beds};
      s.bodies=makeContactLayers(s,s.contactConfig.contacts,beds);
    } else {
      const geometry=[[63,29,25],[178,39,33],[294,31,27],[416,43,37],[543,34,32],[659,33,33]];
      s.bodies=geometry.map(([x,rx,thickness],i) => {
        const top=Math.max(...groundSamples(s,x-rx,x+rx).map(p=>p[1]))+50;
        const vertices=Array.from({length:24},(_,j) => {
          const angle=j*Math.PI/12;
          return [x+rx*Math.cos(angle),top+thickness/2*(1+Math.sin(angle))];
        });
        return body(s,'topo-body-'+(i+1),(i%2?'高':'低')+'密度体 '+(i+1),i%2?3.4:2.1,vertices);
      });
    }
    return physics.validate(s);
  }

  return {surveySpan,baseStations,fillEnds,groundLine,planGround,setGround,parsePoints,modelFromPoints,makeLayers,makeContactLayers,horizonLayers,example};
});
