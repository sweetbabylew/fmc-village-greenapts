// Progressive enhancement for the FMC application/contact form.
// Without JS the form posts normally (multipart) to FORM_ENDPOINT, and the
// native <input type="file"> inside the dropzone still works.
// With JS: click-anywhere dropzone, drag-and-drop, a managed list of chosen
// files (synced back to the input via DataTransfer so the plain POST still
// carries them), a running total, inline errors for anything the server would
// refuse, and — on the Apply form — a large confirmation panel that replaces
// the form after submit.
(function () {
  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    var kb = bytes / 1024;
    if (kb < 1024) return kb.toFixed(kb < 10 ? 1 : 0) + ' KB';
    var mb = kb / 1024;
    return mb.toFixed(1) + ' MB';
  }

  // What the forms server will refuse (worker/config.js LIMITS and
  // ALLOWED_EXTENSIONS), read from the form's data attributes so the visitor
  // hears about it while choosing files, not after sending them.
  function readLimits(form) {
    var num = function (name) { return parseInt(form.getAttribute(name), 10) || 0; };
    return {
      totalBytes: num('data-max-bytes'),
      totalLabel: form.getAttribute('data-max-label') || '25 MB',
      fileBytes: num('data-max-file-bytes'),
      fileLabel: form.getAttribute('data-max-file-label') || '15 MB',
      files: num('data-max-files'),
      types: (form.getAttribute('data-file-types') || '').toLowerCase().split(',').filter(Boolean)
    };
  }

  // The first thing wrong with a set of files, in words, or '' when they can go.
  function fileProblem(files, limits) {
    var total = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var dot = f.name.lastIndexOf('.');
      var ext = dot < 0 ? '' : f.name.slice(dot).toLowerCase();
      if (limits.types.length && limits.types.indexOf(ext) < 0) {
        return 'We cannot open “' + f.name + '”. Please remove it and send a PDF, JPG, PNG, or HEIC instead. A photo or a screenshot saved as JPG works well.';
      }
      if (!f.size) return '“' + f.name + '” is empty. Please remove it and choose it again.';
      if (limits.fileBytes && f.size > limits.fileBytes) {
        return '“' + f.name + '” is too large. Each file can be up to ' + limits.fileLabel + '.';
      }
      total += f.size;
    }
    if (limits.files && files.length > limits.files) {
      return 'You chose ' + files.length + ' files. Please send up to ' + limits.files + ' at a time; you can come back and send the rest.';
    }
    if (limits.totalBytes && total > limits.totalBytes) {
      return 'These files are too large together. All of them can be up to ' + limits.totalLabel + '. You can send some now and come back with the rest.';
    }
    return '';
  }

  // Wire the friendly dropzone for one form. Returns a recheck() helper the
  // submit handler can call, or null if this form has no dropzone.
  function setupDropzone(form, fileInput, limits, announce, showError, clearError) {
    var dropzone = form.querySelector('[data-dropzone]');
    if (!dropzone || !fileInput) return null;

    var list = form.querySelector('[data-file-list]');
    var totalEl = form.querySelector('[data-file-total]');
    var maxMbLabel = limits.totalLabel;

    // The managed set of files. We keep our own array and mirror it into the
    // input's .files via DataTransfer so a no-JS-style POST still submits them.
    var files = [];

    function totalBytes() {
      var t = 0;
      for (var i = 0; i < files.length; i++) t += files[i].size;
      return t;
    }

    function syncInput() {
      if (typeof DataTransfer === 'undefined') return; // very old browser: leave native selection as-is
      var dt = new DataTransfer();
      for (var i = 0; i < files.length; i++) dt.items.add(files[i]);
      fileInput.files = dt.files;
    }

    function render() {
      if (!list) return;
      list.innerHTML = '';
      if (!files.length) {
        list.hidden = true;
        if (totalEl) totalEl.hidden = true;
        return;
      }
      list.hidden = false;
      for (var i = 0; i < files.length; i++) {
        (function (index) {
          var f = files[index];
          var li = document.createElement('li');

          var name = document.createElement('span');
          name.className = 'file-name';
          name.textContent = f.name;

          var size = document.createElement('span');
          size.className = 'file-size';
          size.textContent = formatBytes(f.size);

          var remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'file-remove';
          remove.textContent = 'Remove';
          remove.setAttribute('aria-label', 'Remove ' + f.name);
          remove.addEventListener('click', function () {
            files.splice(index, 1);
            syncInput();
            render();
            announce('Removed ' + f.name + '. ' + summary());
            check();
          });

          li.appendChild(name);
          li.appendChild(size);
          li.appendChild(remove);
          list.appendChild(li);
        })(i);
      }
      if (totalEl) {
        totalEl.hidden = false;
        totalEl.textContent = 'Total: ' + formatBytes(totalBytes()) + ' of ' + maxMbLabel;
      }
    }

    function summary() {
      if (!files.length) return 'No files chosen.';
      return files.length + (files.length === 1 ? ' file, ' : ' files, ') +
        formatBytes(totalBytes()) + ' of ' + maxMbLabel + '.';
    }

    function check() {
      var problem = fileProblem(files, limits);
      if (problem) { showError(problem); return false; }
      clearError();
      return true;
    }

    function addFiles(fileList) {
      var added = 0;
      for (var i = 0; i < fileList.length; i++) {
        var f = fileList[i];
        // Skip exact duplicates (same name + size) so re-picking is forgiving.
        var dup = false;
        for (var j = 0; j < files.length; j++) {
          if (files[j].name === f.name && files[j].size === f.size) { dup = true; break; }
        }
        if (!dup) { files.push(f); added++; }
      }
      syncInput();
      render();
      if (added) announce('Added ' + added + (added === 1 ? ' file. ' : ' files. ') + summary());
      check();
    }

    // Picking via the native input (click or keyboard on the input).
    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files.length) {
        // Copy out, then re-sync from our managed array (dedupe + accumulate).
        addFiles(fileInput.files);
      }
    });

    // Drag and drop onto the box.
    ['dragenter', 'dragover'].forEach(function (evt) {
      dropzone.addEventListener(evt, function (e) {
        e.preventDefault();
        dropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'dragend'].forEach(function (evt) {
      dropzone.addEventListener(evt, function (e) {
        // Only clear when leaving the box itself, not a child.
        if (evt === 'dragleave' && dropzone.contains(e.relatedTarget)) return;
        dropzone.classList.remove('is-dragover');
      });
    });
    dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        addFiles(e.dataTransfer.files);
      }
    });

    return check;
  }

  var forms = document.querySelectorAll('.fmc-form');
  Array.prototype.forEach.call(forms, function (form) {
    var isApply = form.classList.contains('apply-form');
    var status = form.querySelector('.form-status');
    var fileInput = form.querySelector('input[type="file"]');
    var fileError = form.querySelector('#files-error');
    var liveRegion = form.querySelector('[data-file-live]');
    var limits = readLimits(form);

    function announce(msg) {
      if (liveRegion) liveRegion.textContent = msg;
    }
    function showError(msg) {
      if (fileError) { fileError.textContent = msg; fileError.hidden = false; }
      announce(msg);
    }
    function clearError() {
      if (fileError) { fileError.hidden = true; fileError.textContent = ''; }
    }

    // Preferred path: the friendly dropzone (Apply form).
    var recheck = setupDropzone(form, fileInput, limits, announce, showError, clearError);

    // The files are ready to go: at least one, and nothing the server refuses.
    function checkFiles() {
      if (!fileInput) return true;
      if (fileInput.files && !fileInput.files.length) {
        showError('Please choose at least one file to send.');
        return false;
      }
      return recheck ? recheck() : true;
    }

    // Each Turnstile token works once, so every attempt, good or bad, has to be
    // followed by a fresh one or the next attempt is refused.
    var widget = form.querySelector('.cf-turnstile');
    function hasToken() {
      var input = form.querySelector('[name="cf-turnstile-response"]');
      return !widget || !!(input && input.value);
    }
    function freshToken() {
      try { if (widget && window.turnstile) window.turnstile.reset(widget); } catch (e) { /* widget not ready */ }
    }
    var phoneLink = form.querySelector('.form-fallback-note a[href^="tel:"]');
    var officePhone = phoneLink ? ' at ' + phoneLink.textContent : '';

    // Contact preference (Apply form): email is required by default; checking
    // "I prefer to be contacted by phone" makes phone required and email
    // optional. Flips the inputs' required state and the labels' * /(optional)
    // markers. Without JS the defaults hold; the Worker enforces the same rule.
    var prefBox = form.querySelector('[data-contact-pref]');
    if (prefBox) {
      var setNeed = function (input, required) {
        if (!input) return;
        input.required = required;
        var field = input.closest ? input.closest('.field') : null;
        if (!field) return;
        var req = field.querySelector('.req');
        var opt = field.querySelector('.optional');
        if (req) req.hidden = !required;
        if (opt) opt.hidden = required;
      };
      var applyPref = function () {
        setNeed(form.querySelector('input[name="email"]'), !prefBox.checked);
        setNeed(form.querySelector('input[name="phone"]'), prefBox.checked);
      };
      prefBox.addEventListener('change', applyPref);
      applyPref();
    }

    function showStatus(msg, ok) {
      if (!status) return;
      status.hidden = false;
      status.textContent = msg;
      status.className = 'form-status ' + (ok ? 'ok' : 'err');
      status.focus && status.focus();
    }

    // Replace the Apply form with a large confirmation panel.
    function showConfirmation() {
      var phoneHref = phoneLink ? phoneLink.getAttribute('href') : '';
      var phoneText = phoneLink ? phoneLink.textContent : '';

      var panel = document.createElement('div');
      panel.className = 'apply-confirm';
      panel.setAttribute('role', 'status');
      panel.setAttribute('aria-live', 'polite');
      panel.setAttribute('tabindex', '-1');

      var icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('class', 'confirm-icon');
      icon.setAttribute('viewBox', '0 0 48 48');
      icon.setAttribute('width', '56');
      icon.setAttribute('height', '56');
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="3"/>' +
        '<path d="M15 24l6 6 12-13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
      panel.appendChild(icon);

      var h = document.createElement('h3');
      // Neutral wording: this form carries the initial application or
      // documents the office asked for later.
      h.textContent = 'We received your files.';
      panel.appendChild(h);

      var p = document.createElement('p');
      if (phoneHref) {
        p.appendChild(document.createTextNode('We will be in touch soon. Questions? Call '));
        var a = document.createElement('a');
        a.href = phoneHref;
        a.textContent = phoneText;
        p.appendChild(a);
        p.appendChild(document.createTextNode('.'));
      } else {
        p.textContent = 'We will be in touch soon.';
      }
      panel.appendChild(p);

      form.parentNode.replaceChild(panel, form);
      panel.focus && panel.focus();
    }

    form.addEventListener('submit', function (e) {
      // Let the browser enforce required fields first.
      if (!form.checkValidity()) { form.reportValidity(); e.preventDefault(); return; }
      e.preventDefault();
      if (!checkFiles()) { if (fileInput) fileInput.focus(); return; }
      if (!hasToken()) {
        showStatus('We could not finish the check that you are a person. Please wait a few seconds and press the button again. If it keeps happening, call the office' + officePhone + '.', false);
        return;
      }

      // Enhance: submit via fetch so we can show inline messaging.
      var btn = form.querySelector('button[type="submit"]');
      var original = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
      if (status) status.hidden = true;

      fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' }, body: new FormData(form) })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            if (!res.ok) {
              // The server says exactly what is wrong; pass it on.
              var err = new Error('refused');
              err.reason = data && data.message;
              throw err;
            }
          });
        })
        .then(function () {
          if (isApply) {
            showConfirmation();
            return;
          }
          form.reset();
          clearError();
          freshToken();
          showStatus('Thank you — we received your message and will be in touch. If it is urgent, please call the office.', true);
          if (btn) { btn.disabled = false; btn.textContent = original; }
        })
        .catch(function (err) {
          freshToken();
          // No reason means no answer from the server: it may or may not have
          // arrived, so do not claim either.
          showStatus((err && err.reason) || ('We could not confirm that your ' + (isApply ? 'files' : 'message') + ' went through. Please check your connection and try again, or call the office' + officePhone + '.'), false);
          if (btn) { btn.disabled = false; btn.textContent = original; }
        });
    });
  });
})();
