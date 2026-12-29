'use strict';
(() => {
  const P = window.InversionPhysics, $ = id => document.getElementById('inv-' + id);
  const names = {mag: '磁异常 ΔT', grav: '重力 g_z'};
  const units = {mag: 'nT', grav: 'mGal'};
  const properties = {mag: 'A/m', grav: 'g/cm³'};
  const styles = {
    ref: ['参考正演', '#607481', [6, 4], '#a4bac8'],
    obs: ['观测点', '#172f39', [], '#e6edf1'],
    tangent: ['拐点法', '#137662', [9, 3], '#8be6ce'],
    smooth: ['L2 平滑', '#28709c', [], '#6fb7e7'],
    sparse: ['稀疏 IRLS', '#b75527', [5, 3], '#f99c79'],
    focused: ['聚焦错断联合', '#00625d', [], '#008379'],
    intact: ['紧凑体不切分', '#925519', [8,3], '#c08a44'],
    boundary: ['边界联合', '#006b70', [], '#038d78'],
    linked: ['同源联合', '#007966', [], '#038d78'],
    joint: ['组 Lasso 联合', '#794696', [10, 3, 2, 3], '#caafe7']
  };
  const show = new Map(Object.keys(styles).map(key => [key, true]));
  const fmt = (v, n = 2) => !Number.isFinite(v) ? '—' :
    (Math.abs(v) > 1e5 || (v !== 0 && Math.abs(v) < 10 ** -n) ? v.toExponential(2) : Number(v.toFixed(n)).toString());
  const seriesPath = (c, values, X, Y, color, dash = [], width = 1.65) => {
    c.beginPath();
    values.forEach(([x, y], i) => {if (i) c.lineTo(X(x), Y(y)); else c.moveTo(X(x), Y(y));});
    c.strokeStyle = color; c.setLineDash(dash); c.lineWidth = width; c.stroke(); c.setLineDash([]);
  };
  let data, imported, field = 'mag', phase, table, profile, picks, coefficients, alternatives, tangent, solutions;
  let frame, modelPlots = [], cursor, activePick = -1, dragging = false, focus = false, revision = 0, lastNoise;
  let modelView, modelProbe, projection = 1, dirty = false;
  let method='', available, loading=0, assessment, selectedTarget=null;
  const sources=new Map(), L=window.LinkedProfile;
  const exampleSource=()=>['plate','bodies'].includes($('source').value);
  const isCase=()=>['layer','bare'].includes($('source').value);

  function range(zoom = false) {
    const min = data.points[0].x, max = data.points.at(-1).x;
    if (!zoom || !picks?.every(Number.isFinite)) return [min, max];
    const pad = (picks[2] - picks[0]) * .48;
    return [Math.max(min, picks[0] - pad), Math.min(max, picks[2] + pad)];
  }

  let exportingModels=false;
  function surface(canvas) {
    const {ctx:c,w,h}=LabCanvas(canvas,exportingModels?{width:630,height:320,scale:2}:{});
    if (!w || !h) return null;
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    c.font = '12px Microsoft YaHei, sans-serif';
    return {c, w, h};
  }

  function ticks(lo, hi, count) {
    const raw = Math.abs(hi - lo) / count, power = 10 ** Math.floor(Math.log10(raw));
    const step = ([1, 2, 2.5, 5, 10].find(v => v * power >= raw) || 10) * power;
    const first = Math.ceil(Math.min(lo, hi) / step - 1e-10);
    const last = Math.floor(Math.max(lo, hi) / step + 1e-10);
    return Array.from({length: Math.min(20, Math.max(0, last - first + 1))}, (_, i) => (first + i) * step);
  }

  function axes(view, xr, yr, xLabel, yLabel, margins = {}) {
    const {c, w, h} = view, left = margins.left ?? (w < 430 ? 47 : 62);
    const top = margins.top ?? 28, right = w - (margins.right ?? 13), bottom = h - (xLabel ? 39 : 24);
    const X = x => left + (x - xr[0]) / (xr[1] - xr[0]) * (right - left);
    const Y = y => bottom - (y - yr[0]) / (yr[1] - yr[0]) * (bottom - top);
    c.strokeStyle = '#dfebec'; c.lineWidth = 1; c.fillStyle = '#526b73';
    for (const x of ticks(...xr, margins.xTicks ?? (w < 430 ? 4 : 7))) {
      c.beginPath(); c.moveTo(X(x), top); c.lineTo(X(x), bottom); c.stroke();
      c.textAlign = 'center'; c.fillText(fmt(x, 2), X(x), bottom + 16);
    }
    for (const y of ticks(...yr, Math.max(4, Math.floor(h / 53)))) {
      c.beginPath(); c.moveTo(left, Y(y)); c.lineTo(right, Y(y)); c.stroke();
      c.textAlign = 'right'; c.fillText(fmt(y, 3), left - 6, Y(y) + 4);
    }
    c.strokeStyle = '#a4b9bf'; c.strokeRect(left, top, right - left, bottom - top);
    c.textAlign = 'left'; c.fillText(yLabel, left, top - 8);
    c.textAlign = 'right'; if (xLabel) c.fillText(xLabel, right, h - 4);
    return {X, Y, left, right, top, bottom, xr};
  }

  function clip(c, a) {
    c.save(); c.beginPath(); c.rect(a.left, a.top, a.right - a.left, a.bottom - a.top); c.clip();
  }

  function allCurves(f = field) {
    const curves = {};
    if (data.points.every(p => Number.isFinite(p[f + 'Ref']))) curves.ref = data.points.map(p => p[f + 'Ref']);
    curves.obs = data.points.map(p => p[f]);
    if (f === 'mag' && tangent) curves.tangent = tangent.predicted;
    Object.entries(solutions?.results[f] ?? {}).forEach(([key, result]) => {curves[key] = result.predicted;});
    return curves;
  }

  function renderLegend() {
    const box = $('curveLegend'), keys = Object.keys(allCurves());
    if (box.dataset.keys === keys.join(',')) return;
    box.dataset.keys = keys.join(',');
    box.replaceChildren(...keys.map(key => {
      const label = document.createElement('label'), check = document.createElement('input'), line = document.createElement('i');
      check.type = 'checkbox'; check.checked = show.get(key);
      line.style.setProperty('--line', styles[key][3]);
      line.style.borderTopStyle = styles[key][2].length ? 'dashed' : 'solid';
      check.onchange = () => {show.set(key, check.checked); drawPlots();};
      label.append(check, line, styles[key][0]); return label;
    }));
  }

  function point(c, x, y, color, size) {
    c.beginPath(); c.arc(x, y, size, 0, 2 * Math.PI);
    c.fillStyle = color; c.fill();
  }

  function currentPicks() {
    return profile && picks?.every(Number.isFinite) ? picks.map(x => P.sampleAt(profile, x)) : null;
  }

  function drawFeatures(c, a) {
    const selected = currentPicks();
    if (!selected || !$('mark').checked || field !== 'mag') return;
    const [l, peak, r] = selected, {X, Y} = a;
    const green = '#137662', muted = '#4f7a71';
    const leg = (a.bottom - a.top) * .19;
    const yArrow = index => a.bottom - (index + 1) * 22;
    selected.forEach((p, i) => {
      const x = X(p.x), y = Y(p.y);
      seriesPath(c, [[x, y], [x, a.bottom]], v => v, v => v, '#8baea6', [3, 4], 1);
      if (i !== 1) {
        const dx = (a.xr[1] - a.xr[0]) * .115;
        seriesPath(c, [[p.x - dx, p.y - dx * p.d1], [p.x + dx, p.y + dx * p.d1]], X, Y, green, [5, 4], 1.3);
      } else {
        seriesPath(c, [[X(l.x), y], [X(r.x), y]], v => v, v => v, green, [4, 4], 1.2);
        const xa = Math.min(a.right - 20, X(r.x) + 22), y4 = Y(r.y);
        seriesPath(c, [[X(r.x), y4], [xa, y4], [xa, y]], v => v, v => v, muted, [3, 3], 1);
        c.fillStyle = muted; c.textAlign = xa > a.right - 78 ? 'right' : 'left';
        c.fillText('ΔT峰 − ΔTG₄', xa, Math.min(y4 - 6, y + leg));
      }
      point(c, x, y, '#fff', activePick === i ? 8 : 6);
      point(c, x, y, green, activePick === i ? 6 : 4.5);
      c.textAlign = 'center'; c.font = 'bold 12px Microsoft YaHei, sans-serif';
      c.lineWidth = 3; c.strokeStyle = '#fff';
      const label = ['G₁', 'ΔT峰', 'G₄'][i];
      c.strokeText(label, x, y - 11); c.fillStyle = green; c.fillText(label, x, y - 11);
      c.font = '12px Microsoft YaHei, sans-serif';
    });
    for (const [j, end] of [l, r].entries()) {
      const y = yArrow(j), x1 = Math.min(X(peak.x), X(end.x)), x2 = Math.max(X(peak.x), X(end.x));
      seriesPath(c, [[x1, y], [x2, y]], v => v, v => v, muted, [], 1);
      c.strokeStyle = muted;
      for (const x of [x1, x2]) {c.beginPath(); c.moveTo(x, y - 3); c.lineTo(x, y + 3); c.stroke();}
      c.textAlign = 'center'; c.fillStyle = muted;
      c.fillText(`Δx${j ? '₄' : '₁'} ${fmt(Math.abs(end.x - peak.x), 1)} m`, (x1 + x2) / 2, y - 5);
    }
  }

  function visibleValues(curves, xr) {
    return Object.entries(curves).filter(([key]) => show.get(key)).flatMap(([, values]) =>
      values.filter((_, i) => data.points[i].x >= xr[0] && data.points[i].x <= xr[1]));
  }

  function drawPlots() {
    if (!data) return;
    const view = surface($('profile')), residual = surface($('residual'));
    if (!view || !residual) return;
    const curves = allCurves(), xr = range(focus);
    const selected = field === 'mag' && $('mark').checked ? currentPicks() : null;
    const values = visibleValues(curves, xr).concat(selected?.map(p => p.y) || []);
    const low = Math.min(0, ...values), high = Math.max(0, ...values);
    const pad = (high - low) * .12 || 1;
    const a = axes(view, xr, [low - pad, high + pad], '', `${names[field]} / ${units[field]}`);
    frame = a;
    const {c} = view, {X, Y} = a;
    const plot = (context, key, v, b) => seriesPath(context, data.points.map((p, i) => [p.x, v[i]]), b.X, b.Y,
      styles[key][1], styles[key][2], key === 'obs' ? .8 : 1.8);
    clip(c, a);
    seriesPath(c, [[xr[0], 0], [xr[1], 0]], X, Y, '#a6b9bd', [2, 3], 1);
    for (const [key, v] of Object.entries(curves)) {
      if (!show.get(key) || key === 'obs') continue;
      plot(c, key, v, a);
    }
    if (show.get('obs')) {
      const skip = Math.max(1, Math.floor(data.points.length / 360));
      data.points.forEach((p, i) => {if (i % skip === 0) point(c, X(p.x), Y(p[field]), styles.obs[1], 1.65);});
    }
    drawFeatures(c, a);
    c.restore();
    const errors = Object.fromEntries(Object.entries(curves).filter(([k]) => k !== 'obs').map(([k, v]) =>
      [k, v.map((y, i) => y - curves.obs[i])]));
    const residualValues = visibleValues(errors, xr);
    const scale = Math.max(field === 'mag' ? .01 : .0001, ...residualValues.map(Math.abs)) * 1.07;
    const b = axes(residual, xr, [-scale, scale], '沿测线距离 / m', `回算 − 观测 / ${units[field]}`, {top: 22});
    clip(residual.c, b);
    seriesPath(residual.c, [[xr[0], 0], [xr[1], 0]], b.X, b.Y, '#889da3', [3, 4], 1);
    Object.entries(errors).forEach(([key, v]) => {if (show.get(key)) plot(residual.c, key, v, b);});
    residual.c.restore();
    const p = data.points[cursor];
    if (p && p.x >= xr[0] && p.x <= xr[1]) {
      for (const [context, panel] of [[c, a], [residual.c, b]]) {
        const x = panel.X(p.x);
        seriesPath(context, [[x, panel.top], [x, panel.bottom]], v => v, v => v, '#607481', [3, 4], 1);
      }
      if (show.get('obs')) point(c, X(p.x), Y(p[field]), styles.obs[1], 3.2);
      $('readout').textContent = `x ${fmt(p.x)} m · ` + Object.entries(curves).filter(([key]) => show.get(key))
        .map(([key, v]) => `${styles[key][0]} ${fmt(v[cursor], 4)}${errors[key] ? `（差 ${fmt(errors[key][cursor], 4)}）` : ''}`)
        .join('  ·  ') + ` ${units[field]}`;
    } else {
      $('readout').textContent = '沿曲线移动鼠标或按左右方向键，读取同一位置的观测、回算与差值。';
    }
    drawModels();
  }

  function drawNomogram() {
    const view = surface($('nomogram'));
    if (!view || !table.length) return;
    const ratio = picks?.every(Number.isFinite) ? (picks[2] - picks[1]) / (picks[1] - picks[0]) : NaN;
    const xs = table.map(p => p.ratio), keys = ['kh', 'kb', 'km'];
    const lo = Math.min(...xs), hi = Math.max(...xs), span = Math.max(.2, hi - lo);
    const xr = [Math.max(0, lo - span * .12), hi + span * .1];
    const ymax = Math.max(...table.flatMap(p => [p.kh, p.kb, p.km / 100])) * 1.08;
    const a = axes(view, xr, [0, ymax], 'R', 'K', {left: 31, top: 21});
    const colors = ['#136c62', '#9b580b', '#734796'];
    const val = (p, key) => p[key] / (key === 'km' ? 100 : 1);
    keys.forEach((key, i) => {
      for (let j = 1; j < table.length; j++) {
        if (Math.abs(table[j].ratio - table[j - 1].ratio) > .5) continue;
        seriesPath(view.c, [table[j - 1], table[j]].map(p => [p.ratio, val(p, key)]),
          a.X, a.Y, colors[i], [], 1.5);
      }
    });
    if (ratio >= xr[0] && ratio <= xr[1]) {
      seriesPath(view.c, [[ratio, 0], [ratio, ymax]], a.X, a.Y, '#547179', [4, 3], 1);
      if (coefficients) keys.forEach((key, i) => point(view.c, a.X(ratio), a.Y(val(coefficients, key)), colors[i], 4));
    }
  }

  function tangentAvailable() {
    return data.channels.includes('mag') && data.points.every(p => Math.abs(p.z) < 1e-6);
  }

  function estimate(resetBranch = true) {
    const selected = currentPicks();
    if (resetBranch) {
      const ratio = selected ? (selected[2].x - selected[1].x) / (selected[1].x - selected[0].x) : NaN;
      alternatives = Number.isFinite(ratio) ? P.lookup(table, ratio, phase) : [];
      $('branch').replaceChildren(...alternatives.map((p, i) => new Option(`b/h ≈ ${fmt(p.q, 2)}`, i)));
    }
    coefficients = alternatives[Number($('branch').value)];
    tangent = selected && coefficients ? P.tangentResult(data.points, selected, coefficients, phase) : null;
    if (tangent) tangent.mag /= projection;
  }

  function renderTangent() {
    const available = field === 'mag' && tangentAvailable();
    $('tangentCard').hidden = !available;
    $('markControl').hidden = !available;
    $('zoom').hidden = !available;
    if (!available) return;
    $('zoom').disabled = !currentPicks();
    $('zoom').textContent = focus ? '恢复全剖面' : '聚焦三个特征点';
    for (const b of $('pickers').querySelectorAll('button')) {
      const i = Number(b.dataset.pick), x = picks?.[i];
      b.setAttribute('aria-pressed', String(i === activePick));
      b.querySelector('strong').textContent = Number.isFinite(x) ? `${fmt(x, 1)} m` : '—';
    }
    const selected = currentPicks();
    const left = selected ? selected[1].x - selected[0].x : NaN;
    const right = selected ? selected[2].x - selected[1].x : NaN;
    $('ratio').textContent = `R = Δx₄ / Δx₁ = ${fmt(right, 1)} / ${fmt(left, 1)} = ${fmt(right / left, 3)}`;
    $('branchLabel').hidden = alternatives.length < 2;
    const truth = data.kind === 'plate' ? data.bodies[0] : null;
    const entries = [
      ['顶深 h / m', tangent?.h, truth?.top], ['全宽 b / m', tangent?.width, truth ? truth.right - truth.left : undefined],
      ['磁化 Mₛ / A/m', tangent?.mag, truth?.mag]
    ];
    $('tangentValues').innerHTML = entries.map(([label, value, target]) =>
      `<div><small>${label}</small><strong>${fmt(value, 2)}</strong>${target === undefined ? '' : `<small>真值 ${fmt(target)}${value === undefined ? '' : ` · 差 ${fmt(value - target, 2)}`}</small>`}</div>`).join('');
    $('tangentNote').textContent = tangent
      ? `Kₕ ${fmt(coefficients.kh, 3)} · Kᵦ ${fmt(coefficients.kb, 3)} · Kₘ ${fmt(coefficients.km, 2)}${alternatives.length > 1 ? '。该距离比对应多个宽深比分支。' : ''}${data.kind === 'bodies' ? '。该算例含两体，单板估计供对照。' : ''}`
      : !selected ? '自动取点需要峰值两侧均有曲率变号。可调整平滑窗或手动依次选 G₁、峰值、G₄。'
        : '所选特征超出当前列线图范围，或峰与 G₄ 的幅值差不足。请检查点位和倾角。';
    drawNomogram();
  }

  function colorRGB(value, max) {
    const t = P.clamp(value / max, -1, 1);
    const end = t < 0 ? [39, 83, 136] : [173, 73, 43];
    const middle = [248, 250, 248];
    return middle.map((v, i) => Math.round(v + Math.abs(t) * (end[i] - v)));
  }

  function describeReference(section, points) {
    const [min, max] = [points[0].x, points.at(-1).x];
    const columns = Array.from({length: 720}, (_, i) => section.column(min + (max - min) * (i + .5) / 720));
    const ground = Array.from({length: 401}, (_, i) => {
      const x = min + (max - min) * i / 400;
      return [x, section.groundAt(x)];
    });
    const bounds = {top: 0, bottom: 0, amplitude: 0};
    for (const column of columns) {
      for (const band of column) {
        bounds.top = Math.min(bounds.top, band.top);
        bounds.bottom = Math.max(bounds.bottom, band.bottom);
        bounds.amplitude = Math.max(bounds.amplitude, Math.abs(band.value));
      }
    }
    for (const [, z] of ground) bounds.top = Math.min(bounds.top, z);
    for (const p of points) bounds.top = Math.min(bounds.top, p.z);
    return {section, columns, ground, ...bounds};
  }

  function referenceImages(reference, top, bottom, limit, xr) {
    const columns=detail?Array.from({length:1280},(_,i)=>reference.section.column(xr[0]+(xr[1]-xr[0])*(i+.5)/1280)):reference.columns;
    const width=columns.length,height=detail?640:360;
    const image = document.createElement('canvas'), edge = document.createElement('canvas');
    image.width = edge.width = width;
    image.height = edge.height = height;
    const ic = image.getContext('2d'), ec = edge.getContext('2d');
    const fill = ic.createImageData(width, height), outline = ec.createImageData(width, height);
    const values = new Float32Array(width * height), colors = new Map();
    const rgb = v => {
      if (!colors.has(v)) colors.set(v, colorRGB(v, limit));
      return colors.get(v);
    };
    columns.forEach((column, i) => {
      for (const {top: a, bottom: b, value} of column) {
        const start = Math.max(0, Math.round(height * (a - top) / (bottom - top)));
        const end = Math.min(height, Math.round(height * (b - top) / (bottom - top)));
        for (let j = start; j < end; j++) values[j * width + i] = value;
      }
    });
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const at = j * width + i, value = values[at];
        fill.data.set([...rgb(value), 255], 4 * at);
        const across = i > 0 && Math.abs(value - values[at - 1]) > 1e-7;
        const down = j > 0 && Math.abs(value - values[at - width]) > 1e-7;
        if (across || down) {
          outline.data.set([37, 57, 70, 220], 4 * at);
          if (across) outline.data.set([37, 57, 70, 145], 4 * (at - 1));
          if (down) outline.data.set([37, 57, 70, 145], 4 * (at - width));
        }
      }
    }
    ic.putImageData(fill, 0, 0);
    ec.putImageData(outline, 0, 0);
    return {image, edge};
  }

  function focusMethod(key){
    for(const k of show.keys())show.set(k,k==='obs'||k===key);
    $('curveLegend').dataset.keys='';
  }
  function selectMethod(key){
    method=key;
    selectedTarget=null;modelProbe=null;
    focusMethod(key);
    render();
  }
  let activeZone=null,detail=null;
  const splitX=t=>t.x-t.slope*(t.z+(data.datum||0));
  function changeDetail(t){
    detail=detail===t?null:t;
    modelProbe=null;selectedTarget=null;
    renderPlanes();updateModelView();
    $('modelComparison').scrollIntoView({block:'start'});
  }
  function reappears(fit,i){
    if(!fit.trials)return '';
    const x=splitX(fit.faults[i]),tol=(range()[1]-range()[0])*.03;
    return fit.trials.filter(t=>t.faults?.some(q=>{
      const xs=fit.faults.map(f=>Math.abs(splitX(q)-splitX(f)));
      return xs.indexOf(Math.min(...xs))===i&&Math.abs(splitX(q)-x)<=tol;
    })).length;
  }
  function renderPlanes(){
    const fit=solutions?.focused,visible=!!fit&&method==='focused';
    for(const id of ['evidence','focusCompareLabel','intactLabel','cutLinesLabel'])$(id).hidden=!visible;
    if(!visible){detail=null;return;}
    $('wide').disabled=!detail;
    $('hold').disabled=dirty||!!fit.checking;
    const runs=fit.trials?.filter(q=>!q.error);
    const avg=k=>fmt(100*runs.reduce((s,v)=>s+v[k],0)/runs.length,2)+'%';
    $('holdStatus').textContent=fit.checking?'每组保留端点，留出约五分之一的中间站 · 第 '+fit.checking+' / 5 组':
      !runs?'留站复核只用保留站求解，再预测留出站。':!runs.length?'留站后均未出解，请检查数据覆盖。':
      '有效组 '+runs.length+'/5　留出站平均归一化误差　不切分 '+avg('continuous')+'　聚焦错断 '+avg('split')+
      '　·　按 x₀ 相差不超过测线长 3% 统计复现次数。未出解组不计命中。';
    $('planeCSV').disabled=dirty||!fit.faults.length;
    $('planeList').replaceChildren();
    $('reduction').textContent=fit.faults.length?
      '相对全部不切分，联合误差下降 '+fmt((1-fit.error/fit.intact.error)*100,1)+'%':'未找到通过检验的局部断面';
    const pct=v=>'+'+fmt(v*100,1)+'%';
    fit.faults.forEach((t,i)=>{
      const b=document.createElement('button');
      const head=document.createElement('b'),amount=document.createElement('span'),note=document.createElement('small');
      head.textContent='D'+(i+1)+'　x₀ ≈ '+fmt(splitX(t),1)+' m';
      amount.textContent=(Math.abs(t.slope)<.001?'近直立':(t.slope>0?'右倾 ':'左倾 ')+fmt(t.dip,1)+'°')+
        '　'+(t.throw>0?'右':'左')+'侧下落 '+fmt(Math.abs(t.throw),1)+' m';
      note.textContent='撤去后联合误差 '+pct(t.penalty)+'　重力 '+pct(t.byField[0])+'　磁法 '+pct(t.byField[1]);
      if(fit.trials)head.textContent+='　复现 '+reappears(fit,i)+'/5';
      b.append(head,amount,note);b.setAttribute('aria-pressed',detail===t);
      b.onclick=()=>changeDetail(t);$('planeList').append(b);
    });
    const extras=zones().filter(q=>!fit.faults.some(t=>Math.abs(t.x-q.x)<q.halfWidth));
    $('planeHint').textContent=(fit.faults.length?'点击卡片放大局部。橙色为拟合断面，x₀ 为外推到原坐标 z = 0 的位置。':'弱错断可能漏检。')+
      '撤去断面后重新拟合其余参数。增幅反映拟合差异，不能证明断层存在。'+
      (extras.length?' 问号为上版边界解的弱候选 x ≈ '+extras.map(q=>fmt(q.x,1)).join('、')+' m，未通过断面检验，可切换「边界联合」复核。':'');
  }
  $('hold').onclick=async()=>{
    const fit=solutions?.focused,rev=revision;
    if(!fit||fit.checking||dirty)return;
    try{
      fit.trials=await window.FocusedProfile.validate(data.points,solutions.grid.maxDepth,$('strength').valueAsNumber,async k=>{
        if(rev!==revision)throw Error('已取消');
        if(fit.checking!==k){fit.checking=k;renderPlanes();}
        await new Promise(resolve=>setTimeout(resolve,0));
      });
    }catch(e){if(rev===revision)setError(e.message);}
    finally{fit.checking=0;if(solutions?.focused===fit)renderPlanes();}
  };
  $('wide').onclick=()=>changeDetail(null);
  $('planeCSV').onclick=()=>{
    const rows=solutions.focused.faults.map((t,i)=>['D'+(i+1),splitX(t),t.x,t.z+(data.datum||0),t.slope,t.dip,t.throw,t.penalty,...t.byField,reappears(solutions.focused,i)].join(','));
    const head='id,x0_m,x_m,z_m,dx_dz,dip_deg,right_minus_left_m,joint_rmse_increase_fraction,grav_increase_fraction,mag_increase_fraction,held_out_matches_of_5';
    download(new Blob(['\uFEFF',[head,...rows].join('\n')],{type:'text/csv;charset=utf-8'}),'局部错断反演.csv');
  };
  $('cutLines').onchange=drawModels;
  $('focusCompare').onchange=$('intact').onchange=renderModels;
  function zones(){
    return (solutions?.boundary?.zones||[]).filter(t=>t.score>=+$('cut').value);
  }
  function renderZones(){
    const fit=solutions?.boundary;
    $('screen').hidden=method!=='boundary'||!fit;
    $('zoneCSV').disabled=dirty||!fit;
    $('boundaryIssue').hidden=!solutions?.boundaryIssue;
    $('boundaryIssue').textContent=solutions?.boundaryIssue?solutions.boundaryIssue.startsWith('聚焦')?solutions.boundaryIssue:'边界联合未采用 · '+solutions.boundaryIssue:'';
    if($('screen').hidden)return;
    $('cutLabel').textContent=(+$('cut').value).toFixed(2);
    const list=$('zoneList'),items=zones();
    $('repeat').disabled=dirty||!!fit.repeating||!items.length;
    const tolerance=(range()[1]-range()[0])*.03;
    const counts=fit.trials&&window.BoundaryProfile.stability(items,fit.trials,+$('cut').value,tolerance);
    $('repeatNote').textContent=fit.repeating?'抽站复核中 · 第 '+fit.repeating+' / 5 组':
      counts?'分五组轮流留出测点。复现要求位置差 ≤ '+fmt(tolerance,1)+' m，共 '+fit.trials.filter(Boolean).length+
        ' 组出解。复现次数反映采样敏感性，不能当作断层概率。':'抽站复核会分五次各去掉约 1/5 的中间测点，重新求解并检查候选是否复现。';
    list.replaceChildren(items.length?'筛出 '+items.length+' 处':'没有区域达到当前门槛');
    items.forEach((t,i)=>{
      const b=document.createElement('button');
      b.textContent='C'+(i+1)+'　x ≈ '+fmt(t.x,1)+' m　·　指标 '+fmt(t.score,2)+(counts?'　·　复现 '+counts[i]+'/5':'');
      b.setAttribute('aria-pressed',t===activeZone);
      b.onclick=()=>{
        activeZone=activeZone===t?null:t;
        $('zones').checked=true;
        renderZones();drawModels();$('models').scrollIntoView({block:'nearest'});
      };
      list.append(b);
    });
    $('coupling').textContent='由两场估得有效磁化强度与密度差之比 '+fmt(fit.ratio,3)+
      ' (A/m)/(g/cm³)　·　等效相位 '+fmt((fit.phase*180/Math.PI+360)%360,1)+'°　·　未输入原模型、断层参数或异常体个数。';
  }
  $('cut').oninput=()=>{activeZone=null;renderZones();drawModels();};
  $('zones').onchange=drawModels;
  $('repeat').onclick=async()=>{
    const fit=solutions?.boundary,rev=revision;
    if(!fit||fit.repeating||dirty)return;
    try{
      fit.trials=await window.BoundaryProfile.repeat(data.points,solutions.grid.maxDepth,$('strength').valueAsNumber,async k=>{
        if(rev!==revision)throw Error('已取消');
        if(fit.repeating!==k){fit.repeating=k;renderZones();}
        await new Promise(resolve=>setTimeout(resolve,0));
      });
    }catch(e){if(rev===revision)setError(e.message);}
    finally{fit.repeating=0;if(solutions?.boundary===fit)renderZones();}
  };
  $('zoneCSV').onclick=()=>{
    const items=zones(),trials=solutions.boundary.trials;
    const counts=trials&&window.BoundaryProfile.stability(items,trials,+$('cut').value,(range()[1]-range()[0])*.03);
    const rows=solutions.boundary.zones.map(t=>[t.x,t.z+data.datum,t.score,$('cut').value,Number(items.includes(t)),counts?.[items.indexOf(t)]??''].join(','));
    download(new Blob(['\uFEFF',['x_m,z_m,shape_index,threshold,candidate,repeat_out_of_5',...rows].join('\n')],{type:'text/csv;charset=utf-8'}),'局部错移指标.csv');
  };
  function preferred(group){
    return group.focused?'focused':group.boundary?'boundary':group.linked?'linked':group.joint?'joint':'sparse';
  }
  function review(){
    const meshes=solutions?.results[field];
    $('review').hidden=!meshes;
    $('bodyCSV').disabled=dirty||!meshes;
    $('methods').replaceChildren();
    $('highlights').replaceChildren();
    assessment=null;
    for(const b of $('property').querySelectorAll('button')){
      b.disabled=!data.channels.includes(b.dataset.show);
      b.setAttribute('aria-pressed',b.dataset.show===field);
    }
    if(meshes&&!meshes[method])method=preferred(meshes);
    renderZones();renderPlanes();
    $('beforeLabel').hidden=method!=='boundary'||!meshes?.linked;
    if(!meshes)return;
    for(const k of ['focused','intact','boundary','linked','joint','sparse','smooth'].filter(k=>meshes[k])){
      const b=document.createElement('button');
      b.textContent=styles[k][0];b.setAttribute('aria-pressed',k===method);
      b.onclick=()=>selectMethod(k);
      $('methods').append(b);
    }
    const fit=meshes[method],grid=fit.grid||solutions.grid;
    const level=+$('threshold').value;
    $('level').textContent=level+'%';
    const targets=L.detect(grid,fit.model,data.datum||0,level/100);
    const result=data.references?L.match(targets,data.references,field,(range()[1]-range()[0])*.05):null;
    const rows=result?result.rows:targets.map((target,i)=>({target,id:i+1}));
    const err=P.rms(fit.predicted.map((v,i)=>v-data.points[i][field]));
    const unit=properties[field];
    const stats=[[['boundary','focused','intact'].includes(method)?'输出网格':'求解网格',grid.nx+' × '+grid.nz],['回算 RMSE',fmt(err,5)+' '+units[field]],['提取异常区',targets.length+' 个']];
    if(result)stats.push(['浅体匹配',result.hits+' / '+result.rows.length],['水平平均偏差',fmt(result.x,1)+' m'],['深度平均偏差',fmt(result.z,1)+' m']);
    if(data.benchmark&&grid.maxDepth<2000){
      const score=L.boundaryScore(data.benchmark,grid,fit.model,data.datum,level/100);
      stats.push(['浅体轮廓 IoU',fmt(100*score.iou,1)+'%'],['平均边界距离',Number.isFinite(score.mean)?fmt(score.mean,2)+' m':'—']);
    }
    for(const [label,value] of stats){
      const item=document.createElement('div'),strong=document.createElement('strong');
      strong.textContent=value;item.append(label,strong);$('highlights').append(item);
    }
    const head=result?['原编号','原中心 x','反演 x','Δx','原中心 z','反演 z','Δz','原物性差','反演峰值']:['异常区','中心 x','中心 z','峰值','面积 / m²'];
    const values=rows.map(({id,target:t,ref:r,dx,dz})=>result?[id,r.x,t?.x,dx,r.z,t?.z,dz,r[field],t?.value]:[id,t.x,t.z,t.value,t.area]);
    assessment={targets,result,rows,head,values};
    $('matchNote').textContent=(result?'按同号及水平距离 ≤ '+fmt((range()[1]-range()[0])*.05,1)+' m 匹配，另有 '+result.extra+' 个未匹配区。'+
      (data.benchmark?.bodies.length===7?'下伏标志层未计入六体统计。':''):'按同号连通区自动编号，数量不代表独立地质体数。')+
      ' 坐标单位 m，物性单位 '+unit+'。点击表格行定位，中心取物性绝对值加权重心。';
    const table=$('bodies');
    table.innerHTML='<thead><tr>'+head.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody></tbody>';
    values.forEach((v,i)=>{
      const tr=table.tBodies[0].insertRow();
      v.forEach((n,j)=>tr.insertCell().textContent=j===0?String(n):Number.isFinite(n)?n.toFixed(j>=v.length-2?3:2):'—');
      if(!rows[i].target)return;
      tr.tabIndex=0;
      tr.onclick=()=>{
        selectedTarget=selectedTarget===i?null:i;
        for(const [j,row] of [...table.tBodies[0].rows].entries())row.classList.toggle('chosen',j===selectedTarget);
        modelProbe=null;if(detail){detail=null;renderPlanes();updateModelView();}else drawModels();
        $('models').scrollIntoView({block:'nearest'});
      };
      tr.onkeydown=e=>{if(e.key==='Enter')tr.click();};
    });
    $('faults').hidden=!data.benchmark||data.channels.length!==2||data.disableFaultFit;
    $('testFaults').disabled=dirty||!!data.testing;
    $('faultResult').textContent=data.faultText||'原模型中的 F1、F2 是参考线。普通物性网格未独立确定断层。';
  }
  $('threshold').oninput=()=>{selectedTarget=null;review();drawModels();};
  $('targets').onchange=drawModels;
  $('before').onchange=$('diff').onchange=$('all').onchange=renderModels;
  $('property').onclick=e=>{
    const key=e.target.dataset.show;
    if(key&&key!==field){field=key;focus=false;activePick=-1;selectedTarget=null;render();}
  };
  $('bodyCSV').onclick=()=>{
    if(!assessment)return;
    const {head,values}=assessment;
    const info='# '+styles[method][0]+' · 坐标 m · '+properties[field]+' · 阈值 '+$('threshold').value+'%';
    download(new Blob(['\uFEFF',[info,head.join(','),...values.map(v=>v.join(','))].join('\n')],{type:'text/csv;charset=utf-8'}),'异常体对照.csv');
  };
  $('testFaults').onclick=async()=>{
    const current=data, model=data.benchmark;
    current.testing=true;$('testFaults').disabled=true;
    try{
      const report=await L.faultFit({...model,events:[]},current.points,
        i=>{$('faultResult').textContent='独立拟合第 '+i+' 轮…';},()=>data!==current);
      if(current!==data)return;
      data.faultFit=report;
      const {params:p,withoutFirst:a,withoutSecond:b,both}=report;
      const rmse=arr=>fmt(arr[0],5)+' mGal / '+fmt(arr[1],4)+' nT';
      data.faultText=model.events.map((e,i)=>'F'+(i+1)+'　拟合 x = '+fmt(p[2*i],2)+' m，断距 '+fmt(p[2*i+1],2)+' m　·　原值 '+e.x+' m / '+e.throw+' m').join('\n')+
        '\n双断层 RMSE　'+rmse(both)+'　｜　移除 F1　'+rmse(a)+'　｜　移除 F2　'+rmse(b)+
        '\n常规解与同源解图上的青色虚线为受约束拟合，移除单条断层时保留其余参数。';
      $('faultResult').textContent=data.faultText;drawModels();
    }catch(e){if(current===data)$('faultResult').textContent=e.message;}
    finally{current.testing=false;if(current===data)$('testFaults').disabled=false;}
  };

  function annotations(c,a,m){
    const {X,Y}=a;
    if(m.difference)return;
    const ref=!!m.reference;
    if(data.benchmark&&(ref||data.faultFit&&m.key===method&&!['boundary','focused','intact'].includes(method))){
      const params=data.faultFit?.params;
      for(const [i,e] of data.benchmark.events.entries()){
        const slope=1/Math.tan(e.dip*Math.PI/180),x=ref?e.x:params[2*i];
        const z0=modelView.top,z1=Math.min(modelView.bottom,data.benchmark.domain.depth);
        const ink=ref?'#733d6e':'#006962';
        seriesPath(c,[[x+slope*z0,z0],[x+slope*z1,z1]],X,Y,ink,[5,4],1.6);
        c.fillStyle=ink;c.textAlign='center';c.font='bold 11px Segoe UI';
        c.fillText('F'+(i+1),X(x+slope*z0)+12,Y(z0)+14);
      }
    }
    if(m.key==='focused'&&$('cutLines').checked){
      for(const t of zones()){
        if(solutions.focused.faults.some(q=>Math.abs(q.x-t.x)<t.halfWidth))continue;
        const x=X(t.x),z=t.z+modelView.offset;
        seriesPath(c,[[t.x,z-t.halfHeight*1.6],[t.x,z+t.halfHeight*1.6]],X,Y,'#74627c',[4,4],1.6);
        c.fillStyle='#604a6f';c.font='bold 13px Segoe UI';c.textAlign='center';
        c.fillText('?',x,Y(z-t.halfHeight*1.6)-3);
      }
      solutions.focused.faults.forEach((t,i)=>{
        const z=t.z+modelView.offset,h=t.halfHeight*1.8;
        const points=[[t.x-t.slope*h,z-h],[t.x+t.slope*h,z+h]];
        seriesPath(c,points,X,Y,'#fff',[],4.3);
        seriesPath(c,points,X,Y,'#b4510c',[],2.2);
        const x=X(points[0][0]),y=Math.max(a.top+10,Y(points[0][1])-7);
        c.fillStyle='#973e05';c.fillRect(x-12,y-9,24,17);
        c.fillStyle='white';c.font='bold 11px Segoe UI';c.textAlign='center';c.fillText('D'+(i+1),x,y+3);
      });
    }
    if(m.key==='boundary'&&method==='boundary'&&$('zones').checked){
      zones().forEach((t,i)=>{
        const x=X(t.x),z=t.z+modelView.offset,y=Y(z);
        const half=Math.abs(Y(z+t.halfHeight*1.7)-y),active=activeZone===t;
        c.fillStyle=active?'#f59b2870':'#f59b2838';
        c.fillRect(x-8,y-half,16,2*half);
        seriesPath(c,[[t.x,z-t.halfHeight*1.7],[t.x,z+t.halfHeight*1.7]],X,Y,'#a54800',[4,3],active?3:1.8);
        const label=Math.max(a.top+10,y-half-9);
        c.fillStyle=active?'#783400':'#a54800';c.fillRect(x-12,label-9,24,16);
        c.fillStyle='white';c.font='bold 11px Segoe UI';c.textAlign='center';c.fillText('C'+(i+1),x,label+3);
      });
    }
    if(detail||!assessment||!$('targets').checked||(!ref&&m.key!==method))return;
    if(ref&&!assessment.result)return;
    for(const [index,row]of assessment.rows.entries()){
      const p=ref?row.ref:row.target;
      if(!p)continue;
      const x=X(p.x),y=Y(p.z-(modelView.reference?0:data.datum||0));
      c.beginPath();c.arc(x,y,selectedTarget===index?11:8,0,2*Math.PI);
      c.fillStyle=selectedTarget===index?'#e46b0d':'#173751';c.fill();
      c.strokeStyle='white';c.lineWidth=1.4;c.stroke();
      c.fillStyle='white';c.font='bold 10px Segoe UI';c.textAlign='center';c.fillText(row.id,x,y+3.5);
    }
  }
  function renderModels() {
    const reference = field === 'grav' ? data.reference : data.magReference, meshes = solutions?.results[field] ?? {};
    const models = [];
    if(reference)models.push({label:reference.section.dimension===3?'原模型 · 沿测线切片':data.benchmark?'原模型 · 断层作用后':'原模型 · 正演计算剖面',reference});
    if (data.bodies.length) models.push({label: '正演模型', bodies: data.bodies});
    if (field === 'mag' && tangent && $('all').checked) {
      const {center, width, h, mag} = tangent;
      models.push({label: '拐点法 · 无限延深板', bodies: [{left: center - width / 2, right: center + width / 2, top: h, bottom: Infinity, mag}]});
    }
    for(const [key,v]of Object.entries(meshes)){
      if(key===method||$('all').checked||key==='linked'&&method==='boundary'&&$('before').checked||
        method==='focused'&&(key==='boundary'&&$('focusCompare').checked||key==='intact'&&$('intact').checked))models.push({label:'反演 · '+styles[key][0],key,model:v.model,grid:v.grid||solutions.grid});
    }
    $('diffLabel').hidden=!reference;
    if(reference&&$('diff').checked&&meshes[method]){
      const current=meshes[method],grid=current.grid||solutions.grid;
      const diff=current.model.map((v,i)=>{
        const b=grid.cells[i],z=(b.top+b.bottom)/2+data.datum;
        const orig=reference.section.column((b.left+b.right)/2).find(band=>band.top<=z&&band.bottom>=z)?.value||0;
        return v-orig;
      });
      models.push({label:'差值 · 反演 − 原模型（单元中心）',model:diff,grid,difference:true});
    }
    $('models').classList.toggle('many',models.length>2);
    $('modelTools').hidden = !models.length;
    $('outlineLabel').hidden = !reference;
    $('viewLimitLabel').textContent = `色标 ± / ${properties[field]}`;
    $('modelReadout').hidden = !models.length;
    $('modelNote').textContent = !models.length ? '完成计算后显示物性剖面。' : reference
      ? field === 'mag' ? '正演与反演共用磁化强度差色标（A/m）。有限走向、测线方向和磁化方向假设均会影响恢复幅值。'
      : `共用沿测线距离、正演 z 坐标与密度差色标（背景 ${fmt(reference.section.background, 3)} g/cm³）。虚线为地表，灰带为反演网格外。${reference.amplitude ? '' : '当前切片内无可见密度差。'}`
      : '各图共用距离、深度和物性色标。' + (data.kind === 'plate' ? '向下箭头表示板体延伸到图外。' : '');
    if(['focused','intact','boundary'].includes(method))$('modelNote').textContent+=' 轮廓按拟合多边形显示，面积与差值按输出网格统计。';
    modelPlots = models.map(m => {
      const figure = document.createElement('figure'), title = document.createElement('figcaption'), canvas = document.createElement('canvas');
      if(m.key==='focused')figure.classList.add('focused');
      title.textContent = m.label;
      canvas.setAttribute('aria-label', `${m.label}的${field === 'mag' ? '磁化强度' : '密度差'}剖面。可按方向键移动取样位置。`);
      canvas.tabIndex = 0;
      figure.append(title, canvas);
      const plot = {...m, figure, canvas};
      canvas.addEventListener('pointermove', e => inspectModel(plot, e));
      canvas.addEventListener('pointerleave', () => {modelProbe = null; drawModels();});
      canvas.addEventListener('keydown', e => inspectModel(plot, e));
      return plot;
    });
    $('models').replaceChildren(...modelPlots.map(m => m.figure));
    updateModelView();
  }

  function updateModelView() {
    if (!modelPlots.length) {modelView = null; $('colorScale').textContent = ''; return;}
    const reference = field === 'grav' ? data.reference : data.magReference, offset = reference ? data.datum : 0;
    let top = reference?.top ?? Math.min(...data.points.map(p=>p.z)), xr = range();
    const depth = solutions?.grid.maxDepth || $('depth').valueAsNumber || (xr[1] - xr[0]) / 3;
    const meshTop = solutions ? Math.min(...modelPlots.flatMap(m=>m.grid?.cells.map(c=>c.top)??[])) : 0;
    const groundBottom = reference?.ground.reduce((max, [, z]) => Math.max(max, z), top) ?? 0;
    const defaultBottom = Math.max(top + 1, groundBottom, reference?.bottom ?? 0, depth + offset);
    const peak = Math.max(.00001, reference?.amplitude ?? 0, ...modelPlots.flatMap(m =>
      m.model ? Array.from(m.model, Math.abs) : (m.bodies ?? []).map(b => Math.abs(b[field]))));
    const depthInput = $('viewDepth'), limitInput = $('viewLimit');
    let bottom = depthInput.valueAsNumber > top ? depthInput.valueAsNumber : defaultBottom;
    if(detail){
      const w=detail.halfWidth*2,h=Math.max(detail.halfHeight*2.7,w*.57);
      xr=[Math.max(xr[0],detail.x-w),Math.min(xr[1],detail.x+w)];
      top=detail.z+offset-h;bottom=detail.z+offset+h;
    }
    depthInput.disabled=!!detail;
    const limit = limitInput.valueAsNumber > 0 ? limitInput.valueAsNumber : peak;
    depthInput.placeholder = fmt(defaultBottom, 1);
    depthInput.setCustomValidity(depthInput.value && !(depthInput.valueAsNumber > top) ? `底界须大于 ${fmt(top)} m。` : '');
    limitInput.placeholder = fmt(peak, 3);
    limitInput.setCustomValidity(limitInput.value && !(limitInput.valueAsNumber > 0) ? '色标上限须大于零。' : '');
    const images = reference && (modelView?.reference === reference && modelView.xr[0]===xr[0] && modelView.xr[1]===xr[1] && modelView.top===top && modelView.bottom === bottom && modelView.limit === limit
      ? modelView.images : referenceImages(reference, top, bottom, limit, xr));
    modelView = {reference, images, top, bottom, limit, offset, meshTop: meshTop + offset, meshBottom: depth + offset, xr};
    $('colorScale').innerHTML = `<i></i>−${fmt(limit, 3)}　0　+${fmt(limit, 3)} ${properties[field]}`;
    drawModels();
  }

  function outlineModel(key){
    return key==='focused'?solutions.focused:key==='intact'?solutions.focused.intact:key==='boundary'?solutions.boundary:null;
  }
  function physicalValue(fit,i){
    return fit.values[i]*(field==='mag'?fit.ratio/projection:1);
  }
  function drawModels() {
    if (!modelView) return;
    const {reference, images, top, bottom, limit, offset, meshTop, meshBottom, xr} = modelView;
    const probe = modelProbe && modelProbe.x >= xr[0] && modelProbe.x <= xr[1] && modelProbe.z >= top && modelProbe.z <= bottom
      ? modelProbe : null;
    for (const m of modelPlots) {
      const view = surface(m.canvas);
      if (!view) continue;
      const a = axes(view, xr, [bottom, top], '沿测线距离 / m', reference ? 'z / m · 向下为正' : '深度 / m', {left: 47, right: 23, top: 23, xTicks: 4});
      m.axes = a;
      const {c} = view, {X, Y} = a;
      clip(c, a);
      const paint = (b, value, outline) => {
        const x = X(b.left), y = Y(b.top), w = X(b.right) - x, h = Y(Math.min(bottom, b.bottom)) - y;
        if (h <= 0) return;
        c.fillStyle = `rgb(${colorRGB(value, limit).join(',')})`;
        c.fillRect(x, y, w + .4, h + .4);
        if (outline) {
          c.strokeStyle = '#405b64'; c.lineWidth = 1; c.strokeRect(x, y, w, h);
          if (!Number.isFinite(b.bottom)) {
            c.textAlign = 'center'; c.fillStyle = '#18333d'; c.fillText('↓', x + w / 2, Y(bottom) - 6);
          }
        }
      };
      const raster=source=>c.drawImage(source,a.left,a.top,a.right-a.left,a.bottom-a.top);
      if (m.reference) {
        raster(images.image);
        raster(images.edge);
      } else if (m.bodies) {
        m.bodies.forEach(b => paint(b, b[field], true));
      } else {
        c.fillStyle = '#e2e8eb';
        c.fillRect(a.left,a.top,a.right-a.left,a.bottom-a.top);
        const exact=outlineModel(m.key);
        if(exact){
          const grid=m.grid;
          c.beginPath();
          for(let i=0;i<grid.nx;i++){
            const b=grid.cells[i],x=X(b.left),y=Y(b.top+offset);
            c.rect(x,y,X(b.right)-x+.5,Y(grid.maxDepth+offset)-y);
          }
          c.fillStyle='#f8faf8';c.fill();
          for(const [i,q] of exact.polygons.entries()){
            c.beginPath();
            for(const [x,z] of q)c.lineTo(X(x),Y(z+offset));
            c.closePath();
            c.fillStyle='rgb('+colorRGB(physicalValue(exact,i),limit).join(',')+')';
            c.fill();c.strokeStyle='#233843ba';c.lineWidth=1.1;c.stroke();
          }
        }else m.grid.cells.forEach((cell,i)=>paint({...cell,top:cell.top+offset,bottom:cell.bottom+offset},m.model[i],false));
        if (images && $('showOutline').checked) raster(images.edge);
      }
      for (const x of ticks(...xr, 4)) seriesPath(c, [[x, top], [x, bottom]], X, Y, '#536d7629', [], .8);
      for (const z of ticks(top, bottom, 4)) seriesPath(c, [[xr[0], z], [xr[1], z]], X, Y, '#536d7629', [], .8);
      if (reference) seriesPath(c, reference.ground, X, Y, '#627984', [4, 3], 1.15);
      annotations(c,a,m);
      const p = data.points[cursor];
      if (probe || p) {
        const x = (probe || p).x;
        seriesPath(c, [[x, top], [x, bottom]], X, Y, '#335d6c', [4, 3], 1);
      }
      if (probe) seriesPath(c, [[xr[0], probe.z], [xr[1], probe.z]], X, Y, '#335d6c', [4, 3], 1);
      c.restore();
      c.strokeStyle = '#a4b9bf'; c.lineWidth = 1;
      c.strokeRect(a.left, a.top, a.right - a.left, a.bottom - a.top);
    }
    $('modelReadout').textContent = probe
      ? `距离 ${fmt(probe.x, 1)} m · ${reference ? 'z' : '深度'} ${fmt(probe.z, 1)} m　` + modelPlots.map(m => {
          const value = modelValue(m, probe);
          return `${m.label} ${value === null ? '网格外' : fmt(value, 3) + ' ' + properties[field]}`;
        }).join('　·　')
      : '指向任一剖面，可同步查看各图同一位置的物性值。';
  }

  function modelValue(plot, point) {
    const {x, z} = point, {offset, meshTop, meshBottom} = modelView;
    if (plot.reference) return plot.reference.section.column(x).find(b => z >= b.top && z <= b.bottom)?.value ?? 0;
    if (plot.bodies) return plot.bodies.reduce((sum, b) => sum + (x >= b.left && x <= b.right && z >= b.top && z <= b.bottom ? b[field] : 0), 0);
    const fit=outlineModel(plot.key);
    if(fit){
      const i=fit.polygons.findIndex(poly=>window.ForwardPhysics.inside(poly,x,z-offset));
      if(i>=0)return physicalValue(fit,i);
    }
    if (z < meshTop || z > meshBottom) return null;
    const i = plot.grid.cells.findIndex(b => x >= b.left && x <= b.right && z - offset >= b.top && z - offset <= b.bottom);
    return i < 0 ? null : fit?0:plot.model[i];
  }

  function inspectModel(plot, event) {
    if (!plot.axes || !modelView) return;
    const {xr, top, bottom} = modelView, {left, right, top: y0, bottom: y1} = plot.axes;
    if (event.type === 'keydown') {
      const delta = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
      if (!delta) return;
      event.preventDefault();
      const {x, z} = modelProbe || {x: (xr[0] + xr[1]) / 2, z: (top + bottom) / 2};
      modelProbe = {x: P.clamp(x + delta[0] * (xr[1] - xr[0]) / 60, ...xr), z: P.clamp(z + delta[1] * (bottom - top) / 36, top, bottom)};
    } else {
      const rect = plot.canvas.getBoundingClientRect(), u = (event.clientX - rect.left - left) / (right - left);
      const v = (event.clientY - rect.top - y0) / (y1 - y0);
      modelProbe = u >= 0 && u <= 1 && v >= 0 && v <= 1 ? {x: xr[0] + u * (xr[1] - xr[0]), z: top + v * (bottom - top)} : null;
    }
    drawModels();
  }

  function metrics() {
    const curves = allCurves(), obs = curves.obs, peakToPeak = Math.max(...obs) - Math.min(...obs);
    $('scores').replaceChildren(...Object.keys(solutions?.results[field]??{}).map(key=>{
      const b=document.createElement('button');
      b.textContent=styles[key][0]+'　RMSE '+fmt(P.rms(curves[key].map((v,i)=>v-obs[i])),4)+' '+units[field];
      b.style.setProperty('--method',styles[key][1]);
      b.title='单独比较此解与观测，再次点击恢复全部曲线';
      b.onclick=()=>{
        const only=show.get(key)&&Object.keys(curves).every(k=>k==='obs'||k===key||!show.get(k));
        for(const k of show.keys())show.set(k,only||k==='obs'||k===key);
        $('curveLegend').dataset.keys='';renderLegend();drawPlots();
      };
      return b;
    }));
    $('metrics').innerHTML = Object.entries(curves).filter(([k]) => k !== 'obs').map(([k, v]) => {
      const diff = v.map((x, i) => x - obs[i]), rms = P.rms(diff);
      const bias = diff.reduce((a, b) => a + b, 0) / diff.length;
      return `<tr><th scope="row">${styles[k][0]}</th><td>${fmt(rms, 4)} ${units[field]}</td><td>${peakToPeak > 0 ? fmt(100 * rms / peakToPeak, 2) + '%' : '—'}</td><td>${fmt(Math.abs(bias) < 1e-10 ? 0 : bias, 4)} ${units[field]}</td></tr>`;
    }).join('') || '<tr><td colspan="4">等待反演结果</td></tr>';
  }

  function render() {
    const source = {processed:'来自数据处理',plate: '板体合成观测', bodies: '双体合成观测', csv: '导入观测', forward: '来自正演工作区的剖面'};
    const mode = data.kind === 'forward' ? (data.reference ? ' · 已带入地下模型 · 二维等效反演' : ' · 二维等效反演') :
      field === 'mag' && !tangentAvailable() ? ' · 变高程网格反演' : '';
    $('dataSummary').textContent = `${data.points.length} 个测点 · ${source[data.kind]}${mode}${data.reliefRemoved?' · 已扣除地形引力':''}`;
    $('modelJump').hidden = !solutions;
    $('modelJump').textContent='↑ 返回反演结果';
    $('modelImage').disabled=$('mesh').disabled=$('export').disabled=$('image').disabled=dirty||!solutions;
    $('channel').querySelector('[data-channel="mag"]').textContent=names.mag=data.pole?'化极 RTP':'磁异常 ΔT';
    const zs=data.points.map(p=>p.z+(data.datum??0)), vs=data.points.map(p=>p[field]);
    const spacing=data.points.slice(1).map((p,i)=>p.x-data.points[i].x);
    $('qc').textContent=[data.trace||source[data.kind],
      '站距 '+fmt(Math.min(...spacing))+'–'+fmt(Math.max(...spacing))+' m',
      '观测 z '+fmt(Math.min(...zs))+' 至 '+fmt(Math.max(...zs))+' m',
      names[field]+' '+fmt(Math.min(...vs),4)+' 至 '+fmt(Math.max(...vs),4)+' '+units[field],
      data.reliefRemoved?'地形引力已扣一次':'',data.linkRatio&&data.channels.length===2&&!['focused','intact','boundary'].includes(method)?'同源约束 ΔM / Δρ = '+fmt(data.linkRatio/projection,3)+' (A/m)/(g/cm³)':'',field==='mag'&&data.factor?'投影因子 '+fmt(projection,4):'',
      Math.min(...zs)<Math.max(...zs)?'网格顶界随测线起伏':'','拟合常量背景',data.note].filter(Boolean).join('  ·  ');
    $('depthLabel').textContent='网格底深 / m';
    $('depthLabel').title='相对最深测点的深度';
    $('channel').querySelectorAll('button').forEach(b => {
      b.disabled = !data.channels.includes(b.dataset.channel);
      b.setAttribute('aria-pressed', String(b.dataset.channel === field));
    });
    review(); renderTangent(); renderLegend(); metrics(); renderModels(); drawPlots();
  }

  function setError(message) {
    $('error').textContent = message;
    $('error').hidden = !message;
  }

  function resetPicks() {
    if (!tangentAvailable()) {profile = picks = tangent = null; alternatives = []; return;}
    const half = Math.min(+$('smoothing').value, Math.floor((data.points.length - 1) / 2));
    profile = P.quadraticProfile(data.points, half);
    picks = P.autoPick(profile) || [null, null, null];
    if (!picks.every(Number.isFinite)) focus = false;
    activePick = -1;
    estimate();
  }

  async function run(resetSource = false) {
    const angles = ['fieldAngle', 'magAngle'].map(id => $(id));
    const invalid = [...angles, $('noise'), $('depth'), $('strength')].find(input => !input.matches(':disabled') &&
      (!input.checkValidity() || !Number.isFinite(input.valueAsNumber)));
    if (invalid) {
      setError('请填写有效的参数后再计算。');
      invalid.reportValidity(); return;
    }
    const rev = ++revision;
    setError('');
    const phaseNow = $('directions').disabled ? phase ?? 150 * Math.PI / 180 :
      (angles[0].valueAsNumber + angles[1].valueAsNumber) * Math.PI / 180;
    const factor=!exampleSource()&&available?.factor&&angles.every(el=>Math.abs(el.valueAsNumber-available.angle)<1e-4)?available.factor:1;
    const changed = resetSource || phase !== phaseNow || !data || factor!==projection;
    projection=factor;
    const source = $('source').value;
    const noise = $('noise').valueAsNumber;
    if (changed || lastNoise!==noise || (!exampleSource()&&available!==data?.sourceData)) {
      const full=exampleSource()?P.example(source,phaseNow,noise):available;
      if(!full)return;
      const input=$('input').value;
      const channels=input==='both'?full.channels:[input];
      data={...full,sourceData:full,channels};
      if(full.linkRatio&&factor===full.factor&&angles.every(el=>Math.abs(el.valueAsNumber-full.angle)<1e-4)){
        data.linkRatio=full.linkRatio*factor;
      }else data.linkRatio=null;
      method='';selectedTarget=null;
      lastNoise = noise;
      if (phase !== phaseNow || !table) table = P.calibration(phaseNow);
      phase = phaseNow;
      resetPicks();
    }
    if (changed) {
      focus = false; cursor = undefined;
      if (!data.channels.includes(field) || resetSource) field = data.channels.includes('grav')?'grav':data.channels[0];
    }
    dirty=false;
    solutions = null;
    render();
    try {
      const result = await P.invert(data, phase, $('depth').valueAsNumber, $('strength').valueAsNumber,
        message => {if (rev === revision) $('status').textContent = message;}, () => rev !== revision);
      if (rev !== revision) return;
      for (const item of Object.values(result.results.mag??{})) {
        item.model=item.model.map(v=>v/projection);
      }
      for(const group of Object.values(result.results))for(const item of Object.values(group)){
        if(!item.model.every(Number.isFinite)||!item.predicted.every(Number.isFinite))throw Error('求解超出范围，请检查观测值和深度。');
      }
      solutions = result;
      if(!solutions.results[field][method])method=preferred(solutions.results[field]);
      activeZone=null;
      if(['linked','boundary','intact','focused'].includes(method))focusMethod(method);
      $('status').textContent = `已完成 · ${result.focused?'已比较连续与错断模型 · ':result.boundary?'边界联合 · ':''}${result.results.grav?.linked?'同源 72 × 24 · 常规 ':''}${result.grid.nx} × ${result.grid.nz} 二维网格 · ${result.stationCount} 站参与求解 · 全部测点用于误差比较`;
      render();
    } catch (error) {
      if (rev !== revision) return;
      $('status').textContent = '';
      setError(error.message);
    }
  }

  function inputOptions(channels){
    for(const o of $('input').options){
      o.disabled=o.value==='both'?channels.length<2:!channels.includes(o.value);
    }
    $('input').value=channels.length===2?'both':channels[0];
    $('input').querySelector('[value=mag]').textContent=available?.pole?'仅化极 RTP':'仅磁法 ΔT';
  }

  async function fromModel(model,token){
    if(model.dimension!==2)throw Error('这里只接受二维模型。三维请在正演页选择测网。');
    const {profile}=await window.ForwardPhysics.compute(model,()=>{},()=>token!==loading);
    const rows=profile.map(p=>[p.d,p.z,p.g-(p.terrainGz??0),p.geology??p.clean,p.dt,p.cleanDt]);
    return importForward({model,rows});
  }

  async function sourceChanged(preserve=false){
    const token=++loading;
    ++revision;
    const source=$('source').value;
    const demo=exampleSource();
    $('transferError').hidden=true;
    dirty=true;
    $('modelImage').disabled=$('mesh').disabled=$('export').disabled=$('image').disabled=true;
    $('run').disabled=$('input').disabled=true;
    if (!preserve) $('noise').value=0;
    $('noise').disabled=!demo&&!isCase();
    $('line').classList.add('inv-loading');
    $('status').textContent='正在准备测点…';
    setError('');
    try{
      if(isCase()){
        const model=window.ForwardPhysics.clone(window.InversionCases[source]);
        if(!$('noise').checkValidity()||!Number.isFinite($('noise').valueAsNumber))throw Error('请填写有效的噪声比例。');
        model.noise=$('noise').valueAsNumber;
        const next=await fromModel(model,token);
        if(token!==loading)return;
        next.trace=$('source').selectedOptions[0].textContent+' · 原始站位 · 逐场去均值';
        available=next;
      }else available=demo?null:source==='imported'?imported:sources.get(source);
      if(!demo&&!available)throw Error('请重新选择测点。');
      const channels=available?.channels??(source==='plate'?['mag']:['grav','mag']);
      if(!preserve){
        inputOptions(channels);
        if(available&&channels.includes('mag')){
          $('fieldAngle').value=$('magAngle').value=(available.angle??60).toFixed(5);
        }else{
          $('fieldAngle').value=65;$('magAngle').value=85;
        }
        if(available){
          const airGap=Math.max(0,...(available.surface??[]).map(p=>p[1]-available.datum));
          $('depth').value=Math.max(1,Math.round(airGap+(available.points.at(-1).x-available.points[0].x)*.32));
        }else $('depth').value=500;
        $('viewDepth').value=$('viewLimit').value='';
        $('threshold').value=25;$('all').checked=false;
      }
      $('directions').disabled=$('input').value==='grav';
      for(const id of ['fieldAngle','magAngle'])$(id).readOnly=!!available?.pole;
      for(const k of show.keys())show.set(k,true);
      $('curveLegend').dataset.keys='';
      modelProbe=null;
      $('line').classList.remove('inv-loading');
      $('run').disabled=$('input').disabled=false;
      await run(true);
    }catch(error){
      if(token!==loading)return;
      $('status').textContent='本次数据未参与计算。';
      $('run').disabled=false;
      setError(error.message);
    }
  }

  function installImport(next,label='导入观测'){
    const option=$('source').querySelector('[value="imported"]');
    if(imported){
      const key='saved-'+sources.size;
      sources.set(key,imported);
      $('source').add(new Option(option.textContent+' · 上次',key));
    }
    imported=next;
    option.hidden=false;option.textContent=label;
    $('source').value='imported';
    sourceChanged();
  }
  function editPick(i, x) {
    if (i < 0 || !profile || !picks) return;
    const [lo, hi] = range(), gap = (hi - lo) * 1e-5;
    picks[i] = P.clamp(x, picks[i - 1] == null ? lo : picks[i - 1] + gap,
      picks[i + 1] == null ? hi : picks[i + 1] - gap);
    estimate();
    render();
  }

  function mousePoint(event) {
    const rect = $('profile').getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  function nearest(x) {
    return data.points.reduce((best, p, i) => Math.abs(p.x - x) < Math.abs(data.points[best].x - x) ? i : best, 0);
  }

  function xAt(px) {
    return frame.xr[0] + P.clamp((px - frame.left) / (frame.right - frame.left), 0, 1) * (frame.xr[1] - frame.xr[0]);
  }

  $('profile').addEventListener('pointermove', e => {
    if (!frame) return;
    const x = xAt(mousePoint(e)[0]);
    if (dragging) {editPick(activePick, x); return;}
    const next = nearest(x);
    if (next !== cursor) {cursor = next; drawPlots();}
  });
  $('profile').addEventListener('pointerdown', e => {
    if (!frame || e.button !== 0 || field !== 'mag' || !tangentAvailable() || !$('mark').checked) return;
    const [x, y] = mousePoint(e);
    if (x < frame.left || x > frame.right || y < frame.top || y > frame.bottom) return;
    const hit = picks.findIndex(v => Number.isFinite(v) &&
      Math.hypot(frame.X(v) - x, frame.Y(P.sampleAt(profile, v).y) - y) < 13);
    if (hit < 0 && activePick < 0) return;
    if (hit >= 0) {
      activePick = hit; dragging = true;
      $('profile').setPointerCapture(e.pointerId); $('profile').classList.add('dragging');
      renderTangent(); drawPlots();
    } else editPick(activePick, xAt(x));
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    $('profile').addEventListener(event, () => {dragging = false; $('profile').classList.remove('dragging');});
  }
  $('profile').addEventListener('keydown', e => {
    if (!data || !['ArrowLeft', 'ArrowRight', 'Escape'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Escape') {activePick = -1; renderTangent(); drawPlots(); return;}
    const direction = e.key === 'ArrowLeft' ? -1 : 1;
    const i = activePick >= 0 && Number.isFinite(picks?.[activePick]) ? nearest(picks[activePick]) : cursor ?? nearest(meanRange());
    const index = P.clamp(i + direction, 0, data.points.length - 1);
    cursor = index;
    if (activePick >= 0 && field === 'mag') editPick(activePick, data.points[index].x); else drawPlots();
  });
  function meanRange() {const [a, b] = range(focus); return (a + b) / 2;}

  $('pickers').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const next = Number(b.dataset.pick);
    activePick = next === activePick ? -1 : next;
    if (activePick >= 0 && Number.isFinite(picks[activePick])) cursor = nearest(picks[activePick]);
    $('profile').focus({preventScroll: true}); renderTangent(); drawPlots();
  };
  $('automatic').onclick = $('smoothing').onchange = () => {resetPicks(); render();};
  $('branch').onchange = () => {estimate(false); render();};
  $('mark').onchange = drawPlots;
  $('zoom').onclick = () => {focus = !focus; renderTangent(); drawPlots();};
  $('channel').onclick = e => {
    const b = e.target.closest('button');
    if (!b || b.disabled || b.dataset.channel === field) return;
    field = b.dataset.channel; focus = false; activePick = -1; selectedTarget=null; render();
  };
  $('source').onchange=()=>sourceChanged();
  $('input').onchange=()=>{
    $('directions').disabled=$('input').value==='grav';
    if(isCase()&&lastNoise!==$('noise').valueAsNumber){sourceChanged(true);return;}
    $('curveLegend').dataset.keys='';
    for(const k of show.keys())show.set(k,true);
    run(true);
  };
  $('run').onclick=()=>isCase()&&lastNoise!==$('noise').valueAsNumber?sourceChanged(true):run();
  for(const id of ['depth','strength','noise','fieldAngle','magAngle'])$(id).oninput=()=>{
    ++revision;
    dirty=true;
    $('status').textContent='参数已变更，点击计算反演后更新图表。';
    $('hold').disabled=$('planeCSV').disabled=$('repeat').disabled=$('zoneCSV').disabled=$('testFaults').disabled=$('bodyCSV').disabled=$('modelImage').disabled=$('mesh').disabled=$('export').disabled=$('image').disabled=true;
  };
  $('mesh').onclick=()=>{
    if(!solutions)return;
    const grid=solutions.results[field][method].grid||solutions.grid;
    const columns=data.channels.flatMap(f=>Object.entries(solutions.results[f]).filter(([,r])=>(r.grid||solutions.grid)===grid).map(([k,r])=>[f+'_'+k+(f==='mag'?'_A_m':'_g_cm3'),r.model]));
    const rows=grid.cells.map((c,i)=>[c.left,c.right,c.top+(data.datum??0),c.bottom+(data.datum??0),...columns.map(([,m])=>m[i])].join(','));
    const head=['left_m','right_m','ztop_m','zbottom_m',...columns.map(([key])=>key)].join(',');
    download(new Blob(['\uFEFF',[head,...rows].join('\n')],{type:'text/csv;charset=utf-8'}),'二维反演物性网格.csv');
  };
  $('add').onclick=()=>{$('fileWarning').textContent='';$('files').showModal();};
  $('cancelFile').onclick=()=>$('files').close();
  $('readDat').onclick=async()=>{
    try{
      const inputs=[],labels=[];
      for(const [key,field]of [['g','grav'],['dt','mag']]){
        const file=$(field+'File').files[0];
        if(!file)continue;
        const parsed=window.FieldProcessing.parse(await file.text(),key,false);
        const points=parsed.points.sort((a,b)=>a.x-b.x);
        inputs.push({field,key,points,parsed});labels.push(file.name);
      }
      if(!inputs.length)throw Error('请至少指定一个文件。');
      const points=inputs[0].points.map(p=>({x:p.x,z:p.z}));
      for(const {field,key,points:rows}of inputs){
        if(rows.length!==points.length||rows.some((p,i)=>Math.abs(p.x-points[i].x)>1e-6||Math.abs(p.z-points[i].z)>1e-6))
          throw Error('两份数据的 x、z 或测点数不一致，无法联合反演。');
        rows.forEach((p,i)=>points[i][field]=p[key]);
      }
      let next=P.fromPoints(points);
      next.trace=labels.join(' + ');
      next.reliefRemoved=inputs.some(v=>v.parsed.reliefRemoved);
      const compass=inputs.find(v=>v.key==='dt')?.parsed.field;
      if(compass)P.projectField(next,compass);
      else if(next.channels.includes('mag'))next.note='请核对剖面内倾角，磁化强度为剖面等效值。';
      if($('pairedModel').value){
        const model=window.InversionCases[$('pairedModel').value],section=window.ForwardProfileModel.build(model);
        if(section.stations.length!==points.length||points.some((p,i)=>Math.abs(p.x-section.stations[i].x)>1e-6||Math.abs(p.z-section.stations[i].z)>1e-6))
          throw Error('数据与所选参考模型的测点不匹配。');
        next.reference=describeReference(section,points);
        const F=window.ForwardPhysics;
        next.magReference=describeReference(window.ForwardProfileModel.build(model,b=>F.susceptibility(b)*model.field.strength/(400*Math.PI)),points);
        attachSurface(next,model,section);P.projectField(next,model.field);
        next.note='使用指定模型的方向与物性关系，仅校验站位。';
        next.trace+=' · 对照'+$('pairedModel').selectedOptions[0].textContent;
      }
      installImport(next,next.trace);
      $('files').close();$('gravFile').value=$('magFile').value='';
    }catch(error){$('fileWarning').textContent=error.message;}
  };
  $('upload').onchange=async()=>{
    const file=$('upload').files[0];
    if(!file)return;
    $('upload').value='';
    try{
      const content=(await file.text()).replace(/^\uFEFF/,'');
      const token=loading;
      const next=/\.json$/i.test(file.name)?await fromModel(JSON.parse(content),token):P.parseCSV(content);
      if(token!==loading)return;
      installImport(next,file.name);
      $('files').close();
    }catch(error){
      $('fileWarning').textContent=error.message;
      if(!$('files').open)setError(error.message);
    }
  };

  function download(blob, name) {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  $('export').onclick = () => {
    const fields = Object.fromEntries(data.channels.map(f => [f, allCurves(f)]));
    const columns = Object.entries(fields).flatMap(([f, curves]) => Object.keys(curves).flatMap(k =>
      k === 'obs' ? [[f, k, false]] : [[f, k, false], [f, k, true]]));
    const headers = columns.map(([f, k, residual]) => {
      const base = f === 'mag' ? (data.pole?'rtp':'dt') : 'gz';
      if (k === 'obs') return `${base}_${units[f]}`;
      if (k === 'ref' && !residual) return `clean_${base}_${units[f]}`;
      return `${base}_${k}${residual ? '_residual' : ''}_${units[f]}`;
    });
    const datum = data.datum ?? 0;
    const rows = data.points.map((p, i) => [p.x, p.z + datum, ...columns.map(([f, k, residual]) =>
      fields[f][k][i] - (residual ? p[f] : 0))].join(','));
    download(new Blob(['\uFEFF', ['distance_m,z_m,' + headers.join(','), ...rows].join('\n')], {type: 'text/csv;charset=utf-8'}), '重磁反演剖面对照.csv');
  };
  $('modelImage').onclick=()=>{
    if(!solutions||!modelPlots.length)return;
    const oldProbe=modelProbe;
    modelProbe=null;exportingModels=true;
    try{drawModels();}finally{exportingModels=false;}
    const w=646,h=362,ratio=2;
    const cols=modelPlots.length===3?3:Math.min(2,modelPlots.length),rows=Math.ceil(modelPlots.length/cols);
    const output=document.createElement('canvas');
    const {ctx:c}=LabCanvas(output,{width:w*cols,height:h*rows+88,scale:ratio});
    c.fillStyle='#fff';c.fillRect(0,0,w*cols,h*rows+88);
    c.fillStyle='#17374b';c.font='bold 16px Microsoft YaHei';
    const title=data.benchmark?'六体双断层 · '+(data.benchmark.bodies.length===7?'含标志层':'无标志层'):'二维反演';
    c.fillText(title+'　'+names[field]+'　'+styles[method][0]+'　正则强度 '+$('strength').value,16,24);
    if(assessment?.result){
      const a=assessment.result;
      c.fillText('浅体匹配 '+a.hits+' / '+a.rows.length+'　水平平均偏差 '+fmt(a.x,2)+' m　深度平均偏差 '+fmt(a.z,2)+' m',w+16,24);
    }
    c.font='13px Microsoft YaHei';
    c.fillText('底深 '+fmt(solutions.grid.maxDepth)+' m　色标 ±'+fmt(modelView.limit,4)+' '+properties[field]+'　蓝负 · 红正',16,50);
    if(method==='focused'&&$('cutLines').checked)c.fillText('橙色为局部拟合断面，问号仅为未验证线索。'+(detail?'局部放大':'相对连续解误差降低 '+fmt((1-solutions.focused.error/solutions.focused.intact.error)*100,1)+'%'),cols===1?16:w+16,cols===1?65:50);
    else if(method==='boundary'&&$('zones').checked)c.fillText('橙色为错移候选带 · 指标 ≥ '+$('cut').value+' · 不能确定断层面与断距',cols===1?16:w+16,cols===1?65:50);
    else if(data.faultFit)c.fillText('青色虚线为给定断前几何与倾角后的拟合结果，紫色虚线为原断层。',w+16,50);
    modelPlots.forEach(({canvas,label},i)=>{
      const x=i%cols*w+8,y=Math.floor(i/cols)*h+68;
      c.fillStyle=i?'#e3f4f0':'#ebf2f7';c.fillRect(x,y,w-16,26);
      c.fillStyle='#183b51';c.font='bold 14px Microsoft YaHei';c.fillText(label,x+8,y+18);
      c.drawImage(canvas,x,y+28,w-16,h-42);
    });
    modelProbe=oldProbe;drawModels();
    output.toBlob(blob=>{if(blob)download(blob,'反演模型对照.png');});
  };
  $('image').onclick = () => {
    const profileCanvas = $('profile'), residualCanvas = $('residual'), output = document.createElement('canvas');
    const ratio = profileCanvas.width / profileCanvas.clientWidth;
    const includeChart = !$('tangentCard').hidden && $('mark').checked;
    const chart = $('nomogram'), side = includeChart && profileCanvas.clientWidth >= 600;
    const offset = profileCanvas.height + residualCanvas.height + Math.round(78 * ratio);
    output.width = profileCanvas.width + (side ? chart.width + Math.round(24 * ratio) : 0);
    output.height = offset + (includeChart && !side ? chart.height + Math.round(88 * ratio) : 0);
    const c = output.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, output.width, output.height);
    c.drawImage(profileCanvas, 0, 52 * ratio); c.drawImage(residualCanvas, 0, profileCanvas.height + 52 * ratio);
    if (includeChart) c.drawImage(chart, side ? profileCanvas.width + 12 * ratio : 0, side ? 52 * ratio : offset + 27 * ratio);
    c.scale(ratio, ratio); c.fillStyle = '#172f39'; c.font = 'bold 15px Microsoft YaHei, sans-serif';
    c.fillText(`${names[field]} · 正演与反演对照`, 15, 20);
    c.font = '11px Microsoft YaHei, sans-serif';
    let x = 15, y = 40;
    for (const key of Object.keys(allCurves()).filter(k => show.get(k))) {
      const [label, color, dash] = styles[key], width = c.measureText(label).width + 34;
      if (x + width > profileCanvas.clientWidth) {x = 15; y += 14;}
      seriesPath(c, [[x, y - 3], [x + 15, y - 3]], v => v, v => v, color, dash);
      c.fillStyle = color; c.fillText(label, x + 19, y); x += width;
    }
    if (includeChart) {
      const a = side ? profileCanvas.clientWidth + 18 : 15;
      const b = side ? 37 : offset / ratio + 18;
      c.fillStyle = '#172f39'; c.font = 'bold 15px Microsoft YaHei, sans-serif';
      c.fillText('拐点法 · 数值列线图', a, b);
      c.font = '11px Microsoft YaHei, sans-serif';
      const labels = [['Kₕ', '#136c62'], ['Kᵦ', '#9b580b'], ['Kₘ ÷ 100', '#734796']];
      labels.forEach(([label, color], i) => {c.fillStyle = color; c.fillText(label, a + 45 * i, b + chart.clientHeight + 27);});
      if (tangent) {
        c.fillStyle = '#172f39';
        c.fillText(`h ${fmt(tangent.h)} m　b ${fmt(tangent.width)} m　Mₛ ${fmt(tangent.mag)} A/m`, a, b + chart.clientHeight + 50);
      }
    }
    output.toBlob(blob => {if (blob) download(blob, '重磁反演剖面对照.png');});
  };

  const resize = new ResizeObserver(() => {drawPlots(); if (table) drawNomogram();});
  resize.observe($('profile')); resize.observe($('nomogram'));
  for (const id of ['viewDepth', 'viewLimit']) {
    $(id).onchange = () => {updateModelView(); $(id).reportValidity();};
  }
  $('showOutline').onchange = drawModels;
  $('modelJump').onclick = () => $('modelComparison').scrollIntoView({block: 'start'});
  $('resetModelView').onclick = () => {
    detail=null;renderPlanes();
    $('viewDepth').value = $('viewLimit').value = '';
    updateModelView();
  };

  function attachSurface(next,model,section){
    const matches=Object.values(window.InversionCases).some(c=>
      ['bodies','events','profile','terrain','field','linear','domain','background','method','obsHeight'].every(k=>JSON.stringify(c[k])===JSON.stringify(model[k])));
    if(matches&&next.points.length===section.stations.length&&next.points.every((p,i)=>
      Math.abs(p.x-section.stations[i].d)<1e-6&&Math.abs(p.z+next.datum-section.stations[i].z)<1e-6)){
      next.benchmark=model;
      next.references=L.truth(model).slice(0,6);
    }
    if(model.dimension===2 && model.method==='standard' && model.linear?.a && !next.pole){
      next.syntheticNoise=model.noise;
      next.linkRatio=(model.field||window.ForwardPhysics.defaultField).strength/(400*Math.PI*model.linear.a);
    }
    // Only survey geometry is used as a bound, never body locations or contrasts.
    if(!model.stations||model.terrain){
      next.surface=section.stations.map(p=>[p.d,section.groundAt(p.d)]);
    }
  }

  function importForward(transfer) {
    const rows = Array.isArray(transfer) ? transfer : transfer?.rows;
    if (!Array.isArray(rows) || rows.length < 9 || rows.length > 2001 ||
      rows.some(row => !Array.isArray(row) || ![4, 6].includes(row.length) || row.length !== rows[0].length || !row.every(Number.isFinite))) {
      throw Error('剖面测点数据无效。');
    }
    const points = rows.map(([x, z, grav, gravRef, mag, magRef]) => ({x, z, grav, gravRef, mag, magRef}));
    const next = P.fromPoints(points, 'forward');
    if (transfer.model) {
      const section = window.ForwardProfileModel.build(transfer.model);
      if (section.stations.length !== points.length || section.stations.some((p, i) =>
        Math.abs(p.d - points[i].x) > 1e-6 || Math.abs(p.z - points[i].z) > 1e-6)) {
        throw Error('地下模型的测线与传入剖面不一致。');
      }
      if(section.stations.some((p,i)=>Math.abs(Math.hypot(p.x-section.stations[0].x,p.y-section.stations[0].y)-points[i].x)>1e-5))
        throw Error('测线折返，累计距离不能作为二维水平坐标。请先选取单向剖面。');
      next.reference = describeReference(section, points);
      attachSurface(next,transfer.model,section);
      next.note=transfer.model.dimension===3?'三维切片仅作二维等效解释，完整测网请用三维反演。':
        transfer.model.method==='legacy'?'兼容点核与二维无限走向核不同，仅作等效解释。':'含所设噪声，真值仅作对照。';
      if (next.channels.includes('mag')) {
        const physics = window.ForwardPhysics, field = transfer.model.field || physics.defaultField;
        // Project both the inducing and observing directions into the profile.
        // Reversing both directions leaves the anomaly unchanged.
        // Keep the projection magnitude for conversion to A/m.
        const first = section.stations[0], last = section.stations.at(-1);
        const dx = last.x - first.x, dy = last.y - first.y;
        P.projectField(next,field,dx,dy);
        const magnetic = window.ForwardProfileModel.build(transfer.model,
          body => physics.susceptibility(body) * field.strength / (400 * Math.PI));
        next.magReference = describeReference(magnetic, points);
      }
      next.reliefRemoved = transfer.model.reliefDatum !== undefined;
    }
    return next;
  }

  function mode(volume,transfer){
    $('line').hidden=$('lineActions').hidden=volume;
    $('volume').hidden=!volume;
    $('mapMode').setAttribute('aria-pressed',volume);
    $('lineMode').setAttribute('aria-pressed',!volume);
    if(volume)window.InversionMaps.open(transfer);
    else if(!data&&!transfer)sourceChanged();
    else if(data)render();
  }
  $('lineMode').onclick=()=>mode(false);
  $('mapMode').onclick=()=>mode(true);

  function processed(t){
    if(!['g','dt','rtp'].includes(t.key))throw Error('不支持该异常通道。');
    const pole=t.key==='rtp',key=t.key==='g'?'grav':'mag';
    const x0=t.points[0].x, along=t.model?t.points.at(-1).x-x0:1;
    const points=t.points.map(p=>({x:t.model?Math.abs(p.x-x0):p.x,z:p.z,
      ...(t.joint?{grav:p.g,mag:p.dt}:{[key]:p[t.key]})}));
    const next=P.fromPoints(points,'processed');
    if(t.joint&&key==='grav')next.channels.reverse();
    if(t.model){
      const F=window.ForwardPhysics, section=window.ForwardProfileModel.build(t.model);
      if(section.dimension!==2||Math.abs(section.stations[0].x-x0)>1e-6||Math.abs(section.stations.at(-1).x-t.points.at(-1).x)>1e-6)
        throw Error('处理后的测线与正演范围不匹配。');
      next.reference=describeReference(section,points);
      attachSurface(next,t.model,section);
      if(next.channels.includes('mag')){
        const magnetic=window.ForwardProfileModel.build(t.model,
          b=>F.susceptibility(b)*(t.model.field||F.defaultField).strength/(400*Math.PI));
        next.magReference=describeReference(magnetic,points);
      }
    }
    if(t.surface)next.surface=t.surface;
    next.trace=t.source;
    next.disableFaultFit=t.canFitFaults!==true;
    next.pole=pole;
    next.reliefRemoved=t.reliefRemoved;
    next.note=(t.approximate?'处理后为等效解释。':'')+(key==='mag'&&!pole&&!t.field?'未附方向，请核对剖面内倾角。':'');
    P.projectField(next,pole?{inclination:90,declination:0}:t.field,along,0);
    installImport(next,'已处理 · '+t.source);
  }

  function activate() {
    $('transferError').hidden=true;
    const current=window.ForwardLab?.getResult();
    const target=document.getElementById(current?.map?.length?'fwInvertMap':'fwInvertProfile');
    $('current').hidden=!current||!target||target.disabled;
    $('current').textContent=current?.map?.length?'载入当前正演测网':'载入当前正演剖面';
    $('current').onclick=()=>target.click();
    const prefix = '#inversion=';
    if (location.hash.startsWith(prefix)) {
      try {
        const key = location.hash.slice(prefix.length);
        const transfer = key === 'forward' ? history.state?.forwardProfile : JSON.parse(decodeURIComponent(key));
        if (!transfer) throw Error('当前链接的正演数据须从正演页重新带入。');
        mode(!!transfer.volume,transfer);
        if(!transfer.volume){
          if(transfer.processed)processed(transfer);
          else installImport(importForward(transfer),'当前正演剖面');
        }
      } catch (error) {
        $('transferError').hidden=false;
        $('transferError').textContent='本次输入未参与计算。'+error.message+' 下方保留原数据或示例。';
        mode(false);
      }
    } else if (!data && $('volume').hidden) {
      mode(false);
    }
  }
  window.InversionLab = {activate};
  LabShell.bind('inversion',{enter:activate});
})();
