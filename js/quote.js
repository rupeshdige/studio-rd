/* Quotation editor */
(() => {
  const boot = JSON.parse(document.getElementById('boot').textContent);
  const S = boot.state, OPT = boot.options;
  let PHOTOS = boot.photos.slice();
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- normalise state ---------- */
  const blankRow = () => ({ service: '', amount: '', note: '' });
  const blankSub = () => ({ name: '', rows: [blankRow()] });
  const blankDay = () => ({ main_event: '', date: '', subs: [blankSub()] });
  if (!S.days || !S.days.length) S.days = [blankDay()];
  S.days.forEach(d => {
    if (!d.subs || !d.subs.length) d.subs = [blankSub()];
    d.subs.forEach(s => { if (!s.rows || !s.rows.length) s.rows = [blankRow()]; s.rows.forEach(r => { if (!r.amount) r.amount = ''; }); });
  });
  S.inclusions = S.inclusions || []; S.terms = S.terms || []; S.photo_ids = S.photo_ids || [];

  /* ---------- datalists ---------- */
  const fillDL = (id, arr) => { $('#' + id).innerHTML = arr.map(x => `<option value="${esc(x)}"></option>`).join(''); };
  fillDL('dl-event', OPT.event); fillDL('dl-subevent', OPT.subevent); fillDL('dl-service', OPT.service);
  $('#dl-contacts').innerHTML = boot.contacts.map(c => `<option value="${esc(c.mobile)}">${esc(c.name)}</option>`).join('');

  /* ---------- 1. companies ---------- */
  document.querySelectorAll('#companies input').forEach(cb => {
    cb.checked = S.companies.includes(+cb.value);
    cb.addEventListener('change', () => {
      S.companies = [...document.querySelectorAll('#companies input:checked')].map(x => +x.value);
    });
  });

  /* ---------- 2. customer ---------- */
  const cm = $('#c_mobile'), cn = $('#c_name'), cp = $('#c_place'), ce = $('#c_email'), cs = $('#c_status');
  cm.value = S.mobile || ''; cn.value = S.name || ''; cp.value = S.place || ''; ce.value = S.email || '';
  let autoFilled = false, lookupTimer = null, lastLooked = '';
  if (S.id) { cs.textContent = 'Customer details saved with this quote. Edit here to update the contact.'; }
  const digits = v => { let d = (v || '').replace(/\D/g, ''); if (d.length === 12 && d.startsWith('91')) d = d.slice(2); if (d.length === 11 && d.startsWith('0')) d = d.slice(1); return d; };
  async function lookup() {
    const d = digits(cm.value);
    if (d.length !== 10 || d === lastLooked) return;
    lastLooked = d;
    const r = await fetch('/api/contact?mobile=' + d).then(x => x.json()).catch(() => ({ found: false }));
    if (digits(cm.value) !== d) return;
    if (r.found) {
      cn.value = r.name; cp.value = r.place; ce.value = r.email || '';
      S.name = r.name; S.place = r.place; S.email = r.email || '';
      autoFilled = true;
      cs.className = 'hint ok'; cs.textContent = '✓ Existing customer – details filled from Contacts.';
    } else {
      if (autoFilled) { cn.value = cp.value = ce.value = ''; S.name = S.place = S.email = ''; }
      autoFilled = false;
      cs.className = 'hint new'; cs.textContent = 'New customer – enter name & place. They will be saved to Contacts automatically.';
    }
  }
  cm.addEventListener('input', () => {
    S.mobile = cm.value; clearTimeout(lookupTimer);
    if (digits(cm.value).length !== 10) { lastLooked = ''; cs.textContent = ''; }
    lookupTimer = setTimeout(lookup, 250);
  });
  cm.addEventListener('change', lookup);
  cn.addEventListener('input', () => S.name = cn.value);
  cp.addEventListener('input', () => S.place = cp.value);
  ce.addEventListener('input', () => S.email = ce.value);

  /* ---------- 3. days / sub events / services ---------- */
  const daysEl = $('#days');
  const addDaysStr = (s, n) => {
    if (!s) return '';
    const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const rowHTML = (r, ri) => `
    <div class="srow" data-r="${ri}">
      <input data-f="service" list="dl-service" placeholder="Service (e.g. Traditional Photography)" value="${esc(r.service)}">
      <input data-f="amount" class="amt" type="number" inputmode="decimal" min="0" step="any" placeholder="Amount ₹" value="${esc(r.amount)}">
      <input data-f="note" class="note" placeholder="Note (optional)" value="${esc(r.note)}">
      <button type="button" class="icon-btn del" data-act="del-row" title="Remove">✕</button>
    </div>`;
  const subHTML = (s, si) => {
    const used = new Set(s.rows.map(r => r.service));
    const quick = OPT.service.filter(x => !used.has(x)).slice(0, 7)
      .map(x => `<button type="button" class="chip" data-act="quick" data-v="${esc(x)}">+ ${esc(x)}</button>`).join('');
    return `
    <div class="sub" data-s="${si}">
      <div class="sub-head">
        <input data-f="name" list="dl-subevent" placeholder="Sub event – e.g. Engagement, Haldi (optional)" value="${esc(s.name)}">
        <button type="button" class="icon-btn del" data-act="del-sub" title="Remove sub event">✕</button>
      </div>
      <div class="rows">${s.rows.map(rowHTML).join('')}</div>
      <div class="sub-foot">
        <div class="quickchips">${quick}</div>
        <div><button type="button" class="btn small ghost" data-act="add-row">＋ Add service</button>
        <span class="sub-total" data-subtotal></span></div>
      </div>
    </div>`;
  };
  function renderDays() {
    daysEl.innerHTML = S.days.map((d, di) => `
    <div class="day" data-d="${di}">
      <div class="day-head">
        <span class="day-badge">DAY ${di + 1}</span>
        <label>Main event <b class="req">*</b><input data-f="main_event" list="dl-event" placeholder="e.g. Marriage" value="${esc(d.main_event)}"></label>
        <label>Date of event <b class="req">*</b><input data-f="date" type="date" value="${esc(d.date)}"></label>
        <div class="day-actions">
          <button type="button" class="icon-btn" data-act="dup-day" title="Duplicate this day">⧉</button>
          <button type="button" class="icon-btn del" data-act="del-day" title="Remove day">✕</button>
        </div>
      </div>
      ${d.subs.map(subHTML).join('')}
      <button type="button" class="btn ghost add" data-act="add-sub">＋ Add sub event</button>
    </div>`).join('');
    recalc();
  }

  daysEl.addEventListener('input', e => {
    const t = e.target, f = t.dataset.f; if (!f) return;
    const day = S.days[+t.closest('.day').dataset.d];
    if (t.closest('.srow')) day.subs[+t.closest('.sub').dataset.s].rows[+t.closest('.srow').dataset.r][f] = t.value;
    else if (t.closest('.sub-head')) day.subs[+t.closest('.sub').dataset.s].name = t.value;
    else day[f] = t.value;
    if (f === 'amount') recalc();
  });
  daysEl.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const dEl = b.closest('.day'), di = +dEl.dataset.d, day = S.days[di];
    const sEl = b.closest('.sub'), si = sEl ? +sEl.dataset.s : -1;
    const rEl = b.closest('.srow'), ri = rEl ? +rEl.dataset.r : -1;
    switch (b.dataset.act) {
      case 'add-sub': day.subs.push(blankSub()); break;
      case 'del-sub': day.subs.splice(si, 1); if (!day.subs.length) day.subs.push(blankSub()); break;
      case 'add-row': day.subs[si].rows.push(blankRow()); break;
      case 'del-row': day.subs[si].rows.splice(ri, 1); if (!day.subs[si].rows.length) day.subs[si].rows.push(blankRow()); break;
      case 'quick': {
        const rows = day.subs[si].rows, last = rows[rows.length - 1];
        if (last && !last.service && !last.amount) last.service = b.dataset.v; else rows.push({ service: b.dataset.v, amount: '', note: '' });
        break;
      }
      case 'del-day':
        if (S.days.length === 1) { S.days[0] = blankDay(); } else S.days.splice(di, 1); break;
      case 'dup-day': {
        const c = JSON.parse(JSON.stringify(day)); c.date = addDaysStr(day.date, 1);
        S.days.splice(di + 1, 0, c); break;
      }
    }
    renderDays();
    if (b.dataset.act === 'quick' || b.dataset.act === 'add-row') {
      const subNow = daysEl.querySelectorAll('.day')[di].querySelectorAll('.sub')[si];
      const rows = subNow.querySelectorAll('.srow'), last = rows[rows.length - 1];
      (b.dataset.act === 'quick' ? last.querySelector('[data-f=amount]') : last.querySelector('[data-f=service]')).focus();
    }
  });
  $('#addDay').addEventListener('click', () => {
    const prev = S.days[S.days.length - 1];
    S.days.push({ main_event: prev.main_event, date: addDaysStr(prev.date, 1), subs: [blankSub()] });
    renderDays();
    const last = daysEl.querySelectorAll('.day'); last[last.length - 1].scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  /* ---------- 4. totals ---------- */
  const pct = $('#t_pct'), vt = $('#valid_till');
  pct.value = S.discount_pct || 0; vt.value = S.valid_till || '';
  pct.addEventListener('input', () => { S.discount_pct = pct.value; recalc(); });
  vt.addEventListener('change', () => S.valid_till = vt.value);
  function recalc() {
    let sub = 0;
    daysEl.querySelectorAll('.sub').forEach(el => {
      const d = +el.closest('.day').dataset.d, s = +el.dataset.s;
      const t = S.days[d].subs[s].rows.reduce((a, r) => a + (parseFloat(r.amount) || 0), 0);
      el.querySelector('[data-subtotal]').textContent = t ? 'Sub total ' + inr(t) : '';
      sub += t;
    });
    const p = Math.min(100, Math.max(0, parseFloat(S.discount_pct) || 0));
    const disc = Math.round(sub * p) / 100, fin = sub - disc;
    $('#t_sub').textContent = inr(sub);
    $('#t_disc').textContent = (disc ? '− ' : '') + inr(disc);
    $('#t_final').textContent = inr(fin);
    $('#t_final2').textContent = inr(fin);
  }

  /* ---------- 5. multi-select dropdowns ---------- */
  function MultiSelect(el, kind, label, selected) {
    const list = [...new Set([...OPT[kind], ...selected])];
    el.innerHTML = `<button type="button" class="ms-btn"><span class="ms-label"></span></button>
      <div class="ms-panel"><div class="ms-items"></div>
      <div class="ms-add"><input placeholder="Add new ${label}…"><button type="button" class="btn small primary">Add</button></div></div>
      <div class="ms-tags"></div>`;
    const btn = $('.ms-btn', el), items = $('.ms-items', el), tags = $('.ms-tags', el), inp = $('.ms-add input', el);
    const labelEl = $('.ms-label', el);
    const refresh = () => {
      labelEl.textContent = selected.length ? selected.length + ' selected' : 'Select ' + label + '…';
      tags.innerHTML = selected.map((x, i) => `<span class="tag"><span title="${esc(x)}">${esc(x)}</span><button type="button" data-i="${i}">✕</button></span>`).join('');
      items.querySelectorAll('input').forEach(cb => cb.checked = selected.includes(cb.value));
    };
    const addItem = t => {
      const lab = document.createElement('label'); lab.className = 'ms-item';
      lab.innerHTML = `<input type="checkbox" value="${esc(t)}"><span>${esc(t)}</span>`;
      items.appendChild(lab);
    };
    list.forEach(addItem);
    items.addEventListener('change', e => {
      const v = e.target.value;
      if (e.target.checked) { if (!selected.includes(v)) selected.push(v); } else { const i = selected.indexOf(v); if (i > -1) selected.splice(i, 1); }
      refresh();
    });
    tags.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { selected.splice(+b.dataset.i, 1); refresh(); } });
    const add = () => {
      const t = inp.value.trim(); if (!t) return;
      if (!list.includes(t)) { list.push(t); addItem(t); api('/api/options', { json: { kind, text: t } }); }
      if (!selected.includes(t)) selected.push(t);
      inp.value = ''; refresh();
    };
    $('.ms-add button', el).addEventListener('click', add);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    btn.addEventListener('click', () => el.classList.toggle('open'));
    document.addEventListener('click', e => { if (!el.contains(e.target)) el.classList.remove('open'); });
    refresh();
  }
  MultiSelect($('#ms_inclusion'), 'inclusion', 'inclusions', S.inclusions);
  MultiSelect($('#ms_terms'), 'terms', 'terms & conditions', S.terms);

  /* ---------- 6. photos ---------- */
  const grid = $('#photoGrid');
  function renderPhotos() {
    grid.innerHTML = PHOTOS.map(p => {
      const i = S.photo_ids.indexOf(p.id);
      return `<div class="ph ${i > -1 ? 'sel' : ''}" data-id="${p.id}"><img loading="lazy" src="${esc(p.url)}" alt=""><span class="ord">${i + 1}</span><button type="button" class="x" title="Delete from library">✕</button></div>`;
    }).join('') || '<p class="muted small">No photos yet – upload some to make the quote beautiful.</p>';
    $('#photoCount').textContent = S.photo_ids.length ? S.photo_ids.length + ' selected for this quote' : '';
  }
  grid.addEventListener('click', async e => {
    const card = e.target.closest('.ph'); if (!card) return;
    const id = +card.dataset.id;
    if (e.target.closest('.x')) {
      if (!confirm('Delete this photo from your library?')) return;
      await api('/api/photos/' + id + '/delete');
      PHOTOS = PHOTOS.filter(p => p.id !== id); S.photo_ids = S.photo_ids.filter(x => x !== id);
    } else {
      const i = S.photo_ids.indexOf(id);
      if (i > -1) S.photo_ids.splice(i, 1); else S.photo_ids.push(id);
    }
    renderPhotos();
  });
  $('#photoInput').addEventListener('change', async e => {
    const files = [...e.target.files]; if (!files.length) return;
    e.target.value = '';
    let done = 0, failed = 0, lastErr = '';
    /* one photo per request (Vercel limit ~4.5 MB per request) – shrunk in the browser first */
    for (const f of files) {
      toast('Uploading photo ' + (done + failed + 1) + ' of ' + files.length + '…', 20000);
      const small = await shrinkImage(f, 2000, false);
      const fd = new FormData(); fd.append('photos', small);
      const r = await api('/api/photos', { body: fd });
      if (r.ok) { r.photos.forEach(p => { PHOTOS.unshift(p); S.photo_ids.push(p.id); }); done++; renderPhotos(); }
      else { failed++; lastErr = (r.errors || ['Upload failed'])[0]; }
    }
    renderPhotos();
    toast(failed ? (done + ' added, ' + failed + ' failed: ' + lastErr) : (done + ' photo(s) added ✓'), failed ? 6000 : 2600);
  });

  /* ---------- save ---------- */
  const errBox = $('#errors');
  $('#saveBtn').addEventListener('click', async () => {
    errBox.hidden = true;
    const btn = $('#saveBtn'); btn.disabled = true; btn.textContent = 'Saving…';
    const payload = {
      companies: S.companies, mobile: cm.value, name: cn.value, place: cp.value, email: ce.value,
      days: S.days, discount_pct: S.discount_pct, valid_till: S.valid_till,
      inclusions: S.inclusions, terms: S.terms, photo_ids: S.photo_ids,
    };
    const r = S.id ? await api('/api/quotes/' + S.id, { method: 'PUT', json: payload }) : await api('/api/quotes', { json: payload });
    if (r.ok) { location.href = r.url; return; }
    btn.disabled = false; btn.innerHTML = '💾 Save &amp; create quote';
    errBox.innerHTML = '<b>Please fix the following:</b><ul>' + (r.errors || ['Something went wrong']).map(x => `<li>${esc(x)}</li>`).join('') + '</ul>';
    errBox.hidden = false; errBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  renderDays(); renderPhotos();
})();
