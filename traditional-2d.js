/* Interactive teaching view for the existing 2-D forward model. */
'use strict';

window.mountTraditional2D = function (panel, getModel) {
  const T = window.Traditional2D;
  const P = window.ForwardPhysics;
  const degrees = radians => radians * 180 / Math.PI;
  const fixed = (value, digits = 4) => Number(Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value).toFixed(digits);
  const g = value => {
    const magnitude = Math.abs(value);
    return magnitude > 0 && magnitude < 0.0001 ? value.toExponential(2) : fixed(value);
  };
  const label = index => index < 26 ? String.fromCharCode(65 + index) : 'V' + (index + 1);
  const ink = { teal: '#82e8cf', gold: '#f6bc76', blue: '#7ba9ff', text: '#c2d2df', muted: '#8da5b6', grid: '#233849', ground: '#36556a' };

  const series = [
    { key: 'reference', color: '#c7a6ff', width: 4, dash: [] },
    { key: 'poly', color: ink.teal, width: 2, dash: [8, 5] },
    { key: 'plate', color: ink.gold, width: 2, dash: [2, 4] },
  ];
  const steps = {
    plate: ['积分核', '等值划格', '读取格数', '合成曲线'],
    polygon: ['二维积分', '射线与边', '单边解析', '截面外抵消', '逐边求和'],
  };
  panel.innerHTML = [
    '<div class="trad-head"><div><h2 id="fwTraditionalTitle">传统二维正演</h2><p>沿走向无限延伸 · 剩余密度均匀 · 垂向重力异常</p></div>',
    '<button id="tradClose" aria-label="收起传统二维正演">收起 ↑</button></div>',
    '<div class="trad-toolbar"><div class="fw-segment trad-switch" role="group" aria-label="传统正演方法">',
    '<button data-trad-method="plate">量板法</button><button data-trad-method="polygon">多边形截面法</button></div>',
    '<label>剖面异常体<select id="tradBody"></select></label>',
    '<div id="tradGridControls"><label>深度格距 Δζ<select id="tradDepth"><option value="18">18 m</option><option value="36">36 m</option><option value="72" selected>72 m</option><option value="144">144 m</option><option value="288">288 m</option></select></label>',
    '<label>射线间距 Δθ<select id="tradAngle"><option value="15">12°</option><option value="30" selected>6°</option><option value="60">3°</option><option value="120">1.5°</option></select></label>',
    '<label>边界格读数<select id="tradSamples"><option value="1">格心判定</option><option value="4" selected>4 × 4 分读</option><option value="12">12 × 12 分读</option></select></label></div></div>',
    '<p id="tradEmpty" hidden>启用或添加一个异常体，即可查看该截面的计算过程。</p>',
    '<div id="tradContent"><div class="trad-steps" role="group" aria-label="推导演示步骤"></div><label class="trad-station"><span>测点 <output id="tradStationValue"></output></span><input id="tradStation" aria-label="沿测线移动观测点" type="range" min="0" max="100"></label>',
    '<div class="trad-work"><div class="trad-figure"><div class="trad-card-title"><h3 id="tradFigureTitle"></h3><div class="trad-figure-key"><span id="tradFigureKey"></span><label><input id="tradFitSection" type="checkbox" checked>聚焦截面</label></div></div>',
    '<canvas id="tradSection" aria-label="二维截面与当前计算几何，选择格子或边"></canvas>',
    '<div class="trad-figure-controls"><label id="tradPieceLabel"><span id="tradPieceName">面元</span><select id="tradPiece"></select></label>',
    '<button id="tradPrev" aria-label="上一个计算单元">←</button><button id="tradNext" aria-label="下一个计算单元">→</button><button id="tradPlay">播放累加</button>',
    '<label id="tradRayLabel" hidden>检验射线 <output id="tradRayValue"></output><input id="tradRay" aria-label="检验射线角度" type="range" min="0.001" max="179.999" step="any" value="90"></label><button id="tradAimRay" hidden>找穿越段最多的方向</button></div>',
    '<label id="tradEdgeProbeLabel" class="trad-probe" hidden><span>沿角域移动射线 <output id="tradEdgeProbeValue"></output></span><input id="tradEdgeProbe" aria-label="在当前边的角域中移动射线" type="range" min="0" max="100" value="50"></label>',
    '<div id="tradIntegralView" class="trad-supplement" hidden><h4>把三角形摊到 (θ, ζ) 平面</h4><canvas id="tradIntegral" aria-label="角度与交点深度图，阴影为积分的面积，箭头表示有符号积分方向"></canvas><p>阴影高度是每条射线的交点深度，箭头从 θA 指向 θB。橙点与剖面图中的 P 对应。</p></div>',
    '<div id="tradLayerView" class="trad-supplement" hidden><h4>射线分段 · 正向覆盖 − 负向覆盖</h4><div id="tradLayerList"></div><p id="tradLayerEdges"></p></div>',
    '<div id="tradSumView" class="trad-supplement" hidden><h4>逐边贡献与累计异常</h4><div class="trad-table-wrap"><table><thead><tr><th scope="col">有向边</th><th scope="col">I / m</th><th scope="col">δg / mGal</th><th scope="col">Σδg / mGal</th></tr></thead><tbody id="tradEdgeTable"></tbody></table></div></div></div>',
    '<aside class="trad-lesson"><div id="tradLesson"></div>',
    '<div class="trad-readouts"><div><span>量板法</span><strong id="tradPlateG"></strong></div><div><span>多边形截面法</span><strong id="tradPolyG"></strong></div><div><span>原工作区 · 标准二维</span><strong id="tradReferenceG"></strong></div></div></aside></div>',
    '<div class="trad-profile"><div class="trad-card-title"><h3>测线异常对照 <span>· 所选异常体，无噪声</span></h3><label class="trad-residual-toggle"><input id="tradShowResidual" type="checkbox">查看相对标准二维的差值</label></div>',
    '<div class="trad-legend"><span id="tradBaselineLegend"></span><span id="tradPolyLegend"></span><span id="tradPlateLegend"></span></div>',
    '<canvas id="tradProfile" aria-label="三种方法的重力异常曲线或差值，点击曲线选择测点"></canvas>',
    '<div class="trad-comparison-stats"><div><span>传统方法</span><span>当前点差值</span><span>全测线最大绝对差</span></div>',
    '<div><span>多边形 − 标准二维</span><output id="tradPolyError"></output><output id="tradPolyMaxError"></output></div>',
    '<div><span>量板 − 标准二维</span><output id="tradPlateError"></output><output id="tradPlateMaxError"></output></div></div>',
    '<p class="trad-comparison-note">标准二维读取原工作区的边界积分核。它和多边形逐边解析是同一截面积分的两种写法，曲线通常重合。两条解析曲线间的微小差值来自浮点舍入，量板差值还包含读格近似。</p></div>',
    '<details class="trad-notes"><summary>公式全览、比例尺与参考</summary>',
    '<div class="trad-notes-grid"><div><h4>从三维引力到二维截面积分</h4><p>纵向无限延伸，先沿 y 对牛顿引力积分。令 ξ = x − x<sub>O</sub>，ζ = z − z<sub>O</sub>，r² = ξ² + ζ²。</p>',
    '<div class="trad-eq">∫<sub>−∞</sub><sup>+∞</sup> ζ dy/(r²+y²)<sup>3/2</sup> = 2ζ/r²</div>',
    '<div class="trad-eq">Δg = 2Gσ ∬ ζ/(ξ²+ζ²) dξ dζ<br>= 2Gσ ∬ sinθ dr dθ = 2Gσ ∬ dζ dθ</div><p>极坐标积分中 dξ dζ = r dr dθ。沿固定 θ 的射线，dζ = sinθ dr。</p></div>',
    '<div><h4>纸质量板怎样换算</h4><p>量板和剖面同为 1:M 时，格值为 2GσΔζΔθ（角度用弧度）。若把原比例 1:M 的量板直接叠到 1:M′ 的图上，同一纸上格距代表的实际深度变成 M′/M 倍。</p>',
    '<div class="trad-eq">δg′ = δg × (M′/M) × (σ′/σ)</div><p>1 g.u. = 0.1 mGal。取 σ = 1 g/cm³、Δθ = π/30，1 g.u. 对应 Δζ ≈ 71.54 m，课件取约 72 m。网页直接用米制格距。</p></div>',
    '<div><h4>逐边解析怎样化简</h4><p>设 P(t) = A + t(B − A)，0 ≤ t ≤ 1，D = ξ<sub>A</sub>ζ<sub>B</sub> − ξ<sub>B</sub>ζ<sub>A</sub>。交点深度 ζ(θ) = D sinθ/(Δζ cosθ − Δξ sinθ)。沿 AB 有 dθ/dt = D/r²。把坐标在边方向投影为 u，公垂距为 h，则 r² = u² + h²。积分 ∫du/(u² + h²) 产生角度项，∫u du/(u² + h²) 产生对数项。</p>',
    '<div class="trad-eq">I<sub>AB</sub> = ∫<sub>θA</sub><sup>θB</sup> ζ(θ) dθ<br>= D[−Δξ(θ<sub>B</sub>−θ<sub>A</sub>) + Δζ ln(r<sub>B</sub>/r<sub>A</sub>)]/(Δξ²+Δζ²)</div><p>Δg = 2Gσ ΣI<sub>AB</sub>。圆或椭圆沿用工作区的 64 边形轮廓，解析结果对应这个轮廓。</p></div></div>',
    '<p>参考 <a href="https://doi.org/10.1190/1.1437395">Hubbert（1948）</a> · <a href="https://doi.org/10.1029/JZ064i001p00049">Talwani、Worzel 与 Landisman（1959）</a></p></details></div>',
  ].join('');
  const $ = id => panel.querySelector('#' + id);
  const section = $('tradSection');
  const profile = $('tradProfile');
  let method = 'plate';
  let step = 1;
  let station = null;
  let piece = 0;
  let ray = 90;
  let rayLayer = 0;
  let edgeProgress = 0.5;
  let playing = 0;
  let accumulated = false;
  let model;
  let selected;
  let workspaceSelection;
  let picker;
  let cache;

  function stop() {
    clearInterval(playing);
    playing = 0;
    $('tradPlay').textContent = '播放累加';
  }

  function fit(canvas) {
    const { width: w, height: h } = canvas.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.font = '12px "Microsoft YaHei", sans-serif';
    return { c, w, h };
  }

  function path(c, points, { fill, stroke, width = 1, close = false, dash = [] }) {
    c.beginPath();
    points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    if (close) c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.setLineDash(dash);
      c.stroke();
      c.setLineDash([]);
    }
  }

  function marker(c, [x, y], radius, color) {
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
  }

  function tip(c, a, b, color) {
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    path(c, [a, b], { stroke: color, width: 2 });
    path(c, [b, ...[-0.52, 0.52].map(offset => [b[0] - 8 * Math.cos(t + offset), b[1] - 8 * Math.sin(t + offset)])], { fill: color, close: true });
  }

  function analyze() {
    const b = model.bodies[selected];
    const points = P.outline(b);
    const rho = (b.rho - model.background) * 1000;
    const depth = +$('tradDepth').value;
    const divisions = +$('tradAngle').value;
    const samples = +$('tradSamples').value;
    const key = JSON.stringify([points, rho, model.obsHeight, depth, divisions, samples, model.profile, model.terrain]);
    if (cache?.key === key) return cache;
    const top = Math.min(...points.map(p => p[1]));
    const allStations = P.profileStations(model);
    // The teaching diagrams cover the lower half-plane relative to the station.
    const stations = (model.terrain||model.stations) ? allStations.filter(p => p.z < top-1e-8) : allStations;
    const flatPlate = model.terrain ? null : T.preparePlate(points, model.obsHeight, depth, divisions, samples);
    const pointsOnLine = stations.map(({x,z}) => {
      const plate = flatPlate || T.preparePlate(points, -z, depth, divisions, samples);
      return {
        x,z,
        plate: T.plateAt(plate, rho, x).total,
        poly: T.polygon(points, rho, x, -z).total,
        reference: P.polygonGz(points, rho, x, z),
      };
    });
    const errors = {
      poly: Math.max(...pointsOnLine.map(p => Math.abs(p.poly - p.reference))),
      plate: Math.max(...pointsOnLine.map(p => Math.abs(p.plate - p.reference))),
    };
    cache = { key, points, rho, depth, divisions, samples, flatPlate, pointsOnLine, errors, count:allStations.length };
    return cache;
  }

  function atStation(a) {
    const height=-a.pointsOnLine[station].z;
    const plate=a.flatPlate||T.preparePlate(a.points,height,a.depth,a.divisions,a.samples);
    return {...a,height,plate};
  }

  function nearestStation(points, x) {
    return points.reduce((best,p,i)=>Math.abs(p.x-x)<Math.abs(points[best].x-x)?i:best,0);
  }

  function drawSection(a, x, polygons, cells, chosen, probe, layers) {
    const { c, w, h } = fit(section);
    const compact = w < 470;
    const margin = compact ? 42 : 56;
    const zMax = Math.max(...a.points.map(p => p[1])) + a.height;
    const plateBottom = Math.ceil(zMax / a.depth) * a.depth;
    const zLimit = Math.max(zMax + (zMax - a.height) * 0.16, Math.min(plateBottom, zMax * 1.4));
    const fitSection = $('tradFitSection').checked;
    const xs = a.points.map(v => v[0]);
    const minX = Math.min(...xs, x, fitSection ? x : Math.min(model.profile.x1, model.profile.x2));
    const maxX = Math.max(...xs, x, fitSection ? x : Math.max(model.profile.x1, model.profile.x2));
    const scale = Math.min((w - 2 * margin) / Math.max(1, (maxX - minX) * 1.06), (h - 66) / Math.max(1, zLimit));
    const midX = (minX + maxX) / 2;
    const xLeft = midX - (w / 2 - margin) / scale;
    const xRight = midX + (w / 2 - margin) / scale;
    const top = 31;
    const bottom = top + zLimit * scale;
    const project = (px, depth) => [w / 2 + (px - midX) * scale, top + depth * scale];
    const relative = ([xi, zeta]) => project(x + xi, zeta);
    const O = project(x, 0);
    const polygonPath = a.points.map(([px, pz]) => project(px, pz + a.height));
    const showPlate = method === 'plate' && step !== 0;
    const showEdges = method === 'polygon' && step !== 0;
    const da = T.radians(a.divisions);

    c.fillStyle = '#0b1722';
    c.fillRect(0, 0, w, h);
    c.save();
    c.beginPath();
    c.rect(margin, top, w - 2 * margin, bottom - top);
    c.clip();
    for (let i = 0; i <= 6; i++) {
      const depth = zLimit * i / 6;
      path(c, [project(xLeft, depth), project(xRight, depth)], { stroke: ink.grid });
    }
    path(c, polygonPath, { fill: '#183744', close: true });
    const plateCell = (row, col) => {
      const z0 = row * a.depth;
      const z1 = (row + 1) * a.depth;
      const a0 = col * da;
      const a1 = a0 + da;
      const dx = (z, theta) => z * Math.cos(theta) / Math.max(1e-12, Math.sin(theta));
      return [[dx(z0, a0), z0], [dx(z0, a1), z0], [dx(z1, a1), z1], [dx(z1, a0), z1]].map(relative);
    };
    if (showPlate) {
      for (let i = 1; i < a.divisions; i++) {
        path(c, [O, relative([zLimit / Math.tan(i * da), zLimit])], { stroke: '#304d60' });
      }
      for (let y = a.depth; y < zLimit; y += a.depth) {
        path(c, [project(xLeft, y), project(xRight, y)], { stroke: '#385669' });
      }
      if (step >= 2) {
        cells.cells.forEach((n, index) => {
          if (!n) return;
          const row = Math.floor(index / a.divisions);
          const col = index % a.divisions;
          const shown = !accumulated || row <= piece;
          const alpha = shown ? 0.17 + 0.33 * n / a.samples ** 2 : 0.05;
          path(c, plateCell(row + cells.firstRow, col), { fill: 'rgba(246,188,118,' + alpha + ')', close: true });
        });
        if (chosen) {
          const index = chosen.index;
          const row = Math.floor(index / a.divisions) + cells.firstRow;
          const col = index % a.divisions;
          path(c, plateCell(row, col), { stroke: ink.gold, width: 2, close: true });
          if (step === 2) {
            for (const sample of T.cellSamples(a.plate, x, row, col)) {
              marker(c, relative([sample.xi, sample.depth]), a.samples < 5 ? 2.2 : 1.2, sample.inside ? ink.teal : ink.muted);
            }
          }
        }
      } else {
        const col = Math.floor(a.divisions / 3);
        const row = Math.max(1, Math.min(cells.firstRow + 1, Math.ceil(zLimit / a.depth) - 1));
        path(c, plateCell(row, col), { stroke: ink.gold, fill: '#f6bc7640', width: 2, close: true });
      }
    }
    if (showEdges) {
      const edge = polygons.edges[piece];
      if (step === 3) {
        const layer = layers[rayLayer];
        if (layer) {
          for (const i of [...layer.positive, ...layer.negative]) {
            const e = polygons.edges[i];
            path(c, [O, relative(e.a), relative(e.b)], {
              fill: e.angle > 0 ? '#82e8cf23' : '#7ba9ff23',
              stroke: e.angle > 0 ? '#82e8cf66' : '#7ba9ff66',
              close: true,
            });
          }
        }
        const angle = ray * Math.PI / 180;
        const pointOnRay = z => relative([z / Math.tan(angle), z]);
        path(c, [O, pointOnRay(zLimit)], { stroke: ink.muted, dash: [4, 4] });
        layers.forEach((interval, i) => {
          const color = interval.winding ? ink.teal : ink.gold;
          path(c, [pointOnRay(interval.top), pointOnRay(interval.bottom)], { stroke: color, width: i === rayLayer ? 8 : 3 });
          marker(c, pointOnRay(interval.bottom), 4, color);
        });
      } else {
        const edges = step === 4 && accumulated ? polygons.edges.slice(0, piece + 1) : [edge];
        edges.forEach(e => path(c, [O, relative(e.a), relative(e.b)], {
          fill: e.angle >= 0 ? '#82e8cf3d' : '#7ba9ff3d',
          stroke: e.angle >= 0 ? '#82e8cf88' : '#7ba9ff88',
          close: true,
        }));
      }
    }
    if (step === 0) {
      const [px, pz] = a.points.reduce(([sx, sz], v) => [sx + v[0] / a.points.length, sz + v[1] / a.points.length], [0, 0]);
      const endpoint = project(px, pz + a.height);
      path(c, [O, [endpoint[0], O[1]], endpoint], { stroke: ink.muted, dash: [4, 4] });
      tip(c, O, endpoint, ink.gold);
      c.fillStyle = ink.text;
      c.fillText('r', (O[0] + endpoint[0]) / 2 + 6, (O[1] + endpoint[1]) / 2);
      c.fillText('ζ', endpoint[0] + 6, (O[1] + endpoint[1]) / 2);
      c.fillText('ξ', (O[0] + endpoint[0]) / 2, O[1] + 15);
    }
    if (probe) {
      const P = relative([probe.xi, probe.z]);
      const foot = relative([0, probe.z]);
      path(c, [O, foot, P], { stroke: ink.gold, dash: [4, 5] });
      tip(c, O, P, ink.gold);
      marker(c, P, 5, ink.gold);
      c.fillStyle = ink.gold;
      c.fillText('P', P[0] + 9, P[1] + 16);
      if (probe.z * scale > 48) c.fillText('ζ(θ)', foot[0] - 28, (O[1] + foot[1]) / 2 + 14);
    }
    if (model.terrain) {
      const surface=model.terrain.points;
      const ground=[[xLeft,P.groundAt(surface,xLeft)],...surface.filter(p=>p[0]>xLeft&&p[0]<xRight),
        [xRight,P.groundAt(surface,xRight)]];
      path(c,ground.map(([x,z])=>project(x,z+a.height)),{stroke:ink.ground,width:2});
    } else if (a.height > 0) {
      path(c, [project(xLeft, a.height), project(xRight, a.height)], { stroke: ink.ground, width: 2 });
    }
    path(c, polygonPath, { stroke: ink.teal, width: 1.7, close: true });
    if (showEdges && step !== 3) {
      const edge = polygons.edges[piece];
      tip(c, relative(edge.a), relative(edge.b), edge.angle >= 0 ? ink.teal : ink.blue);
      [edge.a, edge.b].forEach((v, i) => {
        const at = relative(v);
        marker(c, at, 4, ink.gold);
        c.fillStyle = ink.text;
        c.fillText(label((piece + i) % polygons.edges.length), at[0] + 6, at[1] - 6);
      });
    }
    c.restore();
    path(c, [[margin, top], [w - margin, top]], { stroke: ink.ground });
    if (showEdges && (step === 1 || step === 2)) {
      const edge = polygons.edges[piece];
      const start = Math.min(edge.thetaA, edge.thetaB);
      const end = Math.max(edge.thetaA, edge.thetaB);
      if (end - start > 0.15) {
        const radius = Math.min(36, 0.65 * Math.min(edge.rA, edge.rB) * scale);
        const mid = (start + end) / 2;
        c.strokeStyle = ink.gold;
        c.lineWidth = 1.4;
        c.beginPath();
        c.arc(O[0], O[1], radius, start, end);
        c.stroke();
        c.fillStyle = ink.gold;
        c.textAlign = 'center';
        c.fillText('Δθ', O[0] + (radius + 13) * Math.cos(mid), O[1] + (radius + 13) * Math.sin(mid) + 4);
        c.textAlign = 'left';
      }
    }
    path(c, [[margin, top], [margin, bottom]], { stroke: ink.ground });
    marker(c, O, 4.5, ink.gold);
    c.fillStyle = ink.gold;
    c.fillText('O', O[0] - 4, O[1] - 9);
    c.fillStyle = ink.muted;
    c.fillText('ζ ↓ m', 6, top - 9);
    c.textAlign = 'right';
    c.fillText('x → m', w - margin, bottom + 31);
    for (let i = 0; i <= 4; i++) {
      const z = zLimit * i / 4;
      c.fillText(fixed(z, 0), margin - 6, top + z * scale + 4);
    }
    c.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      const px = xLeft + (xRight - xLeft) * i / 4;
      c.fillText(fixed(px, 0), project(px, zLimit)[0], bottom + 16);
    }
    picker = { project, scale, bottom, margin, w, O };
  }

  function drawEdgeIntegral(canvas, edge, probe) {
    const { c, w, h } = fit(canvas);
    c.fillStyle = '#0b1722';
    c.fillRect(0, 0, w, h);
    c.fillStyle = ink.muted;
    c.fillText('ζ(θ) / m', 9, 16);
    const lo = Math.min(edge.thetaA, edge.thetaB);
    const hi = Math.max(edge.thetaA, edge.thetaB);
    if (!probe) {
      c.fillText('Δθ = 0，积分区间折叠', 80, 16);
      return;
    }
    const left = w < 400 ? 45 : 58;
    const right = w - 30;
    const bottom = h - 27;
    const top = 28;
    const samples = Array.from({ length: 81 }, (_, i) => T.rayIntersection(edge, lo + (hi - lo) * i / 80).z);
    const zMax = Math.max(...samples) * 1.1;
    const py = z => bottom - z / zMax * (bottom - top);
    const curve = samples.map((z, i) => [left + (right - left) * i / 80, py(z)]);
    const color = edge.angle > 0 ? ink.teal : ink.blue;
    path(c, [[left, bottom], ...curve, [right, bottom]], { fill: color + '45', close: true });
    path(c, curve, { stroke: color, width: 2 });
    path(c, [[left, top], [left, bottom], [right, bottom]], { stroke: ink.ground });
    const x = left + (right - left) * (probe.theta - lo) / (hi - lo);
    path(c, [[x, bottom], [x, py(probe.z)]], { stroke: ink.gold, dash: [4, 3] });
    marker(c, [x, py(probe.z)], 4, ink.gold);
    const xA = edge.angle > 0 ? left : right;
    const xB = edge.angle > 0 ? right : left;
    tip(c, [xA + (xB - xA) * 0.24, bottom + 12], [xA + (xB - xA) * 0.76, bottom + 12], color);
    c.fillStyle = ink.text;
    c.textAlign = 'center';
    c.fillText('θA', xA, bottom + 16);
    c.fillText('θB', xB, bottom + 16);
    c.textAlign = 'right';
    c.fillText(fixed(zMax / 1.1, 0), left - 6, py(zMax / 1.1) + 4);
    c.fillText('0', left - 6, bottom + 4);
  }

  const edgeName = (index, count) => label(index) + ' → ' + label((index + 1) % count);
  const signed = (value, format = g) => (value > 0 ? '+' : '') + format(value);

  function drawLayers(layers, polygon) {
    const list = $('tradLayerList');
    list.replaceChildren();
    for (const [index, layer] of layers.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'trad-layer';
      button.setAttribute('aria-pressed', String(index === rayLayer));
      button.dataset.kept = String(layer.winding === 1);
      const interval = document.createElement('span');
      interval.textContent = fixed(layer.top, 1) + '–' + fixed(layer.bottom, 1) + ' m';
      const balance = document.createElement('strong');
      balance.textContent = layer.positive.length + ' − ' + layer.negative.length + ' = ' + layer.winding;
      button.append(interval, balance);
      button.onclick = () => {
        rayLayer = index;
        draw();
        list.children[index].focus();
      };
      list.append(button);
    }
    const layer = layers[rayLayer];
    const names = indices => indices.map(i => edgeName(i, polygon.edges.length)).join('、') || '无';
    $('tradLayerEdges').textContent = layer ? '正向三角形 ' + names(layer.positive) + '　负向三角形 ' + names(layer.negative) : '当前射线未穿过截面。';
  }

  function drawEdgeTable(polygon) {
    const table = $('tradEdgeTable');
    const maxContribution = Math.max(...polygon.edges.map(edge => Math.abs(edge.value))) || 1;
    table.innerHTML = polygon.edges.map((edge, i) => {
      const sign = Math.sign(edge.value);
      const width = 50 * Math.abs(edge.value) / maxContribution;
      return '<tr class="' + (i === piece ? 'trad-current-edge' : '') + '"><th scope="row"><button type="button" data-edge="' + i +
        '" aria-pressed="' + (i === piece) + '">' + edgeName(i, polygon.edges.length) +
        '</button></th><td>' + signed(edge.integral, value => fixed(value, 4)) + '</td><td><div class="trad-edge-bar" aria-hidden="true"><i data-sign="' +
        sign + '" style="width:' + width + '%"></i></div>' + signed(edge.value) + '</td><td>' + g(edge.total) + '</td></tr>';
    }).join('');
  }

  function drawProfile(a) {
    const { c, w, h } = fit(profile);
    const list = a.pointsOnLine;
    const residual = $('tradShowResidual').checked;
    const value = (p, key) => residual ? p[key] - p.reference : p[key];
    const x1 = Math.min(list[0].x, list.at(-1).x)-(list.length===1?.5:0);
    const x2 = Math.max(list[0].x, list.at(-1).x)+(list.length===1?.5:0);
    const limits = list.flatMap(p => series.map(s => value(p, s.key)));
    const lo = Math.min(0, ...limits);
    const hi = Math.max(0, ...limits);
    const padding = (hi - lo || 0.01) * 0.08;
    const left = w < 480 ? 57 : 72;
    const right = w - 18;
    const top = 23;
    const bottom = h - 31;
    const xy = (x, y) => [left + (x - x1) / (x2 - x1) * (right - left), top + (hi + padding - y) / (hi - lo + 2 * padding) * (bottom - top)];
    c.fillStyle = '#0b1722';
    c.fillRect(0, 0, w, h);
    c.fillStyle = ink.muted;
    c.fillText(residual ? '差值 / mGal' : 'mGal', 8, 15);
    c.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const v = lo + (hi - lo) * i / 4;
      if (!i || hi !== lo) {
        const y = xy(x1, v)[1];
        path(c, [[left, y], [right, y]], { stroke: v === 0 ? ink.ground : ink.grid });
        const scale = Math.max(Math.abs(lo), hi);
        const tick = scale > 0 && scale < 0.001 ? v.toExponential(1) : fixed(v, scale >= 1 ? 2 : 4);
        c.fillText(tick, left - 7, y + 4);
      }
    }
    c.textAlign = 'center';
    for (let i = 0; i <= 4; i++) {
      const x = x1 + (x2 - x1) * i / 4;
      c.fillText(fixed(x, 0), xy(x, 0)[0], bottom + 17);
    }
    c.textAlign = 'right';
    c.fillText('x / m', right, h - 2);
    for (const { key, color, width, dash } of series) {
      path(c, list.map(p => xy(p.x, value(p, key))), { stroke: color, width, dash });
    }
    const at = list[station];
    const x = xy(at.x, 0)[0];
    path(c, [[x, top], [x, bottom]], { stroke: ink.text, dash: [3, 4] });
    for (const { key, color, width } of series) {
      marker(c, xy(at.x, value(at, key)), width + 1.5, color);
    }
    profile.dataset.plotLeft = left;
    profile.dataset.plotRight = right;
    profile.dataset.x1=x1;
    profile.dataset.x2=x2;
    $('tradBaselineLegend').textContent = residual ? '标准二维参考线（0）' : '原工作区 · 标准二维';
    $('tradPolyLegend').textContent = residual ? '多边形 − 标准二维' : '多边形截面法';
    $('tradPlateLegend').textContent = residual ? '量板 − 标准二维' : '量板法';
  }

  function plateRows(a, cells) {
    const rows = [];
    let total = 0;
    for (let index = 0; index < cells.cells.length; index += a.divisions) {
      const count = cells.cells.slice(index, index + a.divisions).reduce((sum, n) => sum + n, 0);
      total += count;
      if (count) rows.push({ index: index / a.divisions, count, total });
    }
    return rows;
  }

  function occupiedCells(a, cells) {
    const occupied = [];
    cells.cells.forEach((n, index) => {
      if (n) occupied.push({ index, n, row: Math.floor(index / a.divisions) + cells.firstRow, col: index % a.divisions });
    });
    return occupied;
  }

  function lesson(a, x, polygon, cells, reading, probe, layers) {
    const theta = degrees(T.radians(a.divisions));
    const unit = ' mGal';
    const text = [];
    const equation = value => '<div class="trad-eq">' + value + '</div>';
    const fact = (name, value) => '<div><dt>' + name + '</dt><dd>' + value + '</dd></div>';
    if (step === 0) {
      text.push('<h3>为什么是二维积分？</h3><p>二度体沿 y 无限延伸，截面和剩余密度 σ 沿 y 恒定。把沿走向各点的向下引力相加，三维点核化为截面的线质量核。</p>');
      text.push(equation('Δg = 2Gσ ∬ [ζ/(ξ² + ζ²)] dξ dζ'));
      text.push('<p>角度 θ 从水平向右起量，深度向下。代入 ξ = r cosθ、ζ = r sinθ，面积雅可比 r 恰好消去核中的 1/r。沿固定 θ 有 dζ = sinθ dr。</p>');
      text.push(equation('ζ/(ξ² + ζ²) · dξ dζ<br>= sinθ dr dθ = dζ dθ'));
      text.push('<dl>' + fact('原点 O (x, z)', '(' + fixed(x, 1) + ', ' + fixed(-a.height, 1) + ') m') +
        fact('σ = (ρ体 − ρ背景) × 1000', fixed(a.rho, 1) + ' kg/m³') + '</dl>');
      if (method === 'polygon') {
        text.push('<p>若把整个截面换到 (θ, ζ) 平面，每条射线内的异常只取决于射线穿过截面的深度宽度。下一步先研究这条射线怎样与一条边相交。</p>');
      }
      return text.join('');
    }
    if (method === 'plate') {
      const { chosen, rows } = reading;
      const fraction = chosen ? chosen.n / a.samples ** 2 : 0;
      const current = rows.find(row => row.index === piece);
      if (step === 1) {
        text.push('<h3>面积不等，格值相等</h3><p>两条等角间隔的射线与两条等深间隔的水平线围出一个面元。远处单格的截面积变大，核变弱，二者恰好抵消。橙框是一个完整面元。</p>');
        text.push(equation('δg₀ = 2Gσ Δζ Δθ'));
        text.push('<dl>' + fact('Δζ', a.depth + ' m') + fact('Δθ', theta + '° = ' + fixed(T.radians(a.divisions), 6) + ' rad') +
          fact('当前模型完整格值 δg₀', g(cells.cellValue) + unit) +
          fact('σ = 1 g/cm³ 的格值', fixed(T.factor * 1000 * a.depth * T.radians(a.divisions) * 10, 4) + ' g.u.') + '</dl>');
      } else if (step === 2) {
        text.push('<h3>边界格能计多少？</h3><p>覆盖率 f 是在 (ζ, θ) 中等分后，落进截面的采样中心比例。每个采样中心等权，格心判定只用一个中心。点击橙色格可查看读数。框中青点落在截面内，灰点位于截面外。</p>');
        text.push(equation('δgᵢ ≈ fᵢ δg₀'));
        text.push('<dl>' + (chosen ?
          fact('深度区间 ζ', (chosen.row * a.depth) + ' ～ ' + ((chosen.row + 1) * a.depth) + ' m') +
          fact('角度区间 θ', (chosen.col * theta) + '° ～ ' + ((chosen.col + 1) * theta) + '°') +
          fact('格内中心 / 全格中心', chosen.n + ' / ' + a.samples ** 2 + ' = ' + fixed(fraction * 100, 1) + '%') +
          fact('该格贡献', g(fraction * cells.cellValue) + unit) : fact('当前测点', '无计入的格心，可减小格距或增加分读')) + '</dl>');
      } else {
        text.push('<h3>移动量板，逐测点求和</h3><p>每次移动 O 都重新划分角度。播放时按深度层累计等效格数，曲线上的折点可能随分读或网格加密而改变。</p>');
        text.push(equation('N<sub>eq</sub> = Σ fᵢ<br>Δg ≈ δg₀ N<sub>eq</sub> = ' + g(cells.cellValue) + ' × ' + fixed(cells.equivalent, 3) + ' = ' + g(cells.total) + unit));
        if (current) {
          text.push('<dl>' + fact('当前深度层格数', fixed(current.count / a.samples ** 2, 3)) +
            fact('截至本层', fixed(current.total / a.samples ** 2, 3) + ' 格 · ' + g(current.total / a.samples ** 2 * cells.cellValue) + unit) + '</dl>');
        }
      }
      return text.join('');
    }

    const edge = polygon.edges[piece];
    const name = edgeName(piece, polygon.edges.length);
    const edgeAngle = fixed(degrees(edge.thetaA), 2) + '° → ' + fixed(degrees(edge.thetaB), 2) + '°';
    const edgeSize = edge.dx ** 2 + edge.dz ** 2;
    if (step === 1) {
      text.push('<h3>用边的方程找到交点 P</h3><p>沿顺时针边界取当前边 A → B，令 <b>d</b> = B − A = (Δξ, Δζ)。边上任一点满足 P = A + t<b>d</b>。由于 (P − A) 与 <b>d</b> 平行，(P − A) × <b>d</b> = 0，因此 P × <b>d</b> = A × <b>d</b>。</p>');
      text.push(equation('ξ Δζ − ζ Δξ = D<br>D = ξ<sub>A</sub>ζ<sub>B</sub> − ζ<sub>A</sub>ξ<sub>B</sub>'));
      text.push('<p>把橙色射线写作 P = r(cosθ, sinθ)，代入边方程解出 r，再乘 sinθ 得到交点深度。滑动射线，可以看到角度、交点与深度投影同步变化。</p>');
      text.push(equation('r = D / (Δζ cosθ − Δξ sinθ)<br>ζ(θ) = r sinθ'));
      text.push('<dl>' + fact('当前边', name) + fact('A → B 的角度', edgeAngle) +
        fact('D', fixed(edge.cross, 2) + ' m²') + (probe ?
          fact('分母 Δζ cosθ − Δξ sinθ', fixed(probe.denominator, 3) + ' m') +
          fact('P (ξ, ζ)', fixed(probe.xi, 2) + '，' + fixed(probe.z, 2) + ' m') +
          fact('斜距 r', fixed(probe.r, 2) + ' m') :
          fact('本边退化', 'O、A、B 共线，角域宽度为 0')) + '</dl>');
    } else if (step === 2) {
      text.push('<h3>从三角形面积分到单边闭式解</h3><p>固定 θ 时，三角形在该射线上覆盖 ζ = 0 到 ζ(θ)。先积深度得到 ζ(θ)，再由 θA 积到 θB。图下阴影的面积乘上积分方向，就是 I。代入 2GσI 得到 m/s²，乘 10⁵ 转为 mGal。</p>');
      text.push(equation('I = ∫<sub>θA</sub><sup>θB</sup> ∫<sub>0</sub><sup>ζ(θ)</sup> dζ dθ = ∫<sub>A</sub><sup>B</sup> ζ dθ'));
      text.push('<p>沿边令 P(t) = A + t<b>d</b>，0 ≤ t ≤ 1，L² = Δξ² + Δζ²。极角微分给出 dθ/dt = D/r²，距离微分给出 d ln r/dt = (ξΔξ + ζΔζ)/r²。把 ζ 写成同两项匹配的形式。</p>');
      text.push(equation('L²ζ = −Δξ D + Δζ(ξΔξ + ζΔζ)<br>L²ζ dθ = D [−Δξ dθ + Δζ d ln r]<br>L²I = D [−Δξ Δθ + Δζ ln(r<sub>B</sub>/r<sub>A</sub>)]'));
      text.push('<dl>' +
        fact('Δθ = θB − θA', fixed(edge.angle, 6) + ' rad') +
        fact('rA → rB', fixed(edge.rA, 2) + ' → ' + fixed(edge.rB, 2) + ' m') +
        fact('角度项 −Δξ Δθ', fixed(-edge.dx * edge.angle, 5) + ' m') +
        fact('对数项 Δζ ln(rB/rA)', fixed(edge.dz * edge.logRatio, 5) + ' m') +
        fact('D / L²', fixed(edge.cross / edgeSize, 6)) +
        fact('I → δg = 2GσI × 10⁵', fixed(edge.integral, 5) + ' m → ' + signed(edge.value) + unit) + '</dl>');
      text.push('<details class="trad-inline"><summary>符号与特殊边</summary><p>角度由 atan2(ζ, ξ) 确定象限。θB &lt; θA 时 I 带负号，δg 的符号还随 σ 翻转。水平边 Δζ = 0，只留角度项，此时 I = ζΔθ。竖直边 Δξ = 0，只留对数项。O、A、B 共线时角域为零，I = 0。</p></details>');
    } else if (step === 3) {
      const kept = layers.filter(layer => layer.winding === 1);
      const length = kept.reduce((sum, layer) => sum + layer.bottom - layer.top, 0);
      text.push('<h3>沿同一条射线数正负覆盖</h3><p>顺时针边界上一条边若让 θ 增大，它的三角形在 O 到该边的交点之间记 +1。若 θ 减小，同一段记 −1。点击图下区间即可查看这段被哪些边的三角形覆盖。</p>');
      text.push('<p>沿射线向下跨过入界边时，少掉一个 −1，净覆盖变为 1。跨过出界边时，少掉一个 +1，净覆盖回到 0。凹多边形可能先出界再入界，这个计数会随交点反复切换。</p>');
      text.push(equation('截面指示函数 𝟙<sub>S</sub> = Σ 有向三角形的覆盖<br>∫ 𝟙<sub>S</sub> dζ = Σ sᵢ ζᵢ'));
      text.push('<dl>' + fact('当前方向', fixed(ray, 2) + '°') + fact('截面内深度段数', String(kept.length)) +
        fact('保留的总深度宽度', fixed(length, 2) + ' m') + '</dl>');
      if (layers.length) {
        const terms = layers.flatMap((layer, i) => {
          const change = layer.winding - (layers[i + 1]?.winding ?? 0);
          if (!change) return [];
          return [(change > 0 ? '+' : '−') + fixed(layer.bottom, 1)];
        });
        if (terms.length && terms.length <= 8) text.push(equation(terms.join(' ') + ' ≈ ' + fixed(length, 1) + ' m'));
      }
      text.push('<p>这一步在固定 θ 上做加减。再对所有 θ 积分，得到和截面面积分相同的异常。</p>');
    } else {
      const positive = polygon.edges.reduce((sum, item) => sum + Math.max(0, item.value), 0);
      const negative = polygon.edges.reduce((sum, item) => sum + Math.min(0, item.value), 0);
      text.push('<h3>闭合一周，得到同一测点的异常</h3><p>沿边界顺时针从第一条边走到最后一条闭合边。图下表格和播放按钮使用同一顺序。点选任何一行，剖面上会高亮该边，右侧显示累计到这条边的结果。</p>');
      text.push(equation('Δg = 2Gσ ∮<sub>∂S</sub> ζ dθ = Σ δgᵢ'));
      text.push('<dl>' + fact('正贡献和', signed(positive) + unit) + fact('负贡献和', signed(negative) + unit) +
        fact('累计到 ' + name, g(edge.total) + unit) + fact('闭合后的总异常', g(polygon.total) + unit) + '</dl>');
      text.push('<details class="trad-inline"><summary>和原工作区边界积分的关系</summary><p>格林公式也可直接推出这个结果。由于 d(ζ dθ) = [ζ/(ξ²+ζ²)] dξ ∧ dζ，截面面积分等于沿边界的 ∮ζ dθ。原工作区沿边积分 −ln(r) dξ。两种写法的旋度相同，闭合后给出相同的 g<sub>z</sub>，单边项可以不同。</p></details>');
      text.push('<details class="trad-inline"><summary>结果的适用条件与精度</summary><p>这里假定走向无限、截面和剩余密度沿走向恒定，测点在地表或地表以上。闭式积分对给定的直线边成立。曲线轮廓由有限条直线逼近，顶点取法影响几何误差。反转顶点顺序会反转有向积分，程序先统一为顺时针。多个不同密度体可将各自结果线性相加。</p></details>');
    }
    return text.join('');
  }

  function options(select, items, value) {
    const key = JSON.stringify(items);
    if (select.dataset.items !== key) {
      select.replaceChildren(...items.map(([id, text]) => new Option(text, id)));
      select.dataset.items = key;
    }
    select.value = value;
  }

  function draw() {
    if (panel.hidden || !model || !panel.getBoundingClientRect().width) return;
    const b = model.bodies[selected];
    const list = model.bodies.flatMap((body, i) => body.enabled ? [[i, body.name]] : []);
    options($('tradBody'), list, selected);
    $('tradBody').disabled = !list.length;
    const analysis=b?.enabled?analyze():null;
    const available=analysis?.pointsOnLine.length>0;
    $('tradEmpty').hidden=available;
    $('tradEmpty').textContent=analysis?'当前地质体上方没有适用于传统教学的测点。请选其他地质体或提高观测高度。':'启用或添加一个异常体，即可查看该截面的计算过程。';
    $('tradContent').hidden=!available;
    $('tradGridControls').hidden = method !== 'plate';
    panel.querySelectorAll('[data-trad-method]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tradMethod === method)));
    if(!available){picker=null;return;}
    if (station === null) {
      const center = analysis.points.reduce((sum, point) => sum + point[0] / analysis.points.length, 0);
      station=nearestStation(analysis.pointsOnLine,center);
    }
    station=Math.min(station,analysis.pointsOnLine.length-1);
    const a=atStation(analysis);
    const at=a.pointsOnLine[station];
    const polygon = T.polygon(a.points, a.rho, at.x, a.height);
    const cells = T.plateAt(a.plate, a.rho, at.x, true);
    const occupied = method === 'plate' ? occupiedCells(a, cells) : [];
    const rows = method === 'plate' && step === 3 ? plateRows(a, cells) : [];
    let items = [];
    if (method === 'polygon') {
      items = polygon.edges.map((edge, i) => [i, label(i) + ' → ' + label((i + 1) % polygon.edges.length) + ' · ' + g(edge.value) + ' mGal']);
    } else if (step === 2) {
      items = occupied.map(({ index, row, col, n }) => [index, '层 ' + (row + 1) + ' · 扇 ' + (col + 1) + ' · ' + n + '/' + a.samples ** 2]);
    } else if (step === 3) {
      items = rows.map(({ index }) => [index, 'ζ ' + ((cells.firstRow + index) * a.depth) + ' ～ ' + ((cells.firstRow + index + 1) * a.depth) + ' m']);
    }
    if (!items.some(([id]) => id === piece)) piece = occupied.find(cell => step === 2 && cell.n < a.samples ** 2)?.index ?? items[0]?.[0] ?? 0;
    const chosen = occupied.find(cell => cell.index === piece);
    const activeIndex = items.findIndex(([id]) => id === piece);
    options($('tradPiece'), items, piece);
    $('tradPieceName').textContent = method === 'polygon' ? '边' : step === 2 ? '面元' : '深度层';
    for (const id of ['tradPieceLabel', 'tradPrev', 'tradNext']) $(id).hidden = step < (method === 'plate' ? 2 : 1) || (method === 'polygon' && step === 3);
    $('tradPrev').disabled = activeIndex <= 0;
    $('tradNext').disabled = activeIndex >= items.length - 1;
    $('tradPiece').disabled = !items.length;
    $('tradPlay').hidden = step !== (method === 'plate' ? 3 : 4);
    $('tradPlay').disabled = !items.length;
    $('tradRayLabel').hidden = method !== 'polygon' || step !== 3;
    $('tradAimRay').hidden = $('tradRayLabel').hidden;
    $('tradRayValue').textContent = fixed(ray, 2) + '°';
    $('tradRay').value = ray;
    const geometry = method === 'polygon' && (step === 1 || step === 2);
    const edge = polygon.edges[piece];
    const theta = edge ? edge.thetaA + edgeProgress * (edge.thetaB - edge.thetaA) : 0;
    const hit = geometry && Math.abs(edge.angle) > 1e-12 ? T.rayIntersection(edge, theta) : null;
    const probe = hit ? { ...hit, theta } : null;
    const layers = method === 'polygon' && step === 3 ? T.rayLayers(polygon.edges, ray * Math.PI / 180) : [];
    if (rayLayer < 0 || rayLayer >= layers.length) rayLayer = Math.max(0, layers.findIndex(layer => layer.winding));
    $('tradEdgeProbeLabel').hidden = !geometry;
    $('tradEdgeProbe').disabled = !probe;
    $('tradEdgeProbeValue').textContent = probe ? fixed(degrees(theta), 2) + '° · ζ ' + fixed(probe.z, 1) + ' m' : 'Δθ = 0';
    $('tradIntegralView').hidden = method !== 'polygon' || step !== 2;
    $('tradLayerView').hidden = method !== 'polygon' || step !== 3;
    $('tradSumView').hidden = method !== 'polygon' || step !== 4;
    $('tradStation').max = a.pointsOnLine.length - 1;
    $('tradStation').value = station;
    $('tradStationValue').textContent = (station + 1) + '/' + a.pointsOnLine.length + ' · x ' + fixed(at.x, 1) + ' m'+(model.terrain?' · z '+fixed(at.z,1)+' m · 可用 '+a.pointsOnLine.length+'/'+a.count+' 站':'');
    $('tradFigureTitle').textContent = step === 0 ? '相对坐标与积分核' : steps[method][step];
    $('tradFigureKey').textContent = step === 0 ? 'O 为当前测点' : method === 'plate' ? '青线：截面 · 橙色：面元' :
      step === 3 ? '青段：保留 · 橙段：相消' : '青色：正向 · 蓝色：负向';
    const openNotes = Array.from($('tradLesson').querySelectorAll('details'), note => note.open);
    $('tradLesson').innerHTML = lesson(a, at.x, polygon, cells, { chosen, rows }, probe, layers);
    $('tradLesson').querySelectorAll('details').forEach((note, i) => { note.open = !!openNotes[i]; });
    $('tradPlateG').textContent = g(at.plate) + ' mGal';
    $('tradPolyG').textContent = g(at.poly) + ' mGal';
    $('tradReferenceG').textContent = g(at.reference) + ' mGal';
    $('tradPolyError').textContent = signed(at.poly - at.reference) + ' mGal';
    $('tradPlateError').textContent = signed(at.plate - at.reference) + ' mGal';
    $('tradPolyMaxError').textContent = g(a.errors.poly) + ' mGal';
    $('tradPlateMaxError').textContent = g(a.errors.plate) + ' mGal';
    drawSection(a, at.x, polygon, cells, chosen, probe, layers);
    if (!$('tradIntegralView').hidden) drawEdgeIntegral($('tradIntegral'), edge, probe);
    if (!$('tradLayerView').hidden) {
      drawLayers(layers, polygon);
      $('tradAimRay').onclick = () => {
        const angles = polygon.edges.map(edge => edge.thetaA).sort((a, b) => a - b);
        let count = 0;
        let best = ray;
        for (let i = 1; i < angles.length; i++) {
          const angle = (angles[i - 1] + angles[i]) / 2;
          const n = T.rayLayers(polygon.edges, angle).filter(layer => layer.winding === 1).length;
          if (n > count) {
            count = n;
            best = degrees(angle);
          }
        }
        ray = best;
        rayLayer = -1;
        draw();
      };
    }
    if (!$('tradSumView').hidden) drawEdgeTable(polygon);
    drawProfile(a);
  }

  function updateSteps() {
    panel.querySelector('.trad-steps').replaceChildren(...steps[method].map((name, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-pressed', String(i === step));
      button.textContent = (i + 1) + '. ' + name;
      button.onclick = () => {
        stop();
        step = i;
        piece = 0;
        accumulated = false;
        updateSteps();
        panel.querySelector('.trad-steps').children[i].focus();
        draw();
      };
      return button;
    }));
  }

  function setStation(index) {
    stop();
    station = index;
    accumulated = false;
    draw();
  }

  panel.querySelectorAll('[data-trad-method]').forEach(button => {
    button.onclick = () => {
      stop();
      method = button.dataset.tradMethod;
      step = method === 'polygon' ? 0 : 1;
      piece = 0;
      accumulated = false;
      updateSteps();
      draw();
    };
  });
  $('tradBody').onchange = () => {
    stop();
    selected = +$('tradBody').value;
    piece = 0;
    accumulated = false;
    draw();
  };
  for (const id of ['tradDepth', 'tradAngle', 'tradSamples']) $(id).onchange = () => {
    stop();
    piece = 0;
    accumulated = false;
    draw();
  };
  $('tradFitSection').onchange = draw;
  $('tradShowResidual').onchange = draw;
  $('tradStation').oninput = () => setStation(+$('tradStation').value);
  $('tradEdgeProbe').oninput = () => {
    edgeProgress = +$('tradEdgeProbe').value / 100;
    draw();
  };
  $('tradEdgeTable').onclick = event => {
    const button = event.target.closest('button[data-edge]');
    if (!button) return;
    const index = +button.dataset.edge;
    pickPiece(index);
    $('tradEdgeTable').querySelector('[data-edge="' + index + '"]').focus();
  };
  $('tradRay').oninput = () => {
    stop();
    accumulated = false;
    ray = +$('tradRay').value;
    rayLayer = -1;
    draw();
  };
  function pickPiece(index) {
    stop();
    piece = index;
    accumulated = step === (method === 'plate' ? 3 : 4);
    draw();
  }

  $('tradPiece').onchange = () => pickPiece(+$('tradPiece').value);
  $('tradPrev').onclick = () => pickPiece(+$('tradPiece').options[$('tradPiece').selectedIndex - 1].value);
  $('tradNext').onclick = () => pickPiece(+$('tradPiece').options[$('tradPiece').selectedIndex + 1].value);
  $('tradPlay').onclick = () => {
    if (playing) { stop(); return; }
    const items = Array.from($('tradPiece').options, option => +option.value);
    let i = 0;
    accumulated = true;
    piece = items[i];
    draw();
    if (items.length <= 1) return;
    $('tradPlay').textContent = '暂停累加';
    playing = setInterval(() => {
      piece = items[++i];
      draw();
      if (i === items.length - 1) stop();
    }, Math.max(65, Math.min(520, 6000 / items.length)));
  };

  function chooseProfileStation(event) {
    const left = +profile.dataset.plotLeft;
    const right = +profile.dataset.plotRight;
    const offset = event.clientX - profile.getBoundingClientRect().left;
    const t = Math.max(0, Math.min(1, (offset - left) / (right - left)));
    const x=+profile.dataset.x1+t*(+profile.dataset.x2-profile.dataset.x1);
    setStation(nearestStation(analyze().pointsOnLine,x));
  }
  let profilePointer=null;
  profile.addEventListener('pointerdown',event=>{
    if(event.button!==0||!cache?.pointsOnLine.length)return;
    profilePointer=event.pointerId;profile.setPointerCapture(profilePointer);chooseProfileStation(event);
  });
  profile.addEventListener('pointermove',event=>{if(profilePointer===event.pointerId)chooseProfileStation(event);});
  for(const name of ['pointerup','pointercancel'])profile.addEventListener(name,()=>{profilePointer=null;});
  profile.addEventListener('click',chooseProfileStation);
  for(const [id,step] of [['tradStation',1],['tradRay',.5],['tradEdgeProbe',1]])$(id).addEventListener('wheel',event=>{
    if(!event.altKey)return;
    event.preventDefault();
    const slider=event.currentTarget;
    slider.value=+slider.value+Math.sign(-event.deltaY)*step;
    slider.dispatchEvent(new Event('input',{bubbles:true}));
  },{passive:false});


  section.addEventListener('click', event => {
    if (!picker || step < (method === 'plate' ? 2 : 1)) return;
    const { left, top } = section.getBoundingClientRect();
    const x = event.clientX - left;
    const y = event.clientY - top;
    const a = atStation(analyze());
    const { O, project, scale, bottom, margin, w } = picker;
    if (y <= O[1] || y > bottom || x < margin || x > w - margin) return;
    const theta = Math.atan2(y - O[1], x - O[0]);
    const at = a.pointsOnLine[station].x;
    if (method === 'plate') {
      const row = Math.floor((y - O[1]) / scale / a.depth) - a.plate.firstRow;
      const col = Math.floor(theta / T.radians(a.divisions));
      const index = step === 2 ? row * a.divisions + col : row;
      if (Array.from($('tradPiece').options).some(o => +o.value === index)) pickPiece(index);
      return;
    }
    if (step === 3) {
      stop();
      accumulated = false;
      ray = Math.min(179.999, Math.max(0.001, degrees(theta)));
      rayLayer = -1;
      draw();
      return;
    }
    let distance = 16;
    let index = -1;
    T.polygon(a.points, a.rho, at, a.height).edges.forEach(({ a: p, b: q }, i) => {
      const [ax, ay] = project(p[0] + at, p[1]);
      const [bx, by] = project(q[0] + at, q[1]);
      const dx = bx - ax;
      const dy = by - ay;
      const frac = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx ** 2 + dy ** 2)));
      const d = Math.hypot(x - ax - frac * dx, y - ay - frac * dy);
      if (d < distance) { index = i; distance = d; }
    });
    if (index >= 0) pickPiece(index);
  });

  updateSteps();
  new ResizeObserver(draw).observe(section);
  return {
    sync() {
      if (panel.hidden) { stop(); return; }
      const incoming = getModel();
      if (model !== incoming.state || selected == null || workspaceSelection !== incoming.selected) {
        stop();
        const previousBody = model?.bodies[selected]?.id;
        model = incoming.state;
        selected = workspaceSelection === incoming.selected ? model.bodies.findIndex(b => b.enabled && b.id === previousBody) : -1;
        workspaceSelection = incoming.selected;
        if (selected < 0) selected = model.bodies[incoming.selected]?.enabled ? incoming.selected : model.bodies.findIndex(b => b.enabled);
        accumulated = false;
      }
      draw();
    },
  };
};
