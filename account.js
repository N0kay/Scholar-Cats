/* Scholar Cats V6 — Shared account, avatar presets, API, and scoring helpers */
(function (w) {
  const AUTH_KEY = 'scholarcats_auth_v1';

  const PRESET_AVATARS = [
    {
      id: 'preset:cat-crimson',
      label: 'Crimson Cat',
      svg: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="#2b0f17"/><path d="M16 26 L18 10 L29 20 L35 20 L46 10 L48 26 C50 40 44 50 32 50 C20 50 14 40 16 26 Z" fill="#ec334c"/><circle cx="25" cy="33" r="3.5" fill="#fff4e0"/><circle cx="39" cy="33" r="3.5" fill="#fff4e0"/><path d="M29 40 L32 43 L35 40" stroke="#fff4e0" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>',
    },
    {
      id: 'preset:cat-gold',
      label: 'Gold Cat',
      svg: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="#2a200f"/><path d="M16 26 L18 10 L29 20 L35 20 L46 10 L48 26 C50 40 44 50 32 50 C20 50 14 40 16 26 Z" fill="#f2c14e"/><circle cx="25" cy="33" r="3.5" fill="#0d0b0f"/><circle cx="39" cy="33" r="3.5" fill="#0d0b0f"/><path d="M29 40 L32 43 L35 40" stroke="#0d0b0f" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>',
    },
    {
      id: 'preset:cat-cream',
      label: 'Cream Cat',
      svg: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="#17101a"/><path d="M16 26 L18 10 L29 20 L35 20 L46 10 L48 26 C50 40 44 50 32 50 C20 50 14 40 16 26 Z" fill="#fff4e0"/><circle cx="25" cy="33" r="3.5" fill="#ec334c"/><circle cx="39" cy="33" r="3.5" fill="#ec334c"/><path d="M29 40 L32 43 L35 40" stroke="#0d0b0f" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>',
    },
    {
      id: 'preset:anchor',
      label: 'Anchor',
      svg: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="#141e30"/><circle cx="32" cy="17" r="5" fill="none" stroke="#f2c14e" stroke-width="3.5"/><line x1="32" y1="22" x2="32" y2="48" stroke="#fff4e0" stroke-width="4" stroke-linecap="round"/><line x1="22" y1="28" x2="42" y2="28" stroke="#fff4e0" stroke-width="4" stroke-linecap="round"/><path d="M17 39 C17 48 47 48 47 39" fill="none" stroke="#ec334c" stroke-width="4" stroke-linecap="round"/></svg>',
    },
    {
      id: 'preset:star',
      label: 'Honor Star',
      svg: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="#211018"/><polygon points="32,10 38,24 53,25 41,35 45,50 32,42 19,50 23,35 11,25 26,24" fill="#f2c14e" stroke="#ec334c" stroke-width="2"/></svg>',
    },
    {
      id: 'preset:shield',
      label: 'Fleet Shield',
      svg: '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="#17101a"/><path d="M32 10 L50 17 L48 36 C46 46 39 51 32 54 C25 51 18 46 16 36 L14 17 Z" fill="#ec334c" stroke="#fff4e0" stroke-width="2.5"/><path d="M32 18 L32 45" stroke="#fff4e0" stroke-width="3"/><path d="M22 30 L42 30" stroke="#fff4e0" stroke-width="3"/></svg>',
    },
  ];

  function getAuth() {
    try {
      const raw = localStorage.getItem(AUTH_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function setAuth(data) {
    try {
      if (data) localStorage.setItem(AUTH_KEY, JSON.stringify(data));
      else localStorage.removeItem(AUTH_KEY);
    } catch (_) {}
  }

  function clearAuth() { setAuth(null); }
  function getToken() { const a = getAuth(); return a && a.token ? a.token : ''; }
  function getUser() { const a = getAuth(); return a && a.user ? a.user : null; }

  async function api(payload) {
    if (typeof API_URL === 'undefined' || !API_URL) throw new Error('API_URL is missing in config.js.');
    const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify(payload) });
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || 'Request failed.');
    return j;
  }

  function avatarNode(avatarValue, sizeClass) {
    const wrap = document.createElement('span');
    wrap.className = 'sc-avatar' + (sizeClass ? ' ' + sizeClass : '');
    const val = String(avatarValue || 'preset:cat-crimson');
    if (val.startsWith('data:image/')) {
      const img = document.createElement('img');
      img.src = val;
      img.alt = 'Profile picture';
      wrap.appendChild(img);
      return wrap;
    }
    const preset = PRESET_AVATARS.find(p => p.id === val) || PRESET_AVATARS[0];
    wrap.innerHTML = preset.svg;
    return wrap;
  }

  function resizeAvatarFile(file, size) {
    const dim = size || 128;
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Please choose an image file.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read that image.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = dim;
          canvas.height = dim;
          const ctx = canvas.getContext('2d');
          const minSide = Math.min(img.width, img.height);
          ctx.drawImage(img, (img.width - minSide) / 2, (img.height - minSide) / 2, minSide, minSide, 0, 0, dim, dim);
          let dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          if (dataUrl.length > 42000) dataUrl = canvas.toDataURL('image/jpeg', 0.55);
          if (dataUrl.length > 45000) reject(new Error('Image is still too large after resizing.'));
          else resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function formatMonthLabel(monthKey) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
    if (!m) return String(monthKey || '');
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
    return d.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  w.SC = {
    AUTH_KEY,
    PRESET_AVATARS,
    getAuth,
    setAuth,
    clearAuth,
    getToken,
    getUser,
    api,
    avatarNode,
    resizeAvatarFile,
    formatMonthLabel,
  };
})(window);
