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
  let modelView, modelProbe;

  function range(zoom = false) {
    const min = data.points[0].x, max = data.points.at(-1).x;
    if (!zoom || !picks?.every(Number.isFinite)) return [min, max];
    const pad = (picks[2] - picks[0]) * .48;
    return [Math.max(min, picks[0] - pad), Math.min(max, picks[2] + pad)];
  }

  function surface(canvas) {
    const {width: w, height: h} = canvas.getBoundingClientRect();
    if (!w || !h) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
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

  function referenceImages(reference, top, bottom, limit) {
    const width = reference.columns.length, height = 300;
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
    reference.columns.forEach((column, i) => {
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

  function renderModels() {
    const reference = field === 'grav' ? data.reference : data.magReference, meshes = solutions?.results[field] ?? {};
    const models = [];
    if (reference) models.push({label: reference.section.dimension === 3 ? '正演模型 · 沿测线切片' : '正演模型 · 计算剖面', reference});
    if (data.bodies.length) models.push({label: '正演模型', bodies: data.bodies});
    if (field === 'mag' && tangent) {
      const {center, width, h, mag} = tangent;
      models.push({label: '拐点法 · 无限延深板', bodies: [{left: center - width / 2, right: center + width / 2, top: h, bottom: Infinity, mag}]});
    }
    for (const [key, v] of Object.entries(meshes)) models.push({label: styles[key][0], model: v.model});
    $('modelTools').hidden = !models.length;
    $('outlineLabel').hidden = !reference;
    $('viewLimitLabel').textContent = `色标 ± / ${properties[field]}`;
    $('modelReadout').hidden = !models.length;
    $('modelNote').textContent = !models.length ? '完成计算后显示物性剖面。' : reference
      ? field === 'mag' ? '正演色标为感应磁化强度差（A/m），反演为剖面内的二维等效磁化强度。沿走向分量、有限走向和测线方向均影响两者的对应关系。'
      : `共用沿测线距离、正演 z 坐标与密度差色标（背景 ${fmt(reference.section.background, 3)} g/cm³）。虚线为地表，灰带为反演网格外。${reference.amplitude ? '' : '当前切片内无可见密度差。'}`
      : '各图共用距离、深度和物性色标。' + (data.kind === 'plate' ? '向下箭头表示板体延伸到图外。' : '');
    modelPlots = models.map(m => {
      const figure = document.createElement('figure'), title = document.createElement('figcaption'), canvas = document.createElement('canvas');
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
    const top = reference?.top ?? 0, xr = range();
    const depth = solutions?.grid.maxDepth || $('depth').valueAsNumber || (xr[1] - xr[0]) / 3;
    const meshTop = solutions?.grid.cells[0].top ?? 0;
    const groundBottom = reference?.ground.reduce((max, [, z]) => Math.max(max, z), top) ?? 0;
    const defaultBottom = Math.max(top + 1, groundBottom, reference?.bottom ?? 0, depth + offset);
    const peak = Math.max(.00001, reference?.amplitude ?? 0, ...modelPlots.flatMap(m =>
      m.model ? Array.from(m.model, Math.abs) : (m.bodies ?? []).map(b => Math.abs(b[field]))));
    const depthInput = $('viewDepth'), limitInput = $('viewLimit');
    const bottom = depthInput.valueAsNumber > top ? depthInput.valueAsNumber : defaultBottom;
    const limit = limitInput.valueAsNumber > 0 ? limitInput.valueAsNumber : peak;
    depthInput.placeholder = fmt(defaultBottom, 1);
    depthInput.setCustomValidity(depthInput.value && !(depthInput.valueAsNumber > top) ? `底界须大于 ${fmt(top)} m。` : '');
    limitInput.placeholder = fmt(peak, 3);
    limitInput.setCustomValidity(limitInput.value && !(limitInput.valueAsNumber > 0) ? '色标上限须大于零。' : '');
    const images = reference && (modelView?.reference === reference && modelView.bottom === bottom && modelView.limit === limit
      ? modelView.images : referenceImages(reference, top, bottom, limit));
    modelView = {reference, images, top, bottom, limit, offset, meshTop: meshTop + offset, meshBottom: depth + offset, xr};
    $('colorScale').innerHTML = `<i></i>−${fmt(limit, 3)}　0　+${fmt(limit, 3)} ${properties[field]}`;
    drawModels();
  }

  function drawModels() {
    if (!modelView) return;
    const {reference, images, top, bottom, limit, offset, meshTop, meshBottom, xr} = modelView;
    const probe = modelProbe && modelProbe.x >= xr[0] && modelProbe.x <= xr[1] && modelProbe.z >= top && modelProbe.z <= bottom
      ? modelProbe : null;
    for (const m of modelPlots) {
      const view = surface(m.canvas);
      if (!view) continue;
      const a = axes(view, xr, [bottom, top], '沿测线距离 / m', reference ? '正演 z / m · 向下为正' : '深度 / m', {left: 47, right: 23, top: 23, xTicks: 4});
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
      const raster = (source) => c.drawImage(source, a.left, a.top, a.right - a.left, a.bottom - a.top);
      if (m.reference) {
        raster(images.image);
        raster(images.edge);
      } else if (m.bodies) {
        m.bodies.forEach(b => paint(b, b[field], true));
      } else {
        if (reference) {
          c.fillStyle = '#e2e8eb';
          c.fillRect(a.left, a.top, a.right - a.left, Math.max(0, Y(meshTop) - a.top));
          c.fillRect(a.left, Y(meshBottom), a.right - a.left, Math.max(0, a.bottom - Y(meshBottom)));
        }
        solutions.grid.cells.forEach((cell, i) => paint({...cell, top: cell.top + offset, bottom: cell.bottom + offset}, m.model[i], false));
        if (images && $('showOutline').checked) raster(images.edge);
      }
      for (const x of ticks(...xr, 4)) seriesPath(c, [[x, top], [x, bottom]], X, Y, '#536d7629', [], .8);
      for (const z of ticks(top, bottom, 4)) seriesPath(c, [[xr[0], z], [xr[1], z]], X, Y, '#536d7629', [], .8);
      if (reference) seriesPath(c, reference.ground, X, Y, '#627984', [4, 3], 1.15);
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
    if (z < meshTop || z > meshBottom) return null;
    const i = solutions.grid.cells.findIndex(b => x >= b.left && x <= b.right && z - offset >= b.top && z - offset <= b.bottom);
    return i < 0 ? null : plot.model[i];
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
    $('metrics').innerHTML = Object.entries(curves).filter(([k]) => k !== 'obs').map(([k, v]) => {
      const diff = v.map((x, i) => x - obs[i]), rms = P.rms(diff);
      const bias = diff.reduce((a, b) => a + b, 0) / diff.length;
      return `<tr><th scope="row">${styles[k][0]}</th><td>${fmt(rms, 4)} ${units[field]}</td><td>${peakToPeak > 0 ? fmt(100 * rms / peakToPeak, 2) + '%' : '—'}</td><td>${fmt(Math.abs(bias) < 1e-10 ? 0 : bias, 4)} ${units[field]}</td></tr>`;
    }).join('') || '<tr><td colspan="4">等待反演结果</td></tr>';
  }

  function render() {
    const source = {plate: '板体合成观测', bodies: '双体合成观测', csv: '导入观测', forward: '来自正演工作区的剖面'};
    const mode = data.kind === 'forward' ? (data.reference ? ' · 已带入地下模型 · 二维等效反演' : ' · 二维等效反演') :
      field === 'mag' && !tangentAvailable() ? ' · 变高程网格反演' : '';
    $('dataSummary').textContent = `${data.points.length} 个测点 · ${source[data.kind]}${mode}${data.reliefRemoved?' · 已扣除地形引力':''}`;
    $('modelJump').hidden = !data.reference;
    $('depthLabel').textContent = data.reference ? '网格底深 / m（相对最深测点）' : '网格底深 / m';
    $('channel').querySelectorAll('button').forEach(b => {
      b.disabled = !data.channels.includes(b.dataset.channel);
      b.setAttribute('aria-pressed', String(b.dataset.channel === field));
    });
    renderTangent(); renderLegend(); metrics(); renderModels(); drawPlots();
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
    const changed = resetSource || phase !== phaseNow || !data;
    const source = $('source').value;
    const noise = $('noise').valueAsNumber;
    if (changed || (source !== 'imported' && lastNoise !== noise)) {
      data = source === 'imported' ? imported : P.example(source, phaseNow, noise);
      lastNoise = noise;
      if (phase !== phaseNow || !table) table = P.calibration(phaseNow);
      phase = phaseNow;
      resetPicks();
    }
    if (changed) {
      focus = false; cursor = undefined;
      if (!data.channels.includes(field) || resetSource) field = data.channels[0];
    }
    solutions = null;
    render();
    try {
      const result = await P.invert(data, phase, $('depth').valueAsNumber, $('strength').valueAsNumber,
        message => {if (rev === revision) $('status').textContent = message;}, () => rev !== revision);
      if (rev !== revision) return;
      solutions = result;
      $('status').textContent = `已完成 · ${result.grid.nx} × ${result.grid.nz} 二维网格 · ${result.stationCount} 站参与求解 · 全部测点用于误差比较`;
      render();
    } catch (error) {
      if (rev !== revision) return;
      $('status').textContent = '';
      setError(error.message);
    }
  }

  function sourceChanged() {
    const isImport = $('source').value === 'imported', haveMag = !isImport || imported.channels.includes('mag');
    $('noise').disabled = isImport;
    $('directions').disabled = !haveMag;
    if (isImport) $('depth').value = Math.max(1, Math.round((imported.points.at(-1).x - imported.points[0].x) * .32));
    else $('depth').value = 500;
    $('viewDepth').value = $('viewLimit').value = '';
    modelProbe = null;
    run(true);
  }

  function installImport(next) {
    imported = next;
    $('source').querySelector('[value="imported"]').hidden = false;
    $('source').value = 'imported';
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
    field = b.dataset.channel; focus = false; activePick = -1; render();
  };
  $('source').onchange = sourceChanged;
  $('run').onclick = () => run();
  $('upload').onchange = async () => {
    const file = $('upload').files[0];
    if (!file) return;
    const rev = ++revision;
    $('status').textContent = '正在读取剖面 CSV…';
    setError('');
    $('upload').value = '';
    try {
      const next = P.parseCSV(await file.text());
      if (rev === revision) installImport(next);
    } catch (error) {
      if (rev !== revision) return;
      $('status').textContent = '保留当前剖面。';
      setError(error.message);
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
      const base = f === 'mag' ? 'dt' : 'gz';
      if (k === 'obs') return `${base}_${units[f]}`;
      if (k === 'ref' && !residual) return `clean_${base}_${units[f]}`;
      return `${base}_${k}${residual ? '_residual' : ''}_${units[f]}`;
    });
    const datum = data.datum ?? 0;
    const rows = data.points.map((p, i) => [p.x, p.z + datum, ...columns.map(([f, k, residual]) =>
      fields[f][k][i] - (residual ? p[f] : 0))].join(','));
    download(new Blob(['\uFEFF', ['distance_m,z_m,' + headers.join(','), ...rows].join('\n')], {type: 'text/csv;charset=utf-8'}), '重磁反演剖面对照.csv');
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
    $('viewDepth').value = $('viewLimit').value = '';
    updateModelView();
  };

  function importForward(transfer) {
    const rows = Array.isArray(transfer) ? transfer : transfer?.rows;
    if (!Array.isArray(rows) || rows.length < 9 || rows.length > 2001 ||
      rows.some(row => !Array.isArray(row) || ![4, 6].includes(row.length) || row.length !== rows[0].length || !row.every(Number.isFinite))) {
      throw Error('剖面测点数据无效。');
    }
    const points = rows.map(([x, z, grav, gravRef, mag, magRef]) => ({x, z, grav, gravRef, mag, magRef}));
    const next = P.fromPoints(points, 'forward', true);
    if (transfer.model) {
      const section = window.ForwardProfileModel.build(transfer.model);
      if (section.stations.length !== points.length || section.stations.some((p, i) =>
        Math.abs(p.d - points[i].x) > 1e-6 || Math.abs(p.z - points[i].z) > 1e-6)) {
        throw Error('地下模型的测线与传入剖面不一致。');
      }
      next.reference = describeReference(section, points);
      if (next.channels.includes('mag')) {
        const physics = window.ForwardPhysics, field = transfer.model.field || physics.defaultField;
        // Project both the inducing and observing directions into the profile.
        // Reversing both directions leaves the anomaly unchanged.
        const [east, north, down] = physics.fieldDirection(field);
        const first = section.stations[0], last = section.stations.at(-1);
        const dx = last.x - first.x, dy = last.y - first.y;
        const along = (east * dx + north * dy) / (Math.hypot(dx, dy) || 1);
        let angle = Math.atan2(down, along) * 180 / Math.PI;
        if (angle > 90) angle -= 180;
        if (angle < -90) angle += 180;
        $('fieldAngle').value = $('magAngle').value = angle.toFixed(5);
        const magnetic = window.ForwardProfileModel.build(transfer.model,
          body => physics.susceptibility(body) * field.strength / (400 * Math.PI));
        next.magReference = describeReference(magnetic, points);
      }
      next.reliefRemoved = transfer.model.reliefDatum !== undefined;
    }
    installImport(next);
  }

  function activate() {
    const prefix = '#inversion=';
    if (location.hash.startsWith(prefix)) {
      try {
        const key = location.hash.slice(prefix.length);
        const transfer = key === 'forward' ? history.state?.forwardProfile : JSON.parse(decodeURIComponent(key));
        if (!transfer) throw Error('当前链接的正演数据须从正演页重新带入。');
        importForward(transfer);
      } catch (error) {
        if (!data) run();
        setError('无法读取正演剖面。' + error.message);
      }
    } else if (!data) {
      run();
    }
  }
  window.InversionLab = {activate};
  if (document.body.dataset.atlas === 'inversion') activate();
})();
