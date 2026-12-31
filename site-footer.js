(() => {
  if (document.querySelector('footer.sc-footer')) return;
  const old = document.querySelector('body > footer');
  const footer = document.createElement('footer');
  footer.className = 'wrap sc-footer';
  footer.setAttribute('aria-label', 'Site information and legal links');
  const credit = document.createElement('span');
  credit.innerHTML = 'Independent student study tool &middot; Not an official U.S. Navy or DoD website &middot; Photos: Paloma Valley High School NJROTC, Menifee, California';
  const links = document.createElement('nav');
  links.className = 'sc-footer-links';
  links.setAttribute('aria-label', 'Legal and credits');
  const items = [
    ['privacy.html', 'Privacy Policy'],
    ['terms.html', 'Terms & Conditions'],
    ['cookies.html', 'Cookie Policy'],
    ['accessibility.html', 'Accessibility'],
    ['assets/photos.txt', 'Photo credits'],
  ];
  for (const [href, text] of items) {
    const a = document.createElement('a');
    a.href = href;
    a.textContent = text;
    if (location.pathname.endsWith('/' + href)) a.setAttribute('aria-current', 'page');
    links.append(a);
  }
  footer.append(credit, links);
  if (old) old.replaceWith(footer);
  else document.body.append(footer);
})();
