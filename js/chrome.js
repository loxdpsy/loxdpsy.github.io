  (function initSiteChromePR41() {
    const encSvg = (svg) => 'data:image/svg+xml,' + svg
      .replace(/\s+/g, ' ').trim()
      .replace(/#/g, '%23').replace(/"/g, '%22').replace(/</g, '%3C').replace(/>/g, '%3E');

    function getGenshinPageTitle(config = {}) {
      const version = String(config.currentVersion || '').trim();
      return `Хайтэм? · Genshin Impact Live Station${version ? ` (v${version})` : ''}`;
    }

    function getPageTitle(key, meta) {
      if (key !== 'genshin') return meta && meta.title ? meta.title : '';
      let config = {};
      try { if (typeof CONFIG !== 'undefined' && CONFIG) config = CONFIG; } catch {}
      return getGenshinPageTitle(config);
    }

    const PAGE_CHROME = {
      genshin: {
        title: 'Хайтэм? · Genshin Impact Live Station',
        brandWord: 'Хайтэм',
        brandSuffix: '?',
        brandSub: 'Хайтэм?',
        brandTip: 'Хайтэм? · Genshin Impact Live Station',
        themeColor: '#12192b',
        badge: 'Teyvat Live Station',
        fav: encSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#141e34"/><stop offset="100%" stop-color="#090d18"/></linearGradient><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff0c2"/><stop offset="100%" stop-color="#b99346"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#g)"/><polygon points="32,8 56,32 32,56 8,32" fill="none" stroke="url(#a)" stroke-width="2.5"/><path d="M32 14L36.2 27.8L50 32L36.2 36.2L32 50L27.8 36.2L14 32L27.8 27.8Z" fill="url(#a)"/><circle cx="32" cy="32" r="4" fill="#0d1424"/></svg>')
      },
      skirk: {
        title: 'Skirk · Void Star — Abyssal Showcase',
        brandWord: 'Хайтэм',
        brandSuffix: '?',
        brandSub: 'Хайтэм?',
        brandTip: 'Хайтэм? · SKIRK — Abyssal Showcase',
        themeColor: '#070b16',
        badge: 'Abyssal Rift · Skirk Showcase',
        fav: encSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0a1329"/><stop offset="100%" stop-color="#170f2e"/></linearGradient><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#86e2ff"/><stop offset="100%" stop-color="#b29eff"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#g)"/><circle cx="32" cy="32" r="22" fill="none" stroke="url(#a)" stroke-width="2" stroke-dasharray="10 4"/><path d="M32 7L37 26L57 32L37 38L32 57L27 38L7 32L27 26Z" fill="url(#a)"/><circle cx="32" cy="32" r="4.5" fill="#070b16"/></svg>')
      },
      asta: {
        title: 'Asta · Anti-Magic — Black Clover Archive',
        brandWord: 'Хайтэм',
        brandSuffix: '?',
        brandSub: 'Хайтэм?',
        brandTip: 'Хайтэм? · ASTA — Black Clover Archive',
        themeColor: '#070608',
        badge: 'Black Clover Archive · bclover.jp Tribute',
        fav: encSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="6" fill="#080507"/><rect x="3" y="3" width="58" height="58" rx="4" fill="none" stroke="#d8b34c" stroke-width="2.6"/><rect x="0" y="0" width="64" height="6" fill="#C40002"/><g transform="translate(32 34) scale(1.9) translate(-12 -12)" fill="#C40002" stroke="#f5d98a" stroke-width=".6"><path d="M12 11.4c-1.1-2.8-3.4-5.2-1.8-7.4 1-1.3 2.6-1.3 3.6 0 1.6 2.2-.7 4.6-1.8 7.4zm.5.4c2.8-1 5.6-2.5 7.4-.3 1 1.3.5 3-1 3.5-2.5.8-4.2-2-6.4-3.2zm-.2.7c2 2.2 3.8 5 1.8 7-1.2 1.1-3 .7-3.4-.9-.6-2.2 1.2-4 1.6-6.1zm-.7 0c.2 2.2-1.4 4.7-3.6 4.4-1.6-.2-2.6-1.8-2-3.3.9-2.2 3.5-1.6 5.6-1.1zm-.1-.7c-2.6-.7-5.9-1.2-6.4-3.7-.3-1.6 1-3 2.6-2.8 2.4.3 2.8 3.6 3.8 6.5z"/></g></svg>')
      },
      dontoliver: {
        title: 'Don Toliver · NITROUS (2026) — Porsche Garage',
        brandWord: 'Хайтэм',
        brandSuffix: '?',
        brandSub: 'Хайтэм?',
        brandTip: 'Хайтэм? · NITROUS — Don Toliver Official Homage',
        themeColor: '#0b0d11',
        badge: 'Don Toliver · NITROUS (2026)',
        fav: encSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="10" fill="#111214"/><rect x="4" y="4" width="56" height="56" rx="7" fill="none" stroke="#f4d03f" stroke-width="2.5"/><path d="M16 49L23 15h8.2l8.1 22.4L44 15h7L44 49h-8l-8.2-22.8L23 49H16z" fill="#ffffff"/><circle cx="52" cy="12" r="4" fill="#0a2288"/></svg>')
      },
      etherealmber: {
        title: 'Etherealmber · Swiss Commerce Engine',
        brandWord: 'Хайтэм',
        brandSuffix: '?',
        brandSub: 'Хайтэм?',
        brandTip: 'Хайтэм? · ETHEREAL — Atlas Commerce',
        themeColor: '#09090b',
        badge: 'Etherealmber · Swiss Commerce Engine',
        fav: encSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#09090b"/><rect x="5" y="5" width="54" height="54" fill="none" stroke="#ffffff" stroke-width="2.4"/><path d="M20 18H44V24H27V29H41V35H27V40H44V46H20Z" fill="#ffffff"/></svg>')
      }
    };

    window.__giRestorePageTitle = function restorePageTitle(overrideKey) {
      const requestedKey = overrideKey || (document.documentElement && document.documentElement.getAttribute('data-page')) || 'genshin';
      const k = PAGE_CHROME[requestedKey] ? requestedKey : 'genshin';
      const meta = PAGE_CHROME[k];
      if (meta) document.title = getPageTitle(k, meta);
    };

    window.__syncGenshinTitle = function syncGenshinTitle() {
      const page = document.documentElement && document.documentElement.getAttribute('data-page');
      if (!page || page === 'genshin') document.title = getPageTitle('genshin', PAGE_CHROME.genshin);
    };

    window.__applyPageChrome = function applyPageChrome(pageKey) {
      const key = PAGE_CHROME[pageKey] ? pageKey : 'genshin';
      const meta = PAGE_CHROME[key];
      if (document.documentElement) document.documentElement.setAttribute('data-page', key);
      if (meta.title) {
        document.title = getPageTitle(key, meta);
      }
      const fav = document.getElementById('site-favicon');
      if (fav) fav.setAttribute('href', meta.fav);
      const sFav = document.getElementById('site-shortcut-icon');
      if (sFav) sFav.setAttribute('href', meta.fav);
      const pill = document.getElementById('footer-service-pill');
      if (pill) pill.textContent = meta.badge;
      const brandEl = document.querySelector('header.nav#site-nav .brand--teyvat');
      const shortNames = { genshin: 'GENSHIN', skirk: 'SKIRK', asta: 'ASTA', dontoliver: 'NITROUS', etherealmber: 'ETHEREAL' };
      const activeBrandLabel = shortNames[key] || key.toUpperCase();
      if (brandEl) {
        brandEl.setAttribute('data-active-label', activeBrandLabel);
        brandEl.setAttribute('href', '#' + (key === 'genshin' ? 'top' : key));
        brandEl.setAttribute('data-go-page', key);
        brandEl.setAttribute('aria-label', meta.brandWord + meta.brandSuffix + ' · ' + activeBrandLabel + ' Top');
        brandEl.setAttribute('data-tip', meta.brandTip);
        brandEl.setAttribute('title', meta.brandTip);
        const bw = brandEl.querySelector('.brand__word');
        const bi = brandEl.querySelector('.brand__inv');
        if (bw) {
          bw.textContent = '';
          bw.appendChild(document.createTextNode(meta.brandWord));
          if (meta.brandSuffix) {
            const sp = document.createElement('span');
            sp.className = 'brand__q';
            sp.textContent = meta.brandSuffix;
            bw.appendChild(sp);
          }
          bw.setAttribute('data-inv', meta.brandSub);
        }
        if (bi) bi.textContent = meta.brandSub;
      }
      const introBtn = document.getElementById('replay-loader-btn');
      const introTips = {
        genshin: 'Play a Paimon voice clip',
        skirk: 'Replay Skirk Havoc: Ruin void-shatter intro',
        asta: 'Replay Black Clover Asta × Liebe anime cut-in intro (w/ Unite VO)',
        dontoliver: 'Replay Don Toliver NITROUS pressurized intro',
        etherealmber: 'Replay Etherealmber Atlas Commerce lockup'
      };
      if (introBtn) introBtn.setAttribute('data-tip', introTips[key] || 'Replay intro');
      const sfxBtn = document.getElementById('sfx-toggle-btn');
      const sfxTips = {
        genshin: 'Toggle Genshin UI sound effects',
        skirk: 'Toggle Abyssal UI sound effects',
        asta: 'Toggle Black Clover UI & voice effects',
        dontoliver: 'Toggle NITROUS pressurized audio effects',
        etherealmber: 'Toggle subtle UI sound effects'
      };
      if (sfxBtn) sfxBtn.setAttribute('data-tip', sfxTips[key] || 'Toggle UI sound effects');
      if (typeof window.__syncThemeLabels === 'function') window.__syncThemeLabels();
    };

    window.__syncThemeLabels = function syncThemeLabels() {
      const key = (document.documentElement && document.documentElement.getAttribute('data-page')) || 'genshin';
      const isDawn = Boolean(document.documentElement && document.documentElement.getAttribute('data-theme') === 'dawn');
      const pairs = {
        genshin:      { toLight: 'Dawn',  toDark: 'Night',    lightBg: '#f6f1e4', darkBg: '#12192b' },
        skirk:        { toLight: 'Frost', toDark: 'Abyss',    lightBg: '#eaf4fc', darkBg: '#070b16' },
        asta:         { toLight: 'Manga', toDark: 'Grimoire', lightBg: '#f6f1e6', darkBg: '#070608' },
        dontoliver:   { toLight: 'Garage', toDark: 'Studio',  lightBg: '#0b0d11', darkBg: '#c2c3be' },
        etherealmber: { toLight: 'Light', toDark: 'Noir',     lightBg: '#fafafa', darkBg: '#09090b' }
      };
      const cfg = pairs[key] || pairs.genshin;
      const lbl = document.getElementById('theme-toggle-lbl');
      if (lbl) lbl.textContent = isDawn ? cfg.toDark : cfg.toLight;
      const tBtn = document.getElementById('theme-toggle-btn');
      if (tBtn) tBtn.setAttribute('data-tip', 'Switch to ' + (isDawn ? cfg.toDark : cfg.toLight) + ' mode (' + key + ' theme)');
      const tc = document.querySelector('meta[name="theme-color"]');
      if (tc) tc.setAttribute('content', isDawn ? cfg.lightBg : cfg.darkBg);
    };

    // Sync initial chrome based on selected tab or hash
    const activeTab = document.querySelector('[data-page-tab][aria-selected="true"]');
    const initKey = (activeTab && activeTab.getAttribute('data-page-tab')) ||
      ((/^#(skirk|why-skirk)/i.test(location.hash) && 'skirk') ||
       (/^#(asta|black-clover|liebe)/i.test(location.hash) && 'asta') ||
       (/^#(dontoliver|don-toliver|nitrous|dt-)/i.test(location.hash) && 'dontoliver') ||
       (/^#(ethereal|atlas)/i.test(location.hash) && 'etherealmber') || 'genshin');
    window.__applyPageChrome(initKey);

    // Keep Discord at the far right of the header. Join the shared utilities to
    // the lower-left page dock where one exists; otherwise use the same corner pill.
    (function setupFloatingControlPlacement() {
      const root = document.documentElement;
      const header = document.getElementById('site-nav');
      const navInner = header && header.querySelector('.nav__inner');
      const trigger = document.getElementById('discord-activity-trigger');
      const quickTools = document.getElementById('site-quick-tools');
      const dtDock = document.getElementById('dt-dock');
      const dialog = document.getElementById('discord-activity-dialog');
      if (!root || !navInner || !trigger || !quickTools) return;

      let resizeFrame = 0;
      const place = () => {
        resizeFrame = 0;
        const page = root.getAttribute('data-page');
        if (trigger.parentNode !== navInner || trigger !== navInner.lastElementChild) navInner.appendChild(trigger);

        if (page === 'dontoliver' && dtDock) {
          if (quickTools.parentNode !== dtDock) dtDock.appendChild(quickTools);
          quickTools.classList.add('site-quick-tools--docked');
          return;
        }

        quickTools.classList.remove('site-quick-tools--docked');
        if (quickTools.parentNode !== document.body) {
          document.body.insertBefore(quickTools, dialog || null);
        }
      };
      const schedulePlace = () => {
        if (resizeFrame) return;
        resizeFrame = typeof window.requestAnimationFrame === 'function'
          ? window.requestAnimationFrame(place)
          : window.setTimeout(place, 0);
      };

      place();
      window.addEventListener('resize', schedulePlace, { passive: true });
      if (typeof MutationObserver === 'function') {
        const observer = new MutationObserver(schedulePlace);
        observer.observe(root, { attributes: true, attributeFilter: ['data-page'] });
      }
      window.__syncFloatingControlPlacement = place;
    })();

    // Keep shared quick controls icon-only by default; briefly reveal labels after activation.
    (function wireQuickToolLabelReveal() {
      const quickTools = document.getElementById('site-quick-tools');
      if (!quickTools) return;
      quickTools.querySelectorAll('.nav__icon-btn').forEach((button) => {
        let hideTimer = 0;
        button.addEventListener('click', () => {
          button.classList.add('is-quick-label-visible');
          if (hideTimer) window.clearTimeout(hideTimer);
          hideTimer = window.setTimeout(() => {
            button.classList.remove('is-quick-label-visible');
            hideTimer = 0;
          }, 1700);
        });
      });
    })();

    // Custom In-Page Dialog API (zero native alert / confirm / prompt)
    const dlg = document.getElementById('site-app-dialog');
    const dlgTitle = document.getElementById('app-dlg-title');
    const dlgMsg = document.getElementById('app-dlg-msg');
    const dlgInput = document.getElementById('app-dlg-input');
    const dlgOk = document.getElementById('app-dlg-ok');
    const dlgCancel = document.getElementById('app-dlg-cancel');
    const dlgClose = document.getElementById('app-dlg-close');
    let dlgResolve = null;
    let dlgMode = 'alert';

    const closeDlg = (val) => {
      if (!dlg) return;
      dlg.hidden = true;
      const fn = dlgResolve;
      dlgResolve = null;
      if (fn) fn(val);
    };
    const openDlg = (mode, opts) => new Promise((resolve) => {
      if (!dlg) { resolve(mode === 'confirm' ? false : null); return; }
      if (dlgResolve) closeDlg(dlgMode === 'confirm' ? false : null);
      dlgMode = mode;
      dlgResolve = resolve;
      const o = typeof opts === 'string' ? { message: opts } : (opts || {});
      if (dlgTitle) dlgTitle.textContent = o.title || (mode === 'prompt' ? 'Enter Value' : mode === 'confirm' ? 'Confirm Action' : 'Notice');
      if (dlgMsg) dlgMsg.textContent = o.message || '';
      if (dlgInput) {
        dlgInput.hidden = mode !== 'prompt';
        dlgInput.value = o.defaultValue || '';
        dlgInput.placeholder = o.placeholder || '';
      }
      if (dlgCancel) {
        dlgCancel.hidden = mode === 'alert';
        dlgCancel.textContent = o.cancelText || 'Cancel';
      }
      if (dlgOk) {
        dlgOk.textContent = o.okText || (mode === 'alert' ? 'OK' : 'Confirm');
        dlgOk.classList.toggle('app-dlg__btn--danger', Boolean(o.danger));
      }
      dlg.hidden = false;
      setTimeout(() => {
        if (mode === 'prompt' && dlgInput && dlgInput.focus) {
          dlgInput.focus();
          if (dlgInput.select) dlgInput.select();
        } else if (dlgOk && dlgOk.focus) {
          dlgOk.focus();
        }
      }, 15);
    });

    if (dlgOk) dlgOk.addEventListener('click', () => {
      if (dlgMode === 'prompt') closeDlg(dlgInput ? dlgInput.value : '');
      else if (dlgMode === 'confirm') closeDlg(true);
      else closeDlg(true);
    });
    if (dlgCancel) dlgCancel.addEventListener('click', () => closeDlg(dlgMode === 'confirm' ? false : null));
    if (dlgClose) dlgClose.addEventListener('click', () => closeDlg(dlgMode === 'confirm' ? false : null));
    if (dlg) dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDlg(dlgMode === 'confirm' ? false : null); });
    if (dlgInput) dlgInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); closeDlg(dlgInput.value); }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && dlg && !dlg.hidden) closeDlg(dlgMode === 'confirm' ? false : null);
    });

    window.__appDialog = {
      alert: (opts) => openDlg('alert', opts),
      confirm: (opts) => openDlg('confirm', opts),
      prompt: (opts) => openDlg('prompt', opts)
    };

    // Custom Floating Tooltip Engine — auto-converts native title="" to data-tip=""
    const tipEl = document.getElementById('site-custom-tip');
    let tipTarget = null;
    const stripNativeTitle = (node) => {
      if (!node || !node.getAttribute) return '';
      const t = node.getAttribute('title');
      if (t) {
        node.setAttribute('data-tip', t);
        node.removeAttribute('title');
      }
      return node.getAttribute('data-tip') || '';
    };
    // Convert initial DOM title attributes (skip <iframe title> / <svg title> accessibility tags)
    try {
      document.querySelectorAll('[title]').forEach((el) => {
        const tag = (el.tagName || '').toUpperCase();
        if (tag === 'IFRAME' || tag === 'LINK' || tag === 'STYLE') return;
        if (!el.getAttribute('aria-label') && (tag === 'BUTTON' || tag === 'A')) {
          el.setAttribute('aria-label', el.getAttribute('title'));
        }
        stripNativeTitle(el);
      });
    } catch {}

    const placeTip = (x, y) => {
      if (!tipEl) return;
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      // Measure natural horizontal width away from right edge so short labels never crush vertically ("Ba/ck/to/to/p")
      tipEl.style.left = '0px';
      tipEl.style.top = '0px';
      const r = tipEl.getBoundingClientRect ? tipEl.getBoundingClientRect() : { width: 120, height: 28 };
      const w = Math.min(vw - 24, r.width || 120);
      const hh = r.height || 28;
      const fitsRight = (x + 14 + w <= vw - 12);
      const rawLeft = fitsRight ? (x + 14) : (x - w - 14);
      const left = Math.max(12, Math.min(vw - w - 12, rawLeft));
      const top = (y + 18 + hh <= vh - 12) ? (y + 18) : Math.max(12, y - hh - 14);
      tipEl.style.left = Math.round(left) + 'px';
      tipEl.style.top = Math.round(top) + 'px';
    };
    const hideTip = () => {
      tipTarget = null;
      if (tipEl) {
        tipEl.classList.remove('is-show');
        tipEl.setAttribute('aria-hidden', 'true');
      }
    };
    const showTipFor = (el, x, y) => {
      if (!tipEl || !el) return;
      const txt = stripNativeTitle(el).trim();
      if (!txt) { hideTip(); return; }
      tipTarget = el;
      tipEl.textContent = txt;
      tipEl.setAttribute('aria-hidden', 'false');
      tipEl.classList.add('is-show');
      placeTip(x, y);
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => placeTip(x, y));
    };
    document.addEventListener('pointerover', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('[data-tip], [title]') : null;
      if (!t || (t.tagName || '').toUpperCase() === 'IFRAME') { if (tipTarget) hideTip(); return; }
      showTipFor(t, e.clientX || 0, e.clientY || 0);
    }, { passive: true });
    document.addEventListener('pointermove', (e) => {
      if (tipTarget && tipEl && tipEl.classList.contains('is-show')) placeTip(e.clientX || 0, e.clientY || 0);
    }, { passive: true });
    document.addEventListener('pointerout', (e) => {
      if (tipTarget && (!e.relatedTarget || !tipTarget.contains(e.relatedTarget))) hideTip();
    }, { passive: true });
    document.addEventListener('scroll', hideTip, { passive: true });
    document.addEventListener('pointerdown', hideTip, { passive: true });
    document.addEventListener('focusin', (e) => {
      const t = e.target && e.target.closest ? e.target.closest('[data-tip], [title]') : null;
      if (!t || !t.getBoundingClientRect) return;
      const br = t.getBoundingClientRect();
      showTipFor(t, br.left + br.width / 2, br.bottom);
    });
    document.addEventListener('focusout', hideTip);
  })();

  /* ==========================================================================
     PR #63: Global Keyboard Shortcuts, Song Controls & Typed Keyword Engine
     Press `?` for cheatsheet · `M` / `[` / `]` / `1-5` for songs · type keywords
     ========================================================================== */
  (() => {
    const kbdModal = document.getElementById('kbd-modal');
    const kbdClose = document.getElementById('kbd-modal-close');
    const toastEl = document.getElementById('kbd-toast');
    const toastTxt = document.getElementById('kbd-toast-txt');
    let toastTimer = null;

    function showKbdToast(msg, isMusic = false) {
      if (!toastEl || !toastTxt || !msg) return;
      toastTxt.textContent = String(msg);
      toastEl.classList.toggle('is-music', Boolean(isMusic));
      toastEl.hidden = false;
      requestAnimationFrame(() => toastEl.classList.add('is-show'));
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.classList.remove('is-show');
        setTimeout(() => { if (!toastEl.classList.contains('is-show')) toastEl.hidden = true; }, 220);
      }, 2200);
    }
    window.__showKbdToast = showKbdToast;

    function openKbdModal(on) {
      if (!kbdModal) return;
      kbdModal.hidden = !on;
    }
    document.querySelectorAll('[data-open-kbd]').forEach((b) => {
      b.addEventListener('click', () => openKbdModal(true));
    });
    if (kbdClose) kbdClose.addEventListener('click', () => openKbdModal(false));
    if (kbdModal) {
      kbdModal.addEventListener('click', (e) => { if (e.target === kbdModal) openKbdModal(false); });
    }

    function openLegalDisclaimer() {
      const btn = document.querySelector('[data-open-legal="disclaimer"]');
      if (btn) btn.click();
    }

    function goPage(slug) {
      const link = document.querySelector(`[data-go-page="${slug}"]`) || document.querySelector(`a[href="#${slug}"]`);
      if (link) link.click();
      else location.hash = `#${slug}`;
    }

    const KEYWORDS = ['centerstage', 'party', 'e85', 'nitrous', 'paimon', 'abyss', 'unite', 'legal'];
    let typedBuf = '';
    let lastKeyTs = 0;

    function runKeyword(word) {

      if (word === 'centerstage' || word === 'party' || word === 'e85') {
        const idxMap = { centerstage: 0, party: 1, e85: 4 };
        if (window.__dtJukebox) {
          const t = window.__dtJukebox.playIndex(idxMap[word]);
          if (t) showKbdToast(`NOW PLAYING · ${t.title}`, true);
        } else {
          goPage('dontoliver');
          showKbdToast(`SWITCHING TO DON TOLIVER · ${word.toUpperCase()}`, true);
        }
      } else if (word === 'nitrous') {
        goPage('dontoliver');
        if (window.NitrousSFX && typeof window.NitrousSFX.whoosh === 'function') {
          try { window.NitrousSFX.whoosh(); } catch {}
        }
        showKbdToast('NITROUS PURGE ENGAGED');
      } else if (word === 'paimon') {
        if (typeof window.__giPlayPaimonVoice === 'function') {
          try {
            const clip = window.__giPlayPaimonVoice('greet', { showToast: true, inLoader: false });
            showKbdToast(clip && clip.line ? `PAIMON: ${clip.line.slice(0, 42)}` : 'PAIMON CHEER!');
            return;
          } catch {}
        }
        showKbdToast('PAIMON IS NOT EMERGENCY FOOD!');
      } else if (word === 'abyss') {
        if (typeof window.__giPlaySkirkCombatVo === 'function') {
          try { window.__giPlaySkirkCombatVo('burst'); } catch {}
        }
        goPage('skirk');
        showKbdToast('ABYSSAL RIFT AWAKENED');
      } else if (word === 'unite') {
        goPage('asta');
        showKbdToast('DEVIL UNION · UNITE!');
      } else if (word === 'legal') {
        openLegalDisclaimer();
        showKbdToast('LEGAL & CREDITS OPENED');
      }
    }

    // Make keyword chips inside #kbd-modal directly clickable too!
    document.querySelectorAll('[data-kbd-word]').forEach((b) => {
      b.addEventListener('click', () => {
        openKbdModal(false);
        runKeyword(b.getAttribute('data-kbd-word'));
      });
    });

    window.addEventListener('keydown', (e) => {
      const t = e.target;
      const isField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (isField) return;
      if (e.ctrlKey || e.metaKey) return;

      const k = e.key;
      const kl = k.toLowerCase();

      // Close #kbd-modal on Escape first
      if (k === 'Escape' && kbdModal && !kbdModal.hidden) {
        e.preventDefault();
        e.stopImmediatePropagation();
        openKbdModal(false);
        return;
      }

      // `?` toggles Keyboard Shortcuts modal from any page.
      if (k === '?' || (e.shiftKey && k === '/')) {
        e.preventDefault();
        openKbdModal(kbdModal ? kbdModal.hidden : false);
        return;
      }

      // Alt+L opens Legal, Credits & Licenses modal
      if (e.altKey && kl === 'l') {
        e.preventDefault();
        openLegalDisclaimer();
        return;
      }

      // Alt+1..5 quick page switch.
      if (e.altKey && ['1', '2', '3', '4', '5'].includes(k)) {
        const pages = ['etherealmber', 'genshin', 'skirk', 'dontoliver', 'asta'];
        const labels = ['HOME', 'GENSHIN', 'SKIRK', 'DON TOLIVER', 'ASTA'];
        const idx = Number(k) - 1;
        e.preventDefault();
        goPage(pages[idx]);
        showKbdToast(`PAGE · ${labels[idx]}`);
        return;
      }

      // Global #dontoliver page music hotkeys.
      const curPage = document.documentElement.getAttribute('data-page') || '';
      if (!e.altKey && (!kbdModal || kbdModal.hidden)) {
        if (curPage === 'dontoliver' && window.__dtJukebox) {
          if (kl === 'm') {
            const res = window.__dtJukebox.toggle();
            if (res && res.track) showKbdToast(res.playing ? `PLAYING · ${res.track.title}` : 'PLAYER PAUSED', res.playing);
            return;
          }
          if (k === ']') {
            const tr = window.__dtJukebox.next();
            if (tr) showKbdToast(`NEXT · ${tr.title}`, true);
            return;
          }
          if (k === '[') {
            const tr = window.__dtJukebox.prev();
            if (tr) showKbdToast(`PREV · ${tr.title}`, true);
            return;
          }
          if (['1', '2', '3', '4', '5'].includes(k)) {
            const tr = window.__dtJukebox.playIndex(Number(k) - 1);
            if (tr) showKbdToast(`TRACK 0${k} · ${tr.title}`, true);
            return;
          }
        }
      }

      // Secret typed keyword buffer (resets after 2.4s pause)
      if (!e.altKey && k.length === 1 && /^[a-z0-9]$/i.test(k)) {
        const now = Date.now();
        if (now - lastKeyTs > 2400) typedBuf = '';
        lastKeyTs = now;
        typedBuf = (typedBuf + kl).slice(-16);
        for (const w of KEYWORDS) {
          if (typedBuf.endsWith(w)) {
            typedBuf = '';
            runKeyword(w);
            break;
          }
        }
      }
    });
  })();



  /* ==========================================================================
     PR #44: Don Toliver — NITROUS (#dontoliver) Interactive Engine
     100% Real Official Shopify CDN Art (dontoliver.com) & CC0 Freesound Hiss
     ========================================================================== */

  /* Shared back-to-top control with page-scroll progress ring. */
  (function initBackToTopControl() {
    const button = document.getElementById('back-to-top-fab');
    const progress = document.getElementById('back-to-top-progress');
    const root = document.documentElement;
    const sprayer = document.getElementById('dt-corner-hazmat');
    if (!button) return;

    const circumference = 2 * Math.PI * 21;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const update = () => {
      const doc = document.documentElement;
      const body = document.body;
      const viewport = Math.max(1, window.innerHeight || doc.clientHeight || 1);
      const scrollTop = Math.max(0, window.scrollY || doc.scrollTop || (body && body.scrollTop) || 0);
      const scrollHeight = Math.max(doc.scrollHeight || 0, body && body.scrollHeight || 0);
      const maxScroll = Math.max(1, scrollHeight - viewport);
      const fraction = clamp(scrollTop / maxScroll, 0, 1);
      const visible = scrollTop > Math.max(180, viewport * 0.3);

      button.classList.toggle('is-visible', visible);
      button.setAttribute('aria-hidden', String(!visible));
      button.tabIndex = visible ? 0 : -1;
      if (sprayer && sprayer.classList && root) {
        const isNitrousPage = root.getAttribute('data-page') === 'dontoliver';
        sprayer.classList.toggle('is-aside', isNitrousPage && visible);
      }
      if (progress) progress.style.strokeDashoffset = String(circumference * (1 - fraction));
    };

    button.addEventListener('click', () => {
      let reduceMotion = false;
      try { reduceMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
      catch {}
      try { window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' }); }
      catch { window.scrollTo(0, 0); }
    });
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    window.addEventListener('pageshow', update, { passive: true });
    if (root && typeof MutationObserver === 'function') {
      const pageObserver = new MutationObserver(update);
      pageObserver.observe(root, { attributes: true, attributeFilter: ['data-page'] });
    }
    update();
  })();
