/* Quote view – share actions */
(() => {
  const S = JSON.parse(document.getElementById('share').textContent);
  const mailDlg = document.getElementById('mailDlg'), form = document.getElementById('mailForm');
  const busy = document.getElementById('pdfBusy');

  async function getPdfFile() {
    busy.hidden = false;
    try {
      const res = await fetch(S.pdf_url);
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      return new File([blob], S.filename, { type: 'application/pdf' });
    } finally { busy.hidden = true; }
  }
  const download = file => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
  };

  /* WhatsApp: on phones this shares the PDF itself; on a computer it opens the chat with the
     message ready and downloads the PDF so you can attach it. */
  document.getElementById('btnWa').addEventListener('click', async () => {
    if (!S.server_pdf) {   // online version: the message carries the public link to the quote
      window.open('https://wa.me/' + S.wa_phone + '?text=' + encodeURIComponent(S.wa_msg), '_blank');
      return;
    }
    let file;
    try { file = await getPdfFile(); } catch (e) { toast('PDF could not be created: ' + e.message.slice(0, 120), 5000); return; }
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: S.wa_msg, title: S.subject }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    download(file);
    window.open('https://wa.me/' + S.wa_phone + '?text=' + encodeURIComponent(S.wa_msg), '_blank');
    toast('PDF downloaded – attach it in the WhatsApp chat that just opened.', 6000);
  });

  document.getElementById('btnMail').addEventListener('click', () => mailDlg.showModal());
  document.getElementById('mailto').addEventListener('click', async () => {
    if (S.server_pdf) { try { download(await getPdfFile()); } catch (e) { toast('PDF could not be created.'); } }
    const to = form.to.value.trim();
    location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(form.subject.value) +
      '&body=' + encodeURIComponent(form.body.value);
    if (S.server_pdf) toast('PDF downloaded – attach it to the email.', 6000);
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Sending…';
    const r = await api(location.pathname + '/email', { json: { to: form.to.value, subject: form.subject.value, body: form.body.value } });
    btn.disabled = false; btn.textContent = S.server_pdf ? 'Send with PDF' : 'Send email';
    if (r.ok) { mailDlg.close(); toast('Email sent ✓'); } else toast(r.error || 'Could not send', 6000);
  });
})();
