/* 만물 example site — shared configuration store.
   /admin/ writes here (localStorage); every page reads it and falls back to DEFAULTS. */
(function () {
  var KEY = 'manmool.example.config.v1';
  var DEFAULTS = {
    ads: {
      words: true, map: true, food: true, dialect: true, calendar: true,
      morning: true, neighbors: true, stamp: true, naming: true, games: true
    },
    notice: {
      on: false,
      text: '12월 20일, 만물 겨울 화첩이 열립니다. 한옥 3D에 눈 내리는 마당을 더했어요.'
    },
    stats: { visitors: 1284, clicks: 96, since: '2026-11-01' },
    adClicks: {
      words: 0, map: 0, food: 0, dialect: 0, calendar: 0,
      morning: 0, neighbors: 0, stamp: 0, naming: 0, games: 0
    },
    updated: null
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function merge(base, saved) {
    var out = clone(base);
    if (!saved || typeof saved !== 'object') return out;
    Object.keys(saved).forEach(function (k) {
      var v = saved[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object') {
        out[k] = merge(out[k], v);
      } else if (v !== undefined) {
        out[k] = v;
      }
    });
    return out;
  }

  function read() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }
    return merge(DEFAULTS, saved);
  }

  function write(cfg) {
    cfg.updated = new Date().toISOString();
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* storage full or blocked */ }
    window.dispatchEvent(new CustomEvent('manmool:config', { detail: cfg }));
    return cfg;
  }

  function reset() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    var cfg = read();
    window.dispatchEvent(new CustomEvent('manmool:config', { detail: cfg }));
    return cfg;
  }

  window.MANMOOL = window.MANMOOL || {};
  window.MANMOOL.defaults = function () { return clone(DEFAULTS); };
  window.MANMOOL.config = read;
  window.MANMOOL.saveConfig = write;
  window.MANMOOL.resetConfig = reset;
  window.MANMOOL.storeKey = KEY;
})();
