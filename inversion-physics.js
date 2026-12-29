/* X is cross-strike, Z is depth positive down, magnetic inclinations are in the X–Z plane. */
'use strict';
window.InversionPhysics = (() => {
  const P = window.ForwardPhysics;
  const fields = ['mag', 'grav'];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
  const rms = values => Math.sqrt(mean(values.map(v => v * v)));
  const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);

  // Integrate the 2-D dipole tensor over a uniform strip from its top to infinity.
  // A finite rectangle is the difference of two such strips. µ0 / (2π) = 200 nT/(A/m).
  function magneticStrip(x, z, center, width, top, phase) {
    const h = top - z, a = x - center + width / 2, b = a - width;
    return -200 * (Math.cos(phase) * (Math.atan(a / h) - Math.atan(b / h)) +
      Math.sin(phase) * Math.log(Math.hypot(a, h) / Math.hypot(b, h)));
  }

  function response(point, body, field, phase) {
    const {x, z} = point, {left, right, top, bottom} = body;
    if (field === 'grav') {
      return P.polygonGz([[left, top], [right, top], [right, bottom], [left, bottom]], 1000, x, z);
    }
    const center = (left + right) / 2, width = right - left;
    const upper = magneticStrip(x, z, center, width, top, phase);
    return Number.isFinite(bottom) ? upper - magneticStrip(x, z, center, width, bottom, phase) : upper;
  }

  function example(kind, phase, noise) {
    const bodies = kind === 'plate'
      ? [{left: -175, right: 175, top: 100, bottom: Infinity, mag: 4, grav: 0}]
      : [{left: -325, right: -85, top: 85, bottom: 230, mag: 4, grav: .55},
        {left: 90, right: 350, top: 155, bottom: 370, mag: 1.5, grav: -.32}];
    const channels = kind === 'plate' ? ['mag'] : fields;
    const points = Array.from({length: 181}, (_, i) => ({x: -900 + i * 10, z: 0}));
    for (const field of channels) {
      const clean = points.map(p => bodies.reduce((sum, b) => sum + b[field] * response(p, b, field, phase), 0));
      const amplitude = Math.max(...clean) - Math.min(...clean);
      points.forEach((p, i) => {
        const seed = Math.sin((i + 1) * (field === 'mag' ? 77.83 : 32.57)) * 43758.5453;
        p[field + 'Ref'] = clean[i];
        p[field] = clean[i] + (2 * (seed - Math.floor(seed)) - 1) * amplitude * noise / 100;
      });
    }
    return {points, channels, bodies, kind};
  }

  function fromPoints(input, kind = 'csv') {
    if (!Array.isArray(input) || input.length < 9 || input.length > 2001) throw Error('需要 9～2001 个测点。');
    const points = input.slice().sort((a, b) => a.x - b.x).map(p => ({...p, z: p.z ?? 0}));
    if (points.some((p, i) => !Number.isFinite(p.x) || !Number.isFinite(p.z) ||
      (i && p.x === points[i - 1].x))) {
      throw Error('距离必须为有限、互不重复的数值，深度必须为有限数值。');
    }
    const span = points.at(-1).x - points[0].x;
    if (!Number.isFinite(span) || span <= 0) throw Error('测线长度须为有限正值。');
    const channels = fields.filter(f => points.every(p => Number.isFinite(p[f])) && points.some(p=>p[f]!==points[0][f]));
    if (!channels.length) throw Error('需要至少一列完整且有空间变化的 ΔT 或 g_z 数据。');
    const datum = Math.max(...points.map(p => p.z));
    points.forEach(p => {p.z -= datum;});
    return {points, channels, bodies: [], kind, datum};
  }

  function projectField(data, field, dx=1, dy=0) {
    if (!data.channels.includes('mag') || !field) return data;
    const [east,north,down]=P.fieldDirection(field);
    const along=(east*dx+north*dy)/Math.hypot(dx,dy);
    const factor=along**2+down**2;
    if (!(factor>1e-8)) throw Error('地磁场几乎平行走向，二维磁法灵敏度不足。请调整方向或单独反演重力。');
    let angle=Math.atan2(down,along)*180/Math.PI;
    if(angle>90)angle-=180;
    if(angle< -90)angle+=180;
    return Object.assign(data,{angle, factor});
  }

  function parseCSV(text) {
    const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(s => s.trim() && !s.trimStart().startsWith('#'));
    const split = line => line.split(/[,\t;]/).map(v => v.trim().replace(/^"|"$/g, ''));
    const headers = split(lines.shift() || '').map(s => s.toLowerCase());
    const col = (...names) => names.map(s => headers.indexOf(s)).find(i => i >= 0) ?? -1;
    const columns = {
      x: col('distance_m', 'x_m', 'x'), z: col('z_m'), mag: col('dt_nt', 'delta_t_nt'),
      surface: col('surface_z_m'), terrain: col('terrain_mgal'), east: col('x_m'), north: col('y_m'),
      grav: col('gz_mgal'), gravRef: col('clean_gz_mgal'), magRef: col('clean_dt_nt')
    };
    if (columns.x < 0 || (columns.mag < 0 && columns.grav < 0)) throw Error('表头需要 x_m（或 distance_m），并至少包含 dt_nT 或 gz_mGal。');
    const points = lines.map((line, i) => {
      const row = split(line);
      return Object.fromEntries(Object.entries(columns).filter(([, j]) => j >= 0).map(([field, j]) => {
        if (!row[j] || !Number.isFinite(Number(row[j]))) throw Error(`数据第 ${i + 1} 行的 ${headers[j]} 缺失或无效。`);
        return [field, Number(row[j])];
      }));
    });
    const reliefRemoved=columns.terrain>=0 && columns.grav>=0;
    if(reliefRemoved)for(const p of points){
      p.grav-=p.terrain;
      if(columns.gravRef>=0)p.gravRef-=p.terrain;
    }
    const next=fromPoints(points, columns.gravRef >= 0 ? 'forward' : 'csv');
    next.reliefRemoved=reliefRemoved;
    if(columns.surface>=0 && (reliefRemoved||next.points.some(p=>p.surface!==0)))
      next.surface=next.points.map(p=>[p.x,p.surface]);
    if(next.channels.includes('mag')&&!text.includes(' nT, I='))next.note='未附地磁方向，请核对剖面内倾角。';
    const first=next.points[0], last=next.points.at(-1);
    const dx=columns.east>=0?last.east-first.east:last.x-first.x, dy=columns.north>=0?last.north-first.north:0;
    if(columns.east>=0 && next.points.some(p=>Math.abs(Math.hypot(p.east-first.east,(p.north??0)-(first.north??0))-(p.x-first.x))>1e-5))
      throw Error('测线必须为直线且水平距离与坐标一致，场图请在数据处理中导入网格。');
    const meta=text.match(/F=([-+.\deE]+) nT, I=([-+.\deE]+)°, D=([-+.\deE]+)°/);
    if(columns.east>=0 && columns.north>=0 && next.points.some(p=>Math.abs((p.east-first.east)*dy-(p.north-first.north)*dx)>1e-5*Math.hypot(dx,dy)))
      throw Error('斜测线须为直线，不能弯折。');
    return projectField(next,meta&&{inclination:+meta[2],declination:+meta[3]},dx,dy);
  }

  function quadraticProfile(points, halfWindow) {
    return points.map((p, i) => {
      const start = Math.min(points.length - 2 * halfWindow - 1, Math.max(0, i - halfWindow));
      const end = start + 2 * halfWindow;
      const scale = Math.max(p.x - points[start].x, points[end].x - p.x);
      const a = Array.from({length: 3}, () => [0, 0, 0, 0]);
      for (let j = start; j <= end; j++) {
        const u = (points[j].x - p.x) / scale, powers = [1, u, u * u, u ** 3, u ** 4];
        for (let k = 0; k < 3; k++) {
          for (let l = 0; l < 3; l++) a[k][l] += powers[k + l];
          a[k][3] += powers[k] * points[j].mag;
        }
      }
      for (let k = 0; k < 3; k++) {
        const pivot = a[k][k];
        for (let l = k; l <= 3; l++) a[k][l] /= pivot;
        for (let row = 0; row < 3; row++) {
          if (row === k) continue;
          const factor = a[row][k];
          for (let l = k; l <= 3; l++) a[row][l] -= factor * a[k][l];
        }
      }
      return {x: p.x, y: a[0][3], d1: a[1][3] / scale, d2: 2 * a[2][3] / scale ** 2};
    });
  }

  function sampleAt(points, x) {
    let l = 0, r = points.length - 1;
    while (r - l > 1) {
      const m = (r + l) >> 1;
      if (points[m].x < x) l = m; else r = m;
    }
    const a = points[l], b = points[r], t = clamp((x - a.x) / (b.x - a.x), 0, 1);
    return {x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), d1: a.d1 + t * (b.d1 - a.d1)};
  }

  function crossing(a, b, key) {
    return a.x + (b.x - a.x) * a[key] / (a[key] - b[key]);
  }

  function autoPick(values) {
    const i = values.reduce((best, p, k) => p.y > values[best].y ? k : best, 0);
    if (i < 2 || i > values.length - 3) return null;
    let l = i, r = i;
    while (l > 0 && values[l].d2 < 0) l--;
    while (r < values.length - 1 && values[r].d2 < 0) r++;
    if (!l || r === values.length - 1 || l === i || r === i) return null;
    const j = values[i].d1 > 0 ? i : i - 1;
    const max = values[j].d1 * values[j + 1].d1 <= 0 && values[j].d1 !== values[j + 1].d1
      ? crossing(values[j], values[j + 1], 'd1') : values[i].x;
    return [crossing(values[l], values[l + 1], 'd2'), max, crossing(values[r - 1], values[r], 'd2')];
  }

  function theoryFeatures(q, phase) {
    const c = -200 * Math.cos(phase), s = -200 * Math.sin(phase);
    const diff = (x, term) => term(x + q / 2) - term(x - q / 2);
    const d1 = x => diff(x, u => (c + s * u) / (1 + u * u));
    const d2 = x => diff(x, u => (-2 * c * u + s * (1 - u * u)) / (1 + u * u) ** 2);
    const root = (fn, a, b) => {
      for (let i = 0; i < 32; i++) {
        const m = (a + b) / 2;
        if (fn(a) * fn(m) <= 0) b = m; else a = m;
      }
      return (a + b) / 2;
    };
    let peak = null, value = 0;
    for (let x = -q / 2 - 20; x < q / 2 + 20; x += .04) {
      if (d1(x) < 0 || d1(x + .04) > 0) continue;
      const p = root(d1, x, x + .04), y = magneticStrip(p, 0, 0, q, 1, phase);
      if (y > value) {peak = p; value = y;}
    }
    if (peak === null) return null;
    const flank = sign => {
      for (let d = .04; d < q + 20; d += .04) {
        const end = peak + sign * d;
        if (d2(end) >= 0) return root(d2, peak + sign * (d - .04), end);
      }
      return null;
    };
    const l = flank(-1), r = flank(1);
    if (l === null || r === null) return null;
    const kh = r - l;
    return {q, ratio: (r - peak) / (peak - l), kh, kb: kh / q,
      km: value - magneticStrip(r, 0, 0, q, 1, phase), peak};
  }

  function calibration(phase) {
    return Array.from({length: 145}, (_, i) => theoryFeatures(.15 * (8 / .15) ** (i / 144), phase)).filter(Boolean);
  }

  function lookup(table, ratio, phase) {
    if (ratio === 1 && table.every(v => Math.abs(v.ratio - 1) < 1e-6)) return [];
    const matches = [];
    for (let i = 1; i < table.length; i++) {
      const a = table[i - 1], b = table[i];
      if ((ratio - a.ratio) * (ratio - b.ratio) > 0 || Math.abs(b.ratio - a.ratio) > .5 ||
          Math.abs(a.ratio - b.ratio) < 1e-8) continue;
      let l = a.q, r = b.q;
      for (let k = 0; k < 22; k++) {
        const q = (l + r) / 2, m = theoryFeatures(q, phase);
        if ((a.ratio - ratio) * (m.ratio - ratio) <= 0) r = q; else l = q;
      }
      const point = theoryFeatures((l + r) / 2, phase);
      if (Math.abs(point.ratio - ratio) < 1e-5 && matches.every(p => Math.abs(p.q - point.q) > 1e-4)) matches.push(point);
    }
    return matches;
  }

  function tangentResult(points, picked, coeff, phase) {
    const [left, peak, right] = picked;
    const h = (right.x - left.x) / coeff.kh, width = (right.x - left.x) / coeff.kb;
    const mag = (peak.y - right.y) / coeff.km;
    const shape = theoryFeatures(width / h, phase);
    if (!shape || !(mag > 0) || !(left.x < peak.x && peak.x < right.x)) return null;
    const center = peak.x - h * shape.peak;
    const anomaly = p => mag * magneticStrip(p.x, 0, center, width, h, phase);
    const offset = peak.y - anomaly(peak);
    const predicted = points.map(p => anomaly(p) + offset);
    return {h, width, mag, center, predicted, offset};
  }

  function gridFor(data, maxDepth, nx=30, nz=14) {
    const min = data.points[0].x, span = data.points.at(-1).x - min;
    const dx = span / nx;
    // A single horizontal roof at the lowest station excludes shallow hillside
    // targets. Keep each column below the entire piecewise-linear survey segment.
    const receivers = data.points.map(p=>[p.x,p.z]);
    const curves = [receivers];
    if(data.surface)curves.push(data.surface.map(([x,z])=>[x,z-data.datum]));
    const roofs = Array.from({length:nx},(_,i)=>{
      const a=min+i*dx, b=a+dx;
      return Math.max(...curves.map(curve=>{
        let lower=Math.max(P.groundAt(curve,a),P.groundAt(curve,b));
        for(const [x,z] of curve)if(x>=a&&x<=b)lower=Math.max(lower,z);
        return lower;
      }));
    });
    if(Math.max(...roofs)>=maxDepth)throw Error('网格底界高于部分地表，请增加相对最深测点的网格底深。');
    const cells = Array.from({length: nx * nz}, (_, i) => {
      const left = min + (i % nx) * dx, roof=roofs[i%nx];
      const dz=(maxDepth-roof)/(nz+.2), top=roof+(Math.floor(i/nx)+.2)*dz;
      return {left, right: left + dx, top, bottom: top + dz};
    });
    return {cells, nx, nz, maxDepth};
  }

  function operator(points, grid, field, phase, columns) {
    // Remove the unknown constant datum from both data and sensitivity columns.
    const n = points.length, cols = columns || grid.cells.map(b => Float64Array.from(points, p => response(p, b, field, phase)));
    const norms = cols.map(col => {
      const average = mean(col);
      for (let j = 0; j < n; j++) col[j] -= average;
      return Math.sqrt(dot(col, col));
    });
    const typical = Math.max(...norms) || 1;
    const unit = norms.map(v => Math.sqrt(typical / Math.max(v, typical * .02)));
    for (let k = 0; k < cols.length; k++) {
      for (let j = 0; j < n; j++) cols[k][j] *= unit[k];
    }
    const predict = (model, out) => {
      out.fill(0);
      for (let k = 0; k < cols.length; k++) {
        const col = cols[k], m = model[k];
        for (let j = 0; j < n; j++) out[j] += col[j] * m;
      }
    };
    const transpose = (inData, out) => {
      for (let k = 0; k < cols.length; k++) {
        const col = cols[k];
        let sum = 0;
        for (let j = 0; j < n; j++) sum += col[j] * inData[j];
        out[k] = sum;
      }
    };
    // The maximum absolute row sum of A Aᵀ bounds the squared spectral norm,
    // including symmetric modes that can be missed by an initial power iterate.
    const rowSums = new Float64Array(n);
    if (columns) {
      // |A Aᵀ| <= |A| |A|ᵀ avoids constructing a dense data covariance for maps.
      for (const col of cols) {
        let sum = 0;
        for (let j = 0; j < n; j++) sum += Math.abs(col[j]);
        for (let j = 0; j < n; j++) rowSums[j] += Math.abs(col[j]) * sum;
      }
    } else for (let j = 0; j < n; j++) {
      for (let i = 0; i <= j; i++) {
        let value = 0;
        for (const col of cols) value += col[i] * col[j];
        rowSums[i] += Math.abs(value);
        if (j !== i) rowSums[j] += Math.abs(value);
      }
    }
    const norm = Math.sqrt(Math.max(...rowSums)) || 1;
    for (const col of cols) {
      for (let j = 0; j < n; j++) col[j] /= norm;
    }
    const raw = points.map(p => p[field]), datum = mean(raw), centered = raw.map(v => v - datum);
    const amplitude = rms(centered) || 1;
    const target = Float64Array.from(centered, v => v / amplitude);
    const temp = new Float64Array(n);
    const gradient = (m, out) => {
      predict(m, temp);
      for (let j = 0; j < n; j++) temp[j] -= target[j];
      transpose(temp, out);
    };
    const modelScale = amplitude / norm;
    return {gradient, physical: m => Float64Array.from(m, (v, i) => v * unit[i] * modelScale)};
  }

  // Accelerated proximal gradient solves smooth L2, IRLS subproblems and group Lasso.
  function* steps(ops, grid, {start, weight, smooth, ridge, group = 0, iterations}) {
    const n = grid.cells.length;
    const model = ops.map((_, j) => new Float64Array(start?.[j] ?? n));
    const y = model.map(m => m.slice()), g = model.map(m => new Float64Array(n));
    const maxWeight = weight ? Math.max(...weight) : 1;
    const plane = grid.ny && grid.nx * grid.ny;
    const lipschitz = 1 + (plane ? 12 : 8) * smooth + ridge * maxWeight;
    const step = 1 / lipschitz, shrink = step * group;
    for (let t = 0; t < iterations; t++) {
      ops.forEach((op, j) => {
        const m = y[j], d = g[j];
        op.gradient(m, d);
        for (let k = 0; k < n; k++) {
          let laplacian = 0;
          if (k % grid.nx) laplacian += m[k] - m[k - 1];
          if (k % grid.nx < grid.nx - 1) laplacian += m[k] - m[k + 1];
          const inLayer = plane ? k % plane : k;
          if (inLayer >= grid.nx) laplacian += m[k] - m[k - grid.nx];
          if (inLayer + grid.nx < (plane || n)) laplacian += m[k] - m[k + grid.nx];
          if (plane && k >= plane) laplacian += m[k] - m[k - plane];
          if (plane && k + plane < n) laplacian += m[k] - m[k + plane];
          d[k] = m[k] - step * (d[k] + smooth * laplacian + ridge * (weight?.[k] ?? 1) * m[k]);
        }
      });
      for (let k = 0; k < n; k++) {
        const scale = group ? Math.max(0, 1 - shrink / (Math.hypot(g[0][k], g[1][k]) || 1)) : 1;
        for (let j = 0; j < model.length; j++) {
          const next = g[j][k] * scale;
          y[j][k] = next + t / (t + 3) * (next - model[j][k]);
          model[j][k] = next;
        }
      }
      if (t % 12 === 11) yield t + 1;
    }
    return model;
  }

  function solve(...args) {
    const iterator = steps(...args);
    let result;
    do { result = iterator.next(); } while (!result.done);
    return result.value;
  }

  function extract(model, grid, points, field, phase) {
    const fit = points.map(p => dot(model, grid.cells.map(b => response(p, b, field, phase))));
    const offset = mean(points.map((p, i) => p[field] - fit[i]));
    return {model, predicted: fit.map(v => v + offset), offset};
  }

  async function invert(data, phase, depth, strength, progress, cancelled = () => false) {
    const grid = gridFor(data, depth), {points, channels} = data;
    // Select actual stations uniformly by index for solving very long profiles.
    // Evaluate the final predictions and residuals at every original station.
    const sample = points.length <= 221 ? points : Array.from({length: 221}, (_, i) => points[Math.round(i * (points.length - 1) / 220)]);
    const results = {};
    const pause = async msg => {
      progress(msg);
      await new Promise(resolve => setTimeout(resolve, 0));
      if (cancelled()) throw Error('计算已取消。');
    };
    await pause('构建二维网格与重磁灵敏度…');
    const ops = channels.map(f => operator(sample, grid, f, phase));
    for (const [j, field] of channels.entries()) {
      const op = ops[j];
      await pause(`正在计算 ${field === 'mag' ? '磁法' : '重力'} L2 与 IRLS…`);
      const smooth = solve([op], grid, {smooth: .8 * strength, ridge: .3 * strength, iterations: 210})[0];
      let sparse = smooth;
      const peak = Math.max(...smooth.map(Math.abs)) || 1;
      for (let i = 0; i < 6; i++) {
        const epsilon = peak * (.45 * .72 ** i + .03);
        const weight = sparse.map(v => peak / Math.hypot(v, epsilon));
        sparse = solve([op], grid, {start: [sparse], weight, smooth: .12 * strength, ridge: .18 * strength, iterations: 130})[0];
      }
      results[field] = {smooth: extract(op.physical(smooth), grid, points, field, phase),
        sparse: extract(op.physical(sparse), grid, points, field, phase)};
    }
    if (channels.length === 2) {
      await pause('正在计算重磁组 Lasso 联合反演…');
      const zeros = new Float64Array(grid.cells.length), gradient = ops.map(op => {
        const v = zeros.slice();
        op.gradient(zeros, v);
        return v;
      });
      const max = Math.max(...gradient[0].map((v, k) => Math.hypot(v, gradient[1][k])));
      const model = solve(ops, grid, {smooth: .06 * strength, ridge: .015 * strength,
        group: strength * .7 * max, iterations: 550});
      channels.forEach((f, j) => {results[f].joint = extract(ops[j].physical(model[j]), grid, points, f, phase);});
    }
    if(channels.length===2 && data.linkRatio && window.LinkedProfile){
      await pause('正在联合拟合两场的同源物性…');
      const fine=gridFor(data,depth,72,24);
      const tied=window.LinkedProfile.linked(sample,fine,phase,data.linkRatio,strength,{lambda:.25*(1+(data.syntheticNoise||0))});
      for(const f of channels){
        const solution=sample===points?tied[f]:extract(tied[f].model,fine,points,f,phase);
        results[f].linked={...solution,grid:fine};
      }
    }
    let boundary=null,boundaryIssue='';
    if(channels.length===2 && window.BoundaryProfile){
      try{
        boundary=await window.BoundaryProfile.solve(points,depth,strength,pause);
        for(const f of channels)results[f].boundary=boundary[f];
      }catch(e){
        if(cancelled())throw e;
        boundaryIssue=e.message;
      }
    }
    let focused=null;
    if(boundary&&window.FocusedProfile){
      try{
        focused=await window.FocusedProfile.solve(points,depth,strength,pause,boundary.seed);
        for(const f of channels){
          results[f].intact=focused.intact[f];
          results[f].focused=focused[f];
        }
      }catch(e){
        if(cancelled())throw e;
        boundaryIssue='聚焦解未采用 · '+e.message;
      }
    }
    return {grid,results,stationCount:sample.length,boundary,boundaryIssue,focused};
  }

  return {rms, clamp, operator, steps, gridFor, response, example, projectField, fromPoints, parseCSV, calibration, lookup, quadraticProfile, autoPick,
    sampleAt, tangentResult, invert};
})();
