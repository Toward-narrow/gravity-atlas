/* Classical gravity of a cross-section with infinite strike. Depth is positive down. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./forward-physics.js'));
  else root.Traditional2D = factory(root.ForwardPhysics);
})(globalThis, function (physics) {
  'use strict';

  const factor = 2 * physics.G * 1e5; // multiply by kg/m³ and metres to obtain mGal
  const radians = divisions => Math.PI / divisions;

  function polygon(points, rho, x, height) {
    // Positive shoelace area is clockwise on the depth-down section.
    const ordered = physics.area(points) < 0 ? [points[0], ...points.slice(1).reverse()] : points;
    const vertices = ordered.map(([px, pz]) => [px - x, pz + height]);
    let total = 0;
    const edges = vertices.map((a, i) => {
      const b = vertices[(i + 1) % vertices.length];
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const cross = a[0] * b[1] - a[1] * b[0];
      const thetaA = Math.atan2(a[1], a[0]);
      const thetaB = Math.atan2(b[1], b[0]);
      const angle = Math.atan2(cross, a[0] * b[0] + a[1] * b[1]);
      const rA = Math.hypot(...a);
      const rB = Math.hypot(...b);
      const logRatio = Math.log1p((dx * (a[0] + b[0]) + dz * (a[1] + b[1])) / rA ** 2) / 2;
      const integral = cross / (dx ** 2 + dz ** 2) * (-dx * angle + dz * logRatio);
      const value = factor * rho * integral;
      total += value;
      return { a, b, dx, dz, cross, thetaA, thetaB, angle, rA, rB, logRatio, integral, value, total };
    });
    return { edges, total };
  }

  function horizontalRuns(points, z) {
    const cuts = [];
    points.forEach(([x1, z1], i) => {
      const [x2, z2] = points[(i + 1) % points.length];
      // Half-open intervals count a vertex once when the line passes through it.
      if ((z1 <= z && z < z2) || (z2 <= z && z < z1)) {
        cuts.push(x1 + (x2 - x1) * (z - z1) / (z2 - z1));
      }
    });
    return cuts.sort((a, b) => a - b);
  }

  function preparePlate(points, height, depthStep, divisions, samples) {
    const minDepth = Math.min(...points.map(point => point[1])) + height;
    const maxDepth = Math.max(...points.map(point => point[1])) + height;
    const firstRow = Math.floor(minDepth / depthStep);
    const endRow = Math.ceil(maxDepth / depthStep);
    const sampleAngle = radians(divisions) / samples;
    const rows = Array.from({ length: endRow - firstRow }, (_, i) => {
      const row = firstRow + i;
      return Array.from({ length: samples }, (_, k) => {
        const depth = (row + (k + 0.5) / samples) * depthStep;
        return { depth, cuts: horizontalRuns(points, depth - height) };
      });
    });
    return { rows, firstRow, depthStep, divisions, samples, sampleAngle };
  }

  function sampleColumn(depth, edge, x, angle) {
    return Math.ceil(Math.atan2(depth, edge - x) / angle - 0.5);
  }

  function cellSamples(plate, x, row, column) {
    const { samples, sampleAngle, firstRow, rows } = plate;
    return rows[row - firstRow].flatMap(({ depth, cuts }) => {
      const ranges = [];
      for (let j = 0; j < cuts.length; j += 2) {
        ranges.push([sampleColumn(depth, cuts[j + 1], x, sampleAngle), sampleColumn(depth, cuts[j], x, sampleAngle)]);
      }
      return Array.from({ length: samples }, (_, i) => {
        const index = column * samples + i;
        const angle = (index + 0.5) * sampleAngle;
        return { xi: depth / Math.tan(angle), depth, inside: ranges.some(([lo, hi]) => lo <= index && index < hi) };
      });
    });
  }

  function plateAt(plate, rho, x, details = false) {
    const { rows, firstRow, depthStep, divisions, samples, sampleAngle } = plate;
    const columns = divisions * samples;
    const perCell = samples ** 2;
    const cellValue = factor * rho * depthStep * radians(divisions);
    const cells = details ? new Uint16Array(rows.length * divisions) : null;
    let hits = 0;
    rows.forEach((slices, row) => {
      for (const { depth, cuts } of slices) {
        for (let j = 0; j < cuts.length; j += 2) {
          // Theta grows from right to left in the cross-section. Count sample centres in [lo, hi).
          const lo = Math.max(0, sampleColumn(depth, cuts[j + 1], x, sampleAngle));
          const hi = Math.min(columns, sampleColumn(depth, cuts[j], x, sampleAngle));
          hits += hi - lo;
          if (cells) {
            for (let col = Math.floor(lo / samples); col < Math.ceil(hi / samples); col++) {
              cells[row * divisions + col] += Math.min(hi, (col + 1) * samples) - Math.max(lo, col * samples);
            }
          }
        }
      }
    });
    return { firstRow, cells, equivalent: hits / perCell, cellValue, total: hits / perCell * cellValue };
  }

  function rayIntersection(edge, theta) {
    const sin = Math.sin(theta);
    const cos = Math.cos(theta);
    const denominator = edge.dz * cos - edge.dx * sin;
    if (!denominator || !edge.cross) return null;
    const r = edge.cross / denominator;
    return { xi: r * cos, z: r * sin, r, denominator };
  }

  function rayLayers(edges, theta) {
    const crossings = edges.flatMap((edge, index) => {
      if (theta < Math.min(edge.thetaA, edge.thetaB) || theta >= Math.max(edge.thetaA, edge.thetaB)) return [];
      const hit = rayIntersection(edge, theta);
      return hit ? [{ z: hit.z, sign: Math.sign(edge.angle), index }] : [];
    }).sort((a, b) => a.z - b.z);
    let top = 0;
    const active = new Map(crossings.map(hit => [hit.index, hit.sign]));
    const layers = [];
    for (const hit of crossings) {
      if (hit.z - top > 1e-8) {
        const positive = [];
        const negative = [];
        for (const [index, sign] of active) (sign > 0 ? positive : negative).push(index);
        layers.push({ top, bottom: hit.z, winding: positive.length - negative.length, positive, negative });
      }
      active.delete(hit.index);
      top = hit.z;
    }
    return layers;
  }

  return { factor, radians, polygon, preparePlate, plateAt, cellSamples, rayIntersection, rayLayers };
});
