/* Master tracker – update dialog */
(() => {
  const dlg = document.getElementById('updDlg'), form = document.getElementById('updForm');
  const err = document.getElementById('updErr');
  const reasons = [...form.lost_select.options].map(o => o.value);
  let cur = null;

  const showSections = () => {
    const st = form.status.value;
    form.querySelectorAll('.sect').forEach(s => s.classList.toggle('on', s.dataset.show.split(' ').includes(st)));
  };
  const calcDue = () => {
    const b = parseFloat(form.booked_amt.value) || 0, m = parseFloat(form.mbd.value) || 0;
    form.outstanding.value = inr(Math.max(0, b - m));
  };
  const setDate = days => {
    const d = new Date(); d.setDate(d.getDate() + days);
    form.followup_date.value = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (form.status.value === 'quoted') form.status.value = 'followup';
    showSections();
  };

  document.querySelectorAll('[data-upd]').forEach(b => b.addEventListener('click', () => {
    cur = JSON.parse(b.dataset.upd);
    document.getElementById('updTitle').textContent = 'Update ' + cur.number;
    document.getElementById('updSub').textContent = cur.name + ' · Quote ' + inr(cur.final);
    form.status.value = cur.status;
    form.followup_date.value = cur.followup_date; form.followup_note.value = cur.followup_note;
    form.booked_amt.value = cur.booked || ''; form.mbd.value = cur.mbd || '';
    if (cur.lost) {
      if (reasons.includes(cur.lost)) { form.lost_select.value = cur.lost; form.lost_text.value = ''; }
      else { form.lost_select.value = 'Other'; form.lost_text.value = cur.lost; }
    } else { form.lost_select.selectedIndex = 0; form.lost_text.value = ''; }
    err.hidden = true; showSections(); calcDue(); dlg.showModal();
  }));

  form.querySelectorAll('input[name=status]').forEach(r => r.addEventListener('change', showSections));
  form.booked_amt.addEventListener('input', calcDue); form.mbd.addEventListener('input', calcDue);
  form.querySelectorAll('[data-days]').forEach(c => c.addEventListener('click', () => setDate(+c.dataset.days)));

  form.addEventListener('submit', async e => {
    e.preventDefault(); err.hidden = true;
    const st = form.status.value;
    if (!st) { err.textContent = 'Choose a status.'; err.hidden = false; return; }
    let lost = '';
    if (st === 'lost') {
      const sel = form.lost_select.value, txt = form.lost_text.value.trim();
      lost = sel === 'Other' ? (txt || 'Other') : (txt ? sel + ' – ' + txt : sel);
    }
    const r = await api('/api/quotes/' + cur.id + '/status', { json: {
      status: st, followup_date: form.followup_date.value, followup_note: form.followup_note.value,
      booked_amt: form.booked_amt.value, mbd: form.mbd.value, lost_reason: lost,
    } });
    if (r.ok) { location.reload(); return; }
    err.textContent = (r.errors || ['Could not save'])[0]; err.hidden = false;
  });
})();
