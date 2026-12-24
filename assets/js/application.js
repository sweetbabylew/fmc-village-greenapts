// The online application (/apply-online/). First the rules that need no page, set
// as window.FMCApplication so site/test can run them under plain Node; then the
// blocks that work the page, each on its own.
(function (root) {
  function saysNA(v) { return /^(n\.?\/?a\.?|not applicable)$/i.test(String(v == null ? '' : v).trim()); }

  // Words (or a zero) an applicant uses for "nothing to list here".
  function saysNone(v) {
    return /^(n\.?\/?a\.?|no|none|nothing|zero|no income|not applicable|\$?0+(\.0*)?)$/i.test(String(v == null ? '' : v).trim());
  }

  // A dollar amount as typed ("$1,250.5") to the way it is filed ("1250.50"),
  // or null when it is not one. Three figures after the point are refused, not
  // rounded: "1.250" is how some people write 1,250.
  function moneyValue(v) {
    var s = String(v == null ? '' : v).replace(/[$\s]/g, '');
    if (!/^(\d{1,3}(,\d{3})+|\d*)(\.\d{0,2})?$/.test(s) || !/\d/.test(s)) return null;
    var parts = s.replace(/,/g, '').split('.');
    var whole = parts[0].replace(/^0+(?=\d)/, '') || '0';
    return parts[1] ? whole + '.' + (parts[1] + '0').slice(0, 2) : whole;
  }

  // A Date as YYYY-MM-DD on the applicant's own calendar.
  function isoDate(d) {
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }

  // A date as YYYY-MM-DD, the way a date picker gives it, from that or from
  // M/D/YYYY typed into a browser that has no picker; null when it is neither.
  function dateValue(v) {
    var s = String(v == null ? '' : v).trim();
    if (/^\d{4,6}-\d\d-\d\d$/.test(s)) return s;
    var m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{1,4})$/.exec(s);
    if (!m) return null;
    var two = function (n) { return ('0' + n).slice(-2); };
    // A leap year stands in for the year here, so only month and day are judged.
    var d = new Date(2000, m[1] - 1, m[2]);
    if (d.getMonth() !== m[1] - 1 || d.getDate() !== Number(m[2])) return null;
    return ('000' + m[3]).slice(-4) + '-' + two(m[1]) + '-' + two(m[2]);
  }

  // Does this settle the Social Security question? Other words ("will bring it")
  // may be sent, but the number is still missing.
  function ssnGiven(v) { return saysNA(v) || String(v == null ? '' : v).replace(/\D/g, '').length === 9; }

  // Age in whole years on `today`; both dates YYYY-MM-DD. NaN without a birthday.
  function ageOn(dob, today) {
    if (!dob) return NaN;
    return Number(today.slice(0, 4)) - Number(dob.slice(0, 4)) - (today.slice(5) < dob.slice(5) ? 1 : 0);
  }

  // What is wrong with one answer, in words, or '' when it can stand. Blank is
  // always fine, and so are words in the Social Security box ("will bring it").
  function problemWith(kind, value, today) {
    var v = String(value == null ? '' : value).trim();
    if (!v) return '';
    if (kind === 'money') {
      return moneyValue(v) === null && !saysNone(v) ? 'Please use numbers only, like 1250 or 1250.50.' : '';
    }
    if (kind === 'ssn') {
      var digits = v.replace(/\D/g, '').length;
      return digits && digits !== 9 ? 'A Social Security number has 9 digits. Please check this one, or leave it blank.' : '';
    }
    if (kind === 'date') {
      v = dateValue(v);
      if (!v) return 'Please write the date as month/day/year, like 5/2/1980.';
      if (v < '1900-01-01') return 'Please check the year. It needs four digits, like 1980.';
      if (v.length > 10 || v > today) return 'Please check this date. It is in the future.';
    }
    return '';
  }

  // The questions left blank, in page order, from a plain description of what is
  // on the page (readQuestions below makes it from the form). A part is a
  // question { label, answered, at } or a repeating list { label, hint, asked,
  // none, at, rows: [{ label, at, empty, none, questions }] }; `at` is where a
  // link should go. Returns [{ label, hint, at }].
  function unanswered(parts) {
    var out = [];
    parts.forEach(function (p) {
      if (!p.rows) { if (!p.answered) out.push({ label: p.label, at: p.at }); return; }
      if (p.none) return;
      var filled = p.rows.filter(function (r) { return !r.empty; }).length;
      if (!filled) { out.push({ label: p.label, hint: p.hint, at: p.at }); return; }
      var missing = (p.asked || 0) - filled; // two references asked for, one given
      p.rows.forEach(function (r) {
        if (r.empty) { if (missing-- > 0) out.push({ label: r.label, at: r.at }); return; }
        if (r.none) return;
        r.questions.forEach(function (q) {
          if (!q.answered) out.push({ label: q.label + ' (' + r.label.charAt(0).toLowerCase() + r.label.slice(1) + ')', at: q.at });
        });
      });
    });
    return out;
  }

  // The labels as the forms server takes them: at most 60, 140 characters each.
  function labelsToSend(items) {
    var labels = items.map(function (i) { return i.label.length > 140 ? i.label.slice(0, 139) + '…' : i.label; });
    return labels.length > 60 ? labels.slice(0, 59).concat('and ' + (labels.length - 59) + ' more questions') : labels;
  }

  root.FMCApplication = {
    saysNA: saysNA,
    saysNone: saysNone,
    dateValue: dateValue,
    ssnGiven: ssnGiven,
    moneyValue: moneyValue,
    isoDate: isoDate,
    ageOn: ageOn,
    problemWith: problemWith,
    unanswered: unanswered,
    labelsToSend: labelsToSend
  };
})(typeof window !== 'undefined' ? window : globalThis);

// Progressive enhancement for the Section 515 application repeaters
// (household members, income, assets, residences, references). Each
// [data-repeater] has an .app-repeater-items list, a <template> using __I__
// (item index) / __N__ (display number), an [data-add] button, and — on every
// non-protected row — a [data-remove] control. "+ Add" clones the template using
// a MONOTONIC data-count as the index (never reused, so removing a middle row
// can't collide names). "Remove" deletes a row down to data-min. Display numbers
// are kept sequential. Without JS the starting rows render and the paper
// application remains the fallback.
(function () {
  if (typeof document === 'undefined') return;
  function renumber(rep) {
    var items = rep.querySelector('.app-repeater-items');
    if (!items) return;
    var rows = items.children, n = 0;
    for (var i = 0; i < rows.length; i++) {
      n++;
      var row = rows[i];
      var numEl = row.querySelector('.rt-num');
      if (numEl) numEl.textContent = n;
      var titleEl = row.querySelector('.app-card-title');
      // Renumber generic titles ("Home 2"); leave a protected first label
      // ("Head of household" / "Current home") — it has no digit — alone.
      if (titleEl && /\d/.test(titleEl.textContent)) titleEl.textContent = titleEl.textContent.replace(/\d+/, n);
      // Keep the row's aria-label (which the submit serializer uses as the group
      // heading) and the remove button's aria-label in sync with the visible
      // number, so a filed application never shows gapped/mismatched headings.
      var aria = row.getAttribute('aria-label');
      if (aria && /\d/.test(aria)) row.setAttribute('aria-label', aria.replace(/\d+/, n));
      var rmBtn = row.querySelector('[data-remove]');
      if (rmBtn) { var ra = rmBtn.getAttribute('aria-label'); if (ra && /\d/.test(ra)) rmBtn.setAttribute('aria-label', ra.replace(/\d+/, n)); }
    }
  }
  function rowCount(rep) {
    var items = rep.querySelector('.app-repeater-items');
    return items ? items.children.length : 0;
  }
  function notifyChanged(rep) {
    try { rep.dispatchEvent(new CustomEvent('repeater:changed', { bubbles: true })); } catch (e) { /* old browser */ }
  }

  var reps = document.querySelectorAll('[data-repeater]');
  Array.prototype.forEach.call(reps, function (rep) {
    var addBtn = rep.querySelector('[data-add]');
    var tpl = rep.querySelector('template[data-repeater-template]');
    var items = rep.querySelector('.app-repeater-items');
    if (!tpl || !items) return;
    var min = parseInt(rep.getAttribute('data-min') || '0', 10);

    if (addBtn) addBtn.addEventListener('click', function () {
      var n = parseInt(rep.getAttribute('data-count') || '1', 10);
      var html = tpl.innerHTML.split('__I__').join(n).split('__N__').join(n + 1).trim();
      var holder = document.createElement('div');
      holder.innerHTML = html;
      var node = holder.firstElementChild;
      if (!node) return;
      items.appendChild(node);
      rep.setAttribute('data-count', String(n + 1)); // monotonic; never reused
      renumber(rep);
      notifyChanged(rep);
      var firstCtrl = node.querySelector('input, select, textarea');
      if (firstCtrl && firstCtrl.focus) firstCtrl.focus();
    });

    // Remove is event-delegated so cloned rows work without re-wiring.
    rep.addEventListener('click', function (e) {
      var btn = e.target.closest && e.target.closest('[data-remove]');
      if (!btn || !rep.contains(btn)) return;
      if (rowCount(rep) <= min) return;
      var row = btn.closest('.rt-row, .app-card');
      if (!row || row.parentNode !== items) return;
      // Choose where focus goes BEFORE removing (deleting the focused button
      // would otherwise strand focus on <body>): next row's remove, else the
      // previous row's remove, else the Add button.
      var next = row.nextElementSibling, prev = row.previousElementSibling;
      var focusTarget = (next && next.querySelector('[data-remove]'))
        || (prev && prev.querySelector('[data-remove]')) || addBtn || null;
      row.parentNode.removeChild(row);
      renumber(rep);
      notifyChanged(rep);
      if (focusTarget && focusTarget.focus) focusTarget.focus();
    });
  });
})();

// Conditional visibility: an [.app-cond] wrapper shows/hides based on another
// field's value (data-cond-field / -mode / -equals / -checked). A control inside
// a hidden wrapper is disabled, which takes it out of the browser's checks, so it
// can never block submission of a field the applicant was not shown.
(function () {
  if (typeof document === 'undefined') return;
  var form = document.querySelector('.application-form');
  if (!form) return;
  var conds = form.querySelectorAll('.app-cond[data-cond-field]');
  if (!conds.length) return;

  function cssEsc(s) { return (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/"/g, '\\"'); }

  function fieldState(name) {
    var ctrls = form.querySelectorAll('[name="' + cssEsc(name) + '"]');
    var val = '', anyChecked = false;
    Array.prototype.forEach.call(ctrls, function (c) {
      var t = (c.type || '').toLowerCase();
      if (t === 'radio' || t === 'checkbox') { if (c.checked) { val = c.value; anyChecked = true; } }
      else val = c.value;
    });
    return { val: val, anyChecked: anyChecked };
  }

  function setVisible(el, show) {
    el.hidden = !show;
    Array.prototype.forEach.call(el.querySelectorAll('input, select, textarea'), function (c) { c.disabled = !show; });
  }

  function evalOne(el) {
    var st = fieldState(el.getAttribute('data-cond-field'));
    var met;
    if (el.hasAttribute('data-cond-checked')) met = (st.anyChecked === (el.getAttribute('data-cond-checked') === 'true'));
    else if (el.hasAttribute('data-cond-equals')) met = (st.val === el.getAttribute('data-cond-equals'));
    else met = true;
    setVisible(el, el.getAttribute('data-cond-mode') === 'show' ? met : !met);
  }

  function evalAll() { Array.prototype.forEach.call(conds, evalOne); }
  form.addEventListener('change', evalAll);
  // Coming back to the page, the browser puts answers back without an event.
  window.addEventListener('pageshow', evalAll);
  evalAll();
})();

// Checks on single answers (money, Social Security numbers, dates; the rules are
// problemWith above). The message appears under the box when the applicant leaves
// it, not while they type: a date box reports every digit of the year.
(function () {
  if (typeof document === 'undefined') return;
  var form = document.querySelector('.application-form');
  if (!form) return;
  var app = window.FMCApplication;
  var today = app.isoDate(new Date());

  function each(root, sel, fn) { Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }
  // The placeholder shows only in a browser with no date picker.
  function setUpDate(c) { c.max = today; c.placeholder = 'MM/DD/YYYY'; }
  each(form, '[data-check="date"]', setUpDate);
  each(form, 'template', function (t) { if (t.content) each(t.content, '[data-check="date"]', setUpDate); });

  function check(c) {
    var kind = c.getAttribute('data-check');
    if (kind === 'money') c.value = app.moneyValue(c.value) || c.value;
    var problem = app.problemWith(kind, c.value, today);
    var id = c.id + '-problem', note = document.getElementById(id);
    c.setCustomValidity(problem);
    if (!problem) {
      if (!note) return;
      note.parentNode.removeChild(note);
      c.removeAttribute('aria-invalid');
      var rest = (c.getAttribute('aria-describedby') || '').split(' ').filter(function (d) { return d && d !== id; }).join(' ');
      if (rest) c.setAttribute('aria-describedby', rest); else c.removeAttribute('aria-describedby');
      return;
    }
    if (!note) {
      note = document.createElement('p');
      note.id = id;
      note.className = 'field-error';
      note.setAttribute('role', 'alert');
      var box = c.closest('.money-input') || c;
      box.parentNode.insertBefore(note, box.nextSibling);
      c.setAttribute('aria-invalid', 'true');
      c.setAttribute('aria-describedby', (id + ' ' + (c.getAttribute('aria-describedby') || '')).trim());
    }
    note.textContent = problem;
  }

  form.addEventListener('focusout', function (e) { if (e.target.hasAttribute('data-check')) check(e.target); });
  // Once a message shows, it goes as soon as the answer is right.
  form.addEventListener('input', function (e) {
    if (e.target.getAttribute('aria-invalid') === 'true' && !app.problemWith(e.target.getAttribute('data-check'), e.target.value, today)) check(e.target);
  });
  // Enter submits without leaving the box. This runs ahead of the submit handler
  // at the end of this file, which was added later.
  form.addEventListener('submit', function () { each(form, '[data-check]', check); });
})();

// "Which household members lived here" checkboxes: filled at runtime from the
// names typed in the household section, and refreshed when those names change or
// rows are added/removed. Without JS, a plain text field is submitted instead.
(function () {
  if (typeof document === 'undefined') return;
  if (!document.querySelector('[data-household-members]')) return;

  function memberList() {
    // Each member has a STABLE id (its monotonic input name, e.g. members_3_name)
    // and a display label (the typed name, or a positional fallback). The
    // checkbox value is the readable label (what the office sees), but checked
    // state is preserved by id — so renaming a member never drops their check.
    var list = [], seen = 0;
    var inputs = document.querySelectorAll('input[name^="members_"][name$="_name"]');
    Array.prototype.forEach.call(inputs, function (inp) {
      seen++;
      var v = (inp.value || '').trim();
      list.push({ id: inp.name, label: v || ('Household member ' + seen) });
    });
    return list;
  }

  function populate() {
    var members = memberList();
    Array.prototype.forEach.call(document.querySelectorAll('[data-household-members]'), function (fs) {
      var target = fs.querySelector('[data-hm-target]');
      var base = fs.getAttribute('data-hm-name');
      if (!target || !base) return;
      var checked = {};
      Array.prototype.forEach.call(target.querySelectorAll('input:checked'), function (c) {
        checked[c.getAttribute('data-hm-id') || c.value] = true;
      });
      var fallback = fs.querySelector('.hm-fallback');
      if (fallback && members.length) fallback.parentNode.removeChild(fallback);
      target.innerHTML = '';
      members.forEach(function (m) {
        var lab = document.createElement('label');
        lab.className = 'choice choice-inline';
        var cb = document.createElement('input');
        cb.type = 'checkbox'; cb.name = base; cb.value = m.label;
        cb.setAttribute('data-hm-id', m.id);
        if (checked[m.id]) cb.checked = true;
        lab.appendChild(cb);
        lab.appendChild(document.createTextNode(' ' + m.label));
        target.appendChild(lab);
      });
    });
  }

  document.addEventListener('input', function (e) {
    if (e.target && /^members_\d+_name$/.test(e.target.name || '')) populate();
  });
  document.addEventListener('repeater:changed', function () { setTimeout(populate, 0); });
  window.addEventListener('pageshow', populate);
  populate();
})();

// Household size vs. bedroom size (assets/js/occupancy.js holds the limits and
// the wording). Warns under the bedroom question and again above the Submit
// button. It WARNS ONLY: nothing here touches validity, required fields, the
// submit button or the submit handler, so an application is never held back
// for household size (7 CFR 3560.154(f)(1): every application goes on the list).
(function () {
  if (typeof document === 'undefined') return;
  var occ = window.FMCOccupancy;
  var form = document.querySelector('.application-form');
  if (!occ || !form) return;
  var block = form.querySelector('[data-occupancy]');
  if (!block) return;
  var cfg;
  try { cfg = JSON.parse(block.getAttribute('data-occupancy')); } catch (e) { return; }
  var boxes = form.querySelectorAll('[data-occupancy-warning]');

  // Household size = rows in the Family Summary ("members") list. The head of
  // household row always counts; any other row counts once something is typed
  // or chosen in it, so an empty row just added does not change the count.
  function householdSize() {
    var items = form.querySelector('[data-repeater="members"] .app-repeater-items');
    if (!items) return 0;
    var rows = items.children, n = 0;
    for (var i = 0; i < rows.length; i++) {
      if (i === 0) { n++; continue; }
      var ctrls = rows[i].querySelectorAll('input, select, textarea'), filled = false;
      for (var j = 0; j < ctrls.length; j++) {
        var t = (ctrls[j].type || '').toLowerCase();
        if (t === 'checkbox' || t === 'radio') { if (ctrls[j].checked) filled = true; }
        else if ((ctrls[j].value || '').trim()) filled = true;
      }
      if (filled) n++;
    }
    return n;
  }

  function pickedBeds() {
    var radios = form.querySelectorAll('input[name="' + cfg.field + '"]');
    for (var i = 0; i < radios.length; i++) {
      if (radios[i].checked && cfg.options && cfg.options[radios[i].value] != null) return cfg.options[radios[i].value];
    }
    return null;
  }

  // Say nothing until the applicant has started: a bedroom size is picked, or
  // the head of household's name is filled in (otherwise a one-person warning
  // would greet everyone at a property with no one-bedroom homes on page load).
  function started() {
    if (pickedBeds() != null) return true;
    var head = form.querySelector('input[name="members_0_name"]');
    return !!(head && (head.value || '').trim());
  }

  function render() {
    var res = started() ? occ.check(householdSize(), pickedBeds(), cfg.available) : { kind: 'none' };
    var paras = occ.messages(res, { propertyName: cfg.propertyName, phone: cfg.phone });
    Array.prototype.forEach.call(boxes, function (box) {
      box.innerHTML = '';
      box.className = 'app-occupancy-warning' + (res.kind === 'no-fit' ? ' is-strong' : '');
      paras.forEach(function (t) {
        var p = document.createElement('p');
        p.textContent = t;
        box.appendChild(p);
      });
      box.hidden = !paras.length;
    });
  }

  form.addEventListener('change', render);
  form.addEventListener('input', function (e) {
    if (e.target && /^members_\d+_/.test(e.target.name || '')) render();
  });
  document.addEventListener('repeater:changed', function () { setTimeout(render, 0); });
  window.addEventListener('pageshow', render);
  render();
})();

// Secure online submission. Only active when the form was built with
// data-apply-endpoint (config.applyOnlineEnabled). Serializes the whole form
// into labelled sections + a flat values map, attaches the Turnstile token, and
// POSTs JSON to the Worker's /apply endpoint, which files the application into
// the property's Google Drive folder (never by email). On success, the form is
// replaced by a receipt panel showing the server's reference number + timestamp.
// Until this block has run to its end the Submit button is disabled and the page
// says the form cannot be sent, so a script that is blocked or broken never leaves
// a button that would send the answers some other way.
//
// Before anything is sent, questions left blank are listed above the button; the
// applicant goes back or sends it as it is, and the labels go along as
// `unanswered` so the office hears what is missing.
(function () {
  if (typeof document === 'undefined') return;
  var form = document.querySelector('.apply-online-form[data-apply-endpoint]');
  if (!form) return;
  var app = window.FMCApplication;
  var endpoint = form.getAttribute('data-apply-endpoint');
  var status = form.querySelector('.form-status');
  var phone = form.getAttribute('data-office-phone') || '';
  var callOffice = 'call the office' + (phone ? ' at ' + phone : '');
  var CHECK_FAILED = 'We could not finish the check that you are a person. Please wait a few seconds and press the button again. If it keeps happening, ' + callOffice + '.';
  var busy = false, sent = false;

  // The office's number, wherever a message gives it, is a link to dial.
  function showStatus(msg) {
    if (!status) return;
    status.hidden = false;
    status.className = 'form-status err';
    status.textContent = '';
    var at = phone ? msg.indexOf(phone) : -1;
    if (at === -1) status.textContent = msg;
    else {
      var a = document.createElement('a');
      a.href = 'tel:+1' + phone.replace(/\D/g, '');
      a.textContent = phone;
      status.appendChild(document.createTextNode(msg.slice(0, at)));
      status.appendChild(a);
      status.appendChild(document.createTextNode(msg.slice(at + phone.length)));
    }
    status.focus();
  }

  function clean(s) {
    return String(s == null ? '' : s)
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\s*\*$/, '')
      .replace(/\s*\(optional\)$/i, '');
  }

  function esc(ident) {
    return (window.CSS && CSS.escape) ? CSS.escape(ident) : String(ident).replace(/"/g, '\\"');
  }

  function labelFor(ctrl, scope) {
    var type = (ctrl.type || '').toLowerCase();
    // Grouped inputs (radio / checkbox-group) carry their real label on the
    // fieldset legend; the wrapping <label> holds only the option text — which
    // is the value, captured separately. A lone consent checkbox has no
    // fieldset, so it falls through to its wrapping label below.
    if (type === 'radio' || type === 'checkbox') {
      var gfs = ctrl.closest && ctrl.closest('fieldset');
      if (gfs) { var glg = gfs.querySelector('legend'); if (glg) return clean(glg.textContent); }
    }
    if (ctrl.id) {
      var l = scope.querySelector('label[for="' + esc(ctrl.id) + '"]') ||
        document.querySelector('label[for="' + esc(ctrl.id) + '"]');
      if (l) return clean(l.textContent);
    }
    var wrap = ctrl.closest && ctrl.closest('label');
    if (wrap) return clean(wrap.textContent);
    return ctrl.name || ctrl.id || '';
  }

  // Collect labelled {label,value} pairs from a scope. Radios/checkboxes of the
  // same name collapse to one item (checked value(s)). Controls are marked in
  // `handled` so a later sweep of the whole section skips repeater-row controls.
  function collect(scope, handled) {
    var out = [], byName = {};
    var ctrls = scope.querySelectorAll('input, select, textarea');
    Array.prototype.forEach.call(ctrls, function (c) {
      if (handled && handled.indexOf(c) !== -1) return;
      var type = (c.type || '').toLowerCase();
      if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'file') return;
      if (c.name === 'cf-turnstile-response') return;
      if (c.closest('[hidden]')) return; // skip conditionally-hidden fields
      if (handled) handled.push(c);
      var name = c.name || c.id;
      if (!name) return;
      if (type === 'radio' || type === 'checkbox') {
        if (byName[name] != null) {
          if (c.checked) {
            var idx = byName[name];
            out[idx].value = out[idx].value ? out[idx].value + ', ' + c.value : c.value;
          }
          return;
        }
        byName[name] = out.length;
        out.push({ label: labelFor(c, scope), value: c.checked ? (c.value === 'yes' ? 'Yes' : c.value) : '' });
      } else {
        out.push({ label: labelFor(c, scope), value: (filed(c) || '').trim() });
      }
    });
    return out;
  }

  // An answer as it is filed: a date typed as 5/2/1980 goes as the picker sends it.
  function filed(c) {
    return c.getAttribute('data-check') === 'date' ? app.dateValue(c.value) || c.value : c.value;
  }

  function hasVal(it) { return it.value !== '' && it.value != null; }

  function serialize() {
    var sections = [];
    var handled = [];
    Array.prototype.forEach.call(form.querySelectorAll('.app-section'), function (sec) {
      var h = sec.querySelector('h2');
      var title = h ? clean(h.textContent) : '';
      var groups = [];
      Array.prototype.forEach.call(sec.querySelectorAll('.app-repeater .rt-row, .app-repeater .app-card'), function (row) {
        if (row.closest('[hidden]')) return;
        var gitems = collect(row, handled);
        if (gitems.some(hasVal)) {
          groups.push({ label: clean(row.getAttribute('aria-label') || ''), items: gitems });
        }
      });
      var items = collect(sec, handled).filter(hasVal);
      if (items.length || groups.length) sections.push({ title: title, items: items, groups: groups });
    });

    // Flat name -> value map (stable field ids), for future PDF form-filling.
    var values = {};
    Array.prototype.forEach.call(form.querySelectorAll('input, select, textarea'), function (c) {
      var type = (c.type || '').toLowerCase();
      if (type === 'submit' || type === 'button' || type === 'file' || type === 'hidden') return;
      if (!c.name || c.name === 'cf-turnstile-response') return;
      if (c.closest('[hidden]')) return; // skip conditionally-hidden fields
      if (type === 'radio') { if (c.checked) { values[c.name] = c.value; } }
      else if (type === 'checkbox') {
        // checkbox-groups (multiple same-name) accumulate; lone checkboxes set yes/''.
        if (c.checked) { values[c.name] = values[c.name] ? values[c.name] + ', ' + c.value : (c.value || 'yes'); }
        else if (values[c.name] == null) { values[c.name] = ''; }
      }
      else values[c.name] = filed(c);
    });

    return { sections: sections, values: values };
  }

  function fieldVal(name) {
    var el = form.querySelector('[name="' + esc(name) + '"]');
    return el ? (el.value || '').trim() : '';
  }

  function resetTurnstile() {
    try { if (window.turnstile && typeof window.turnstile.reset === 'function') window.turnstile.reset(); } catch (e) {}
  }

  // The person check (Turnstile) leaves its token in a hidden input when it
  // passes and takes it back when it expires. The server refuses an application
  // without one, so give the check up to ten seconds before giving up.
  function whenChecked(then) {
    if (!form.querySelector('.cf-turnstile')) { then('', true); return; }
    var tries = 0;
    (function look() {
      var tk = form.querySelector('[name="cf-turnstile-response"]');
      if (tk && tk.value) then(tk.value, true);
      else if (++tries > 40) then('', false);
      else setTimeout(look, 250);
    })();
  }

  // --- questions left blank ---------------------------------------------------
  var panel = form.querySelector('[data-blank-panel]');
  var approved = ''; // the blanks the applicant has chosen to send as they are

  function hasAnswer(el) {
    if (el.tagName !== 'FIELDSET') return (el.value || '').trim() !== '';
    return !!el.querySelector('input:checked') || Array.prototype.some.call(el.querySelectorAll('input[type="text"]'), hasAnswer);
  }

  function ticked(name) {
    var c = form.querySelector('[name="' + esc(name) + '"]');
    return !!c && c.checked;
  }

  // A question's own answer, or another answer that settles it.
  function answered(el) {
    var name = el.name || '';
    if (el.hasAttribute('data-expect-unless') && ticked(el.getAttribute('data-expect-unless'))) return true;
    if (/_ssn$/.test(name)) {
      // Not needed from someone never issued one, or under 6 (the form asks from age 6).
      return app.ssnGiven(el.value) || ticked(name.replace(/_ssn$/, '_no_ssn'))
        || app.ageOn(app.dateValue(fieldVal(name.replace(/_ssn$/, '_dob'))), app.isoDate(new Date())) < 6;
    }
    if (hasAnswer(el)) return true;
    // One number is enough, and a phone's number pad cannot type "N/A".
    if (name === 'home_phone') return fieldVal('alt_phone') !== '';
    return /_landlord_phone$/.test(name) && app.saysNone(fieldVal(name.replace(/_phone$/, '_name')));
  }

  function question(el) {
    var first = el.tagName === 'FIELDSET' ? el.querySelector('input') : el;
    return { label: el.getAttribute('data-ask-as') || labelFor(first, form), answered: answered(el), at: first };
  }

  // The visible questions, as app.unanswered takes them.
  function readQuestions() {
    var parts = [];
    Array.prototype.forEach.call(form.querySelectorAll('[data-repeater], [data-expect]'), function (el) {
      if (el.closest('[hidden]')) return;
      if (!el.hasAttribute('data-repeater')) {
        if (!el.closest('[data-repeater]')) parts.push(question(el));
        return;
      }
      // "N/A" in the first box of a row says there is nothing to list. In the two
      // lists that can honestly be empty (they carry a hint) so does a zero or
      // "N/A" in the amount. Never in the household list: No is also a name.
      var boxesThatCount = el.hasAttribute('data-empty-hint') ? 9 : el.hasAttribute('data-empty-label') ? 1 : 0;
      var rows = Array.prototype.map.call(el.querySelector('.app-repeater-items').children, function (row) {
        var boxes = Array.prototype.slice.call(row.querySelectorAll('input[type="text"][data-expect]')).slice(0, boxesThatCount);
        return {
          label: clean(row.getAttribute('aria-label')),
          at: row.querySelector('input, select, textarea'),
          empty: !Array.prototype.some.call(row.querySelectorAll('input, select, textarea'), typedIn),
          none: boxes.some(function (b) { return app.saysNone(b.value); }),
          questions: Array.prototype.map.call(row.querySelectorAll('[data-expect]'), question)
        };
      });
      parts.push({
        label: el.getAttribute('data-empty-label') || '',
        hint: el.getAttribute('data-empty-hint') || '',
        asked: Number(el.getAttribute('data-asked')) || 0,
        none: el.getAttribute('data-repeater') === 'asset_items' && ticked('assets_none'),
        at: rows.length ? rows[0].at : el.querySelector('[data-add]'),
        rows: rows
      });
    });
    return parts;
  }

  function goTo(el) {
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center' }); // clear of the sticky header
  }

  var idCount = 0;
  function fillPanel(items) {
    var list = panel.querySelector('[data-blank-list]');
    panel.querySelector('.app-blank-title').textContent = items.length === 1 ? '1 question is still blank' : items.length + ' questions are still blank';
    list.innerHTML = '';
    items.forEach(function (item) {
      if (!item.at.id) item.at.id = 'question-' + (++idCount);
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '#' + item.at.id;
      a.textContent = item.label;
      a.addEventListener('click', function (e) { e.preventDefault(); goTo(item.at); });
      li.appendChild(a);
      if (item.hint) li.appendChild(document.createTextNode(' ' + item.hint));
      list.appendChild(li);
    });
    // "N/A" can only be written in a box that takes words.
    panel.querySelector('[data-blank-na]').hidden = !items.some(function (item) {
      return !item.hint && (item.at.type === 'text' || item.at.type === 'textarea') && item.at.getAttribute('data-check') !== 'date';
    });
    panel.hidden = !items.length;
  }

  // While the panel is up it is the applicant's list of what is left, so it
  // follows the answers.
  function refreshPanel() { if (panel && !panel.hidden) fillPanel(app.unanswered(readQuestions())); }
  form.addEventListener('change', refreshPanel);
  document.addEventListener('repeater:changed', refreshPanel);

  if (panel) {
    panel.querySelector('[data-blank-back]').addEventListener('click', function () {
      var items = app.unanswered(readQuestions());
      if (items.length) goTo(items[0].at);
    });
    panel.querySelector('[data-blank-send]').addEventListener('click', function () {
      approved = app.labelsToSend(app.unanswered(readQuestions())).join('|');
      attempt();
    });
  }

  // --- leaving before it is sent ----------------------------------------------
  // Nothing typed here is kept anywhere, so say so before it is lost. The
  // browser's own warning covers reloading and closing; Safari on iPhone has
  // none, so links on the page ask first as well.
  var letGo = false;
  function typedIn(c) {
    if (c.type === 'hidden') return false;
    if (c.type === 'checkbox' || c.type === 'radio') return c.checked !== c.defaultChecked;
    if (c.tagName === 'SELECT') return c.value !== '' && !c.options[c.selectedIndex].defaultSelected;
    return (c.value || '').trim() !== '';
  }
  function unsent() {
    return !sent && Array.prototype.some.call(form.querySelectorAll('input, select, textarea'), typedIn);
  }
  window.addEventListener('beforeunload', function (e) {
    if (letGo || !unsent()) return;
    e.preventDefault();
    e.returnValue = ''; // older browsers warn only when this is set
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.target === '_blank' || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var href = a.getAttribute('href');
    if (href.charAt(0) === '#' || !unsent()) return;
    // A phone or email link leaves the page where it is, but browsers warn as if it did not.
    if (!/^(tel|mailto):/i.test(href) && !window.confirm('You have not sent your application yet. If you leave this page, what you typed will be lost. Leave the page?')) {
      e.preventDefault();
      return;
    }
    letGo = true;
    setTimeout(function () { letGo = false; }, 1000);
  });

  function showConfirmation(data) {
    data = data || {};
    var panel = document.createElement('div');
    panel.className = 'apply-confirm';
    panel.setAttribute('role', 'status');
    panel.setAttribute('aria-live', 'polite');
    panel.setAttribute('tabindex', '-1');

    // Server-provided values are escaped before they touch innerHTML — the
    // Worker sends plain text, but the receipt must never parse it as HTML.
    var escHtml = function (s) {
      return String(s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    };
    var receipt = '';
    if (data.reference) receipt += '<div><dt>Reference number</dt><dd>' + escHtml(data.reference) + '</dd></div>';
    if (data.receivedAtDisplay) receipt += '<div><dt>Received</dt><dd>' + escHtml(data.receivedAtDisplay) + '</dd></div>';

    // Only promise a confirmation email if the server actually sent one
    // (data.confirmationEmailed). Otherwise lean on the on-screen receipt so we
    // never tell the applicant to expect an email that isn't coming.
    var lead = data.confirmationEmailed === true
      ? 'Thank you. We’ve received your application and emailed you a confirmation.'
      : 'Thank you. We’ve received your application. Please save your reference number below for your records.';

    panel.innerHTML =
      '<svg class="confirm-icon" viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">' +
      '<circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="3"/>' +
      '<path d="M15 24l6 6 12-13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '<h3>Application received</h3>' +
      '<p>' + lead + '</p>' +
      (receipt ? '<dl class="apply-receipt">' + receipt + '</dl>' : '') +
      '<p class="apply-receipt-note">This confirms we received your application. It is not a decision. Every application goes on our waiting list, and your place is set by the date and time your application is complete. If anything is missing, we will write to you within 10 days to say what we need. Please keep your reference number.</p>';

    sent = true;
    form.parentNode.replaceChild(panel, form);
    if (panel.focus) panel.focus();
    panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  var btn = form.querySelector('button[type="submit"]');
  var btnText = btn ? btn.textContent : '';
  function setBusy(label) {
    busy = !!label;
    Array.prototype.forEach.call(form.querySelectorAll('button[type="submit"], [data-blank-panel] button'), function (b) { b.disabled = busy; });
    if (btn) btn.textContent = label || btnText;
  }
  function fail(msg) { setBusy(''); showStatus(msg); }

  function attempt() {
    if (busy) return;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    var blanks = panel ? app.unanswered(readQuestions()) : [];
    var labels = app.labelsToSend(blanks);
    if (labels.length && labels.join('|') !== approved) {
      if (status) status.hidden = true;
      fillPanel(blanks);
      goTo(panel.querySelector('.app-blank-title'));
      return;
    }
    if (panel && !labels.length) panel.hidden = true;
    if (status) status.hidden = true;
    setBusy('One moment…');
    whenChecked(function (token, passed) {
      if (passed) send(token, labels);
      else fail(CHECK_FAILED);
    });
  }

  function send(token, labels) {
    setBusy('Submitting…');
    var ser = serialize();
    var payload = {
      property: form.getAttribute('data-property-domain'),
      propertyName: form.getAttribute('data-property-name'),
      schemaVersion: form.getAttribute('data-schema-version') || '',
      'cf-turnstile-response': token,
      applicant: {
        name: fieldVal('members_0_name'),
        email: fieldVal('email'),
        phone: fieldVal('home_phone')
      },
      sections: ser.sections,
      values: ser.values,
      unanswered: labels
    };

    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().catch(function () { return { ok: res.ok }; }).then(function (data) {
        return { httpOk: res.ok, status: res.status, data: data || {} };
      });
    }).then(function (r) {
      if (r.httpOk && r.data.ok) {
        showConfirmation(r.data);
        return;
      }
      // A refused person check gets this page's words whatever the server says:
      // an older server tells people to reload, which would wipe the form.
      var msg = r.data.message || 'Sorry, we could not submit your application. Please ' + callOffice + ' and we will help you right away.';
      fail(r.status === 403 && /human|person|reload/i.test(msg) ? CHECK_FAILED : msg);
      resetTurnstile();
    }).catch(function () {
      fail('Sorry, something went wrong submitting your application. Please ' + callOffice + ' and we will help you right away.');
      resetTurnstile();
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    attempt();
  });

  // All in place: only now can the form be sent.
  if (btn) btn.disabled = false;
  Array.prototype.forEach.call(form.querySelectorAll('[data-cannot-send]'), function (note) { note.parentNode.removeChild(note); });
})();
