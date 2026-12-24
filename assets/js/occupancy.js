// Household size vs. bedroom size on the online Section 515 application.
//
// USDA occupancy limits (Katie Jenkins, 2026-11-19; decision Lewis 2026-11-30,
// application/reference/usda-occupancy-regs-2026-11-05.md): one-bedroom 1 to 2
// people, two-bedroom 2 to 4, three-bedroom 3 to 6.
//
// This file is the ONE place those limits and the applicant-facing wording
// live. The site build (site/lib/application-form.js) imports it to print the
// limits next to the bedroom question, and the browser loads it on the
// apply-online page to warn while the applicant fills the form in.
//
// It WARNS ONLY. Nothing here can stop a submission: 7 CFR 3560.154(f)(1) puts
// every application on the waiting list, and the office turns down one that
// does not fit, in writing. The Worker accepts these applications unchanged.
//
// Plain ES5 that sets a global, so it runs as a classic <script> in old
// browsers and as a side-effect import under Node (build + site/test).
(function (root) {
  var LIMITS = { 1: [1, 2], 2: [2, 4], 3: [3, 6] };

  // Limits for one bedroom count, or null when there is no rule for it
  // (a studio, or a size we have no number for). No rule means no warning.
  function limitsFor(beds) {
    var l = LIMITS[beds];
    return l ? { min: l[0], max: l[1] } : null;
  }

  function people(n) { return n === 1 ? '1 person' : n + ' people'; }
  function homeName(beds) { return beds + '-bedroom'; }
  function orList(items) {
    if (items.length <= 1) return items.join('');
    return items.slice(0, -1).join(', ') + ' or ' + items[items.length - 1];
  }

  // size: household members listed (>= 1).
  // picked: bedroom count the applicant picked, or null if none picked yet.
  // available: bedroom counts this property has (from its floor plans).
  // Returns { kind, ... } where kind is:
  //   'none'      no warning (fits, or nothing to check)
  //   'no-fit'    the household fits NO size this property has (strong warning)
  //   'wrong-size' it fits another size here, not the one picked (mild warning)
  // Always also returns blocksSubmit: false, so tests can say so out loud.
  function check(size, picked, available) {
    var sizes = [];
    for (var i = 0; i < (available || []).length; i++) {
      if (limitsFor(available[i])) sizes.push(available[i]);
    }
    sizes.sort(function (a, b) { return a - b; });
    var res = { kind: 'none', size: size, picked: picked, fits: [], blocksSubmit: false };
    if (!sizes.length || !(size >= 1)) return res;
    for (var j = 0; j < sizes.length; j++) {
      var l = limitsFor(sizes[j]);
      if (size >= l.min && size <= l.max) res.fits.push(sizes[j]);
    }
    if (!res.fits.length) {
      res.kind = 'no-fit';
      res.tooSmall = size < limitsFor(sizes[0]).min;
      res.min = limitsFor(sizes[0]).min;
      res.max = limitsFor(sizes[sizes.length - 1]).max;
      return res;
    }
    var pl = picked != null ? limitsFor(picked) : null;
    if (pl && (size < pl.min || size > pl.max)) {
      res.kind = 'wrong-size';
      res.pickedMin = pl.min;
      res.pickedMax = pl.max;
    }
    return res;
  }

  // The sentences under the bedroom question listing each size's limits.
  function limitLines(available) {
    var out = [];
    var sorted = (available || []).slice().sort(function (a, b) { return a - b; });
    for (var i = 0; i < sorted.length; i++) {
      var l = limitsFor(sorted[i]);
      if (l) out.push(homeName(sorted[i]) + ' home: ' + l.min + ' to ' + l.max + ' people');
    }
    return out;
  }
  var LIMITS_INTRO = 'How many people can live in each size of home here:';
  var COUNT_NOTE = 'Count everyone who will live in the home, including a baby you are expecting and a live-in aide.';

  // The warning, as an array of short paragraphs (plain text; the caller
  // escapes or uses textContent). Empty array when there is nothing to say.
  function messages(result, ctx) {
    ctx = ctx || {};
    var where = ctx.propertyName || 'this property';
    var call = 'If you have special circumstances, please call the office'
      + (ctx.phone ? ' at ' + ctx.phone : '') + '.';
    var tail = [
      'A baby you are expecting and a live-in aide count toward the size of home you need. If counting them brings you within the limits, this warning does not apply to you.',
      call,
      'You can still send your application.'
    ];
    if (!result || result.kind === 'none') return [];
    if (result.kind === 'no-fit') {
      return [
        'You listed ' + people(result.size) + '. That is ' + (result.tooSmall ? 'too few' : 'too many')
          + ' people for any home at ' + where + '. The homes here are for ' + result.min + ' to ' + result.max + ' people.',
        'If your household does not fit any home size here, the office will have to reject your application in writing.'
      ].concat(tail);
    }
    var fitNames = [];
    for (var i = 0; i < result.fits.length; i++) fitNames.push('a ' + homeName(result.fits[i]) + ' home');
    return [
      'Please check the size you picked. You listed ' + people(result.size) + '. A ' + homeName(result.picked)
        + ' home is for ' + result.pickedMin + ' to ' + result.pickedMax + ' people. A household of '
        + result.size + ' fits ' + orList(fitNames) + ' here.'
    ].concat(tail);
  }

  root.FMCOccupancy = {
    LIMITS: LIMITS,
    limitsFor: limitsFor,
    check: check,
    limitLines: limitLines,
    messages: messages,
    LIMITS_INTRO: LIMITS_INTRO,
    COUNT_NOTE: COUNT_NOTE
  };
})(typeof window !== 'undefined' ? window : globalThis);
