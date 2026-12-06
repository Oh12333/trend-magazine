/* ==========================================================================
   빛나는 이웃 — app.js
   데이터(data/*.json)를 읽어 화면을 그리고, 브라우저 저장소에 스탬프·관심 이웃·
   응원·제보를 남깁니다. 빌드 도구 없이 동작하는 바닐라 JS 한 파일입니다.
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'shining_neighbor_state_v2';

  var DATA = {
    site: null,
    neighbors: [],
    criteria: []
  };

  var state = {
    activeCategory: 'all',
    searchQuery: '',
    criteriaFilter: 'all',
    simCategory: '기업',
    simChecked: [false, false, false, false, false],
    simDisqualified: false,
    bookmarks: [],
    cheers: {},
    stamps: {},
    userNominations: [],
    tipIndex: 0
  };

  var CAT_CLASS = {
    '기업': 'cat--enterprise',
    '단체': 'cat--group',
    '사이트·앱': 'cat--site',
    '개인 방송인': 'cat--broadcaster'
  };

  var $ = function (sel, root) {
    return (root || document).querySelector(sel);
  };

  var esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  };

  var icon = function (name, cls) {
    return '<svg class="icon' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  };

  /* ---------------------------------------------------------------- 데이터 */

  function fetchJSON(path) {
    return fetch(path, { cache: 'no-cache', credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) {
        throw new Error(path + ' → HTTP ' + res.status);
      }
      return res.json();
    });
  }

  function asItems(payload) {
    if (Array.isArray(payload)) return payload;
    if (payload && Array.isArray(payload.items)) return payload.items;
    return [];
  }

  function categories() {
    if (DATA.site && Array.isArray(DATA.site.categories) && DATA.site.categories.length) {
      return DATA.site.categories;
    }
    var seen = [];
    DATA.neighbors.forEach(function (n) {
      if (seen.indexOf(n.category) === -1) seen.push(n.category);
    });
    return seen.map(function (key) {
      return { key: key, mark: '', icon: 'globe', desc: '' };
    });
  }

  function categoryMeta(key) {
    var list = categories();
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === key) return list[i];
    }
    return { key: key, mark: '', icon: 'globe', desc: '' };
  }

  function tips() {
    return (DATA.site && Array.isArray(DATA.site.tips) && DATA.site.tips.length)
      ? DATA.site.tips
      : ['공식 인증 명단과 공시 자료처럼 온라인에서 다시 확인할 수 있는 근거부터 살펴보세요.'];
  }

  function simChecklists() {
    return (DATA.site && DATA.site.simChecklists) ? DATA.site.simChecklists : {};
  }

  function loadAll() {
    return Promise.all([
      fetchJSON('data/site.json'),
      fetchJSON('data/neighbors.json'),
      fetchJSON('data/criteria.json')
    ]).then(function (res) {
      DATA.site = res[0];
      DATA.neighbors = asItems(res[1]);
      DATA.criteria = asItems(res[2]);
      if (!DATA.neighbors.length) throw new Error('neighbors.json 에 소개할 이웃이 없습니다.');
      if (!DATA.criteria.length) throw new Error('criteria.json 에 선정 기준이 없습니다.');
      state.simCategory = categories()[0].key;
    });
  }

  /* ------------------------------------------------------------ 저장소 */

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      state.bookmarks = Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [];
      state.cheers = (parsed.cheers && typeof parsed.cheers === 'object') ? parsed.cheers : {};
      state.stamps = (parsed.stamps && typeof parsed.stamps === 'object') ? parsed.stamps : {};
      state.userNominations = Array.isArray(parsed.userNominations) ? parsed.userNominations : [];
    } catch (e) {
      /* 시크릿 모드 등 저장소를 쓸 수 없으면 메모리 상태로만 동작합니다. */
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        bookmarks: state.bookmarks,
        cheers: state.cheers,
        stamps: state.stamps,
        userNominations: state.userNominations
      }));
    } catch (e) {
      /* 저장 실패는 조용히 무시합니다. */
    }
  }

  /* ------------------------------------------------------------ 토스트 */

  var toastTimer = null;

  function toast(message) {
    var box = $('#toastBox');
    var text = $('#toastMsg');
    if (!box || !text) return;
    text.textContent = message;
    box.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.hidden = true; }, 2800);
  }

  /* -------------------------------------------------------------- 스탬프 */

  function updateHeaderCounts() {
    var done = Object.keys(state.stamps).filter(function (k) { return state.stamps[k]; }).length;
    var total = categories().length || 4;
    var stampEl = $('#headerStampCount');
    var savedEl = $('#headerSavedCount');
    if (stampEl) stampEl.textContent = done + '/' + total;
    if (savedEl) savedEl.textContent = String(state.bookmarks.length);
  }

  function earnStamp(category) {
    if (!category) return;
    if (state.stamps[category]) return;
    state.stamps[category] = true;
    saveState();
    updateHeaderCounts();
    toast("'" + category + "' 이웃 스탬프를 획득했어요!");
  }

  /* -------------------------------------------------------------- 순환 */

  var WEEK_MS = 7 * 24 * 60 * 60 * 1000;

  function rotationInfo() {
    var rotation = (DATA.site && DATA.site.rotation) || {};
    var order = (Array.isArray(rotation.order) && rotation.order.length) ? rotation.order : ['기업', '단체', '사이트·앱', '개인 방송인'];
    var anchor = Date.parse(rotation.anchorISO || '');
    if (isNaN(anchor)) anchor = Date.parse('2026-11-30T09:00:00+09:00');
    var now = Date.now();
    var k = Math.floor((now - anchor) / WEEK_MS);
    if (k < 0) k = 0;
    var idx = k % order.length;
    var nextStart = anchor + (k + 1) * WEEK_MS;
    return {
      order: order,
      index: idx,
      current: order[idx],
      next: order[(idx + 1) % order.length],
      leftMs: Math.max(0, nextStart - now)
    };
  }

  function formatLeft(ms) {
    var totalMin = Math.floor(ms / 60000);
    var d = Math.floor(totalMin / 1440);
    var h = Math.floor((totalMin % 1440) / 60);
    var m = totalMin % 60;
    if (d > 0) return d + '일 ' + h + '시간 ' + m + '분';
    return h + '시간 ' + m + '분';
  }

  function renderRotation() {
    var info = rotationInfo();
    var grid = $('#rotationSteps');
    if (grid) {
      grid.innerHTML = info.order.map(function (key, i) {
        var offset = (i - info.index + info.order.length) % info.order.length;
        var weekLabel = (offset + 1) + '주차';
        if (offset === 0) weekLabel += ' · 이번 차례';
        else if (offset === 1) weekLabel += ' · 다음 차례';
        var meta = categoryMeta(key);
        return '<button type="button" class="rot-btn' + (offset === 0 ? ' is-active' : '') + '" data-rot="' + esc(key) + '">' +
          '<span class="rot-btn__week">' + esc(weekLabel) + '</span>' +
          '<span class="rot-btn__name">' + esc((meta.mark ? meta.mark + ' ' : '') + key) + '</span>' +
          '</button>';
      }).join('');
    }
    var countdown = $('#nextRotationCountdown');
    if (countdown) {
      countdown.innerHTML = icon('calendar') + '<span>다음 순환(' + esc(info.next) + ')까지 ' + formatLeft(info.leftMs) + '</span>';
    }
  }

  /* ---------------------------------------------------------- 이웃 카드 */

  function neighborMatches(item) {
    var q = state.searchQuery.trim().toLowerCase();
    var byCat = state.activeCategory === 'all' || item.category === state.activeCategory;
    if (!byCat) return false;
    if (!q) return true;
    var haystack = [item.name, item.tagline, item.badge, item.category, item.ageNote, item.sourceName]
      .concat(item.checklist || [])
      .join(' ')
      .toLowerCase();
    return haystack.indexOf(q) !== -1;
  }

  function renderCategoryTabs() {
    var bar = $('#categoryTabs');
    if (!bar) return;
    var total = DATA.neighbors.length;
    var html = '<button type="button" class="tab' + (state.activeCategory === 'all' ? ' is-active' : '') + '" data-cat="all" aria-pressed="' + (state.activeCategory === 'all') + '">전체 <span class="tab__n">(' + total + ')</span></button>';
    categories().forEach(function (meta) {
      var count = DATA.neighbors.filter(function (n) { return n.category === meta.key; }).length;
      html += '<button type="button" class="tab' + (state.activeCategory === meta.key ? ' is-active' : '') + '" data-cat="' + esc(meta.key) + '" aria-pressed="' + (state.activeCategory === meta.key) + '">' +
        esc((meta.mark ? meta.mark + ' ' : '') + meta.key) + ' <span class="tab__n">(' + count + ')</span></button>';
    });
    bar.innerHTML = html;
  }

  function neighborCard(item) {
    var isSaved = state.bookmarks.indexOf(item.id) !== -1;
    var cheers = Number(state.cheers[item.id] || 0);
    var cls = CAT_CLASS[item.category] || '';
    return '<article class="neighbor-card">' +
      '<div>' +
        '<div class="card-top">' +
          '<span class="cat-badge ' + cls + '">' + icon(categoryMeta(item.category).icon) + esc(item.category) + '</span>' +
          '<button type="button" class="icon-btn' + (isSaved ? ' is-saved' : '') + '" data-save-id="' + esc(item.id) + '" ' +
            'aria-pressed="' + (isSaved ? 'true' : 'false') + '" aria-label="' + esc(item.name) + ' 관심 이웃 ' + (isSaved ? '빼기' : '담기') + '">' +
            icon('bookmark') + '</button>' +
        '</div>' +
        '<h3 class="neighbor-name">' + esc(item.name) + '</h3>' +
        '<p class="neighbor-badge">' + icon('badge-check') + '<span>' + esc(item.badge) + '</span></p>' +
        '<p class="neighbor-tagline">' + esc(item.tagline) + '</p>' +
      '</div>' +
      '<div>' +
        '<div class="card-meta">' +
          '<span>' + esc(item.ageNote) + '</span>' +
          '<span>확인: ' + esc(item.verifiedDate) + '</span>' +
        '</div>' +
        '<div class="card-actions">' +
          '<button type="button" class="btn btn--dark btn--sm" data-detail-id="' + esc(item.id) + '">' +
            icon('list-checks') + ' 왜 골랐나요?</button>' +
          '<button type="button" class="btn btn--amber btn--sm cheer-btn" data-cheer-id="' + esc(item.id) + '" ' +
            'aria-label="' + esc(item.name) + ' 응원하기">' +
            icon('heart', cheers > 0 ? 'is-on' : '') + '<span>' + cheers + '</span></button>' +
        '</div>' +
      '</div>' +
      '</article>';
  }

  function renderNeighbors() {
    var grid = $('#neighborsGrid');
    var empty = $('#neighborsEmpty');
    if (!grid) return;
    var list = DATA.neighbors.filter(neighborMatches);
    renderCategoryTabs();
    if (!list.length) {
      grid.innerHTML = '';
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    grid.innerHTML = list.map(neighborCard).join('');
  }

  /* ---------------------------------------------------------- 선정 기준 */

  function criteriaCategories() {
    var seen = [];
    DATA.criteria.forEach(function (c) {
      if (seen.indexOf(c.category) === -1) seen.push(c.category);
    });
    return seen;
  }

  function renderCriteriaFilters() {
    var bar = $('#criteriaFilterBar');
    if (!bar) return;
    var html = '<button type="button" class="chip' + (state.criteriaFilter === 'all' ? ' is-active' : '') + '" data-crit="all" aria-pressed="' + (state.criteriaFilter === 'all') + '">전체 (' + DATA.criteria.length + ')</button>';
    criteriaCategories().forEach(function (cat) {
      var count = DATA.criteria.filter(function (c) { return c.category === cat; }).length;
      html += '<button type="button" class="chip' + (state.criteriaFilter === cat ? ' is-active' : '') + '" data-crit="' + esc(cat) + '" aria-pressed="' + (state.criteriaFilter === cat) + '">' +
        esc(cat) + ' (' + count + ')</button>';
    });
    bar.innerHTML = html;
  }

  function renderCriteria() {
    var box = $('#criteriaList');
    if (!box) return;
    renderCriteriaFilters();
    var list = DATA.criteria.filter(function (c) {
      return state.criteriaFilter === 'all' || c.category === state.criteriaFilter;
    });
    box.innerHTML = list.map(function (c) {
      var link = c.url
        ? '<a class="crit-link" href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">공식 기준 확인하기 ' + icon('external-link') + '</a>'
        : '<span class="crit-note">지자체별 공고문(경기콘텐츠진흥원 등) 참고</span>';
      return '<div class="crit-card">' +
        '<div>' +
          '<div class="crit-top">' +
            '<span class="crit-cat">' + esc(c.category) + '</span>' +
            '<span class="crit-cycle">' + esc(c.cycle) + '</span>' +
          '</div>' +
          '<h3 class="crit-org">' + esc(c.org) + '</h3>' +
          '<p class="crit-target">대상: ' + esc(c.target) + '</p>' +
          '<div class="crit-rows">' +
            '<div class="is-good"><b>선정 기준:</b> ' + esc(c.criteria) + '</div>' +
            '<div class="is-warn"><b>결격·보류:</b> ' + esc(c.disqualify) + '</div>' +
          '</div>' +
        '</div>' +
        link +
        '</div>';
    }).join('');
  }

  /* -------------------------------------------------------- 시뮬레이터 */

  function renderSimTabs() {
    var bar = $('#simCategoryTabs');
    if (!bar) return;
    bar.innerHTML = categories().map(function (meta) {
      var active = meta.key === state.simCategory;
      return '<button type="button" class="sim-tab' + (active ? ' is-active' : '') + '" data-simcat="' + esc(meta.key) + '" ' +
        'role="tab" aria-selected="' + (active ? 'true' : 'false') + '">' + esc(meta.key) + ' 기준</button>';
    }).join('');
  }

  function renderSimulator() {
    var box = $('#simChecklistItems');
    if (!box) return;
    renderSimTabs();

    var map = simChecklists();
    var items = map[state.simCategory] || [];
    box.innerHTML = items.map(function (label, idx) {
      return '<label class="sim-item">' +
        '<input type="checkbox" data-sim-idx="' + idx + '"' + (state.simChecked[idx] ? ' checked' : '') + ' />' +
        '<span>' + esc(label) + '</span>' +
        '</label>';
    }).join('');

    var passed = state.simChecked.filter(Boolean).length;
    var total = items.length || 1;
    var pct = Math.round((passed / total) * 100);

    var score = $('#simScoreText');
    if (score) score.textContent = passed + ' / ' + items.length + ' 통과';

    var fill = $('#simProgressBar');
    if (fill) {
      fill.style.width = (state.simDisqualified ? 100 : pct) + '%';
      fill.classList.toggle('is-danger', !!state.simDisqualified);
    }
    var bar = $('#simBar');
    if (bar) bar.setAttribute('aria-valuenow', String(state.simDisqualified ? 100 : pct));

    var verdict = $('#simVerdictText');
    if (!verdict) return;
    verdict.className = 'sim-verdict';
    if (state.simDisqualified) {
      verdict.textContent = '결격 사유가 확인되어 빛나는 이웃 소개 기준에 맞지 않습니다. (투명성 원칙에 따라 제외)';
      verdict.classList.add('is-danger');
    } else if (items.length && passed === items.length) {
      verdict.textContent = '모든 온라인 확인 항목을 통과했습니다! 아래 제보 폼에 근거 URL과 함께 추천해 주세요.';
      verdict.classList.add('is-good');
    } else if (passed >= 3) {
      verdict.textContent = '유망한 후보입니다. 나머지 온라인 공개 자료도 확인되면 소개할 수 있습니다.';
      verdict.classList.add('is-warn');
    } else {
      verdict.textContent = '항목을 체크하면 온라인 검증 통과 여부를 바로 판정해 드립니다.';
    }
  }

  /* ------------------------------------------------------------- 모달 */

  var lastFocused = null;

  function openModal(el) {
    if (!el) return;
    lastFocused = document.activeElement;
    el.hidden = false;
    document.body.style.overflow = 'hidden';
    var dialog = el.querySelector('.modal__dialog');
    if (dialog) {
      window.setTimeout(function () { dialog.focus(); }, 10);
    }
  }

  function closeModal(el) {
    if (!el) return;
    el.hidden = true;
    document.body.style.overflow = '';
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
    lastFocused = null;
  }

  function closeAllModals() {
    ['#detailModal', '#stampModal', '#savedModal'].forEach(function (sel) {
      var el = $(sel);
      if (el && !el.hidden) closeModal(el);
    });
  }

  function trapFocus(event) {
    if (event.key !== 'Tab') return;
    var open = document.querySelector('.modal:not([hidden]) .modal__dialog');
    if (!open) return;
    var nodes = open.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])');
    if (!nodes.length) return;
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------- 상세 모달 */

  function openDetailModal(id) {
    var item = null;
    for (var i = 0; i < DATA.neighbors.length; i++) {
      if (DATA.neighbors[i].id === id) { item = DATA.neighbors[i]; break; }
    }
    if (!item) return;

    earnStamp(item.category);

    var body = $('#detailModalBody');
    body.innerHTML =
      '<span class="detail-pill">' + icon('badge-check') + esc(item.category) + ' · ' + esc(item.badge) + '</span>' +
      '<h3 class="detail-name">' + esc(item.name) + '</h3>' +
      '<p class="detail-tagline">' + esc(item.tagline) + '</p>' +
      '<div class="detail-box">' +
        '<div class="detail-box__title">' + icon('square-check') + '온라인 공개 검증 체크리스트</div>' +
        '<ul class="detail-checks">' +
          (item.checklist || []).map(function (c) {
            return '<li>' + icon('check') + '<span>' + esc(c) + '</span></li>';
          }).join('') +
        '</ul>' +
        '<div class="detail-disq"><strong>결격 사유 점검:</strong> ' + esc(item.disqualifyNote) + '</div>' +
      '</div>' +
      '<div class="detail-foot">' +
        '<span>최종 온라인 확인일: <strong>' + esc(item.verifiedDate) + '</strong></span>' +
        '<div class="detail-foot__actions">' +
          '<button type="button" class="btn btn--ghost btn--sm" data-copy-source="' + esc(item.id) + '">' + icon('link') + '근거 링크 복사</button>' +
          '<a class="btn btn--sage btn--sm" href="' + esc(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
            esc(item.sourceName) + ' ' + icon('external-link') + '</a>' +
        '</div>' +
      '</div>';

    openModal($('#detailModal'));
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  /* ----------------------------------------------------- 스탬프 모달 */

  function openStampModal() {
    var grid = $('#stampGrid');
    grid.innerHTML = categories().map(function (meta) {
      var done = !!state.stamps[meta.key];
      return '<div class="stamp' + (done ? ' is-done' : '') + '">' +
        '<div class="stamp__icon">' + icon(done ? 'check' : meta.icon) + '</div>' +
        '<div class="stamp__name">' + esc(meta.key) + '</div>' +
        '<div class="stamp__desc">' + esc(meta.desc) + '</div>' +
        '<div class="stamp__state">' + (done ? '스탬프 완료!' : '검증 내역 열람 필요') + '</div>' +
        '</div>';
    }).join('');
    openModal($('#stampModal'));
  }

  /* --------------------------------------------------- 관심 이웃 모달 */

  function openSavedModal() {
    var list = $('#savedList');
    var saved = DATA.neighbors.filter(function (n) { return state.bookmarks.indexOf(n.id) !== -1; });
    if (!saved.length) {
      list.innerHTML = '<p class="nom-empty">아직 담은 관심 이웃이 없습니다. 카드의 북마크 아이콘을 눌러 저장해 보세요.</p>';
    } else {
      list.innerHTML = saved.map(function (item) {
        return '<div class="saved-item">' +
          '<div>' +
            '<div class="saved-item__cat">' + esc(item.category) + '</div>' +
            '<div class="saved-item__name">' + esc(item.name) + '</div>' +
            '<div class="saved-item__badge">' + esc(item.badge) + '</div>' +
          '</div>' +
          '<div class="saved-item__actions">' +
            '<button type="button" class="btn btn--dark btn--sm" data-open-from-saved="' + esc(item.id) + '">보기</button>' +
            '<button type="button" class="icon-btn" data-remove-saved="' + esc(item.id) + '" aria-label="' + esc(item.name) + ' 빼기">' + icon('trash') + '</button>' +
          '</div>' +
          '</div>';
      }).join('');
    }
    openModal($('#savedModal'));
  }

  /* ------------------------------------------------------------ 제보 */

  function nominationPayload() {
    return {
      site: '빛나는 이웃',
      exportedAt: new Date().toISOString(),
      count: state.userNominations.length,
      nominations: state.userNominations
    };
  }

  function issueUrl() {
    var conf = (DATA.site && DATA.site.nomination) || {};
    var repo = conf.issueRepo || 'Oh12333/trend-magazine';
    var title = '[제보] 빛나는 이웃 후보 ' + state.userNominations.length + '건';
    var body = '아래는 빛나는 이웃 사이트의 제보 폼에서 내보낸 내용입니다.\n\n```json\n' +
      JSON.stringify(nominationPayload(), null, 2) + '\n```\n';
    var url = 'https://github.com/' + repo + '/issues/new?title=' + encodeURIComponent(title) +
      '&body=' + encodeURIComponent(body);
    if (conf.issueLabels) url += '&labels=' + encodeURIComponent(conf.issueLabels);
    return url;
  }

  function renderNominations() {
    var box = $('#userNominationsBox');
    var list = $('#userNominationsList');
    var countEl = $('#nomCount');
    var issueLink = $('#issueNominationsLink');
    if (!box || !list) return;

    var has = state.userNominations.length > 0;
    box.hidden = !has;
    if (countEl) countEl.textContent = String(state.userNominations.length);
    if (issueLink) {
      issueLink.href = has ? issueUrl() : '#';
      issueLink.setAttribute('aria-disabled', has ? 'false' : 'true');
    }
    if (!has) return;

    list.innerHTML = state.userNominations.map(function (n) {
      return '<div class="nom-item">' +
        '<span><span class="nom-item__cat">[' + esc(n.category) + ']</span> <strong>' + esc(n.name) + '</strong> — ' + esc(n.reason) + '</span>' +
        '<a class="nom-item__url" href="' + esc(n.url) + '" target="_blank" rel="noopener noreferrer">근거 링크 ↗</a>' +
        '</div>';
    }).join('');
  }

  /* --------------------------------------------------- 이벤트 바인딩 */

  function bindEvents() {
    /* 순환 버튼 · 분야 탭 */
    var steps = $('#rotationSteps');
    if (steps) {
      steps.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-rot]');
        if (!btn) return;
        state.activeCategory = btn.dataset.rot;
        renderNeighbors();
        var target = $('#neighbors');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    var tabs = $('#categoryTabs');
    if (tabs) {
      tabs.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-cat]');
        if (!btn) return;
        state.activeCategory = btn.dataset.cat;
        renderNeighbors();
      });
    }

    var search = $('#neighborSearchInput');
    if (search) {
      search.addEventListener('input', function (e) {
        state.searchQuery = e.target.value || '';
        renderNeighbors();
      });
    }

    /* 카드 이벤트 위임 */
    var grid = $('#neighborsGrid');
    if (grid) {
      grid.addEventListener('click', function (e) {
        var detailBtn = e.target.closest('[data-detail-id]');
        if (detailBtn) {
          openDetailModal(detailBtn.dataset.detailId);
          return;
        }
        var cheerBtn = e.target.closest('[data-cheer-id]');
        if (cheerBtn) {
          var cheerId = cheerBtn.dataset.cheerId;
          state.cheers[cheerId] = Number(state.cheers[cheerId] || 0) + 1;
          saveState();
          var item = DATA.neighbors.filter(function (n) { return n.id === cheerId; })[0];
          if (item) earnStamp(item.category);
          renderNeighbors();
          return;
        }
        var saveBtn = e.target.closest('[data-save-id]');
        if (saveBtn) {
          var saveId = saveBtn.dataset.saveId;
          var idx = state.bookmarks.indexOf(saveId);
          if (idx >= 0) {
            state.bookmarks.splice(idx, 1);
            toast('관심 이웃에서 제외했습니다.');
          } else {
            state.bookmarks.push(saveId);
            var saved = DATA.neighbors.filter(function (n) { return n.id === saveId; })[0];
            if (saved) earnStamp(saved.category);
            toast('관심 이웃에 담았습니다.');
          }
          saveState();
          updateHeaderCounts();
          renderNeighbors();
        }
      });
    }

    /* 기준 필터 */
    var critBar = $('#criteriaFilterBar');
    if (critBar) {
      critBar.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-crit]');
        if (!btn) return;
        state.criteriaFilter = btn.dataset.crit;
        renderCriteria();
      });
    }

    /* 시뮬레이터 */
    var simTabs = $('#simCategoryTabs');
    if (simTabs) {
      simTabs.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-simcat]');
        if (!btn) return;
        state.simCategory = btn.dataset.simcat;
        state.simChecked = [false, false, false, false, false];
        state.simDisqualified = false;
        var disq = $('#simDisqualifyCheck');
        if (disq) disq.checked = false;
        renderSimulator();
      });
    }

    var simItems = $('#simChecklistItems');
    if (simItems) {
      simItems.addEventListener('change', function (e) {
        if (!e.target.matches('[data-sim-idx]')) return;
        state.simChecked[Number(e.target.dataset.simIdx)] = e.target.checked;
        renderSimulator();
      });
    }

    var disqCheck = $('#simDisqualifyCheck');
    if (disqCheck) {
      disqCheck.addEventListener('change', function (e) {
        state.simDisqualified = e.target.checked;
        renderSimulator();
      });
    }

    var resetBtn = $('#simResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state.simChecked = [false, false, false, false, false];
        state.simDisqualified = false;
        if (disqCheck) disqCheck.checked = false;
        renderSimulator();
      });
    }

    /* 제보 폼 */
    var form = $('#nominationForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!form.checkValidity()) {
          form.reportValidity();
          return;
        }
        var conf = (DATA.site && DATA.site.nomination) || {};
        var payload = {
          id: 'nom_' + Date.now().toString(36),
          category: $('#nomCategory').value,
          name: $('#nomName').value.trim(),
          url: $('#nomUrl').value.trim(),
          reason: $('#nomReason').value.trim(),
          submittedAt: new Date().toISOString()
        };
        state.userNominations.unshift(payload);
        if (state.userNominations.length > (conf.maxLocal || 50)) {
          state.userNominations = state.userNominations.slice(0, conf.maxLocal || 50);
        }
        saveState();
        renderNominations();
        form.reset();
        toast('온라인 근거와 함께 후보 제보가 등록되었습니다!');
      });
    }

    var copyBtn = $('#copyNominationsBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        copyText(JSON.stringify(nominationPayload(), null, 2)).then(function (ok) {
          toast(ok === false ? '복사에 실패했습니다. 내려받기를 이용해 주세요.' : '제보 JSON을 클립보드에 복사했습니다.');
        });
      });
    }

    var downloadBtn = $('#downloadNominationsBtn');
    if (downloadBtn) {
      downloadBtn.addEventListener('click', function () {
        var blob = new Blob([JSON.stringify(nominationPayload(), null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        var stamp = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = 'shining-neighbor-nominations-' + stamp + '.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        toast('제보 JSON 파일을 내려받았습니다.');
      });
    }

    /* 모달 열기/닫기 */
    var openStamp = $('#openStampModalBtn');
    if (openStamp) openStamp.addEventListener('click', openStampModal);
    var openSaved = $('#openSavedModalBtn');
    if (openSaved) openSaved.addEventListener('click', openSavedModal);

    var closers = [
      ['#closeDetailModalBtn', '#detailModal'],
      ['#closeStampModalBtn', '#stampModal'],
      ['#closeSavedModalBtn', '#savedModal']
    ];
    closers.forEach(function (pair) {
      var btn = $(pair[0]);
      if (btn) btn.addEventListener('click', function () { closeModal($(pair[1])); });
    });

    ['#detailModal', '#stampModal', '#savedModal'].forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      el.addEventListener('click', function (e) {
        if (e.target === el) closeModal(el);
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeAllModals();
      trapFocus(e);
    });

    /* 상세 모달 내부 액션 */
    var detailBody = $('#detailModalBody');
    if (detailBody) {
      detailBody.addEventListener('click', function (e) {
        var copyBtn = e.target.closest('[data-copy-source]');
        if (!copyBtn) return;
        var item = DATA.neighbors.filter(function (n) { return n.id === copyBtn.dataset.copySource; })[0];
        if (!item) return;
        copyText(item.sourceName + ' — ' + item.sourceUrl).then(function () {
          toast('근거 링크를 복사했습니다.');
        });
      });
    }

    /* 관심 이웃 모달 내부 액션 */
    var savedList = $('#savedList');
    if (savedList) {
      savedList.addEventListener('click', function (e) {
        var openBtn = e.target.closest('[data-open-from-saved]');
        if (openBtn) {
          closeModal($('#savedModal'));
          openDetailModal(openBtn.dataset.openFromSaved);
          return;
        }
        var removeBtn = e.target.closest('[data-remove-saved]');
        if (removeBtn) {
          var id = removeBtn.dataset.removeSaved;
          state.bookmarks = state.bookmarks.filter(function (b) { return b !== id; });
          saveState();
          updateHeaderCounts();
          renderNeighbors();
          openSavedModal();
        }
      });
    }

    /* 팁 */
    var nextTip = $('#nextTipBtn');
    if (nextTip) {
      nextTip.addEventListener('click', function () {
        var list = tips();
        state.tipIndex = (state.tipIndex + 1) % list.length;
        var el = $('#dailyTipText');
        if (el) el.textContent = list[state.tipIndex];
      });
    }

    /* 순환 카운트다운 갱신 */
    setInterval(renderRotation, 30000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) renderRotation();
    });
  }

  /* ------------------------------------------------------------ 오류 UI */

  function renderDataError(error) {
    var grid = $('#neighborsGrid');
    var crit = $('#criteriaList');
    var isFile = location.protocol === 'file:';
    var hint = isFile
      ? 'index.html을 파일로 직접 열면 데이터를 읽을 수 없습니다. 같은 폴더에서 <code>python3 -m http.server 8000</code>을 실행한 뒤 <code>http://localhost:8000</code>으로 열어 주세요.'
      : '잠시 후 다시 시도해 주세요. 계속되면 <code>data/*.json</code> 파일의 형식(쉼표·따옴표)을 확인해 주세요.';
    var box = '<div class="state-box state-box--error">' +
      '<strong>데이터를 불러오지 못했습니다.</strong><br />' + hint +
      '<br /><button type="button" class="btn btn--white btn--sm" id="retryLoadBtn">' + icon('rotate') + ' 다시 시도</button>' +
      '</div>';
    if (grid) grid.innerHTML = box;
    if (crit) crit.innerHTML = '';
    var empty = $('#neighborsEmpty');
    if (empty) empty.hidden = true;
    var retry = $('#retryLoadBtn');
    if (retry) {
      retry.addEventListener('click', function () {
        boot(true);
      });
    }
    if (window.console && console.warn) console.warn('[빛나는 이웃] 데이터 로드 실패:', error);
  }

  /* --------------------------------------------------------------- 시작 */

  function applySiteMeta() {
    var site = (DATA.site && DATA.site.site) || {};
    var reviewed = site.lastReviewed || (DATA.site && DATA.site.lastReviewed);
    var el = $('#footerReviewed');
    if (el && reviewed) el.textContent = reviewed;

    var tipEl = $('#dailyTipText');
    var list = tips();
    if (tipEl) tipEl.textContent = list[state.tipIndex % list.length];
  }

  function boot(isRetry) {
    if (isRetry) renderNeighbors();
    loadAll().then(function () {
      loadState();
      applySiteMeta();
      updateHeaderCounts();
      renderRotation();
      renderNeighbors();
      renderCriteria();
      renderSimulator();
      renderNominations();
      document.documentElement.dataset.snReady = 'true';
    }).catch(function (err) {
      renderDataError(err);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { boot(false); });
  } else {
    boot(false);
  }

  bindEvents();
})();
