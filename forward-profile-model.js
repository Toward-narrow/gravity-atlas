/* Material intervals through a forward model, along the actual survey path. */
'use strict';
window.ForwardProfileModel = (() => {
  const P = window.ForwardPhysics;
  const EPS = 1e-8;

  function polygonColumn(points, x, bounds) {
    const [left, right] = bounds;
    if (x < left - EPS || x > right + EPS) return [];
    // At an outer vertical edge, take the limit from inside the polygon.
    const inset = Math.min(EPS, (right - left) / 4);
    x = Math.min(right - inset, Math.max(left + inset, x));
    const crossings = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      if ((a[0] > x) !== (b[0] > x)) crossings.push(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]));
    }
    crossings.sort((a, b) => a - b);
    const intervals = [];
    for (let i = 1; i < crossings.length; i += 2) {
      if (crossings[i] - crossings[i - 1] > EPS) intervals.push([crossings[i - 1], crossings[i]]);
    }
    return intervals;
  }

  function spatialColumn(body) {
    const bounds = P.bounds(body), [left, right, top, bottom] = bounds, cx = (left + right) / 2;
    const angle = body.yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    return (x, y) => {
      const dx = x - cx, dy = y - body.y;
      const localX = cx + c * dx + s * dy;
      const v = (c * dy - s * dx) / (body.sy / 2);
      if (Math.abs(v) > 1 || localX < left - EPS || localX > right + EPS) return [];
      if (body.kind === 'polygon') return polygonColumn(body.points, localX, bounds);
      if (body.kind === 'box') return [[top, bottom]];
      const u = (localX - body.x) / (body.sx / 2), radial = 1 - u * u - v * v;
      if (radial <= 0) return [];
      if (body.kind === 'cylinder') return [[top, bottom]];
      const half = body.sz / 2 * Math.sqrt(radial);
      return [[body.z - half, body.z + half]];
    };
  }

  function combineIntervals(intervals, overwrite) {
    if (!intervals.length) return [];
    const coords = [...new Set(intervals.flatMap(({top, bottom}) => [top, bottom]))].sort((a, b) => a - b);
    const bands = [];
    for (let i = 1; i < coords.length; i++) {
      const top = coords[i - 1], bottom = coords[i], z = (top + bottom) / 2;
      let value = 0;
      for (const item of intervals) {
        if (z > item.top && z < item.bottom) value = overwrite ? item.value : value + item.value;
      }
      if (Math.abs(value) <= EPS) continue;
      const prev = bands.at(-1);
      if (prev && prev.bottom === top && Math.abs(prev.value - value) < EPS) prev.bottom = bottom;
      else bands.push({top, bottom, value});
    }
    return bands;
  }

  function build(settings, contrast = body => body.rho - settings.background) {
    P.validate(settings);
    const stations = P.profileStations(settings);
    const overwrite = settings.dimension === 2 && settings.method === 'legacy';
    const geometry = settings.dimension === 2 ? P.resolvedOutlines(settings) : null;
    const sources = settings.bodies.flatMap((body, i) => {
      if (!body.enabled) return [];
      const value = contrast(body);
      if (!overwrite && !value) return [];
      if (!geometry) return [{value, intervals: spatialColumn(body)}];
      return geometry[i].map(points => {
        const bounds = P.bounds({kind: 'polygon', points});
        return {value, intervals: x => polygonColumn(points, x, bounds)};
      });
    });

    function position(distance) {
      let lo = 0, hi = stations.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (stations[mid].d > distance) hi = mid;
        else lo = mid;
      }
      const a = stations[lo], b = stations[hi];
      const fraction = b.d > a.d ? Math.max(0, Math.min(1, (distance - a.d) / (b.d - a.d))) : 0;
      return {x: a.x + fraction * (b.x - a.x), y: a.y + fraction * (b.y - a.y)};
    }
    const surface = (x) => settings.terrain ? P.groundAt(settings.terrain.points, x) : 0;
    function column(distance) {
      const {x,y}=position(distance);
      return columnAt(x,y);
    }
    function columnAt(x,y) {
      const ground = surface(x);
      const intervals = sources.flatMap(({value, intervals}) => intervals(x, y).flatMap(([top, bottom]) => {
        if (overwrite) top = Math.max(top, ground);
        return top < bottom ? [{top, bottom, value}] : [];
      }));
      return combineIntervals(intervals, overwrite);
    }

    return {
      dimension: settings.dimension,
      background: settings.background,
      method: settings.method,
      stations,
      groundAt: distance => surface(position(distance).x),
      column, columnAt
    };
  }

  return {build};
})();
