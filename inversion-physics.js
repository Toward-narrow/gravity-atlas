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

  function fromPoints(input, kind = 'csv', allowRepeatedDistance = false) {
    if (!Array.isArray(input) || input.length < 9 || input.length > 2001) throw Error('需要 9～2001 个测点。');
    const points = input.slice().sort((a, b) => a.x - b.x).map(p => ({...p, z: p.z ?? 0}));
    if (points.some((p, i) => !Number.isFinite(p.x) || !Number.isFinite(p.z) ||
      (!allowRepeatedDistance && i && p.x === points[i - 1].x))) {
      throw Error('距离必须为有限、互不重复的数值，深度必须为有限数值。');
    }
    const span = points.at(-1).x - points[0].x;
    if (!Number.isFinite(span) || span <= 0) throw Error('测线长度须为有限正值。');
    const channels = fields.filter(f => points.every(p => Number.isFinite(p[f])));
    if (!channels.length) throw Error('请提供至少一列完整的 ΔT 或 g_z 数据。');
    const datum = Math.max(...points.map(p => p.z));
    points.forEach(p => {p.z -= datum;});
    return {points, channels, bodies: [], kind, datum};
  }

  function parseCSV(text) {
    const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(s => s.trim() && !s.trimStart().startsWith('#'));
    const split = line => line.split(/[,\t;]/).map(v => v.trim().replace(/^"|"$/g, ''));
    const headers = split(lines.shift() || '').map(s => s.toLowerCase());
    const col = (...names) => names.map(s => headers.indexOf(s)).find(i => i >= 0) ?? -1;
    const columns = {
      x: col('distance_m', 'x_m', 'x'), z: col('z_m'), mag: col('dt_nt', 'delta_t_nt'),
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
    return fromPoints(points, columns.gravRef >= 0 ? 'forward' : 'csv');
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

  function gridFor(data, maxDepth) {
    const min = data.points[0].x, span = data.points.at(-1).x - min;
    const nx = 30, nz = 14, dx = span / nx, dz = maxDepth / (nz + .2);
    const cells = Array.from({length: nx * nz}, (_, i) => {
      const left = min + (i % nx) * dx, top = (Math.floor(i / nx) + .2) * dz;
      return {left, right: left + dx, top, bottom: top + dz};
    });
    return {cells, nx, nz, maxDepth};
  }

  function operator(points, grid, field, phase) {
    // Remove the unknown constant datum from both data and sensitivity columns.
    const n = points.length, cols = grid.cells.map(b => Float64Array.from(points, p => response(p, b, field, phase)));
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
    for (let j = 0; j < n; j++) {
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
  function solve(ops, grid, {start, weight, smooth, ridge, group = 0, iterations}) {
    const n = grid.cells.length;
    const model = ops.map((_, j) => new Float64Array(start?.[j] ?? n));
    const y = model.map(m => m.slice()), g = model.map(m => new Float64Array(n));
    const maxWeight = weight ? Math.max(...weight) : 1;
    const lipschitz = 1 + 8 * smooth + ridge * maxWeight;
    const step = 1 / lipschitz, shrink = step * group;
    for (let t = 0; t < iterations; t++) {
      ops.forEach((op, j) => {
        const m = y[j], d = g[j];
        op.gradient(m, d);
        for (let k = 0; k < n; k++) {
          let laplacian = 0;
          if (k % grid.nx) laplacian += m[k] - m[k - 1];
          if (k % grid.nx < grid.nx - 1) laplacian += m[k] - m[k + 1];
          if (k >= grid.nx) laplacian += m[k] - m[k - grid.nx];
          if (k + grid.nx < n) laplacian += m[k] - m[k + grid.nx];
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
    }
    return model;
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
    return {grid, results, stationCount: sample.length};
  }

  return {rms, clamp, example, fromPoints, parseCSV, calibration, lookup, quadraticProfile, autoPick,
    sampleAt, tangentResult, invert};
})();
