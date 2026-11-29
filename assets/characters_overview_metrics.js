/* Overview calculations from the existing accepted, weighted event streams.
   UTC+9 day-end samples; no additional post data or network requests. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.CharacterOverviewMetrics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const DAY = 86400, OFFSET = 32400, EPSILON = 1e-8;
  const RATINGS = ['all', 'safe', 'adult'];
  const midnight = timestamp => Math.floor((timestamp + OFFSET) / DAY) * DAY - OFFSET;
  const dateString = timestamp => new Date((timestamp + OFFSET) * 1000).toISOString().slice(0, 10);
  function parseDay(day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) throw Error('Invalid overview date');
    const value = Date.parse(day + 'T00:00:00+09:00') / 1000;
    if (!Number.isFinite(value) || dateString(value) !== day) throw Error('Invalid overview date');
    return value;
  }
  function earliest(...dates) { return dates.filter(Boolean).sort()[0] || null; }
  function positive(value) { return Math.abs(value) < 1e-10 ? 0 : value; }

  class Overview {
    constructor(engine, catalog, metadata = {}) {
      if (!engine || !engine.entities || !catalog || !Array.isArray(catalog.characters)) throw Error('Invalid overview inputs');
      this.engine = engine; this.catalog = catalog; this.metadata = metadata;
      this.from = engine.bounds[0]; this.to = engine.bounds[1];
      if (midnight(this.from) !== this.from || midnight(this.to) !== this.to || this.to <= this.from) throw Error('Overview scope must contain complete UTC+9 calendar days');
      this.length = Math.round((this.to - this.from) / DAY);
      this.days = Array.from({ length: this.length }, (_, i) => dateString(this.from + i * DAY));
      this.ends = Float64Array.from(this.days, (_, i) => this.from + (i + 1) * DAY);
      this.characters = new Map(catalog.characters.map(character => [character.id, character]));
      this.members = catalog.characters.filter(character => character.enabled !== false).map(character => {
        const entityId = character.id;
        if (!engine.entities.has(entityId)) throw Error('Missing overview student stream: ' + entityId);
        return { id: character.id, entityId, playable: !!character.playable };
      });
      this.prefixes = new Map(); this.seriesCache = new Map(); this.windowCache = new Map(); this.topSetCache = new Map(); this.presenceCache = new Map();
    }
    settings(input = {}) {
      const metric = input.metric || 'cumulative', nDays = input.nDays == null ? 7 : +input.nDays;
      const basis = input.basis || 'pixiv';
      if (!['cumulative', 'rolling24', 'rolling', 'rollingMean'].includes(metric)) throw Error('Invalid overview metric');
      if (!Number.isInteger(nDays) || nDays < 1 || nDays > 365) throw Error('Overview window must be 1 to 365 days');
      if (!['pixiv', 'upper', 'min', 'release'].includes(basis)) throw Error('Invalid overview student date basis');
      return { metric, nDays, includeNPC: !!input.includeNPC, basis, seasonals: !!input.seasonals };
    }
    cohort(includeNPC) { return this.members.filter(member => includeNPC || member.playable); }
    // One shared prefix for the IP and one per whole-identity student. Prefixes
    // use raw correction weights, never rounded displayed student totals.
    prefix(entityId) {
      const key = entityId || '@game';
      if (this.prefixes.has(key)) return this.prefixes.get(key);
      const result = Object.fromEntries(RATINGS.map(rating => [rating, new Float64Array(this.length + 1)]));
      const stream = entityId ? this.engine.stream(entityId, 'all') : this.engine.game('all');
      const bounds = entityId ? this.engine.observationBounds(entityId) : [this.from, this.to];
      const first = entityId ? this.engine.first(entityId) : this.from;
      const lower = Math.max(this.from, bounds[0], first == null ? this.to : first), upper = Math.min(this.to, bounds[1]);
      for (let i = stream.lower(lower); i < stream.length; i++) {
        const timestamp = stream.at(i);
        if (timestamp >= upper) break;
        const day = Math.floor((timestamp - this.from) / DAY) + 1;
        const sourceIndex = stream.indices ? stream.indices[i] : i;
        const rating = this.engine.ratings[sourceIndex] === 0 ? 'safe' : 'adult';
        const weight = stream.between(i, i + 1);
        result.all[day] += weight; result[rating][day] += weight;
      }
      for (const rating of RATINGS) {
        let sum = 0, compensation = 0;
        for (let day = 1; day <= this.length; day++) {
          const increment = result[rating][day] - compensation, next = sum + increment;
          compensation = (next - sum) - increment; sum = next; result[rating][day] = sum;
        }
      }
      this.prefixes.set(key, result); return result;
    }
    windows(nDays, includeNPC) {
      const key = nDays + ':' + includeNPC;
      if (this.windowCache.has(key)) return this.windowCache.get(key);
      const cohort = this.cohort(includeNPC), sums = {}, squares = {}, effective = {};
      for (const rating of RATINGS) {
        sums[rating] = new Float64Array(this.length); squares[rating] = new Float64Array(this.length);
      }
      for (const member of cohort) {
        const prefix = this.prefix(member.entityId), first = this.engine.first(member.entityId);
        for (let day = nDays; day <= this.length; day++) {
          if (first == null || first >= this.ends[day - 1]) continue;
          for (const rating of RATINGS) {
            const value = positive(prefix[rating][day] - prefix[rating][day - nDays]);
            sums[rating][day - 1] += value; squares[rating][day - 1] += value * value;
          }
        }
      }
      for (const rating of RATINGS) effective[rating] = Array.from(sums[rating], (value, day) =>
        day + 1 >= nDays && squares[rating][day] > 0 ? value * value / squares[rating][day] : null);
      const result = { effective, cohortSize: cohort.length };
      if (this.windowCache.size >= 4) this.windowCache.delete(this.windowCache.keys().next().value);
      this.windowCache.set(key, result); return result;
    }
    fallbackStudents() {
      return this.members.map(member => {
        const character = this.characters.get(member.id), first = this.engine.first(member.id === 'kei' && this.engine.entities.has('kei_whole') ? 'kei_whole' : member.entityId);
        const pixiv = first == null ? null : dateString(first), upper = member.id === 'kei' ?
          earliest(character.upper?.date, character.costumes?.find(costume => costume.id === 'kei_past')?.upper?.date) : character.upper?.date || null;
        return { ...member, characterId: member.id, names: character.names,
          dates: { pixiv, upper, min: earliest(pixiv, upper), release: character.release || null } };
      });
    }
    counts(settings) {
      const source = settings.seasonals ? this.metadata.countUnits : (this.metadata.students || this.fallbackStudents());
      if (!Array.isArray(source)) throw Error('Missing overview official costume count units');
      const known = [], missingUnits = [], ids = new Set();
      for (const unit of source) {
        const character = this.characters.get(unit.characterId || unit.id);
        if (!character || character.enabled === false || (!settings.includeNPC && !character.playable)) continue;
        if (ids.has(unit.id)) throw Error('Duplicate overview count unit: ' + unit.id);
        ids.add(unit.id);
        const date = unit.dates?.[settings.basis];
        if (date == null) { missingUnits.push(unit); continue; }
        known.push(parseDay(date));
      }
      known.sort((a, b) => a - b);
      let count = 0;
      const students = Array.from(this.ends, end => { while (count < known.length && known[count] < end) count++; return count; });
      return { students, missingUnits };
    }
    series(input = {}) {
      const settings = this.settings(input), key = JSON.stringify(settings);
      if (this.seriesCache.has(key)) return this.seriesCache.get(key);
      const prefix = this.prefix(null), posts = {}, n = settings.metric === 'rolling24' ? 1 : settings.nDays;
      for (const rating of RATINGS) posts[rating] = Array.from(this.ends, (_, day) => {
        const end = day + 1;
        if (settings.metric === 'cumulative') return prefix[rating][end];
        if (end < n) return null;
        const value = positive(prefix[rating][end] - prefix[rating][end - n]);
        return settings.metric === 'rollingMean' ? value / n : value;
      });
      const windows = this.windows(settings.nDays, settings.includeNPC), counts = this.counts(settings);
      const result = { days: this.days, ends: this.ends, posts, effective: windows.effective,
        students: counts.students, missingUnits: counts.missingUnits, cohortSize: windows.cohortSize };
      if (this.seriesCache.size >= 4) this.seriesCache.delete(this.seriesCache.keys().next().value);
      this.seriesCache.set(key, result); return result;
    }
    rankedRows(index, nDays, cohort, rating) {
      const end = this.ends[index - 1], rows = [];
      for (const member of cohort) {
        const first = this.engine.first(member.entityId);
        if (first == null || first >= end) continue;
        const prefix = this.prefix(member.entityId)[rating], raw = positive(prefix[index] - prefix[index - nDays]);
        rows.push({ id: member.id, entityId: member.entityId, value: raw, raw, rank: null });
      }
      rows.sort((a, b) => b.raw - a.raw || a.id.localeCompare(b.id));
      for (let i = 0; i < rows.length; i++) rows[i].rank = i && Math.abs(rows[i].raw - rows[i - 1].raw) <= EPSILON ? rows[i - 1].rank : i + 1;
      return rows;
    }
    selectRows(rows, effective) {
      const targetCount = Math.min(rows.length, Math.floor(effective + 0.5)), threshold = rows[targetCount - 1]?.raw;
      return { targetCount, rows: threshold == null ? [] : rows.filter(row => row.raw + EPSILON >= threshold) };
    }
    presencePrefixes(input = {}) {
      const { nDays, includeNPC } = this.settings(input), rating = input.rating || 'all';
      if (!RATINGS.includes(rating)) throw Error('Invalid presence rating');
      const key = JSON.stringify([nDays, includeNPC, rating]);
      if (this.presenceCache.has(key)) return this.presenceCache.get(key);
      const cohort = this.cohort(includeNPC), effective = this.windows(nDays, includeNPC).effective[rating];
      const evaluated = new Uint32Array(this.length + 1), selected = new Map(cohort.map(member => [member.id, new Uint32Array(this.length + 1)])), contributions = new Map(cohort.map(member => [member.id, new Float64Array(this.length + 1)])), thresholds = new Float64Array(this.length).fill(NaN), setTotals = new Float64Array(this.length);
      // Rank the cohort once per day, rather than once per student per day.
      for (let index = nDays; index <= this.length; index++) {
        if (effective[index - 1] == null) continue;
        evaluated[index] = 1;
        const selection = this.selectRows(this.rankedRows(index, nDays, cohort, rating), effective[index - 1]), rows = selection.rows;
        thresholds[index - 1] = rows.at(-1)?.raw ?? NaN;
        const denominator = rows.reduce((sum, row) => sum + row.raw, 0);
        setTotals[index - 1] = denominator;
        for (const row of rows) { selected.get(row.id)[index] = 1; contributions.get(row.id)[index] = 100 * row.raw / denominator; }
      }
      for (const prefix of [evaluated, ...selected.values()]) for (let index = 1; index <= this.length; index++) prefix[index] += prefix[index - 1];
      for (const prefix of contributions.values()) {
        let sum = 0, compensation = 0;
        for (let index = 1; index <= this.length; index++) { const increment = prefix[index] - compensation, next = sum + increment; compensation = (next - sum) - increment; sum = next; prefix[index] = sum; }
      }
      const result = { evaluated, selected, contributions, thresholds, setTotals, comparisons: new Map() };
      if (this.presenceCache.size >= 2) this.presenceCache.delete(this.presenceCache.keys().next().value);
      this.presenceCache.set(key, result); return result;
    }
    groupPresenceValue(members, input = {}, includeNPC = false) {
      const context = this.engine.context(input), prefix = this.presencePrefixes({ nDays: context.nDays, includeNPC, rating: context.rating });
      // Ordinary forms inherit student-level membership; count each parent once.
      const cohort = new Set(this.cohort(includeNPC).map(member => member.id)), unique = new Map();
      for (const member of members) {
        if (!cohort.has(member.id) || unique.has(member.id)) continue;
        const scopes = member.scopes || [member.id], entityId = member.id === 'kei' ?
          scopes.includes('kei_whole') || scopes.includes('kei') && scopes.includes('kei_past') ? 'kei_whole' : scopes[0] : member.id;
        const first = this.engine.first(entityId), bounds = this.engine.observationBounds(entityId);
        if (entityId !== member.id) this.presenceComparison(entityId, context, includeNPC);
        unique.set(member.id, { id: member.id, first, bounds, selected: entityId === member.id ? prefix.selected.get(member.id) : prefix.comparisons.get(entityId).selected });
      }
      const records = [...unique.values()];
      const left = Math.max(0, Math.ceil((context.from - this.from) / DAY)), right = Math.min(this.length, Math.floor((context.to - this.from) / DAY));
      let sum = 0, days = 0, firstDay = null, lastDay = null;
      for (let day = left; day < right; day++) {
        const index = day + 1, end = this.ends[day];
        if (prefix.evaluated[index] === prefix.evaluated[day]) continue;
        const available = records.filter(member => member.first != null && member.first < end && end > member.bounds[0] && end <= member.bounds[1]);
        if (!available.length) continue;
        const count = available.reduce((sum, member) => sum + member.selected[index] - member.selected[day], 0);
        // Normalize within this group each day, then weight evaluable days equally.
        sum += 100 * count / available.length; days++;
        if (firstDay == null) firstDay = day;
        lastDay = index;
      }
      const eligible = days > 0, value = eligible ? sum / days : null;
      return { raw: value, value, eligible, days, start: eligible ? this.from + firstDay * DAY : null, end: eligible ? this.from + lastDay * DAY : null, reason: eligible ? null : unique.size ? 'no_evaluable_days' : 'outside_cohort' };
    }
    presenceSummary(input = {}, includeNPC = false) {
      const context = this.engine.context(input), prefix = this.presencePrefixes({ nDays: context.nDays, includeNPC, rating: context.rating });
      const result = new Map();
      for (const member of this.members) {
        result.set(member.id, this.presenceValue(member.entityId, context, prefix, prefix.selected.get(member.id)));
      }
      return result;
    }
    presenceValue(entityId, context, prefix, own) {
      const first = this.engine.first(entityId), bounds = this.engine.observationBounds(entityId);
      const start = Math.max(context.from, midnight(bounds[0]), first == null ? context.to : midnight(first)), end = Math.min(context.to, bounds[1]);
      const left = Math.max(0, Math.min(this.length, Math.ceil((start - this.from) / DAY))), right = Math.max(left, Math.min(this.length, Math.floor((end - this.from) / DAY)));
      const days = own ? prefix.evaluated[right] - prefix.evaluated[left] : 0, insideDays = own ? own[right] - own[left] : 0;
      const eligible = days > 0, value = eligible ? 100 * insideDays / days : null;
      return { value, raw: value, eligible, days, insideDays, start: eligible ? this.from + left * DAY : null, end: eligible ? this.from + right * DAY : null,
        reason: eligible ? null : own ? 'no_evaluable_days' : 'outside_cohort' };
    }
    contributionSummary(input = {}, includeNPC = false) {
      const context = this.engine.context(input), prefix = this.presencePrefixes({ nDays: context.nDays, includeNPC, rating: context.rating }), result = new Map();
      for (const member of this.members) result.set(member.id, this.contributionValue(member.entityId, context, prefix, prefix.selected.get(member.id), prefix.contributions.get(member.id)));
      return result;
    }
    contributionValue(entityId, context, prefix, own, weighted) {
      const metric = this.presenceValue(entityId, context, prefix, own);
      if (!metric.eligible) return metric;
      const left = Math.round((metric.start - this.from) / DAY), right = Math.round((metric.end - this.from) / DAY), value = positive(weighted[right] - weighted[left]) / metric.days;
      return { ...metric, value, raw: value };
    }
    presenceComparison(entityId, input = {}, includeNPC = false) {
      if (!['kei_past', 'kei_whole'].includes(entityId) || !this.engine.entities.has(entityId)) throw Error('Invalid inclusion comparison');
      const context = this.engine.context(input), prefix = this.presencePrefixes({ nDays: context.nDays, includeNPC, rating: context.rating });
      if (!prefix.comparisons.has(entityId)) {
        const own = new Uint32Array(this.length + 1), weighted = new Float64Array(this.length + 1), counts = this.prefix(entityId)[context.rating], current = this.prefix('kei')[context.rating], currentSelection = prefix.selected.get('kei'), first = this.engine.first(entityId), bounds = this.engine.observationBounds(entityId);
        // Compare with the fixed base-set cutoff; never add this scope to E or its denominator.
        for (let index = context.nDays; index <= this.length; index++) {
          const end = this.ends[index - 1], threshold = prefix.thresholds[index - 1];
          const value = positive(counts[index] - counts[index - context.nDays]);
          if (first != null && first < end && end <= bounds[1] && Number.isFinite(threshold) && value + EPSILON >= threshold) {
            own[index] = 1;
            const currentValue = currentSelection && currentSelection[index] > currentSelection[index - 1] ? positive(current[index] - current[index - context.nDays]) : 0;
            weighted[index] = 100 * value / (prefix.setTotals[index - 1] - currentValue + value);
          }
        }
        for (let index = 1; index <= this.length; index++) own[index] += own[index - 1];
        let sum = 0, compensation = 0;
        for (let index = 1; index <= this.length; index++) { const increment = weighted[index] - compensation, next = sum + increment; compensation = (next - sum) - increment; sum = next; weighted[index] = sum; }
        prefix.comparisons.set(entityId, { selected: own, contribution: weighted });
      }
      return this.presenceValue(entityId, context, prefix, prefix.comparisons.get(entityId).selected);
    }
    contributionComparison(entityId, input = {}, includeNPC = false) {
      this.presenceComparison(entityId, input, includeNPC);
      const context = this.engine.context(input), prefix = this.presencePrefixes({ nDays: context.nDays, includeNPC, rating: context.rating }), comparison = prefix.comparisons.get(entityId);
      return this.contributionValue(entityId, context, prefix, comparison.selected, comparison.contribution);
    }
    topSetSeries(input = {}) {
      const { nDays, includeNPC } = this.settings({ nDays: input.nDays, includeNPC: input.includeNPC });
      const rating = input.rating || 'all', characterId = input.characterId;
      if (!RATINGS.includes(rating)) throw Error('Invalid top-set rating');
      const member = this.members.find(row => row.id === characterId);
      if (!member) throw Error('Unavailable top-set student');
      const key = JSON.stringify([characterId, nDays, includeNPC, rating]);
      if (this.topSetCache.has(key)) return this.topSetCache.get(key);
      const cohort = this.cohort(includeNPC), selectedInCohort = cohort.some(row => row.id === characterId);
      const empty = () => new Float64Array(this.length).fill(NaN);
      // 0: not evaluable; 1: outside; 2: inside. Never turn missing into false.
      const result = { ts: this.ends, characterId, entityId: member.entityId, nDays, rating, selectedInCohort,
        membership: new Uint8Array(this.length), share: empty(), studentPosts: empty(), setPosts: empty(), effective: empty(),
        ranks: new Uint16Array(this.length), counts: new Uint16Array(this.length), selectedCount: new Uint16Array(this.length) };
      if (selectedInCohort) {
        const effective = this.windows(nDays, includeNPC).effective[rating];
        for (let index = nDays; index <= this.length; index++) {
          const day = index - 1;
          if (effective[day] == null) continue;
          const rows = this.rankedRows(index, nDays, cohort, rating), selected = this.selectRows(rows, effective[day]).rows;
          const own = rows.find(row => row.id === characterId), inside = selected.some(row => row.id === characterId);
          const denominator = selected.reduce((sum, row) => sum + row.raw, 0);
          result.counts[day] = rows.length; result.setPosts[day] = denominator; result.effective[day] = effective[day]; result.selectedCount[day] = selected.length;
          if (!own) continue;
          result.membership[day] = inside ? 2 : 1; result.ranks[day] = own.rank; result.studentPosts[day] = own.raw;
          if (inside && denominator > 0) result.share[day] = 100 * own.raw / denominator;
        }
      }
      if (this.topSetCache.size >= 4) this.topSetCache.delete(this.topSetCache.keys().next().value);
      this.topSetCache.set(key, result); return result;
    }
    cards(input = {}) {
      const settings = this.settings(input), day = input.day, startOfDay = parseDay(day), end = startOfDay + DAY;
      if (startOfDay < this.from || end > this.to) throw Error('Overview selection is outside the collected period');
      const rating = input.rating || 'all';
      if (!RATINGS.includes(rating)) throw Error('Invalid overview rating');
      const cohort = this.cohort(settings.includeNPC), index = Math.round((end - this.from) / DAY), start = end - settings.nDays * DAY;
      const result = { day, start, end, effective: null, targetCount: 0, actualCount: 0, rows: [], cohortSize: cohort.length };
      if (start < this.from) return result;
      const effective = this.windows(settings.nDays, settings.includeNPC).effective[rating][index - 1];
      if (effective == null) return result;
      const rows = this.rankedRows(index, settings.nDays, cohort, rating), selection = this.selectRows(rows, effective);
      const targetCount = selection.targetCount, selected = selection.rows;
      return { ...result, effective, targetCount, actualCount: selected.length, rows: selected };
    }
  }
  return { create: (engine, catalog, metadata) => new Overview(engine, catalog, metadata) };
});
