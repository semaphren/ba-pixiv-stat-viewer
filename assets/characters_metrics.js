/* Exact second-resolution, half-open event windows for the Characters viewer.
   No artwork identifiers or UI strings are required by this calculation layer. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.CharacterMetrics = api;
  if (typeof WorkerGlobalScope !== "undefined" && root instanceof WorkerGlobalScope) {
    let engine = null;
    root.onmessage = function (event) {
      const message = event.data;
      try {
        let result;
        if (message.type === "init") { engine = api.create(message.data); result = { ready: true }; }
        else if (!engine) throw new Error("Metrics data is not initialized");
        else if (message.type === "add") { engine.addEntities(message.entities); result = { ready: true }; }
        else if (message.type === "metrics") result = engine.allMetrics(message.context, message.ids);
        else if (message.type === "series") result = engine.series(message.entityId, message.context);
        else throw new Error("Unknown metrics request");
        root.postMessage({ id: message.id, result });
      } catch (error) { root.postMessage({ id: message.id, error: String(error.message || error) }); }
    };
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const DAY = 86400, OFFSET = 9 * 3600, EPSILON = 1e-8, MIN_SHARE_POSTS = 50;
  const MIN_MEAN_DAYS = 30;
  const meanEligible = (first, end) => first != null && end - first >= MIN_MEAN_DAYS * DAY;
  const halfUp = value => Math.floor(value + 0.5 + EPSILON);
  const midnight = value => Math.floor((value + OFFSET) / DAY) * DAY - OFFSET;
  function lowerBound(values, target) {
    let left = 0, right = values.length;
    while (left < right) { const middle = (left + right) >>> 1; if (values[middle] < target) left = middle + 1; else right = middle; }
    return left;
  }
  function ratingMatches(value, mode) { return mode === "all" || (mode === "safe" ? value === 0 : value > 0); }
  function empty(reason) { return { value: null, raw: null, start: null, end: null, eligible: false, reason }; }

  class Stream {
    constructor(times, indices, weights, origin) {
      this.times = times; this.indices = indices; this.origin = origin;
      this.length = indices ? indices.length : times.length;
      this.prefix = weights ? new Float64Array(this.length + 1) : null;
      if (weights) {
        let sum = 0, compensation = 0;
        for (let i = 0; i < weights.length; i++) {
          const increment = weights[i] - compensation, next = sum + increment;
          compensation = (next - sum) - increment; sum = next; this.prefix[i + 1] = sum;
        }
      }
    }
    at(index) { return this.origin + this.times[this.indices ? this.indices[index] : index]; }
    lower(value) {
      let left = 0, right = this.length;
      while (left < right) { const middle = (left + right) >>> 1; if (this.at(middle) < value) left = middle + 1; else right = middle; }
      return left;
    }
    between(left, right) { return this.prefix ? this.prefix[right] - this.prefix[left] : right - left; }
    sum(start, end) { return this.between(this.lower(start), this.lower(end)); }
  }

  // All constant-window runs on the integer-second grid. A post at t enters
  // [s,s+d) at s=t-d+1 and leaves at s=t+1. This includes off-post maxima.
  function changePoints(stream, duration, lower, upper) {
    const points = [lower];
    let leave = stream.lower(lower - 1), enter = stream.lower(lower + duration - 1);
    while (leave < stream.length || enter < stream.length) {
      const a = leave < stream.length ? stream.at(leave) + 1 : Infinity;
      const b = enter < stream.length ? stream.at(enter) - duration + 1 : Infinity;
      const point = Math.min(a, b);
      if (point > upper) break;
      if (point >= lower && point !== points[points.length - 1]) points.push(point);
      if (a === point) leave++;
      if (b === point) enter++;
    }
    return Float64Array.from(points);
  }

  class WindowIndex {
    constructor(game, duration, lower, upper) {
      this.points = changePoints(game, duration, lower, upper);
      this.denominators = new Uint32Array(this.points.length);
      let left = 0, right = 0;
      for (let i = 0; i < this.points.length; i++) {
        const start = this.points[i];
        while (left < game.length && game.at(left) < start) left++;
        while (right < game.length && game.at(right) < start + duration) right++;
        this.denominators[i] = right - left;
      }
      let size = 1; while (size < this.points.length) size *= 2;
      this.size = size;
      this.tree = new Uint32Array(size * 2).fill(0xffffffff);
      // Filter leaves before querying: an ineligible minimum must not hide a
      // later eligible denominator while the student numerator stays constant.
      for (let i = 0; i < this.denominators.length; i++) if (this.denominators[i] >= MIN_SHARE_POSTS) this.tree[size + i] = this.denominators[i];
      for (let i = size - 1; i > 0; i--) this.tree[i] = Math.min(this.tree[i * 2], this.tree[i * 2 + 1]);
    }
    minimum(left, right) {
      let start = left + this.size, end = right + this.size, value = 0xffffffff;
      while (start < end) {
        if (start & 1) value = Math.min(value, this.tree[start++]);
        if (end & 1) value = Math.min(value, this.tree[--end]);
        start >>>= 1; end >>>= 1;
      }
      if (value === 0xffffffff) return null;
      // Find the earliest leaf attaining this minimum inside the query.
      const locate = (node, a, b) => {
        if (b <= left || a >= right || this.tree[node] > value) return -1;
        if (b - a === 1) return a;
        const middle = (a + b) >>> 1, first = locate(node * 2, a, middle);
        return first < 0 ? locate(node * 2 + 1, middle, b) : first;
      };
      return { value, index: locate(1, 0, this.size) };
    }
    firstEligible(left, right) {
      const locate = (node, a, b) => {
        if (b <= left || a >= right || this.tree[node] === 0xffffffff) return -1;
        if (b - a === 1) return a;
        const middle = (a + b) >>> 1, first = locate(node * 2, a, middle);
        return first < 0 ? locate(node * 2 + 1, middle, b) : first;
      };
      const index = locate(1, 0, this.size);
      return index < 0 ? null : { value: this.denominators[index], index };
    }
  }

  class Engine {
    constructor(data) {
      this.times = data.times; this.ratings = data.ratings; this.isGame = data.isGame || null;
      this.origin = data.origin || 0;
      if (!this.times || !this.ratings || this.times.length !== this.ratings.length) throw new Error("Invalid shared timestamp/rating arrays");
      this.bounds = data.bounds || [this.origin + this.times[0], midnight(this.origin + this.times[this.times.length - 1]) + DAY];
      this.entities = new Map(); this.streams = new Map(); this.games = new Map(); this.windowCache = new Map(); this.resultsCache = new Map(); this.momentsCache = new Map();
      this.addEntities(data.entities || {});
    }
    addEntities(records) {
      this.resultsCache.clear(); this.momentsCache.clear();
      for (const [key, record] of Array.isArray(records) ? records.map(record => [record.id, record]) : Object.entries(records)) {
        if (!record.indices || (record.weights && record.indices.length !== record.weights.length)) throw new Error("Invalid entity event arrays: " + key);
        for (const bound of [record.observationStart, record.observationEnd]) if (bound != null && !Number.isInteger(bound)) throw new Error("Invalid entity observation bounds: " + key);
        if (record.observationStart != null && record.observationEnd != null && record.observationStart >= record.observationEnd) throw new Error("Invalid entity observation bounds: " + key);
        const id = record.id || key;
        this.entities.set(id, record);
        for (const mode of ["all", "safe", "adult"]) this.streams.delete(id + ":" + mode);
      }
    }
    context(input) {
      const from = input.from == null ? this.bounds[0] : +input.from;
      const to = input.to == null ? this.bounds[1] : +input.to;
      const nDays = input.nDays == null ? 30 : +input.nDays;
      const rating = input.rating || "all";
      if (!Number.isInteger(from) || !Number.isInteger(to) || from < this.bounds[0] || to > this.bounds[1] || from >= to) throw new Error("Invalid aggregation bounds");
      if (!Number.isInteger(nDays) || nDays < 1 || nDays > 10000) throw new Error("Window days must be a positive integer up to 10000");
      if (!["all", "safe", "adult"].includes(rating)) throw new Error("Invalid rating mode");
      return { from, to, nDays, rating };
    }
    first(id) {
      const record = this.entities.get(id);
      if (!record) throw new Error("Unknown entity: " + id);
      return record.firstTimestamp == null ? (record.indices.length ? this.origin + this.times[record.indices[0]] : null) : record.firstTimestamp;
    }
    observationBounds(id) {
      const record = this.entities.get(id);
      if (!record) throw new Error("Unknown entity: " + id);
      return [Math.max(this.bounds[0], record.observationStart == null ? this.bounds[0] : record.observationStart),
        Math.min(this.bounds[1], record.observationEnd == null ? this.bounds[1] : record.observationEnd)];
    }
    stream(id, rating) {
      const key = id + ":" + rating;
      if (this.streams.has(key)) return this.streams.get(key);
      const record = this.entities.get(id);
      if (!record) throw new Error("Unknown entity: " + id);
      let indices = record.indices, weights = record.weights;
      if (rating !== "all") {
        let count = 0;
        for (const index of indices) if (ratingMatches(this.ratings[index], rating)) count++;
        const selected = new Uint32Array(count), selectedWeights = weights ? new Float64Array(count) : null;
        let position = 0;
        for (let i = 0; i < indices.length; i++) if (ratingMatches(this.ratings[indices[i]], rating)) {
          selected[position] = indices[i]; if (weights) selectedWeights[position] = weights[i]; position++;
        }
        indices = selected; weights = selectedWeights;
      }
      const result = new Stream(this.times, indices, weights, this.origin);
      this.streams.set(key, result); return result;
    }
    game(rating) {
      if (!this.games.has(rating)) {
        let indices = null;
        if (rating !== "all" || this.isGame) {
          let count = 0;
          for (let i = 0; i < this.times.length; i++) if ((!this.isGame || this.isGame[i]) && ratingMatches(this.ratings[i], rating)) count++;
          indices = new Uint32Array(count);
          let position = 0;
          for (let i = 0; i < this.times.length; i++) if ((!this.isGame || this.isGame[i]) && ratingMatches(this.ratings[i], rating)) indices[position++] = i;
        }
        this.games.set(rating, new Stream(this.times, indices, null, this.origin));
      }
      return this.games.get(rating);
    }
    windowIndex(context, lower, upper) {
      const key = [context.rating, context.nDays, lower, upper].join(":");
      if (!this.windowCache.has(key)) {
        // Bound memory rather than accumulating every duration/range setting.
        if (this.windowCache.size >= 2) this.windowCache.delete(this.windowCache.keys().next().value);
        this.windowCache.set(key, new WindowIndex(this.game(context.rating), context.nDays * DAY, lower, upper));
      }
      return this.windowCache.get(key);
    }
    maximum(stream, duration, lower, upper, index) {
      const points = changePoints(stream, duration, lower, upper);
      let left = 0, right = 0, best = -1, answer = null;
      for (let i = 0; i < points.length; i++) {
        const start = points[i];
        while (left < stream.length && stream.at(left) < start) left++;
        while (right < stream.length && stream.at(right) < start + duration) right++;
        const number = stream.between(left, right);
        let actualStart = start, denominator = null, value = number;
        if (index) {
          const end = i + 1 < points.length ? points[i + 1] : upper + 1;
          let firstIndex = lowerBound(index.points, start);
          if (firstIndex === index.points.length || index.points[firstIndex] !== start) firstIndex--;
          const rangeStart = Math.max(0, firstIndex), rangeEnd = lowerBound(index.points, end);
          // When the numerator is zero every eligible denominator ties, so
          // choosing the minimum denominator would lose the earliest tie.
          const minimum = number === 0 ? index.firstEligible(rangeStart, rangeEnd) : index.minimum(rangeStart, rangeEnd);
          if (!minimum) continue;
          denominator = minimum.value; actualStart = Math.max(start, index.points[minimum.index]); value = 100 * number / denominator;
        }
        if (value > best + EPSILON) {
          best = value;
          answer = { value: index ? value : halfUp(number), raw: value, numerator: number, denominator,
            start: actualStart, end: actualStart + duration, eligible: true };
        }
      }
      return answer || empty(index ? "insufficient_game_posts" : "empty_denominator");
    }
    dailyMoments(id, rating, from, to) {
      const key = [id, rating, from, to].join(":");
      if (this.momentsCache.has(key)) return this.momentsCache.get(key);
      const stream = this.stream(id, rating), left = stream.lower(from), right = stream.lower(to);
      let squares = 0, compensation = 0, begin = left;
      // Zero days contribute to T implicitly. Retain only small moment records,
      // not a daily array for every identity/category/date selection.
      for (let end = left + 1; end <= right; end++) {
        if (end === right || midnight(stream.at(end)) !== midnight(stream.at(begin))) {
          const count = stream.between(begin, end), increment = count * count - compensation, next = squares + increment;
          compensation = (next - squares) - increment; squares = next; begin = end;
        }
      }
      const result = { total: stream.between(left, right), squares, days: Math.ceil((to - midnight(from)) / DAY) };
      if (this.momentsCache.size >= 512) this.momentsCache.delete(this.momentsCache.keys().next().value);
      this.momentsCache.set(key, result); return result;
    }
    metrics(id, input = {}, requestedMetric = null) {
      if (requestedMetric != null && !['total', 'mean', 'peak', 'first', 'share', 'peakMultiplier', 'uniformity', 'adultShare'].includes(requestedMetric)) throw new Error('Invalid requested metric');
      const context = this.context(input), cacheKey = [id, context.from, context.to, context.nDays, context.rating, requestedMetric || 'all'].join(":");
      if (this.resultsCache.has(cacheKey)) return this.resultsCache.get(cacheKey);
      const stream = this.stream(id, context.rating), first = this.first(id);
      const [observationStart, observationEnd] = this.observationBounds(id);
      const from = Math.max(context.from, observationStart), to = Math.min(context.to, observationEnd), observed = from < to;
      const total = observed ? stream.sum(from, to) : null, start = first == null ? null : Math.max(from, midnight(first));
      const days = !observed || start == null || start >= to ? 0 : Math.ceil((to - midnight(start)) / DAY);
      const result = { id, context, firstTimestamp: first, observationStart, observationEnd,
        total: observed ? { value: halfUp(total), raw: total, start: from, end: to, eligible: true } : empty("not_observed"),
        mean: !days ? empty("not_observed") : meanEligible(first, to)
          ? { value: total / days, raw: total / days, days, start, end: to, eligible: true }
          : { ...empty("insufficient_mean_age"), days, start, end: to },
        peak: empty("insufficient_coverage"), first: empty("insufficient_coverage"), share: empty("insufficient_coverage"),
        peakMultiplier: empty("not_observed"), uniformity: empty("not_observed") };
      {
        // Composition is independent of the selected counting category.
        const numerator = observed ? this.stream(id, "adult").sum(from, to) : 0;
        const denominator = observed ? this.stream(id, "all").sum(from, to) : 0;
        result.adultShare = observed && denominator > 0 ? { value: 100 * numerator / denominator, raw: 100 * numerator / denominator,
          numerator, denominator, start: from, end: to, eligible: true } : {...empty(observed ? "empty_denominator" : "not_observed"),denominator};
      }
      const duration = context.nDays * DAY;
      if (first != null && first >= observationStart && first + duration <= observationEnd) {
        const number = stream.sum(first, first + duration);
        result.first = { value: halfUp(number), raw: number, start: first, end: first + duration, eligible: true };
      }
      const lower = first == null ? to : Math.max(from, first), upper = to - duration;
      if (lower <= upper && (requestedMetric == null || ['peak', 'share'].includes(requestedMetric) || requestedMetric === 'peakMultiplier' && to - lower >= 2 * duration)) {
        result.peak = this.maximum(stream, duration, lower, upper, null);
        // Share index is common to all identities; querying a later first-date
        // lower bound simply excludes prior index points without rebuilding it.
        if (requestedMetric == null || requestedMetric === 'share') {
          const shared = this.windowIndex(context, context.from, context.to - duration);
          result.share = this.maximum(stream, duration, lower, upper, shared);
        }
        if (context.from <= first && result.first.eligible && result.first.end <= context.to && result.peak.value < result.first.value) throw new Error("Peak/fixed-start invariant failed: " + id);
      }
      if (lower < to && (requestedMetric == null || requestedMetric === 'peakMultiplier')) {
        const days = (to - lower) / DAY, observedTotal = stream.sum(lower, to);
        if (days < 2 * context.nDays) result.peakMultiplier = { ...empty("insufficient_peak_history"), start: lower, end: to, days, requiredDays: 2 * context.nDays };
        else {
          const baselineCount = Math.max(0, observedTotal - result.peak.raw), baselineDays = days - context.nDays;
          const details = { start: lower, end: to, days, peakStart: result.peak.start, peakEnd: result.peak.end,
            peakCount: result.peak.raw, peakDays: context.nDays, baselineCount, baselineDays };
          if (baselineCount <= EPSILON) result.peakMultiplier = { ...empty("empty_peak_baseline"), ...details };
          else {
            const peakMean = result.peak.raw / context.nDays, baselineMean = baselineCount / baselineDays, value = peakMean / baselineMean;
            result.peakMultiplier = { value, raw: value, eligible: true, ...details, peakMean, baselineMean };
          }
        }
      }
      if (lower < to && (requestedMetric == null || requestedMetric === 'uniformity')) {
        if (!meanEligible(first, to)) result.uniformity = { ...empty("insufficient_uniformity_age"), start: lower, end: to, days };
        else {
          const moments = this.dailyMoments(id, context.rating, lower, to);
          const details = { start: lower, end: to, days: moments.days, total: moments.total, sumSquared: moments.squares };
          if (!moments.squares) result.uniformity = { ...empty("empty_denominator"), ...details };
          else {
            const value = Math.min(1, moments.total * moments.total / (moments.days * moments.squares));
            result.uniformity = { value, raw: value, eligible: true, ...details };
          }
        }
      }
      if (this.resultsCache.size >= 2000) this.resultsCache.delete(this.resultsCache.keys().next().value);
      this.resultsCache.set(cacheKey, result);
      return result;
    }
    allMetrics(input = {}, ids, requestedMetric = null) { return (ids || Array.from(this.entities.keys())).map(id => this.metrics(id, input, requestedMetric)); }
    series(id, input = {}, requestedMetric = null) {
      if(requestedMetric!=null&&!['rolling24','rolling','rollingMean','cumulative','share'].includes(requestedMetric))throw Error('Invalid series metric');
      const want=key=>requestedMetric==null||key===requestedMetric;
      const context = this.context(input), stream = this.stream(id, context.rating), game = want('share')?this.game(context.rating):null;
      const [observationStart, observationEnd] = this.observationBounds(id);
      const duration = context.nDays * DAY;
      const count = Math.ceil((context.to - midnight(context.from)) / DAY);
      const ts = new Float64Array(count), rolling24 = [], rolling = [], rollingMean = [], cumulative = [], share = [];
      const sharePeakEligible = want('share') ? new Uint8Array(count) : null;
      for (let i = 0; i < count; i++) {
        const end = Math.min(midnight(context.from) + (i + 1) * DAY, context.to);
        ts[i] = end;
        const observed = end >= observationStart && end <= observationEnd;
        if(want('rolling24'))rolling24.push(observed && end - DAY >= observationStart ? stream.sum(end - DAY, end) : null);
        if(want('cumulative'))cumulative.push(observed ? stream.sum(observationStart, end) : null);
        if(want('rolling')||want('rollingMean')||want('share')){
          const valid=observed&&end-duration>=observationStart,number=valid?stream.sum(end-duration,end):null;
          if(want('rolling'))rolling.push(number);
          if(want('rollingMean'))rollingMean.push(valid?number/context.nDays:null);
          if(want('share')){const denominator=valid?game.sum(end-duration,end):0;share.push(denominator?100*number/denominator:null);sharePeakEligible[i]=denominator>=MIN_SHARE_POSTS?1:0;}
        }
      }
      return { id, context, ts, rolling24, rolling, rollingMean, cumulative, share, sharePeakEligible, observationStart, observationEnd,
        cumulativeOrigin: observationStart, sampleConvention: "UTC+9 day-end exclusive" };
    }
    seriesRanks(id, ids, input, metric) {
      const selected=this.series(id,input,metric),first=this.first(id),cohort=[...new Set(ids)];
      const ranks=Array.from(selected.ts,end=>cohort.includes(id)&&first!=null&&first<end?1:null),counts=Array(ranks.length).fill(0);
      for(let i=0;i<ranks.length;i++)if(selected[metric][i]==null)ranks[i]=null;
      for(const other of cohort){
        const candidate=other===id?selected:this.series(other,input,metric),start=this.first(other);
        for(let i=0;i<ranks.length;i++){
          const value=candidate[metric][i];
          if(start==null||start>=selected.ts[i]||value==null)continue;
          counts[i]++;
          if(ranks[i]!=null&&value>selected[metric][i]+EPSILON)ranks[i]++;
        }
      }
      return {id,ts:selected.ts,ranks,counts,metric,context:selected.context,selectedInCohort:cohort.includes(id)};
    }
  }
  return { create: data => new Engine(data), DAY, MIN_SHARE_POSTS, MIN_MEAN_DAYS, meanEligible, halfUp, lowerBound };
});
