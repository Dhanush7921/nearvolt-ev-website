// Sends deletion requests to the same Google Apps Script web app as the other forms (tab "Contact Messages").
(() => {
  const url = (window.NV_PUBLIC_CONFIG || {}).sheetsUrl || '';
  const ready = /^https:\/\/script\.google\.com\/(?:[\w.-]+\/)*s\/[\w-]+\/exec$/.test(url);
  const form = document.getElementById('f');
  const msg = document.getElementById('msg');
  const button = form.querySelector('button');
  document.getElementById('config').hidden = ready;
  const newId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
  button.disabled = false; // off in the HTML, so nothing can be sent before this script handles it
  let busy = false;
  let id = newId();
  form.addEventListener('input', () => { if (!busy) id = newId(); }); // changed details are a new request; a plain retry is not

  const say = (text, field) => {
    msg.textContent = text;
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); } else msg.focus();
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const { name, email, phone, details, website, consent } = form.elements;
    if (!name.value.trim()) return say('Enter your name.', name);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) return say('Enter an email address like name@example.com.', email);
    if (phone.value.trim() && !/^(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/.test(phone.value.trim())) return say('Enter a 10-digit Indian mobile number, or leave it empty.', phone);
    if (!consent.checked) return say('Tick the consent box so that we can store your request.', consent);
    if (!ready) return say('Not sent. This form is not connected yet, so nothing was sent or saved.');
    busy = true;
    button.disabled = true;
    button.textContent = 'Sending…';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ form: 'contact', submissionId: id, name: name.value.trim(), email: email.value.trim(), phone: phone.value.trim(), category: 'Account deletion request', message: details.value.trim() || 'Please delete my account.', source: '/delete-account', consent: true, website: website.value }),
        signal: ctrl.signal,
        credentials: 'omit',
      });
      const json = await res.json();
      if (json.ok) { form.reset(); id = newId(); }
      say(json.ok ? 'Request received. We will contact you to confirm before we delete anything.' : json.error || 'Your request was not saved. Please try again.');
    } catch {
      say('We could not confirm that your request was saved. It is safe to press the button again.');
    } finally {
      clearTimeout(timer);
      busy = false;
      button.disabled = false;
      button.textContent = 'Request deletion';
    }
  });
})();
