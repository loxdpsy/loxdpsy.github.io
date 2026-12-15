  (function setupPR32BrandAndRiftFX() {
    function isDesktopRichFX() {
      try {
        if (typeof window === 'undefined') return false;
        if ((window.innerWidth || 0) < 769) return false;
        if (typeof window.matchMedia !== 'function') return false;
        if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return false;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
        return true;
      } catch {
        return false;
      }
    }
    window.__giIsDesktopRichFX = isDesktopRichFX;

    // PR #33: Official Skirk combat voice-over lines streamed online from Genshin Impact Wiki CDN (zero AI-generated audio, zero files copied into repo)
    const WIKI_VO = 'https://static.wikia.nocookie.net/gensin-impact/images/';
    const SKIRK_VOICELINES = [
      {
        tag: 'SKIRK · HAVOC: RUIN',
        en: 'Into the void.',
        sub: '淵海に沈め。',
        enUrls: [WIKI_VO + 'a/a7/VO_Skirk_Elemental_Burst_01.ogg/revision/latest?cb=20250620131700'],
        jpUrls: [WIKI_VO + '2/2e/VO_JA_Skirk_Elemental_Burst_01.ogg/revision/latest?cb=20250620132046']
      },
      {
        tag: 'SKIRK · HAVOC: RUIN',
        en: 'Another star goes out.',
        sub: '星々よ、静かに眠れ。',
        enUrls: [WIKI_VO + '4/41/VO_Skirk_Elemental_Burst_02.ogg/revision/latest?cb=20250620131702'],
        jpUrls: [WIKI_VO + '9/90/VO_JA_Skirk_Elemental_Burst_02.ogg/revision/latest?cb=20250620132048']
      },
      {
        tag: 'SKIRK · HAVOC: RUIN',
        en: 'Paradigm shift.',
        sub: '万象よ、巡れ。',
        enUrls: [WIKI_VO + 'e/e4/VO_Skirk_Elemental_Burst_03.ogg/revision/latest?cb=20250620131704'],
        jpUrls: [WIKI_VO + '0/07/VO_JA_Skirk_Elemental_Burst_03.ogg/revision/latest?cb=20250620132050']
      },
      {
        tag: 'SKIRK · HAVOC: EXTINCTION',
        en: 'Power... Mine to wield.',
        sub: '力よ… この手に。',
        enUrls: [
          WIKI_VO + '2/26/VO_Skirk_Elemental_Burst_04.ogg/revision/latest?cb=20250620131705',
          WIKI_VO + 'f/fe/VO_Skirk_Elemental_Burst_05.ogg/revision/latest?cb=20250620131707'
        ],
        jpUrls: [
          WIKI_VO + 'a/a7/VO_JA_Skirk_Elemental_Burst_04.ogg/revision/latest?cb=20250620132052',
          WIKI_VO + 'b/b8/VO_JA_Skirk_Elemental_Burst_05.ogg/revision/latest?cb=20250620132053'
        ]
      },
      {
        tag: 'SKIRK · SEVEN-PHASE FLASH',
        en: 'Annihilated.',
        sub: '無に帰せ。',
        enUrls: [WIKI_VO + '1/11/VO_Skirk_Elemental_Skill_1_01.ogg/revision/latest?cb=20250620131709'],
        jpUrls: [WIKI_VO + 'b/ba/VO_JA_Skirk_Elemental_Skill_1_01.ogg/revision/latest?cb=20250620132055']
      },
      {
        tag: 'SKIRK · SEVEN-PHASE FLASH',
        en: 'Merciless.',
        sub: '裂空。',
        enUrls: [WIKI_VO + '9/92/VO_Skirk_Elemental_Skill_1_04.ogg/revision/latest?cb=20250620131715'],
        jpUrls: [WIKI_VO + '2/2a/VO_JA_Skirk_Elemental_Skill_1_04.ogg/revision/latest?cb=20250620132101']
      },
      {
        tag: 'SKIRK · SEVEN-PHASE FLASH',
        en: 'Fearless.',
        sub: '刃舞。',
        enUrls: [WIKI_VO + '1/1f/VO_Skirk_Elemental_Skill_1_05.ogg/revision/latest?cb=20250620131717'],
        jpUrls: [WIKI_VO + '4/49/VO_JA_Skirk_Elemental_Skill_1_05.ogg/revision/latest?cb=20250620132103']
      }
    ];

    // Real CC0 (Public Domain) Freesound glass-shatter & analog Moog sub-drop recordings (MP3 works in all browsers)
    const REAL_SHATTER_SFX = {
      crack:   'https://cdn.freesound.org/previews/203/203368_3569783-hq.mp3',
      shatter: 'https://cdn.freesound.org/previews/554/554565_8198141-hq.mp3',
      tail:    'https://cdn.freesound.org/previews/349/349905_4557960-hq.mp3',
      subDrop: 'https://cdn.freesound.org/previews/475/475005_2617886-hq.mp3'
    };

    const SKIRK_VO_LANG_KEY = 'loxdpsy_skirk_vo_v1';
    let skirkVoLang = 'en';
    try {
      const savedLang = localStorage.getItem(SKIRK_VO_LANG_KEY);
      if (savedLang === 'jp' || savedLang === 'en') skirkVoLang = savedLang;
    } catch {}

    const activeSkirkAudios = new Set();
    const activeSkirkTimers = new Set();
    const sfxPreloadCache = new Map();
    let sfxWarmed = false;

    let skirkAudioGen = 0;
    function stopAllSkirkAudio() {
      skirkAudioGen++;
      activeSkirkTimers.forEach((id) => { try { clearTimeout(id); } catch {} });
      activeSkirkTimers.clear();
      activeSkirkAudios.forEach((a) => {
        try {
          a.onended = null;
          a.onerror = null;
          a.muted = true;
          a.pause();
          a.currentTime = 0;
          if (typeof a.removeAttribute === 'function') a.removeAttribute('src');
          if (typeof a.load === 'function') a.load();
        } catch {}
      });
      activeSkirkAudios.clear();
    }
    window.__giStopSkirkAudio = stopAllSkirkAudio;

    function createOnlineAudio(url, vol, rate) {
      if (typeof Audio !== 'function') return null;
      try {
        const a = new Audio();
        try { a.referrerPolicy = 'no-referrer'; } catch {}
        a.preload = 'auto';
        a.volume = Math.max(0, Math.min(1, vol));
        if (rate && rate !== 1) {
          try { a.preservesPitch = false; } catch {}
          a.playbackRate = rate;
        }
        a.src = url;
        return a;
      } catch { return null; }
    }

    function warmSkirkSfx() {
      if (sfxWarmed || !isDesktopRichFX() || typeof Audio !== 'function') return;
      sfxWarmed = true;
      Object.keys(REAL_SHATTER_SFX).forEach((key) => {
        const a = createOnlineAudio(REAL_SHATTER_SFX[key], 0.01, 1);
        if (a) sfxPreloadCache.set(key, a);
      });
    }

    function playSkirkVoiceChain(urls, idx, onAudioStart) {
      if (!urls || idx >= urls.length) return;
      if (window.GenshinSFX && typeof window.GenshinSFX.isEnabled === 'function' && !window.GenshinSFX.isEnabled()) return;
      if (idx === 0 && typeof window.__giStopAstaAudio === 'function') { try { window.__giStopAstaAudio(true); } catch {} }
      const myGen = skirkAudioGen;
      const url = urls[idx];
      const a = createOnlineAudio(url, 0.94, 1);
      if (!a) return;
      let retried = false;
      let notified = false;
      const notifyStart = () => {
        if (notified || myGen !== skirkAudioGen) return;
        notified = true;
        if (typeof onAudioStart === 'function') {
          try { onAudioStart(a, idx, urls.length); } catch {}
        }
      };
      activeSkirkAudios.add(a);
      a.addEventListener('playing', notifyStart, { once: true });
      a.addEventListener('loadedmetadata', () => {
        if (myGen === skirkAudioGen && typeof onAudioStart === 'function' && notified) {
          try { onAudioStart(a, idx, urls.length); } catch {}
        }
      });
      a.onended = () => {
        activeSkirkAudios.delete(a);
        if (myGen !== skirkAudioGen) return;
        if (idx + 1 < urls.length) {
          const tid = setTimeout(() => {
            activeSkirkTimers.delete(tid);
            if (myGen === skirkAudioGen) playSkirkVoiceChain(urls, idx + 1, onAudioStart);
          }, 90);
          activeSkirkTimers.add(tid);
        }
      };
      a.onerror = () => {
        if (myGen !== skirkAudioGen) { activeSkirkAudios.delete(a); return; }
        if (!retried && url.includes('?cb=')) {
          retried = true;
          a.src = url.split('?cb=')[0];
          const pr = a.play();
          if (pr && typeof pr.then === 'function') pr.then(() => { if (myGen !== skirkAudioGen) { try { a.muted = true; a.pause(); } catch {} activeSkirkAudios.delete(a); } else { notifyStart(); } }).catch(() => activeSkirkAudios.delete(a));
        } else {
          activeSkirkAudios.delete(a);
        }
      };
      const p = a.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (myGen !== skirkAudioGen) { try { a.muted = true; a.pause(); } catch {} activeSkirkAudios.delete(a); }
          else { notifyStart(); }
        }).catch(() => activeSkirkAudios.delete(a));
      } else {
        notifyStart();
      }
    }

    function playRealVoidShatterAndVoice(vo, onAudioStart) {
      stopAllSkirkAudio();
      if (window.GenshinSFX && typeof window.GenshinSFX.isEnabled === 'function' && !window.GenshinSFX.isEnabled()) {
        return;
      }
      warmSkirkSfx();

      // 1) Play Skirk's real official online voice line right as the tear opens (passing audio element for live visual sync!)
      const voiceUrls = skirkVoLang === 'jp' ? vo.jpUrls : vo.enUrls;
      playSkirkVoiceChain(voiceUrls, 0, onAudioStart);

      // 2) Play subtle dark vacuum-suction riser immediately via Web Audio
      let fallbackFired = false;
      const triggerFallback = (immediate) => {
        if (fallbackFired) return;
        fallbackFired = true;
        if (window.GenshinSFX && typeof window.GenshinSFX.skirkRift === 'function') {
          window.GenshinSFX.skirkRift({ riserOnly: false, immediateHit: Boolean(immediate) });
        }
      };
      if (typeof Audio !== 'function') {
        triggerFallback(false);
        return;
      }
      if (window.GenshinSFX && typeof window.GenshinSFX.skirkRift === 'function') {
        window.GenshinSFX.skirkRift({ riserOnly: true });
      }

      const fireSample = (url, delayMs, vol, rate, fadeOutStartMs, onFail) => {
        const tid = setTimeout(() => {
          activeSkirkTimers.delete(tid);
          const a = createOnlineAudio(url, vol, rate);
          if (!a) { if (onFail) onFail(); return; }
          activeSkirkAudios.add(a);
          a.onended = () => activeSkirkAudios.delete(a);
          a.onerror = () => {
            activeSkirkAudios.delete(a);
            if (onFail) onFail();
          };
          const pr = a.play();
          if (pr && typeof pr.catch === 'function') {
            pr.catch(() => {
              activeSkirkAudios.delete(a);
              if (onFail) onFail();
            });
          }
          if (fadeOutStartMs) {
            const ftid = setTimeout(() => {
              activeSkirkTimers.delete(ftid);
              const steps = 10;
              let s = 0;
              const startV = a.volume;
              const stepFade = () => {
                s++;
                if (!activeSkirkAudios.has(a)) return;
                if (s >= steps) {
                  try { a.pause(); a.currentTime = 0; } catch {}
                  activeSkirkAudios.delete(a);
                  return;
                }
                a.volume = Math.max(0, startV * (1 - s / steps));
                const ntid = setTimeout(() => { activeSkirkTimers.delete(ntid); stepFade(); }, 65);
                activeSkirkTimers.add(ntid);
              };
              stepFade();
            }, fadeOutStartMs);
            activeSkirkTimers.add(ftid);
          }
        }, delayMs);
        activeSkirkTimers.add(tid);
      };

      // Initial sharp obsidian glass stress crack on the diagonal slash (110ms)
      fireSample(REAL_SHATTER_SFX.crack, 110, 0.30, 0.72, 0, null);
      // Exact Havoc: Ruin SPLIT shatter impact (490ms): real Moog Sub 37 drop + concrete-hall glass shatter + slow-mo crystal debris tail
      fireSample(REAL_SHATTER_SFX.subDrop, 490, 0.76, 0.92, 1650, null);
      fireSample(REAL_SHATTER_SFX.shatter, 490, 0.88, 0.85, 0, () => triggerFallback(true));
      fireSample(REAL_SHATTER_SFX.tail, 530, 0.38, 1.18, 1450, null);
    }

    let lastVoiceIdx = -1;
    function pickRandomSkirkVoice() {
      if (SKIRK_VOICELINES.length <= 1) return SKIRK_VOICELINES[0];
      let idx = Math.floor(Math.random() * SKIRK_VOICELINES.length);
      if (idx === lastVoiceIdx) idx = (idx + 1 + Math.floor(Math.random() * (SKIRK_VOICELINES.length - 1))) % SKIRK_VOICELINES.length;
      lastVoiceIdx = idx;
      return SKIRK_VOICELINES[idx];
    }
    window.__giPickSkirkVoice = pickRandomSkirkVoice;

    // ---- Replayable Official Etherealmber / Atlas Commerce Sunburst Lockup (ONLY on #etherealmber) ----
    const lockupTimers = new Map();
    function replayAtlasLockup(id) {
      const el = document.getElementById(id);
      if (!el) return;
      const prev = lockupTimers.get(id);
      if (prev) clearTimeout(prev);
      el.classList.remove('is-wave', 'is-playing');
      void el.offsetWidth;
      el.classList.add('is-playing');
      const t = setTimeout(() => {
        el.classList.remove('is-playing');
        el.classList.add('is-wave');
        lockupTimers.delete(id);
      }, 1150);
      lockupTimers.set(id, t);
    }
    window.__giReplayAtlasLockup = replayAtlasLockup;

    const ethReplayBtn = document.getElementById('eth-replay-atlas-mark');
    const ethStage = document.getElementById('eth-atlas-stage');
    if (ethReplayBtn) ethReplayBtn.addEventListener('click', () => replayAtlasLockup('eth-atlas-lockup'));
    if (ethStage) {
      ethStage.addEventListener('click', () => replayAtlasLockup('eth-atlas-lockup'));
      ethStage.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); replayAtlasLockup('eth-atlas-lockup'); }
      });
    }

    // ---- 1) Etherealmber / Atlas Commerce Monochrome Sunburst Loading Screen (#atlas-loader-veil) ----
    let atlasVeilTimers = [];
    function clearAtlasVeilTimers() {
      atlasVeilTimers.forEach((t) => clearTimeout(t));
      atlasVeilTimers = [];
    }
    // PR #34: Swiss-Minimalist Monochrome Solar-Aperture Canvas VFX (ONLY for #etherealmber)
    let ethVfxRaf = 0;
    function stopEthSolarVfx() {
      if (ethVfxRaf) { try { cancelAnimationFrame(ethVfxRaf); } catch {} ethVfxRaf = 0; }
      const c = document.getElementById('eth-vfx-canvas');
      if (c && typeof c.getContext === 'function') {
        const ctx = c.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, c.width, c.height);
      }
    }
    function startEthSolarVfx() {
      stopEthSolarVfx();
      const canvas = document.getElementById('eth-vfx-canvas');
      if (!canvas || typeof canvas.getContext !== 'function') return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, window.innerWidth || 1280);
      const h = Math.max(1, window.innerHeight || 720);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isDawn = document.documentElement.getAttribute('data-theme') === 'dawn';
      const ink = isDawn ? '15,17,21' : '244,246,250';
      const accent = isDawn ? '52,58,68' : '255,255,255';
      const cx = w * 0.5;
      const cy = h * 0.5;
      const baseR = Math.min(w, h) * 0.31;
      const motes = Array.from({ length: 38 }, (_, i) => ({
        ang: (i / 38) * Math.PI * 2 + (i % 3) * 0.21,
        dist: baseR * (0.45 + (((i * 37) % 100) / 100) * 1.15),
        speed: 0.42 + (i % 5) * 0.14,
        size: 1.1 + (i % 3) * 0.75,
        alpha: 0.22 + (i % 4) * 0.12
      }));
      const dur = 1120;
      const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

      function frame(now) {
        const p = Math.min(1, Math.max(0, (now - t0) / dur));
        const easeOut = 1 - Math.pow(1 - p, 3);
        const env = p < 0.14 ? p / 0.14 : (p > 0.76 ? Math.max(0, (1 - p) / 0.24) : 1);
        ctx.clearRect(0, 0, w, h);

        // 1. Swiss drafting grid + expanding precision crosshair
        const step = 64;
        ctx.strokeStyle = 'rgba(' + ink + ',' + (0.045 * env).toFixed(4) + ')';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let gx = (cx % step); gx < w; gx += step) { ctx.moveTo(gx, 0); ctx.lineTo(gx, h); }
        for (let gy = (cy % step); gy < h; gy += step) { ctx.moveTo(0, gy); ctx.lineTo(w, gy); }
        ctx.stroke();

        const arm = Math.max(w, h) * 0.52 * easeOut;
        ctx.strokeStyle = 'rgba(' + ink + ',' + (0.13 * env).toFixed(4) + ')';
        ctx.beginPath();
        ctx.moveTo(cx - arm, cy); ctx.lineTo(cx + arm, cy);
        ctx.moveTo(cx, cy - arm * 0.6); ctx.lineTo(cx, cy + arm * 0.6);
        ctx.stroke();

        // 2. Counter-rotating caliper dial rings + 16 sunburst shutter ticks
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(p * 0.65);
        ctx.strokeStyle = 'rgba(' + ink + ',' + (0.19 * env).toFixed(4) + ')';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * (0.78 + 0.24 * easeOut), 0, Math.PI * 2);
        ctx.stroke();
        const rIn = baseR * (1.28 - 0.34 * easeOut);
        const rOut = rIn + 18 + 20 * (1 - easeOut);
        ctx.strokeStyle = 'rgba(' + accent + ',' + (0.36 * env).toFixed(4) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          ctx.moveTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
          ctx.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
        }
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-p * 0.92);
        ctx.setLineDash([6, 12]);
        ctx.strokeStyle = 'rgba(' + ink + ',' + (0.21 * env).toFixed(4) + ')';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(0, 0, baseR * (0.56 + 0.14 * easeOut), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // 3. Geometric diamond iris-shutter frame
        const dRad = baseR * (1.35 - 0.28 * easeOut);
        ctx.strokeStyle = 'rgba(' + accent + ',' + (0.15 * env).toFixed(4) + ')';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - dRad * 0.68); ctx.lineTo(cx + dRad * 1.12, cy);
        ctx.lineTo(cx, cy + dRad * 0.68); ctx.lineTo(cx - dRad * 1.12, cy);
        ctx.closePath();
        ctx.stroke();

        // 4. Sweeping 3 o'clock platinum light beam + aperture flare
        const bp = Math.max(0, Math.min(1, (p - 0.16) / 0.56));
        if (bp > 0 && bp < 1) {
          const bx = -w * 0.18 + (w * 1.36) * bp;
          const be = Math.sin(bp * Math.PI);
          const g = ctx.createLinearGradient(bx - 160, cy, bx + 40, cy);
          g.addColorStop(0, 'rgba(' + accent + ',0)');
          g.addColorStop(0.75, 'rgba(' + accent + ',' + (0.26 * be * env).toFixed(4) + ')');
          g.addColorStop(1, 'rgba(' + accent + ',0)');
          ctx.fillStyle = g;
          ctx.fillRect(bx - 160, cy - 2.2, 200, 4.4);
          const fg = ctx.createRadialGradient(bx - 12, cy, 2, bx - 12, cy, 88);
          fg.addColorStop(0, 'rgba(' + accent + ',' + (0.28 * be * env).toFixed(4) + ')');
          fg.addColorStop(1, 'rgba(' + accent + ',0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(bx - 12, cy, 88, 0, Math.PI * 2);
          ctx.fill();
        }

        // 5. Monochrome square drafting motes
        for (let i = 0; i < motes.length; i++) {
          const m = motes[i];
          const rad = m.dist + easeOut * 48 * m.speed;
          const mx = cx + Math.cos(m.ang + p * 0.18) * rad;
          const my = cy + Math.sin(m.ang + p * 0.18) * rad * 0.78;
          ctx.fillStyle = 'rgba(' + accent + ',' + (m.alpha * env).toFixed(4) + ')';
          ctx.fillRect(mx - m.size * 0.5, my - m.size * 0.5, m.size, m.size);
        }
        ethVfxRaf = p < 1 ? requestAnimationFrame(frame) : 0;
      }
      if (typeof requestAnimationFrame === 'function') ethVfxRaf = requestAnimationFrame(frame);
    }

    function playAtlasLoader(label, onMidpoint) {
      const rmAt = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (rmAt) {
        if (typeof onMidpoint === 'function') onMidpoint();
        return false;
      }
      const veil = document.getElementById('atlas-loader-veil');
      const sub = document.getElementById('atlas-loader-sub');
      if (!veil) {
        if (typeof onMidpoint === 'function') onMidpoint();
        return false;
      }
      clearAtlasVeilTimers();
      stopEthSolarVfx();
      let swapped = false;
      const doSwap = () => { if (!swapped) { swapped = true; if (typeof onMidpoint === 'function') onMidpoint(); } };
      const finish = () => {
        clearAtlasVeilTimers();
        stopEthSolarVfx();
        doSwap();
        veil.classList.remove('is-open', 'is-playing');
        veil.hidden = true;
      };
      veil.onclick = finish;
      if (sub) sub.textContent = label || 'ETHEREALMBER · ATLAS COMMERCE';
      veil.hidden = false;
      if (document.documentElement) document.documentElement.classList.remove('gi-boot-cover');
      veil.classList.remove('is-playing', 'is-open');
      void veil.offsetWidth;
      veil.classList.add('is-open', 'is-playing');
      startEthSolarVfx();
      if (window.GenshinSFX && typeof window.GenshinSFX.atlasBoot === 'function') window.GenshinSFX.atlasBoot();
      atlasVeilTimers.push(setTimeout(doSwap, 350));
      atlasVeilTimers.push(setTimeout(() => veil.classList.remove('is-open'), 880));
      atlasVeilTimers.push(setTimeout(finish, 1140));
      window.__giCleanupAtlasLoader = finish;
      return true;
    }
    window.__giPlayAtlasLoader = playAtlasLoader;

    const ethReplaySplashBtn = document.getElementById('eth-replay-splash-btn');
    if (ethReplaySplashBtn) {
      ethReplaySplashBtn.addEventListener('click', () => {
        playAtlasLoader('ETHEREALMBER · ATLAS COMMERCE', () => replayAtlasLockup('eth-atlas-lockup'));
      });
    }

    // ---- 3) Authentic Genshin Impact Skirk "Havoc: Ruin" Void Shatter + Random Voice Line ----
    let riftRafId = 0;
    let riftActiveCleanup = null;

    function playSkirkRift(onMidpoint, forceVoiceIdx) {
      const rmSk = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (rmSk || typeof requestAnimationFrame !== 'function') {
        if (typeof onMidpoint === 'function') onMidpoint();
        return false;
      }
      const canvas = document.getElementById('skirk-rift-canvas');
      const whisper = document.getElementById('skirk-rift-whisper');
      const tagEl = document.getElementById('skirk-rift-tag');
      const lineEl = document.getElementById('skirk-rift-line');
      const subEl = document.getElementById('skirk-rift-sub');
      if (!canvas || typeof canvas.getContext !== 'function') {
        if (typeof onMidpoint === 'function') onMidpoint();
        return false;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        if (typeof onMidpoint === 'function') onMidpoint();
        return false;
      }
      if (riftActiveCleanup) {
        riftActiveCleanup();
        riftActiveCleanup = null;
      }

      // Pick forced or fresh random verified Skirk voice line each playback
      let voIdx = -1;
      if (typeof forceVoiceIdx === 'number' && forceVoiceIdx >= 0 && forceVoiceIdx < SKIRK_VOICELINES.length) {
        voIdx = Math.floor(forceVoiceIdx);
        lastVoiceIdx = voIdx;
      }
      const vo = voIdx >= 0 ? SKIRK_VOICELINES[voIdx] : pickRandomSkirkVoice();
      if (voIdx < 0) voIdx = Math.max(0, SKIRK_VOICELINES.indexOf(vo));
      if (tagEl) tagEl.textContent = vo.tag;
      if (lineEl) lineEl.textContent = '“' + vo.en + '”';
      if (subEl) subEl.textContent = vo.sub;
      // PR #51: trigger this voice line's unique Abyssal screen impact synced to shatter peak & live voice audio!
      let activeVoAudio = null;
      let activeVoChained = false;
      let skirkImpactFired = false;
      const fireSkirkImpact = () => {
        if (skirkImpactFired || skirkCleaned) return;
        skirkImpactFired = true;
        if (typeof window.__giSkirkVoiceImpact === 'function') {
          try {
            window.__giSkirkVoiceImpact(voIdx, {
              durationMs: Math.max(2100, totalMs - 650),
              audio: activeVoAudio,
              chained: activeVoChained
            });
          } catch {}
        }
      };
      let skirkImpactTimer = setTimeout(fireSkirkImpact, 1020);
      let skirkHardTimer = 0;
      let totalMs = 2450;
      let skirkCleaned = false;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.max(320, window.innerWidth || 1280);
      const H = Math.max(240, window.innerHeight || 720);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      // Solid Abyssal backing ONLY during pre-shatter on reload; dropped immediately at glass shatter so live #skirk shows through!
      const isInitialCover = document.documentElement && document.documentElement.classList.contains('gi-boot-cover');
      canvas.classList.toggle('is-pre-shatter', Boolean(isInitialCover));
      canvas.hidden = false;
      if (document.documentElement) document.documentElement.classList.remove('gi-boot-cover');

      const cx = W * 0.5;
      const cy = H * 0.5;
      const diag = Math.hypot(W, H);

      // Vary crystal fracture pattern subtly each run while staying crisp
      let seed = (675891424 + (Date.now() & 0xffff)) >>> 0;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      // Jagged serrated diagonal spatial tear profile points
      const tearN = 18;
      const tearJitter = [];
      for (let i = 0; i <= tearN; i++) {
        tearJitter.push((i === 0 || i === tearN) ? 0 : (rand() - 0.5) * 28);
      }

      // Deep-space Abyssal sea of stars (including 4-point cross-stars like Genshin's false-sky rift)
      const stars = [];
      for (let i = 0; i < 118; i++) {
        const pick = rand();
        stars.push({
          x: rand() * W,
          y: rand() * H,
          r: 0.7 + Math.pow(rand(), 2.1) * 2.8,
          cross: rand() < 0.22,
          tw: rand() * Math.PI * 2,
          color: pick < 0.42 ? '#ffffff' : (pick < 0.74 ? '#7ceeff' : '#d28dff')
        });
      }

      // 6 rapid Havoc: Ruin dual-blade cross-slashes
      const slashes = [
        { t0: 0.00, t1: 0.22, x1: 0.02, y1: 0.90, x2: 0.98, y2: 0.10, w: 30, col: '#69e8ff' },
        { t0: 0.06, t1: 0.25, x1: 0.08, y1: 0.16, x2: 0.92, y2: 0.82, w: 18, col: '#c874ff' },
        { t0: 0.12, t1: 0.29, x1: 0.24, y1: 0.95, x2: 0.76, y2: 0.04, w: 14, col: '#80f0ff' },
        { t0: 0.17, t1: 0.33, x1: 0.96, y1: 0.42, x2: 0.04, y2: 0.58, w: 13, col: '#d182ff' },
        { t0: 0.22, t1: 0.37, x1: 0.16, y1: 0.74, x2: 0.86, y2: 0.26, w: 11, col: '#ffffff' },
        { t0: 0.27, t1: 0.41, x1: 0.72, y1: 0.94, x2: 0.28, y2: 0.06, w: 12, col: '#7aeaff' }
      ];

      // 36 sharp asymmetric radial glass mirror shards (12 spokes x 3 rings)
      const rings = [0, Math.min(W, H) * 0.14, Math.min(W, H) * 0.34, diag * 0.70];
      const spokeCount = 12;
      const ringPts = [];
      for (let ri = 1; ri < rings.length; ri++) {
        const pts = [];
        for (let si = 0; si < spokeCount; si++) {
          const baseAng = (si / spokeCount) * Math.PI * 2 + (ri === 2 ? 0.16 : -0.06);
          const jitterAng = (rand() - 0.5) * 0.22;
          const jitterRad = ri === rings.length - 1 ? 1.12 : (0.76 + rand() * 0.44);
          const rad = rings[ri] * jitterRad;
          pts.push({
            x: cx + Math.cos(baseAng + jitterAng) * rad,
            y: cy + Math.sin(baseAng + jitterAng) * rad
          });
        }
        ringPts.push(pts);
      }

      const shards = [];
      const pushShard = (poly, tier) => {
        let mx = 0, my = 0;
        for (let i = 0; i < poly.length; i++) { mx += poly[i].x; my += poly[i].y; }
        mx /= poly.length; my /= poly.length;
        const dx = mx - cx, dy = my - cy;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const spd = (tier === 0 ? 1.28 : (tier === 1 ? 1.02 : 0.80)) * (0.70 + rand() * 0.62) * (diag * 0.58);
        const rel = poly.map((pt) => ({ x: pt.x - mx, y: pt.y - my }));
        const innerDots = [];
        for (let d = 0; d < 2; d++) {
          innerDots.push({ x: (rand() - 0.5) * 28, y: (rand() - 0.5) * 28, r: 0.8 + rand() * 1.4 });
        }
        shards.push({
          mx, my, rel, tier, innerDots,
          vx: (dx / dist) * spd * 0.78 + (rand() - 0.5) * 115,
          vy: (dy / dist) * spd * 0.78 + (rand() - 0.5) * 100,
          grav: 72 + rand() * 118,
          spin: (rand() - 0.5) * 2.9,
          tx: (rand() - 0.5) * 3.4,
          ty: (rand() - 0.5) * 3.2,
          delay: tier * 0.024 + rand() * 0.036,
          tint: rand() < 0.46 ? 'rgba(90,228,255,' : (rand() < 0.84 ? 'rgba(186,108,255,' : 'rgba(235,248,255,'),
          tone: 0.05 + rand() * 0.16
        });
      };
      for (let si = 0; si < spokeCount; si++) {
        const sn = (si + 1) % spokeCount;
        pushShard([{ x: cx, y: cy }, ringPts[0][si], ringPts[0][sn]], 0);
        pushShard([ringPts[0][si], ringPts[1][si], ringPts[1][sn], ringPts[0][sn]], 1);
        pushShard([ringPts[1][si], ringPts[2][si], ringPts[2][sn], ringPts[1][sn]], 2);
      }

      // 64 glittering 4-point abyssal star embers
      const motes = [];
      for (let i = 0; i < 64; i++) {
        const ang = rand() * Math.PI * 2;
        const spd = (0.16 + rand() * 0.86) * (diag * 0.52);
        motes.push({
          x: cx + (rand() - 0.5) * 50,
          y: cy + (rand() - 0.5) * 50,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          sz: 2.2 + rand() * 6.0,
          rot: rand() * Math.PI,
          vrot: (rand() - 0.5) * 10,
          col: rand() < 0.48 ? '#8af2ff' : (rand() < 0.82 ? '#d48cff' : '#ffffff')
        });
      }

      const startTs = performance.now ? performance.now() : Date.now();
      playRealVoidShatterAndVoice(vo, (audioEl, clipIdx, totalClips) => {
        if (skirkCleaned) return;
        activeVoAudio = audioEl;
        activeVoChained = clipIdx + 1 < totalClips;
        if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0.2) {
          const elMs = (performance.now ? performance.now() : Date.now()) - startTs;
          const chainPad = activeVoChained ? 850 : 460;
          const desired = Math.max(2400, Math.min(3700, Math.round(elMs + audioEl.duration * 1000 + chainPad)));
          if (desired > totalMs) {
            totalMs = desired;
            if (skirkHardTimer) clearTimeout(skirkHardTimer);
            skirkHardTimer = setTimeout(cleanup, Math.min(4600, totalMs + 800));
          }
        }
        if (skirkImpactFired && typeof window.__giSyncSakugaAudio === 'function') {
          try { window.__giSyncSakugaAudio(audioEl, { chained: activeVoChained, tailMs: 560 }); } catch {}
        }
      });

      let midpointFired = false;
      let shakeFired = false;
      const fireMidpoint = () => {
        if (midpointFired) return;
        midpointFired = true;
        if (typeof onMidpoint === 'function') onMidpoint();
      };
      const triggerImpactShake = () => {
        if (shakeFired) return;
        shakeFired = true;
        const skEl = document.getElementById('skirk');
        if (skEl) {
          skEl.classList.remove('is-rift-impact');
          void skEl.offsetWidth;
          skEl.classList.add('is-rift-impact');
          setTimeout(() => skEl.classList.remove('is-rift-impact'), 260);
        }
      };

      const drawCrossStar = (x, y, rad, col, alpha) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, -rad);
        ctx.quadraticCurveTo(rad * 0.1, -rad * 0.1, rad, 0);
        ctx.quadraticCurveTo(rad * 0.1, rad * 0.1, 0, rad);
        ctx.quadraticCurveTo(-rad * 0.1, rad * 0.1, -rad, 0);
        ctx.quadraticCurveTo(-rad * 0.1, -rad * 0.1, 0, -rad);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };

      const drawAbyssSky = (nowSec, alpha) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        const sky = ctx.createRadialGradient(cx, cy, diag * 0.015, cx, cy, diag * 0.72);
        sky.addColorStop(0, '#22134e');
        sky.addColorStop(0.26, '#100c32');
        sky.addColorStop(0.58, '#06071c');
        sky.addColorStop(1, '#020208');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, H);
        // Swirling magenta-violet & cryo-blue narwhal cosmic ribbon
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-0.48);
        const neb = ctx.createLinearGradient(-diag * 0.55, 0, diag * 0.55, 0);
        neb.addColorStop(0, 'rgba(132,68,244,0)');
        neb.addColorStop(0.28, 'rgba(174,82,255,0.28)');
        neb.addColorStop(0.5, 'rgba(84,224,255,0.34)');
        neb.addColorStop(0.72, 'rgba(148,74,255,0.24)');
        neb.addColorStop(1, 'rgba(132,68,244,0)');
        ctx.fillStyle = neb;
        ctx.fillRect(-diag * 0.6, -H * 0.16, diag * 1.2, H * 0.32);
        ctx.restore();
        // Twinkling cosmic stars + 4-point cross-stars
        for (let i = 0; i < stars.length; i++) {
          const st = stars[i];
          const tw = 0.5 + 0.5 * Math.sin(nowSec * 10 + st.tw);
          if (st.cross) {
            drawCrossStar(st.x, st.y, st.r * 3.1, st.color, alpha * tw);
          } else {
            ctx.globalAlpha = alpha * tw;
            ctx.fillStyle = st.color;
            ctx.beginPath();
            ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      };

      const drawSlashBeam = (x1, y1, x2, y2, width, alpha, col) => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const len = Math.hypot(x2 - x1, y2 - y1);
        ctx.translate((x1 + x2) * 0.5, (y1 + y2) * 0.5);
        ctx.rotate(ang);
        // Dark cel-VFX ink outer outline (authentic Genshin Impact style!)
        ctx.fillStyle = 'rgba(5,3,18,0.85)';
        ctx.beginPath();
        ctx.moveTo(-len * 0.52, 0);
        ctx.quadraticCurveTo(0, -width * 1.35, len * 0.52, 0);
        ctx.quadraticCurveTo(0, width * 1.35, -len * 0.52, 0);
        ctx.closePath();
        ctx.fill();
        // Luminous abyssal glow blade
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(-len * 0.5, 0);
        ctx.quadraticCurveTo(0, -width, len * 0.5, 0);
        ctx.quadraticCurveTo(0, width, -len * 0.5, 0);
        ctx.closePath();
        ctx.fill();
        // Razor white inner core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-len * 0.46, 0);
        ctx.quadraticCurveTo(0, -width * 0.34, len * 0.46, 0);
        ctx.quadraticCurveTo(0, width * 0.34, -len * 0.46, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };

      const drawEclipseWormhole = (x, y, rad, pulse, rot) => {
        ctx.save();
        ctx.translate(x, y);
        // Outer violet-cyan accretion aura
        const aura = ctx.createRadialGradient(0, 0, rad * 0.4, 0, 0, rad * 2.6);
        aura.addColorStop(0, 'rgba(134,238,255,0.85)');
        aura.addColorStop(0.28, 'rgba(176,94,255,0.58)');
        aura.addColorStop(0.62, 'rgba(72,44,180,0.20)');
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, rad * 2.6, 0, Math.PI * 2);
        ctx.fill();

        // Swirling dual accretion arcs
        ctx.rotate(rot);
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = 'rgba(132,240,255,0.88)';
        ctx.beginPath();
        ctx.arc(0, 0, rad * 1.24, 0, Math.PI * 1.2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(208,128,255,0.88)';
        ctx.beginPath();
        ctx.arc(0, 0, rad * 1.42, Math.PI, Math.PI * 2.15);
        ctx.stroke();

        // Obsidian black-hole event horizon core (iconic Havoc: Ruin collapsing void!)
        ctx.fillStyle = '#03020a';
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.68, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        // Tiny bright inverted 4-point star inside core right before explosion
        if (pulse > 0.5) {
          drawCrossStar(0, 0, rad * (pulse - 0.45) * 1.9, '#f2fcff', 0.96);
        }
        ctx.restore();
      };

      const SPLIT = 0.44;

      const cleanup = () => {
        if (skirkCleaned) return;
        skirkCleaned = true;
        if (skirkImpactTimer) { clearTimeout(skirkImpactTimer); skirkImpactTimer = 0; }
        if (skirkHardTimer) { clearTimeout(skirkHardTimer); skirkHardTimer = 0; }
        if (riftRafId) {
          if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(riftRafId);
          riftRafId = 0;
        }
        fireMidpoint();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.remove('is-pre-shatter');
        canvas.hidden = true;
        if (whisper) {
          whisper.classList.remove('is-show');
          whisper.hidden = true;
        }
        riftActiveCleanup = null;
      };
      riftActiveCleanup = cleanup;

      const tick = (nowTs) => {
        const cur = nowTs || (performance.now ? performance.now() : Date.now());
        const elapsed = cur - startTs;
        const p = Math.max(0, Math.min(1, elapsed / totalMs));
        const sec = elapsed / 1000;
        if (p >= SPLIT - 0.02 && !skirkImpactFired) fireSkirkImpact();

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);

        if (p < SPLIT) {
          // PHASE 1 & 2: Jagged black-core Abyssal rift -> 6 dual-blade flurry cuts -> Eclipse wormhole + voice line
          const openT = Math.min(1, p / 0.22);
          const easeOpen = 1 - Math.pow(1 - openT, 2.8);
          const halfH = easeOpen < 0.84 ? (12 + Math.pow(easeOpen / 0.84, 2.15) * diag * 0.50) : diag * 0.85;

          const traceSerratedTear = (rx, ryScale) => {
            ctx.beginPath();
            for (let i = 0; i <= tearN; i++) {
              const u = i / tearN;
              const x = -rx + u * rx * 2;
              const env = Math.sin(u * Math.PI);
              const y = -env * halfH * ryScale + tearJitter[i] * (0.4 + env * 0.9);
              if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            }
            for (let i = tearN; i >= 0; i--) {
              const u = i / tearN;
              const x = -rx + u * rx * 2;
              const env = Math.sin(u * Math.PI);
              const y = env * halfH * ryScale + tearJitter[i] * (0.35 + env * 0.85);
              ctx.lineTo(x, y);
            }
            ctx.closePath();
          };

          ctx.save();
          if (openT < 0.90) {
            ctx.translate(cx, cy);
            ctx.rotate(-0.48);
            const rx = diag * 0.68 * Math.min(1, p / 0.075);
            traceSerratedTear(rx, 1);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          } else {
            ctx.beginPath();
            ctx.rect(0, 0, W, H);
          }
          ctx.clip();
          drawAbyssSky(sec, Math.min(1, 0.42 + p * 3.6));
          ctx.restore();

          // Luminous jagged magenta-violet & cyan outline on the tearing seam
          if (openT < 0.90) {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(-0.48);
            const rx = diag * 0.68 * Math.min(1, p / 0.075);
            traceSerratedTear(rx, 1);
            ctx.strokeStyle = 'rgba(186,98,255,0.92)';
            ctx.lineWidth = 10 * (1 - openT * 0.4);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(118,238,255,0.96)';
            ctx.lineWidth = 3.5;
            ctx.stroke();
            ctx.restore();

            ctx.fillStyle = 'rgba(4,2,14,' + (easeOpen * 0.46).toFixed(3) + ')';
            ctx.fillRect(0, 0, W, H);
          }

          // 6 rapid Havoc: Ruin dual-blade cross-slashes
          for (let i = 0; i < slashes.length; i++) {
            const sl = slashes[i];
            if (p >= sl.t0 && p <= sl.t1) {
              const lp = (p - sl.t0) / (sl.t1 - sl.t0);
              const s = Math.sin(lp * Math.PI);
              drawSlashBeam(W * sl.x1, H * sl.y1, W * sl.x2, H * sl.y2, sl.w * s, 0.96 * s, sl.col);
            }
          }

          // High-contrast branching prismatic crack web right before shatter
          if (p > 0.16) {
            const crackT = Math.min(1, (p - 0.16) / 0.22);
            ctx.save();
            ctx.lineJoin = 'miter';
            // Violet chromatic offset pass
            ctx.strokeStyle = 'rgba(196,112,255,' + (crackT * 0.72).toFixed(3) + ')';
            ctx.lineWidth = 2.4 + crackT * 1.4;
            ctx.beginPath();
            for (let i = 0; i < shards.length; i++) {
              const sh = shards[i];
              if (sh.tier === 2 && crackT < 0.42) continue;
              const p0 = sh.rel[0];
              ctx.moveTo(sh.mx + p0.x + 1.5, sh.my + p0.y - 1);
              for (let j = 1; j < sh.rel.length; j++) ctx.lineTo(sh.mx + sh.rel[j].x + 1.5, sh.my + sh.rel[j].y - 1);
              ctx.closePath();
            }
            ctx.stroke();
            // White-cyan crisp inner fracture line
            ctx.strokeStyle = 'rgba(218,250,255,' + (crackT * 0.94).toFixed(3) + ')';
            ctx.lineWidth = 1.1 + crackT * 0.9;
            ctx.stroke();
            ctx.restore();
          }

          // Collapsing Eclipse Wormhole Singularity
          const wp = Math.min(1, p / (SPLIT - 0.02));
          drawEclipseWormhole(cx, cy, 18 + Math.sin(wp * Math.PI * 0.85) * 46, wp, sec * 4.4);

          if (whisper && p > 0.11 && p < SPLIT - 0.02) {
            whisper.hidden = false;
            whisper.classList.add('is-show');
          }
          if (p >= SPLIT - 0.02) {
            if (whisper) whisper.classList.remove('is-show');
            fireMidpoint();
          }
        } else {
          // PHASE 3: HIT-STOP FLASH + 36 PRISMATIC GLASS SHARDS SHATTERING INTO LIVE PAGE UNDERNEATH!
          if (canvas.classList.contains('is-pre-shatter')) canvas.classList.remove('is-pre-shatter');
          fireMidpoint();
          triggerImpactShake();
          if (whisper && !whisper.hidden) {
            whisper.classList.remove('is-show');
            whisper.hidden = true;
          }
          const sp = (p - SPLIT) / (1 - SPLIT);

          // Triple expanding Havoc: Ruin shockwave rings (white, cyan, violet)
          if (sp < 0.62) {
            const rw = sp / 0.62;
            const er = 1 - Math.pow(1 - rw, 2.5);
            ctx.save();
            ctx.strokeStyle = 'rgba(240,252,255,' + ((1 - rw) * 0.82).toFixed(3) + ')';
            ctx.lineWidth = Math.max(1, (1 - rw) * 9);
            ctx.beginPath();
            ctx.arc(cx, cy, er * diag * 0.68, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(98,232,255,' + ((1 - rw) * 0.66).toFixed(3) + ')';
            ctx.lineWidth = Math.max(0.8, (1 - rw) * 5.5);
            ctx.beginPath();
            ctx.arc(cx, cy, er * diag * 0.56, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(198,116,255,' + ((1 - rw) * 0.58).toFixed(3) + ')';
            ctx.lineWidth = Math.max(0.8, (1 - rw) * 4);
            ctx.beginPath();
            ctx.arc(cx, cy, er * diag * 0.44, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          // 36 tumbling Abyssal glass shards with chromatic magenta/cyan bevels + embedded stars
          for (let i = 0; i < shards.length; i++) {
            const sh = shards[i];
            const lp = Math.max(0, (sp - sh.delay) / Math.max(0.24, 1 - sh.delay));
            if (lp >= 1) continue;
            const easeOut = 1 - Math.pow(1 - lp, 2.25);
            const alpha = Math.max(0, 1 - Math.pow(lp, 1.52));
            const sx = sh.mx + sh.vx * easeOut;
            const sy = sh.my + sh.vy * easeOut + 0.5 * sh.grav * lp * lp;
            const scaleX = Math.max(0.16, Math.abs(Math.cos(lp * sh.tx)));
            const scaleY = Math.max(0.20, Math.abs(Math.cos(lp * sh.ty)));
            const glint = Math.pow(Math.abs(Math.sin(lp * 5.6 + i)), 5);

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(sx, sy);
            ctx.rotate(lp * sh.spin);
            ctx.scale(scaleX, scaleY);
            ctx.beginPath();
            ctx.moveTo(sh.rel[0].x, sh.rel[0].y);
            for (let j = 1; j < sh.rel.length; j++) ctx.lineTo(sh.rel[j].x, sh.rel[j].y);
            ctx.closePath();

            ctx.fillStyle = glint > 0.58
              ? sh.tint + (0.48 + glint * 0.42).toFixed(3) + ')'
              : (i % 3 === 0 ? 'rgba(6,8,28,0.94)' : (i % 3 === 1 ? 'rgba(20,11,48,0.92)' : 'rgba(4,5,18,0.95)'));
            ctx.fill();
            ctx.fillStyle = sh.tint + (sh.tone + glint * 0.26).toFixed(3) + ')';
            ctx.fill();

            // Tiny trapped cosmos starlight dots on shard face
            ctx.fillStyle = 'rgba(232,248,255,0.75)';
            for (let d = 0; d < sh.innerDots.length; d++) {
              const dt = sh.innerDots[d];
              ctx.fillRect(dt.x, dt.y, dt.r, dt.r);
            }

            // Dual chromatic edge bevel (magenta-violet + white-cyan refraction!)
            ctx.lineWidth = 2.2;
            ctx.strokeStyle = i % 2 === 0 ? 'rgba(196,118,255,0.78)' : 'rgba(110,234,255,0.82)';
            ctx.stroke();
            ctx.lineWidth = 1.0;
            ctx.strokeStyle = 'rgba(242,253,255,' + Math.min(1, 0.78 + glint * 0.22).toFixed(3) + ')';
            ctx.stroke();
            ctx.restore();
          }

          // 64 spinning 4-point Abyssal star embers
          for (let i = 0; i < motes.length; i++) {
            const m = motes[i];
            const easeM = 1 - Math.pow(1 - sp, 1.9);
            const ma = Math.max(0, (1 - sp) * 0.96);
            const mx = m.x + m.vx * easeM;
            const my = m.y + m.vy * easeM + 55 * sp * sp;
            ctx.save();
            ctx.translate(mx, my);
            ctx.rotate(m.rot + sp * m.vrot);
            drawCrossStar(0, 0, m.sz * (1 - sp * 0.42), m.col, ma);
            ctx.restore();
          }

          // Genshin Burst hit-stop high-contrast flash right at shatter impact
          if (sp < 0.20) {
            const fl = Math.pow(1 - sp / 0.20, 2.3);
            const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, diag * 0.68);
            fg.addColorStop(0, 'rgba(255,255,255,' + (fl * 0.95).toFixed(3) + ')');
            fg.addColorStop(0.36, 'rgba(130,236,255,' + (fl * 0.56).toFixed(3) + ')');
            fg.addColorStop(0.70, 'rgba(176,102,255,' + (fl * 0.28).toFixed(3) + ')');
            fg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = fg;
            ctx.fillRect(0, 0, W, H);
          }
        }

        if (p < 1) {
          riftRafId = requestAnimationFrame(tick);
        } else {
          cleanup();
        }
      };

      // PR #51: wall-clock deadline + tap-to-skip (generous enough for slower voice-synced Void Rift, still freeze-proof!)
      skirkHardTimer = setTimeout(cleanup, 5200);
      canvas.onclick = () => cleanup();
      if (whisper) whisper.onclick = () => cleanup();
      riftRafId = requestAnimationFrame(tick);
      return true;
    }
    window.__giPlaySkirkRift = playSkirkRift;
    window.__giCleanupSkirkRift = () => {
      if (typeof riftActiveCleanup === 'function') {
        try { riftActiveCleanup(); } catch {}
        riftActiveCleanup = null;
      }
    };
    window.__giPlaySkirkVoiceLine = (idx, withFullRift) => {
      const safe = ((Number(idx) || 0) % SKIRK_VOICELINES.length + SKIRK_VOICELINES.length) % SKIRK_VOICELINES.length;
      if (withFullRift) {
        playSkirkRift(null, safe);
        return;
      }
      const vo = SKIRK_VOICELINES[safe];
      lastVoiceIdx = safe;
      try { warmSkirkSfx(); } catch {}
      stopAllSkirkAudio();
      const voiceUrls = skirkVoLang === 'jp' ? vo.jpUrls : vo.enUrls;

      let cardGlowMs = 2600;
      const syncCardGlow = (ms) => {
        const cards = document.querySelectorAll('#skirk-vo-grid .skirk-vo-card');
        cards.forEach((el) => {
          const active = Number(el.getAttribute('data-skirk-vo-idx')) === safe;
          el.classList.toggle('is-firing', active);
          if (active) {
            clearTimeout(el.__skT);
            el.__skT = setTimeout(() => el.classList.remove('is-firing'), ms);
          }
        });
      };

      // Launch refined Skirk impact immediately at voice trigger, then live-sync duration to Wiki .ogg audio!
      if (typeof window.__giSkirkVoiceImpact === 'function') {
        try { window.__giSkirkVoiceImpact(safe); } catch {}
      }
      syncCardGlow(cardGlowMs);
      playSkirkVoiceChain(voiceUrls, 0, (audioEl, clipIdx, totalClips) => {
        if (!audioEl || !Number.isFinite(audioEl.duration) || audioEl.duration <= 0.2) return;
        const isChained = clipIdx + 1 < totalClips;
        cardGlowMs = Math.max(1800, Math.min(5800, Math.round(audioEl.duration * 1000 + (isChained ? 1300 : 520))));
        syncCardGlow(cardGlowMs);
      });

    };
    window.__giSkirkVoicelines = SKIRK_VOICELINES;

    // PR #58: Verified official Skirk combat voice bank for the Skirk tribute page (EN + JP, zero AI/TTS!)
    const SKIRK_COMBAT_POOLS = {
      burst: SKIRK_VOICELINES.slice(0, 4),
      skill: [
        SKIRK_VOICELINES[4],
        {
          tag: 'SKIRK · SEVEN-PHASE FLASH',
          en: 'Extinguished.',
          sub: '滅。',
          enUrls: [WIKI_VO + 'c/cc/VO_Skirk_Elemental_Skill_1_02.ogg/revision/latest'],
          jpUrls: [WIKI_VO + 'd/d9/VO_JA_Skirk_Elemental_Skill_1_02.ogg/revision/latest']
        },
        {
          tag: 'SKIRK · SEVEN-PHASE FLASH',
          en: 'Surge.',
          sub: '満ち、溢れよ。',
          enUrls: [WIKI_VO + 'd/d6/VO_Skirk_Elemental_Skill_1_03.ogg/revision/latest'],
          jpUrls: [WIKI_VO + '9/92/VO_JA_Skirk_Elemental_Skill_1_03.ogg/revision/latest']
        },
        SKIRK_VOICELINES[5],
        SKIRK_VOICELINES[6]
      ],
      charged: [
        {
          tag: 'SKIRK · ABYSSAL LANCE',
          en: 'Merciless.',
          sub: '裂空。',
          enUrls: [WIKI_VO + 'a/ad/VO_Skirk_Heavy_Attack_01.ogg/revision/latest', WIKI_VO + '9/92/VO_Skirk_Elemental_Skill_1_04.ogg/revision/latest?cb=20250620131715'],
          jpUrls: [WIKI_VO + '4/4d/VO_JA_Skirk_Heavy_Attack_01.ogg/revision/latest', WIKI_VO + '2/2a/VO_JA_Skirk_Elemental_Skill_1_04.ogg/revision/latest?cb=20250620132101']
        },
        {
          tag: 'SKIRK · ABYSSAL LANCE',
          en: 'Severed.',
          sub: '刃舞。',
          enUrls: [WIKI_VO + '5/54/VO_Skirk_Heavy_Attack_02.ogg/revision/latest', WIKI_VO + '1/1f/VO_Skirk_Elemental_Skill_1_05.ogg/revision/latest?cb=20250620131717'],
          jpUrls: [WIKI_VO + '9/90/VO_JA_Skirk_Heavy_Attack_02.ogg/revision/latest', WIKI_VO + '4/49/VO_JA_Skirk_Elemental_Skill_1_05.ogg/revision/latest?cb=20250620132103']
        }
      ],
      light: [
        {
          tag: 'SKIRK · VOID STEP',
          en: '',
          sub: '',
          enUrls: [WIKI_VO + '0/0d/VO_Skirk_Light_Attack_01.ogg/revision/latest'],
          jpUrls: [WIKI_VO + '0/0d/VO_Skirk_Light_Attack_01.ogg/revision/latest']
        },
        {
          tag: 'SKIRK · VOID STEP',
          en: '',
          sub: '',
          enUrls: [WIKI_VO + 'a/a7/VO_Skirk_Light_Attack_02.ogg/revision/latest'],
          jpUrls: [WIKI_VO + 'a/a7/VO_Skirk_Light_Attack_02.ogg/revision/latest']
        }
      ],
      victory: [
        {
          tag: 'SKIRK · COMBAT TRIAL',
          en: "That's more like it.",
          sub: '悪くない。',
          enUrls: [WIKI_VO + '3/34/VO_Skirk_Heavy_Hit_Taken_02.ogg/revision/latest'],
          jpUrls: [WIKI_VO + '4/41/VO_Skirk_Elemental_Burst_02.ogg/revision/latest?cb=20250620131702']
        },
        SKIRK_VOICELINES[1]
      ]
    };

    const lastPoolIdx = Object.create(null);
    let lastCombatVoTs = 0;

    window.__giGetSkirkVoLang = () => skirkVoLang;
    window.__giSetSkirkVoLang = (lang) => {
      skirkVoLang = lang === 'jp' ? 'jp' : 'en';
      try { localStorage.setItem(SKIRK_VO_LANG_KEY, skirkVoLang); } catch {}
      const heroButton = document.getElementById('skirk-vo-lang-btn');
      if (heroButton) heroButton.textContent = skirkVoLang === 'jp' ? 'VO: JP' : 'VO: EN';
      document.querySelectorAll('[data-skirk-vo-lang]').forEach((b) => {
        b.classList.toggle('is-active', b.getAttribute('data-skirk-vo-lang') === skirkVoLang);
      });
      return skirkVoLang;
    };

    window.__giPlaySkirkSfx = (kind, vol = 0.42, rate = 1.0) => {
      const sfxOn = !window.GenshinSFX || typeof window.GenshinSFX.isEnabled !== 'function' || window.GenshinSFX.isEnabled();
      if (!sfxOn) return;
      const url = REAL_SHATTER_SFX[kind];
      if (!url) return;
      try {
        const a = createOnlineAudio(url, vol, rate);
        if (!a) return;
        activeSkirkAudios.add(a);
        a.onended = () => activeSkirkAudios.delete(a);
        a.onerror = () => activeSkirkAudios.delete(a);
        const p = a.play();
        if (p && p.catch) p.catch(() => activeSkirkAudios.delete(a));
      } catch {}
    };

    window.__giPlaySkirkCombatVo = (category = 'skill', opts = {}) => {
      const pool = SKIRK_COMBAT_POOLS[category] || SKIRK_COMBAT_POOLS.skill;
      let idx = Math.floor(Math.random() * pool.length);
      if (pool.length > 1 && idx === lastPoolIdx[category]) idx = (idx + 1) % pool.length;
      lastPoolIdx[category] = idx;
      const vo = pool[idx];
      const sfxOn = !window.GenshinSFX || typeof window.GenshinSFX.isEnabled !== 'function' || window.GenshinSFX.isEnabled();
      if (!sfxOn) return vo;
      const now = Date.now();
      if (!opts.force && now - lastCombatVoTs < (category === 'light' ? 950 : 320)) return vo;
      lastCombatVoTs = now;
      if (category === 'burst') {
        playRealVoidShatterAndVoice(vo);
      } else {
        const list = skirkVoLang === 'jp' ? vo.jpUrls : vo.enUrls;
        const primary = list && list[0];
        const fallback = list && list[1];
        if (primary) {
          try {
            const a = createOnlineAudio(primary, category === 'light' ? 0.48 : 0.86, 1.0);
            if (a) {
              activeSkirkAudios.add(a);
              a.onended = () => activeSkirkAudios.delete(a);
              a.onerror = () => {
                activeSkirkAudios.delete(a);
                if (fallback) {
                  const b = createOnlineAudio(fallback, 0.82, 1.0);
                  if (b) { activeSkirkAudios.add(b); b.onended = () => activeSkirkAudios.delete(b); const pb = b.play(); if (pb && pb.catch) pb.catch(() => {}); }
                }
              };
              const p = a.play();
              if (p && p.catch) p.catch(() => activeSkirkAudios.delete(a));
            }
          } catch {}
        }
      }
      return vo;
    };

    // PR #50: Wire interactive 7-Line Abyssal Voice Resonance Matrix on #skirk
    const skirkVoGrid = document.getElementById('skirk-vo-grid');
    if (skirkVoGrid) {
      skirkVoGrid.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const card = e.target.closest('[data-skirk-vo-idx]');
        if (!card || e.target.closest('[data-skirk-vo-rift]')) return;
        e.preventDefault();
        window.__giPlaySkirkVoiceLine(Number(card.getAttribute('data-skirk-vo-idx')), false);
      });
      skirkVoGrid.addEventListener('click', (e) => {
        const riftTrigger = e.target.closest('[data-skirk-vo-rift]');
        if (riftTrigger) {
          e.stopPropagation();
          window.__giPlaySkirkVoiceLine(Number(riftTrigger.getAttribute('data-skirk-vo-rift')), true);
          return;
        }
        const card = e.target.closest('[data-skirk-vo-idx]');
        if (card) {
          window.__giPlaySkirkVoiceLine(Number(card.getAttribute('data-skirk-vo-idx')), false);
        }
      });
    }

    const replayRiftBtn = document.getElementById('skirk-replay-rift-btn');
    if (replayRiftBtn) {
      replayRiftBtn.addEventListener('pointerenter', warmSkirkSfx, { passive: true });
      replayRiftBtn.addEventListener('click', () => playSkirkRift(null));
    }
    const voLangBtn = document.getElementById('skirk-vo-lang-btn');
    if (voLangBtn) {
      voLangBtn.textContent = skirkVoLang === 'jp' ? 'VO: JP' : 'VO: EN';
      voLangBtn.addEventListener('click', () => {
        window.__giSetSkirkVoLang(skirkVoLang === 'en' ? 'jp' : 'en');
        if (window.GenshinSFX && typeof window.GenshinSFX.click === 'function') window.GenshinSFX.click();
      });
    }
    if (typeof document.querySelectorAll === 'function') {
      document.querySelectorAll('[data-go-page="skirk"]').forEach((el) => {
        el.addEventListener('pointerenter', warmSkirkSfx, { passive: true });
      });
    }
  })();
