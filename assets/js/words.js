/* 말·글 — searchable vocabulary plus idioms and proverbs */
(function () {
  var MM = window.MANMOOL;
  var listEl = document.getElementById('wordList');
  if (!listEl) return;
  var data = null;
  var state = { q: '', tag: 'all', level: 'all' };
  var elSearch = document.getElementById('wSearch');
  var elCount = document.getElementById('wCount');
  var elEmpty = document.getElementById('wEmpty');

  var TAG = {
    ko: { daily: '생활', food: '음식', nature: '자연', culture: '문화' },
    en: { daily: 'Daily', food: 'Food', nature: 'Nature', culture: 'Culture' }
  };
  var POS = {
    ko: { '명사': '명사', '동사': '동사', '형용사': '형용사', '부사': '부사', '감탄사': '감탄사' },
    en: { '명사': 'noun', '동사': 'verb', '형용사': 'adjective', '부사': 'adverb', '감탄사': 'interjection' }
  };

  function readUrl() {
    var p = new URLSearchParams(location.search);
    state.q = p.get('q') || '';
    state.tag = p.get('tag') || 'all';
    state.level = p.get('level') || 'all';
    if (elSearch) elSearch.value = state.q;
    document.querySelectorAll('[data-tag]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-tag') === state.tag ? 'true' : 'false');
    });
    document.querySelectorAll('[data-level]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-level') === state.level ? 'true' : 'false');
    });
  }

  function writeUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.tag !== 'all') p.set('tag', state.tag);
    if (state.level !== 'all') p.set('level', state.level);
    var qs = p.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
  }

  function render() {
    if (!data) return;
    var q = state.q.trim().toLowerCase();
    var list = data.words.filter(function (w) {
      if (state.tag !== 'all' && w.tag !== state.tag) return false;
      if (state.level !== 'all' && w.level !== state.level) return false;
      if (!q) return true;
      return (w.ko + ' ' + w.roman + ' ' + w.mean + ' ' + w.mean_en + ' ' + w.ex + ' ' + w.ex_en).toLowerCase().indexOf(q) >= 0;
    });
    if (elCount) elCount.textContent = MM.lang === 'en'
      ? list.length + ' words' + (q ? ' for “' + state.q + '”' : '') + (state.tag !== 'all' ? ' · ' + TAG.en[state.tag] : '')
      : list.length + '단어' + (q ? ' · “‘' + state.q + '” 검색' : '') + (state.tag !== 'all' ? ' · ' + TAG.ko[state.tag] : '');
    if (elEmpty) elEmpty.hidden = list.length > 0;
    listEl.innerHTML = list.map(function (w) {
      return '<div class="word-row">' +
        '<div class="w-word">' + w.ko + '<small>' + w.roman + ' · ' + (MM.lang === 'en' ? (POS.en[w.pos] || w.pos) : w.pos) + '</small></div>' +
        '<div class="w-mean">' + (MM.lang === 'en' ? w.mean_en : w.mean) +
        '<em>' + (MM.lang === 'en' ? w.ex_en : w.ex + ' <span style="opacity:.7">— ' + w.ex_en + '</span>') + '</em></div>' +
        '<span class="pill">' + TAG[MM.lang === 'en' ? 'en' : 'ko'][w.tag] + '</span>' +
        '</div>';
    }).join('');
    MM.words = { count: list.length, total: data.words.length };
  }

  function renderStatic() {
    var idioms = document.getElementById('idiomList');
    if (idioms) {
      idioms.innerHTML = data.idioms.map(function (it) {
        return '<div class="idiom-card">' +
          '<div class="i-hanja">' + it.hanja + '</div>' +
          '<div class="i-lit">' + it.read + ' · ' + it.lit + '</div>' +
          '<div class="i-mean">' + (MM.lang === 'en' ? it.mean_en : it.mean) + '</div>' +
          '<div class="i-en">' + (MM.lang === 'en' ? it.mean : it.mean_en) + '</div>' +
          '</div>';
      }).join('');
    }
    var proverbs = document.getElementById('proverbList');
    if (proverbs) {
      proverbs.innerHTML = data.proverbs.map(function (p) {
        return '<div class="idiom-card">' +
          '<div class="i-hanja" style="font-size:16px;letter-spacing:0">' + p.ko + '</div>' +
          '<div class="i-lit">' + p.lit + '</div>' +
          '<div class="i-mean">' + p.mean + '</div>' +
          '<div class="i-en">' + p.en + '</div>' +
          '</div>';
      }).join('');
    }
  }

  if (elSearch) {
    elSearch.addEventListener('input', function () {
      state.q = elSearch.value;
      writeUrl();
      render();
    });
  }
  document.querySelectorAll('[data-tag]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.tag = b.getAttribute('data-tag');
      document.querySelectorAll('[data-tag]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      writeUrl(); render();
    });
  });
  document.querySelectorAll('[data-level]').forEach(function (b) {
    b.addEventListener('click', function () {
      state.level = b.getAttribute('data-level');
      document.querySelectorAll('[data-level]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      writeUrl(); render();
    });
  });

  readUrl();
  MM.loadJSON('words.json').then(function (d) {
    data = d;
    render();
    renderStatic();
  }).catch(function () {
    listEl.innerHTML = '<p class="note">' + MM.t('자료를 불러오지 못했습니다.', 'Could not load the data.') + '</p>';
  });
})();
