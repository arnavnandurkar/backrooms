const AMBIENT_TRACKS = [
  { src: 'hum.mp3', volume: 0.65, idleBoost: 0.25 },
  { src: 'handprint.weba', volume: 0.55, idleBoost: 0.10 }
];
const CREATURE_TRACK = 'roar.mp3';
const LEVEL_LABELS = {
  level1: 'Level 1',
  level2: 'Level 2',
  level3: 'Level 3'
};
const GLITCH_TITLES = [
  'No exit.',
  'Stay moving.',
  'Do not stop.',
  'Wrong floor.',
  'KEEP READING.',
];

const levelBadge = document.getElementById('levelBadge');
const levelSelect = document.getElementById('levelSelect');
const urlInput = document.getElementById('urlInput');
const goBtn = document.getElementById('goBtn');
const randomBtn = document.getElementById('randomBtn');
const status = document.getElementById('status');
const viewer = document.getElementById('viewer');
function safeDecodeTitle(raw) {
  try {
    return decodeURIComponent(raw).replace(/_/g, ' ');
  } catch {
    return raw.replace(/_/g, ' ');
  }
}
const TitleGlitch = (() => {
  let baseTitle = document.title;
  let flashTimer = null;
  let roarCycleTimer = null;
  let isRoaring = false;
  function randomGlitchTitle() {
    return GLITCH_TITLES[Math.floor(Math.random() * GLITCH_TITLES.length)];
  }

  function setBaseTitle(title) {
    baseTitle = title;
    if (!isRoaring && !flashTimer) {
      document.title = baseTitle;
    }
  }

  function flash(durationMs = 550) {
    if (isRoaring) return;
    if (flashTimer) clearTimeout(flashTimer);
    document.title = randomGlitchTitle();
    flashTimer = setTimeout(() => {
      flashTimer = null;
      if (!isRoaring) {
        document.title = baseTitle;
      }
    }, durationMs);
  }

  function setRoaring(active) {
    isRoaring = active;
    if (flashTimer) {
      clearTimeout(flashTimer);
      flashTimer = null;
    }
    if (roarCycleTimer) {
      clearInterval(roarCycleTimer);
      roarCycleTimer = null;
    }

    if (active) {
      document.title = randomGlitchTitle();
      roarCycleTimer = setInterval(() => {
        document.title = randomGlitchTitle();
      }, 360);
    } else {
      document.title = baseTitle;
    }
  }

  return { setBaseTitle, flash, setRoaring };
})();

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
    return {
      audio,
      baseVolume: track.volume,
      idleBoost: track.idleBoost || 0,
      hasFadedIn: false,
      fadeTimer: null
    };
  });

  const roarAudio = new Audio(CREATURE_TRACK);
  roarAudio.preload = 'auto';

  let activeLevel = 'level1';
  let idleLevel = 0;
  let isUnlocked = false;
  let roarTimer = null;

  function getTargetVolume(playerObj) {
    return Math.min(1, playerObj.baseVolume + playerObj.idleBoost * idleLevel);
  }

  function notifyViewerRoar(isStarting) {
    TitleGlitch.setRoaring(isStarting);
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
      const target = getTargetVolume(playerObj);
      const nextVol = Math.min(target, playerObj.audio.volume + 0.04);
      playerObj.audio.volume = nextVol;
      if (nextVol >= target) {
        playerObj.hasFadedIn = true;
        clearInterval(playerObj.fadeTimer);
      }
    }, 40);
  }

  function setIdleLevel(nextIdle) {
    idleLevel = Math.max(0, Math.min(1, nextIdle));
    if (!isUnlocked) return;
    ambientPlayers.forEach(playerObj => {
      if (playerObj.hasFadedIn && !playerObj.audio.paused) {
        const target = getTargetVolume(playerObj);
        playerObj.audio.volume += (target - playerObj.audio.volume) * 0.35;
      }
    });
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
      playerObj.hasFadedIn = false;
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

  return { unlock, setLevel, setIdleLevel, syncActiveRoarToFrame };
})();
const IdleTracker = (() => {
  const IDLE_START_MS = 12000;
  const IDLE_RAMP_MS = 20000;
  let lastActivityAt = Date.now();
  let currentIdle = 0;
  let lastSentIdle = -1;

  function sendToFrame(level) {
    if (!viewer.contentWindow) return;
    viewer.contentWindow.postMessage({ type: 'BR_IDLE_STATE', level }, '*');
  }

  function ping() {
    lastActivityAt = Date.now();
    if (currentIdle !== 0) {
      currentIdle = 0;
      lastSentIdle = 0;
      BackroomsAudio.setIdleLevel(0);
      sendToFrame(0);
    }
  }
  function syncToFrame() {
    sendToFrame(currentIdle);
  }

  setInterval(() => {
    const elapsed = Date.now() - lastActivityAt;
    const raw = elapsed <= IDLE_START_MS ? 0 : (elapsed - IDLE_START_MS) / IDLE_RAMP_MS;
    const nextIdle = Math.max(0, Math.min(1, raw));

    if (Math.abs(nextIdle - lastSentIdle) >= 0.02 || (nextIdle === 0 && lastSentIdle !== 0)) {
      currentIdle = nextIdle;
      lastSentIdle = nextIdle;
      BackroomsAudio.setIdleLevel(currentIdle);
      sendToFrame(currentIdle);
    }
  }, 500);

  return { ping, syncToFrame };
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
          shakeX: 7, shakeY: 6, shakeRot: 0.45,
          redactChance: 0.018, stutterChance: 0.008, phraseChance: 0.022,
          ghostChance: 0.45, ghostOffset: 10, maxGhosts: 1
        },
        level2: {
          spreadX: 78, spreadY: 64, rot: 16, skew: 13,
          clipChance: 0.34, fadeChance: 0, affectedRatio: 0.92,
          jitterCount: 14, intervalMs: 750, burstMult: 2.2,
          refreshMinMs: 3200, refreshMaxMs: 5400, refreshMult: 1.85,
          shakeX: 14, shakeY: 12, shakeRot: 0.9,
          redactChance: 0.042, stutterChance: 0.018, phraseChance: 0.048,
          ghostChance: 0.72, ghostOffset: 16, maxGhosts: 1
        },
        level3: {
          spreadX: 118, spreadY: 96, rot: 26, skew: 22,
          clipChance: 0.48, fadeChance: 0.34, affectedRatio: 0.97,
          jitterCount: 24, intervalMs: 420, burstMult: 2.5,
          refreshMinMs: 2200, refreshMaxMs: 3900, refreshMult: 2.1,
          shakeX: 22, shakeY: 18, shakeRot: 1.4,
          redactChance: 0.082, stutterChance: 0.036, phraseChance: 0.085,
          ghostChance: 0.92, ghostOffset: 24, maxGhosts: 2
        }
      };

      const STOP_WORDS = new Set([
        'that', 'this', 'with', 'from', 'have', 'were', 'been', 'they', 'their',
        'what', 'when', 'where', 'which', 'will', 'would', 'there', 'about',
        'after', 'before', 'into', 'also', 'more', 'most', 'some', 'than',
        'then', 'only', 'such', 'other', 'first', 'over', 'very', 'could', 'should'
      ]);

      const UNCANNY_PHRASES = [
        'you already read this.',
        'the carpet is damp.',
        'do not stop reading.',
        'this corridor repeats.',
        'nobody remembers who wrote this.',
        'the hum is louder here.',
        'it sounds closer.',
      ];

      let currentLevel = ${JSON.stringify(initialLevel)};
      let idleLevel = 0;
      let targets = [];
      let textEntries = [];
      let brokenImgEntries = [];
      let jitterTimer = null;
      let refreshTimer = null;
      let roarShakeRaf = null;
      let roarSafetyTimer = null;
      let vignetteEl = null;
      let flashEl = null;
      let roarEl = null;
      let suppressScrollActivityUntil = 0;
      let lastActivityPostAt = 0;

      function getIdleMult() {
        return 1 + idleLevel * 0.75;
      }
      function collectTextNodes() {
        const entries = [];
        const skipSelector = 'script, style, noscript, code, pre, textarea, input, option, select, sup, sub, math, annotation, a, .mw-ref, .reference, .mw-editsection';

        const walker = document.createTreeWalker(
          document.body,
          NodeFilter.SHOW_TEXT,
          {
            acceptNode(node) {
              const parent = node.parentElement;
              if (!parent) return NodeFilter.FILTER_REJECT;
              if (parent.closest(skipSelector)) return NodeFilter.FILTER_REJECT;
              if (!parent.closest('p, li, blockquote, dd, figcaption')) return NodeFilter.FILTER_REJECT;
              if (!node.nodeValue || node.nodeValue.trim().length < 24) return NodeFilter.FILTER_REJECT;
              return NodeFilter.FILTER_ACCEPT;
            }
          }
        );

        let current;
        while ((current = walker.nextNode())) {
          entries.push({ node: current, original: current.nodeValue });
        }
        return entries;
      }

      function corruptText(cfg) {
        textEntries.forEach(entry => {
          const tokens = entry.original.split(/(\\s+)/);
          let mutated = false;

          for (let i = 0; i < tokens.length; i++) {
            const tok = tokens[i];
            if (!tok || /^\\s+$/.test(tok)) continue;

            const match = tok.match(/^([A-Za-z]{4,})([.,;:!?'"()]*)$/);
            if (!match) continue;

            const word = match[1];
            const punct = match[2];
            if (STOP_WORDS.has(word.toLowerCase())) continue;

            const roll = Math.random();
            if (roll < cfg.redactChance) {
              tokens[i] = '[REDACTED]' + punct;
              mutated = true;
            } else if (roll < cfg.redactChance + cfg.stutterChance) {
              tokens[i] = word + ' ' + word.toLowerCase() + punct;
              mutated = true;
            }
          }

          let output = mutated ? tokens.join('') : entry.original;

          if (entry.original.trim().length > 55 && Math.random() < cfg.phraseChance) {
            const phrase = UNCANNY_PHRASES[Math.floor(Math.random() * UNCANNY_PHRASES.length)];
            const trailingSpace = output.match(/\\s*$/)?.[0] || '';
            const trimmed = output.slice(0, output.length - trailingSpace.length);
            if (/[.!?]$/.test(trimmed)) {
              output = trimmed + ' ' + phrase + trailingSpace;
            } else {
              output = trimmed + ' — ' + phrase + trailingSpace;
            }
          }

          if (entry.node.nodeValue !== output) {
            entry.node.nodeValue = output;
          }
        });
      }
      function initBrokenImages() {
        const imgs = Array.from(document.querySelectorAll('img'));
        imgs.forEach(img => {
          if (img.classList.contains('br-img-ghost')) return;
          if (img.classList.contains('mwe-math-fallback-image-inline')) return;
          if (img.parentElement && img.parentElement.classList.contains('br-img-wrap')) return;

          const w = img.offsetWidth || parseInt(img.getAttribute('width'), 10) || 0;
          const h = img.offsetHeight || parseInt(img.getAttribute('height'), 10) || 0;
          if (w < 60 || h < 45) return;

          const wrap = document.createElement('span');
          wrap.className = 'br-img-wrap';
          img.parentNode.insertBefore(wrap, img);
          wrap.appendChild(img);

          brokenImgEntries.push({ img, wrap, ghosts: [] });
        });
      }

      function applyBrokenImages(cfg) {
        brokenImgEntries.forEach(entry => {
          entry.ghosts.forEach(g => g.remove());
          entry.ghosts = [];

          if (Math.random() >= cfg.ghostChance) return;

          const count = cfg.maxGhosts === 2 ? (Math.random() < 0.55 ? 2 : 1) : 1;
          for (let i = 0; i < count; i++) {
            const ghost = entry.img.cloneNode(true);
            ghost.removeAttribute('id');
            ghost.classList.remove('br-noclip');
            ghost.classList.add('br-img-ghost');
            ghost.setAttribute('aria-hidden', 'true');
            ghost.alt = '';
            ghost.style.zIndex = String(-1 - i);
            entry.wrap.appendChild(ghost);
            entry.ghosts.push(ghost);
          }
        });

        shuffleGhostOffsets(cfg);
      }

      function shuffleGhostOffsets(cfg) {
        const mult = getIdleMult();
        brokenImgEntries.forEach(entry => {
          entry.ghosts.forEach(ghost => {
            const ox = ((Math.random() - 0.5) * cfg.ghostOffset * 2 * mult).toFixed(1);
            const oy = ((Math.random() - 0.5) * cfg.ghostOffset * 2 * mult).toFixed(1);
            const op = (0.28 + Math.random() * 0.24).toFixed(2);
            ghost.style.transform = \`translate3d(\${ox}px, \${oy}px, 0)\`;
            ghost.style.opacity = op;
          });
        });
      }
      function distort(el, cfg, mult = 1) {
        const totalMult = mult * getIdleMult();
        const x = (Math.random() - 0.5) * cfg.spreadX * totalMult;
        const y = (Math.random() - 0.5) * cfg.spreadY * totalMult;
        const rot = (Math.random() - 0.5) * cfg.rot * totalMult;
        const skew = (Math.random() - 0.5) * cfg.skew * totalMult;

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
        shuffleGhostOffsets(cfg);
      }

      function triggerScrollDrift() {
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (maxScroll < 80) return;

        const currentY = window.scrollY;
        const magnitude = 100 + Math.floor(Math.random() * 201); // 100–300px
        let direction = Math.random() < 0.5 ? -1 : 1;

        if (currentY < 60) direction = 1;
        else if (currentY > maxScroll - 60) direction = -1;

        const nextY = Math.max(0, Math.min(maxScroll, currentY + direction * magnitude));
        suppressScrollActivityUntil = Date.now() + 350;
        window.scrollTo({ top: nextY, behavior: 'auto' });
      }

      function startRoarEffect() {
        const cfg = LEVEL_CONFIGS[currentLevel] || LEVEL_CONFIGS.level1;
        document.documentElement.classList.add('br-roar-active');
        if (roarEl) roarEl.classList.add('br-roar-active');

        shuffleAllPositions(cfg, cfg.refreshMult * 1.15);

        if (roarShakeRaf) cancelAnimationFrame(roarShakeRaf);
        function shakeLoop() {
          const activeCfg = LEVEL_CONFIGS[currentLevel] || LEVEL_CONFIGS.level1;
          const sx = (Math.random() - 0.5) * 2 * activeCfg.shakeX;
          const sy = (Math.random() - 0.5) * 2 * activeCfg.shakeY;
          const sr = (Math.random() - 0.5) * 2 * activeCfg.shakeRot;
          document.body.style.transform = \`translate3d(\${sx.toFixed(1)}px, \${sy.toFixed(1)}px, 0) rotate(\${sr.toFixed(2)}deg)\`;
          roarShakeRaf = requestAnimationFrame(shakeLoop);
        }
        roarShakeRaf = requestAnimationFrame(shakeLoop);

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

          window.parent.postMessage({ type: 'BR_FLASH', level: currentLevel }, '*');

          setTimeout(() => {
            shuffleAllPositions(activeCfg, activeCfg.refreshMult);
            triggerScrollDrift();
          }, 75);

          scheduleNextRefresh();
        }, delay);
      }

      function applyLevel(levelKey) {
        currentLevel = LEVEL_CONFIGS[levelKey] ? levelKey : 'level1';
        const cfg = LEVEL_CONFIGS[currentLevel];
        document.documentElement.setAttribute('data-br-level', currentLevel);

        corruptText(cfg);
        applyBrokenImages(cfg);
        shuffleAllPositions(cfg, 1);

        if (jitterTimer) clearInterval(jitterTimer);
        jitterTimer = setInterval(() => {
          if (!targets.length) return;
          const activeCfg = LEVEL_CONFIGS[currentLevel];
          const extra = Math.floor(idleLevel * activeCfg.jitterCount * 0.8);
          for (let i = 0; i < activeCfg.jitterCount + extra; i++) {
            const el = targets[Math.floor(Math.random() * targets.length)];
            if (el) distort(el, activeCfg, activeCfg.burstMult);
          }
        }, cfg.intervalMs);

        scheduleNextRefresh();
      }

      function reportActivity(forceGesture = false) {
        const now = Date.now();
        if (forceGesture) {
          window.parent.postMessage({ type: 'BR_USER_GESTURE' }, '*');
        }
        if (now - lastActivityPostAt > 400 || forceGesture) {
          lastActivityPostAt = now;
          window.parent.postMessage({ type: 'BR_USER_ACTIVITY' }, '*');
        }
      }

      function init() {
        vignetteEl = document.getElementById('br-vignette-overlay');
        if (!vignetteEl) {
          vignetteEl = document.createElement('div');
          vignetteEl.id = 'br-vignette-overlay';
          document.documentElement.appendChild(vignetteEl);
        }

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

        initBrokenImages();
        textEntries = collectTextNodes();

        targets = Array.from(
          document.querySelectorAll('p, h1, h2, h3, img, a, button, li, blockquote, table, figure')
        ).filter(el => {
          if (el.classList.contains('br-img-ghost')) return false;
          return el.offsetWidth > 20 && el.offsetHeight > 10;
        });

        applyLevel(currentLevel);

        ['pointerdown', 'keydown'].forEach(evt => {
          document.addEventListener(evt, () => reportActivity(true), { passive: true });
        });

        ['pointermove', 'wheel', 'touchstart'].forEach(evt => {
          document.addEventListener(evt, () => reportActivity(false), { passive: true });
        });

        window.addEventListener('scroll', () => {
          if (Date.now() < suppressScrollActivityUntil) return;
          reportActivity(false);
        }, { passive: true });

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
        } else if (e.data.type === 'BR_IDLE_STATE') {
          idleLevel = Number(e.data.level) || 0;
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

    const readableTitle = safeDecodeTitle(wiki.title);
    viewer.srcdoc = html;
    TitleGlitch.setBaseTitle(`${readableTitle} // Backrooms Wikipedia`);
    setStatus(`Glitching: ${readableTitle}`);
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
  window.addEventListener(evt, () => {
    BackroomsAudio.unlock();
    IdleTracker.ping();
  }, { passive: true });
});

['pointermove', 'wheel', 'touchstart'].forEach(evt => {
  window.addEventListener(evt, () => IdleTracker.ping(), { passive: true });
});

viewer.addEventListener('load', () => {
  BackroomsAudio.syncActiveRoarToFrame();
  IdleTracker.syncToFrame();
});

levelSelect.addEventListener('change', () => {
  const selected = levelSelect.value;
  levelBadge.textContent = LEVEL_LABELS[selected] || 'Level 1';
  BackroomsAudio.setLevel(selected);
  IdleTracker.ping();
  if (viewer.contentWindow) {
    viewer.contentWindow.postMessage({ type: 'SET_LEVEL', level: selected }, '*');
  }
});

window.addEventListener('message', (e) => {
  if (!e.data) return;
  if (e.data.type === 'WIKI_NAVIGATE' && e.data.url) {
    IdleTracker.ping();
    urlInput.value = e.data.url;
    loadBackroomsWiki();
  } else if (e.data.type === 'BR_USER_GESTURE') {
    BackroomsAudio.unlock();
    IdleTracker.ping();
  } else if (e.data.type === 'BR_USER_ACTIVITY') {
    IdleTracker.ping();
  } else if (e.data.type === 'BR_FLASH') {
    TitleGlitch.flash();
  }
});

goBtn.addEventListener('click', loadBackroomsWiki);
randomBtn.addEventListener('click', loadRandomWiki);
urlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') loadBackroomsWiki();
});

loadBackroomsWiki();