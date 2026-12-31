(() => {
  const FALLBACK_NAME = 'Sabino Meza';
  const nameNodes = document.querySelectorAll('[data-contact-name]');
  const emailNodes = document.querySelectorAll('[data-contact-email]');
  if (!nameNodes.length && !emailNodes.length) return;

  function render(name, email) {
    for (const el of nameNodes) el.textContent = name || FALLBACK_NAME;
    for (const el of emailNodes) {
      if (email) {
        const a = document.createElement('a');
        a.href = 'mailto:' + email;
        a.textContent = email;
        el.replaceChildren(a);
      } else {
        el.textContent = 'Available via @scholar.cats on Instagram';
      }
    }
  }

  render(FALLBACK_NAME, '');
  if (typeof API_URL === 'undefined' || !API_URL) return;

  fetch(API_URL, {
    method: 'POST',
    body: JSON.stringify({ action: 'siteContact' }),
  })
    .then(r => r.json())
    .then(j => {
      if (!j || !j.ok) return;
      render(j.name || FALLBACK_NAME, j.email || '');
    })
    .catch(() => {});
})();
