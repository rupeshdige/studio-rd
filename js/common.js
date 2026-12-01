/* Shared helpers */
window.CSRF = document.querySelector('meta[name=csrf-token]')?.content || '';

window.toast = function (msg, ms = 2600) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
};

window.api = async function (url, opts = {}) {
  const o = Object.assign({ method: 'POST', headers: {} }, opts);
  o.headers['X-CSRF-Token'] = window.CSRF;
  if (o.json !== undefined) {
    o.headers['Content-Type'] = 'application/json';
    o.body = JSON.stringify(o.json);
    delete o.json;
  }
  let res, data = {};
  try {
    res = await fetch(url, o);
    data = await res.json();
  } catch (e) {
    data = { ok: false, errors: ['Network problem – please try again.'] };
  }
  if (res && res.status === 401) { location.href = '/login'; }
  return data;
};

window.inr = function (n) {
  n = Number(n) || 0;
  const neg = n < 0; n = Math.abs(n);
  const paise = Math.round(n * 100), whole = Math.floor(paise / 100), frac = paise % 100;
  let s = String(whole);
  if (s.length > 3) {
    let head = s.slice(0, -3), tail = s.slice(-3), parts = [];
    while (head.length > 2) { parts.unshift(head.slice(-2)); head = head.slice(0, -2); }
    if (head) parts.unshift(head);
    s = parts.concat(tail).join(',');
  }
  if (frac) s += '.' + String(frac).padStart(2, '0');
  return (neg ? '-' : '') + '₹' + s;
};

/* Phone photos are often 5-10 MB but Vercel accepts at most ~4.5 MB per request, so shrink images
   in the browser before uploading (the server shrinks them again to its final size). */
window.shrinkImage = async function (file, maxDim, keepPng) {
  if (!file || !file.type || !file.type.startsWith('image/')) return file;
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) { return file; }                       // format the browser cannot read: send as is
  const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1.2 * 1024 * 1024) { bmp.close && bmp.close(); return file; }
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  const png = keepPng && file.type === 'image/png';
  const blob = await new Promise(r => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.86));
  if (!blob) return file;
  const base = (file.name || 'image').replace(/\.[^.]+$/, '');
  return new File([blob], base + (png ? '.png' : '.jpg'), { type: blob.type });
};

document.querySelectorAll('input[type=file][data-shrink]').forEach(inp => {
  inp.addEventListener('change', async () => {
    const max = +inp.dataset.shrink || 2000;
    try {
      const dt = new DataTransfer();
      for (const f of inp.files) dt.items.add(await shrinkImage(f, max, true));
      inp.files = dt.files;
    } catch (e) { /* keep the original selection */ }
  });
});

/* dialogs: close buttons + click on backdrop */
document.querySelectorAll('dialog.dlg').forEach(d => {
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
});
