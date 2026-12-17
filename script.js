const AMBIENT_TRACKS = [
  { src: 'hum.mp3', volume: 0.65 },
  { src: 'handprint.weba', volume: 0.55 }
];

const CREATURE_TRACK = 'roar.mp3';

const LEVEL_LABELS = {
  level1: 'Level 1',
  level2: 'Level 2',
  level3: 'Level 3'
};

const levelBadge = document.getElementById('levelBadge');
const levelSelect = document.getElementById('levelSelect');
const urlInput = document.getElementById('urlInput');
const goBtn = document.getElementById('goBtn');
const randomBtn = document.getElementById('randomBtn');
const status = document.getElementById('status');
const viewer = document.getElementById('viewer');

const BackroomsAudio = (() => {
  const ROAR_PROFILES = {
    level1: { minMs: 35000, maxMs: 70000, chance: 0.30, volume: 0.45 },
    level2: { minMs: 25000, maxMs: 50000, chance: 0.45, volume: 0.65 },
    level3: { minMs: 16000, maxMs: 34000, chance: 0.60, volume: 0.85 }
  };

  const ambientPlayers = AMBIENT_TRACKS.map(track => {
    const audio = new Audio(track.src);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
    return { audio, targetVolume: track.volume, fadeTimer: null };
  });

  const roarAudio = new Audio(CREATURE_TRACK);
  roarAudio.preload = 'auto';

  let activeLevel = 'level1';
  let isUnlocked = false;
  let roarTimer = null;

  function notifyViewerRoar(isStarting) {
    if (!viewer.contentWindow) return;
    if (isStarting) {
      viewer.contentWindow.postMessage({ type: 'BR_ROAR_START', level: activeLevel }, '*');
    } else {
      viewer.contentWindow.postMessage({ type: 'BR_ROAR_END' }, '*');
    }
  }

  roarAudio.addEventListener('ended', () => notifyViewerRoar(false));
  roarAudio.addEventListener('pause', () => notifyViewerRoar(false));
  roarAudio.addEventListener('error', () => notifyViewerRoar(false));

  function fadeInTrack(playerObj) {
    if (playerObj.fadeTimer) clearInterval(playerObj.fadeTimer);
    playerObj.fadeTimer = setInterval(() => {
      if (playerObj.audio.paused) {
        clearInterval(playerObj.fadeTimer);
        return;
      }
      const nextVol = Math.min(playerObj.targetVolume, playerObj.audio.volume + 0.04);
      playerObj.audio.volume = nextVol;
      if (nextVol >= playerObj.targetVolume) {
        clearInterval(playerObj.fadeTimer);
      }
    }, 40);
  }

  function scheduleNextRoar() {
    if (roarTimer) clearTimeout(roarTimer);
    if (!isUnlocked) return;

    const profile = ROAR_PROFILES[activeLevel] || ROAR_PROFILES.level1;
    const delay = profile.minMs + Math.random() * (profile.maxMs - profile.minMs);

    roarTimer = setTimeout(() => {
      if (!isUnlocked) return;

      const currentProfile = ROAR_PROFILES[activeLevel] || ROAR_PROFILES.level1;
      if (roarAudio.paused && Math.random() < currentProfile.chance) {
        roarAudio.currentTime = 0;
        roarAudio.volume = currentProfile.volume;
        roarAudio.playbackRate = 0.92 + Math.random() * 0.16;
        roarAudio.play()
          .then(() => {
            notifyViewerRoar(true);
          })
          .catch(() => {});
      }

      scheduleNextRoar();
    }, delay);
  }

  function startAll() {
    ambientPlayers.forEach(playerObj => {
      if (!playerObj.audio.paused) return;

      playerObj.audio.volume = 0;
      const playPromise = playerObj.audio.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            const firstUnlock = !isUnlocked;
            isUnlocked = true;
            fadeInTrack(playerObj);
            if (firstUnlock) {
              scheduleNextRoar();
            }
          })
          .catch(() => {
          });
      }
    });
  }

  function unlock() {
    const anyPaused = ambientPlayers.some(p => p.audio.paused);
    if (!isUnlocked || anyPaused) {
      startAll();
    }
  }

  function setLevel(levelKey) {
    activeLevel = ROAR_PROFILES[levelKey] ? levelKey : 'level1';
    if (isUnlocked) {
      scheduleNextRoar();
    }
  }

  function syncActiveRoarToFrame() {
    if (!roarAudio.paused) {
      notifyViewerRoar(true);
    }
  }

  return { unlock, setLevel, syncActiveRoarToFrame };
})();

function setStatus(text, isError = false) {
  status.textContent = text;
  status.classList.toggle('error', isError);
}

function setLoading(isLoading) {
  goBtn.disabled = isLoading;
  randomBtn.disabled = isLoading;
}

function buildBackroomsPayload(initialLevel) {
  const themeCssUrl = new URL('backrooms.css', window.location.href).href;

  return `
  <link id="br-theme-style" rel="stylesheet" href="${themeCssUrl}" />
  <script>
    (function () {
      const LEVEL_CONFIGS = {
        level1: {
          spreadX: 40, spreadY: 35, rot: 8, skew: 6,
          clipChance: 0.15, fadeChance: 0, affectedRatio: 0.70,
          jitterCount: 6, intervalMs: 1400, burstMult: 1.7,
          refreshMinMs: 5500, refreshMaxMs: 8500, refreshMult: 1.35,
          shakeX: 7, shakeY: 6, shakeRot: 0.45
        },
        level2: {
          spreadX: 78, spreadY: 64, rot: 16, skew: 13,
          clipChance: 0.34, fadeChance: 0, affectedRatio: 0.92,
          jitterCount: 14, intervalMs: 750, burstMult: 2.2,
          refreshMinMs: 3200, refreshMaxMs: 5400, refreshMult: 1.85,
          shakeX: 14, shakeY: 12, shakeRot: 0.9
        },
        level3: {
          spreadX: 118, spreadY: 96, rot: 26, skew: 22,
          clipChance: 0.48, fadeChance: 0.34, affectedRatio: 0.97,
          jitterCount: 24, intervalMs: 420, burstMult: 2.5,
          refreshMinMs: 2200, refreshMaxMs: 3900, refreshMult: 2.1,
          shakeX: 22, shakeY: 18, shakeRot: 1.4
        }
      };

      let currentLevel = ${JSON.stringify(initialLevel)};
      let targets = [];
      let jitterTimer = null;
      let refreshTimer = null;
      let roarShakeRaf = null;
      let roarSafetyTimer = null;
      let flashEl = null;
      let roarEl = null;

      function distort(el, cfg, mult = 1) {
        const x = (Math.random() - 0.5) * cfg.spreadX * mult;
        const y = (Math.random() - 0.5) * cfg.spreadY * mult;
        const rot = (Math.random() - 0.5) * cfg.rot * mult;
        const skew = (Math.random() - 0.5) * cfg.skew * mult;

        el.classList.add('br-noclip');
        el.style.position = 'relative';
        el.style.zIndex = Math.floor(Math.random() * 50) - 10;
        el.style.transform = \`translate3d(\${x.toFixed(1)}px, \${y.toFixed(1)}px, 0) rotate(\${rot.toFixed(1)}deg) skewX(\${skew.toFixed(1)}deg)\`;

        const isFadedOut = cfg.fadeChance > 0 && Math.random() < cfg.fadeChance;
        if (isFadedOut) {
          el.style.opacity = Math.random() < 0.75 ? '0' : '0.07';
          el.style.clipPath = '';
          return;
        }

        if (Math.random() < cfg.clipChance) {
          el.style.clipPath = \`inset(0 0 \${Math.floor(Math.random() * 48)}% 0)\`;
          el.style.opacity = (0.38 + Math.random() * 0.52).toFixed(2);
        } else {
          el.style.clipPath = '';
          el.style.opacity = '';
        }
      }

      function shuffleAllPositions(cfg, mult = 1) {
        targets.forEach(el => {
          if (Math.random() < cfg.affectedRatio) {
            distort(el, cfg, mult);
          } else {
            el.style.transform = '';
            el.style.clipPath = '';
            el.style.opacity = '';
          }
        });
      }

      function startRoarEffect() {
        const cfg = LEVEL_CONFIGS[currentLevel] || LEVEL_CONFIGS.level1;
        document.documentElement.classList.add('br-roar-active');
        if (roarEl) roarEl.classList.add('br-roar-active');

        shuffleAllPositions(cfg, cfg.refreshMult * 1.15);

        if (roarShakeRaf) cancelAnimationFrame(roarShakeRaf);
        function shakeLoop() {
          const activeCfg = LEVEL_CONFIGS[currentLevel] || LEVEL_CONFIGS.level1;
        }
        if (roarSafetyTimer) clearTimeout(roarSafetyTimer);
        roarSafetyTimer = setTimeout(stopRoarEffect, 12000);
      }

      function stopRoarEffect() {
        if (roarShakeRaf) {
          cancelAnimationFrame(roarShakeRaf);
          roarShakeRaf = null;
        }
        if (roarSafetyTimer) {
          clearTimeout(roarSafetyTimer);
          roarSafetyTimer = null;
        }
        document.body.style.transform = '';
        document.documentElement.classList.remove('br-roar-active');
        if (roarEl) roarEl.classList.remove('br-roar-active');
      }

      function scheduleNextRefresh() {
        if (refreshTimer) clearTimeout(refreshTimer);
        const cfg = LEVEL_CONFIGS[currentLevel];
        const delay = cfg.refreshMinMs + Math.random() * (cfg.refreshMaxMs - cfg.refreshMinMs);

        refreshTimer = setTimeout(() => {
          const activeCfg = LEVEL_CONFIGS[currentLevel];

          if (flashEl) {
            flashEl.classList.remove('br-flash-active');
            void flashEl.offsetWidth;
            flashEl.classList.add('br-flash-active');
          }

          setTimeout(() => {
            shuffleAllPositions(activeCfg, activeCfg.refreshMult);
          }, 75);

          scheduleNextRefresh();
        }, delay);
      }

      function applyLevel(levelKey) {
        currentLevel = LEVEL_CONFIGS[levelKey] ? levelKey : 'level1';
        const cfg = LEVEL_CONFIGS[currentLevel];
        document.documentElement.setAttribute('data-br-level', currentLevel);

        shuffleAllPositions(cfg, 1);

        if (jitterTimer) clearInterval(jitterTimer);
        jitterTimer = setInterval(() => {
          if (!targets.length) return;
          const activeCfg = LEVEL_CONFIGS[currentLevel];
          for (let i = 0; i < activeCfg.jitterCount; i++) {
            const el = targets[Math.floor(Math.random() * targets.length)];
            if (el) distort(el, activeCfg, activeCfg.burstMult);
          }
        }, cfg.intervalMs);

        scheduleNextRefresh();
      }

      function init() {
        flashEl = document.getElementById('br-flash-overlay');
        if (!flashEl) {
          flashEl = document.createElement('div');
          flashEl.id = 'br-flash-overlay';
          document.documentElement.appendChild(flashEl);
        }

        roarEl = document.getElementById('br-roar-overlay');
        if (!roarEl) {
          roarEl = document.createElement('div');
          roarEl.id = 'br-roar-overlay';
          document.documentElement.appendChild(roarEl);
        }

        targets = Array.from(
          document.querySelectorAll('p, h1, h2, h3, img, a, button, li, blockquote, table, figure')
        ).filter(el => el.offsetWidth > 20 && el.offsetHeight > 10);

        applyLevel(currentLevel);

        ['pointerdown', 'keydown'].forEach(evt => {
          document.addEventListener(evt, () => {
            window.parent.postMessage({ type: 'BR_USER_GESTURE' }, '*');
          }, { passive: true });
        });

        document.addEventListener('click', (e) => {
          const link = e.target.closest('a');
          if (!link || !link.href) return;
          e.preventDefault();
          try {
            const target = new URL(link.href);
            if (/^[a-z-]+\\.wikipedia\\.org$/i.test(target.hostname) && target.pathname.startsWith('/wiki/')) {
              window.parent.postMessage({ type: 'WIKI_NAVIGATE', url: target.origin + target.pathname }, '*');
            }
          } catch {}
        });
      }

      window.addEventListener('message', (e) => {
        if (!e.data) return;
        if (e.data.type === 'SET_LEVEL') {
          applyLevel(e.data.level);
        } else if (e.data.type === 'BR_ROAR_START') {
          startRoarEffect();
        } else if (e.data.type === 'BR_ROAR_END') {
          stopRoarEffect();
        }
      });

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
      } else {
        init();
      }
    })();
  <\/script>
  `;
}

function parseWikipediaUrl(rawInput) {
  let trimmed = rawInput.trim();
  if (!trimmed) throw new Error('Enter a Wikipedia article URL.');

  if (/^[a-z-]+\.wikipedia\.org\//i.test(trimmed)) {
    trimmed = 'https://' + trimmed;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL. Only https://*.wikipedia.org/wiki/... links are allowed.');
  }

  const wikiMatch = parsed.hostname.match(/^([a-z-]+)\.wikipedia\.org$/i);
  if (!wikiMatch || !parsed.pathname.startsWith('/wiki/') || parsed.pathname === '/wiki/') {
    throw new Error('Access denied: Only Wikipedia article URLs (https://en.wikipedia.org/wiki/...) are accepted.');
  }

  const lang = wikiMatch[1].toLowerCase();
  const title = parsed.pathname.replace(/^\/wiki\//, '');
  return {
    lang,
    title,
    normalizedUrl: `https://${lang}.wikipedia.org/wiki/${title}`
  };
}

function getActiveLanguage() {
  const match = urlInput.value.trim().match(/^(?:https?:\/\/)?([a-z-]+)\.wikipedia\.org/i);
  return match ? match[1].toLowerCase() : 'en';
}

async function loadBackroomsWiki() {
  let wiki;
  try {
    wiki = parseWikipediaUrl(urlInput.value);
    urlInput.value = wiki.normalizedUrl;
  } catch (err) {
    setStatus(err.message, true);
    return;
  }

  setLoading(true);
  setStatus('No-clipping into Wikipedia...');

  try {
    const restUrl = `https://${wiki.lang}.wikipedia.org/api/rest_v1/page/html/${wiki.title}`;
    const res = await fetch(restUrl);
    if (!res.ok) {
      throw new Error(res.status === 404 ? 'Wikipedia article not found.' : `Wikipedia error (HTTP ${res.status}).`);
    }

    let html = await res.text();

    html = html
      .replace(/<meta[^>]+http-equiv=["']Content-Security-Policy["'][^>]*>/gi, '')
      .replace(/<base[^>]*>/gi, '');

    const baseTag = `<base href="https://${wiki.lang}.wikipedia.org/wiki/">`;
    if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head[^>]*>/i, match => `${match}\n${baseTag}`);
    } else {
      html = baseTag + html;
    }

    const payload = buildBackroomsPayload(levelSelect.value);
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${payload}\n</body>`);
    } else {
      html += payload;
    }

    viewer.srcdoc = html;
    setStatus(`Glitching: ${decodeURIComponent(wiki.title).replace(/_/g, ' ')}`);
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    setLoading(false);
  }
}

async function loadRandomWiki() {
  const lang = getActiveLanguage();
  setLoading(true);
  setStatus('Searching random corridor...');

  try {
    const randomEndpoint = `https://${lang}.wikipedia.org/api/rest_v1/page/random/summary`;
    const res = await fetch(randomEndpoint);
    if (!res.ok) {
      throw new Error(`Could not fetch random article (HTTP ${res.status}).`);
    }

    const data = await res.json();
    const randomUrl =
      data?.content_urls?.desktop?.page ||
      (data?.titles?.canonical ? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(data.titles.canonical)}` : null);

    if (!randomUrl) {
      throw new Error('Wikipedia returned an empty random result.');
    }

    urlInput.value = randomUrl;
    await loadBackroomsWiki();
  } catch (err) {
    setStatus(err.message, true);
    setLoading(false);
  }
}

BackroomsAudio.unlock();
['pointerdown', 'keydown'].forEach(evt => {
  window.addEventListener(evt, () => BackroomsAudio.unlock(), { passive: true });
});

viewer.addEventListener('load', () => {
  BackroomsAudio.syncActiveRoarToFrame();
});

levelSelect.addEventListener('change', () => {
  const selected = levelSelect.value;
  levelBadge.textContent = LEVEL_LABELS[selected] || 'Level 1';
  BackroomsAudio.setLevel(selected);
  if (viewer.contentWindow) {
    viewer.contentWindow.postMessage({ type: 'SET_LEVEL', level: selected }, '*');
  }
});

window.addEventListener('message', (e) => {
  if (!e.data) return;
  if (e.data.type === 'WIKI_NAVIGATE' && e.data.url) {
    urlInput.value = e.data.url;
    loadBackroomsWiki();
  } else if (e.data.type === 'BR_USER_GESTURE') {
    BackroomsAudio.unlock();
  }
});

goBtn.addEventListener('click', loadBackroomsWiki);
randomBtn.addEventListener('click', loadRandomWiki);
urlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadBackroomsWiki();
});

loadBackroomsWiki();