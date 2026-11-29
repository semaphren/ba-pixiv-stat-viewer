/* Descriptive, equal-weight OLS with an intercept. Presentation never rounds
   inputs or fitted coefficients. No inferential tests are performed here.
   Formula reference: NIST/SEMATECH e-Handbook, section 4.4.3.1. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.CharacterRelationsMath = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function extent(values) {
    let min = Infinity, max = -Infinity;
    for (const value of values || []) {
      if (!Number.isFinite(value)) continue;
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    if (min === Infinity) return [0, 1];
    // Computing the scaled terms separately also handles max - min overflow.
    const padding = min === max ? Math.max(Math.abs(min) * .1, 1) : max * .1 - min * .1;
    // Only saturate unrepresentable floating-point bounds, never at zero.
    return [Math.max(-Number.MAX_VALUE, min - padding), Math.min(Number.MAX_VALUE, max + padding)];
  }

  function regress(points) {
    const valid = [];
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (const point of points || []) {
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      valid.push(point);
      xMin = Math.min(xMin, point.x); xMax = Math.max(xMax, point.x);
      yMin = Math.min(yMin, point.y); yMax = Math.max(yMax, point.y);
    }
    const n = valid.length;
    const unavailable = reason => ({ n, slope: null, intercept: null, r2: null, reason });
    if (n < 2) return unavailable("insufficient_points");
    if (xMin === xMax) return unavailable("constant_x");
    if (yMin === yMax) return { n, slope: 0, intercept: yMin, r2: null, reason: "constant_y" };
    // Shift before scaling so a large common offset does not erase small
    // differences. Half-sums avoid overflow when the finite range is enormous.
    const originX = xMin / 2 + xMax / 2, originY = yMin / 2 + yMax / 2;
    const xScale = Math.max(Math.abs(xMin - originX), Math.abs(xMax - originX));
    const yScale = Math.max(Math.abs(yMin - originY), Math.abs(yMax - originY));
    let meanX = 0, meanY = 0, count = 0;
    for (const point of valid) {
      count++;
      meanX += ((point.x - originX) / xScale - meanX) / count;
      meanY += ((point.y - originY) / yScale - meanY) / count;
    }
    // A centered second pass avoids subtracting two large raw-square sums.
    // Compensated sums reduce loss when many small terms follow a large one.
    let xx = 0, xy = 0, yy = 0, cx = 0, cc = 0, cy = 0;
    for (const point of valid) {
      const dx = (point.x - originX) / xScale - meanX, dy = (point.y - originY) / yScale - meanY;
      let term = dx * dx - cx, next = xx + term;
      cx = (next - xx) - term; xx = next;
      term = dx * dy - cc; next = xy + term;
      cc = (next - xy) - term; xy = next;
      term = dy * dy - cy; next = yy + term;
      cy = (next - yy) - term; yy = next;
    }
    if (!(xx > 0)) return unavailable("constant_x");
    if (!(yy > 0)) return { n, slope: 0, intercept: originY + meanY * yScale, r2: null, reason: "constant_y" };
    const normalizedSlope = xy / xx;
    const scaleRatio = yScale / xScale;
    const slope = Number.isFinite(scaleRatio) ? normalizedSlope * scaleRatio : normalizedSlope / xScale * yScale;
    const intercept = originY - slope * originX + (meanY - normalizedSlope * meanX) * yScale;
    if (!Number.isFinite(slope) || !Number.isFinite(intercept)) return unavailable("numeric_overflow");
    const correlation = xy / Math.sqrt(xx) / Math.sqrt(yy);
    const r2 = Math.min(1, Math.max(0, correlation * correlation));
    return { n, slope: Object.is(slope, -0) ? 0 : slope, intercept: Object.is(intercept, -0) ? 0 : intercept, r2 };
  }

  function regressions(points, mode = "all") {
    if (mode === "all") return [{ kind: "all", ...regress(points) }];
    if (mode !== "separate") throw new RangeError("Unknown regression grouping mode");
    const groups = new Map([ ["playable", []], ["npc", []], ["seasonal", []] ]);
    for (const point of points || []) {
      if (point && groups.has(point.kind)) groups.get(point.kind).push(point);
    }
    return [...groups].filter(([, group]) => group.length).map(([kind, group]) => ({ kind, ...regress(group) }));
  }

  return Object.freeze({ extent, regress, regressions });
});
