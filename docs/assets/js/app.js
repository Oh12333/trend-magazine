/* ==========================================================================
   빛나는 이웃 — app.js
   data/*.json 을 읽어 목록·기준·셀프 점검을 그리고, 카드의 검증 내역 모달을 엽니다.
   저장소·로그인 없이 동작하는 바닐라 JS 한 파일입니다.
   ========================================================================== */
(function () {
  'use strict';

  var DATA = {
    site: null,
    neighbors: [],
    criteria: []
  };

  var state = {
    activeCategory: 'all',
    searchQuery: '',
    criteriaFilter: 'all',
    simCategory: '',
    simChecked: [],
    simDisqualified: false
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
    return (DATA.site && Array.isArray(DATA.site.tips)) ? DATA.site.tips : [];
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

  /* ------------------------------------------------------------ 토스트 */

  var toastTimer = null;

  function toast(message) {
    var box = $('#toastBox');
    var text = $('#toastMsg');
    if (!box || !text) return;
    text.textContent = message;
    box.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.hidden = true; }, 2600);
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
    var cls = CAT_CLASS[item.category] || '';
    var source = item.sourceUrl
      ? '<a class="btn btn--ghost btn--sm" href="' + esc(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
          icon('external-link') + ' 공식 출처</a>'
      : '';
    return '<article class="neighbor-card">' +
      '<div class="card-body">' +
        '<div class="card-top">' +
          '<span class="cat-badge ' + cls + '">' + icon(categoryMeta(item.category).icon) + esc(item.category) + '</span>' +
          '<span class="card-date">확인 ' + esc(item.verifiedDate) + '</span>' +
        '</div>' +
        '<h3 class="neighbor-name">' + esc(item.name) + '</h3>' +
        '<p class="neighbor-badge">' + icon('badge-check') + '<span>' + esc(item.badge) + '</span></p>' +
        '<p class="neighbor-tagline">' + esc(item.tagline) + '</p>' +
        '<p class="card-age">' + esc(item.ageNote) + '</p>' +
      '</div>' +
      '<div class="card-actions">' +
        '<button type="button" class="btn btn--dark btn--sm" data-detail-id="' + esc(item.id) + '">' +
          icon('list-checks') + ' 왜 골랐나요?</button>' +
        source +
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
    categories().forEach(function (meta) {
      if (DATA.criteria.some(function (c) { return c.category === meta.key; })) seen.push(meta.key);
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
        : '<span class="crit-note">지자체별 공고문 참고</span>';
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

  function simItems() {
    var map = simChecklists();
    return map[state.simCategory] || [];
  }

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

    var items = simItems();
    box.innerHTML = items.map(function (label, idx) {
      return '<label class="sim-item">' +
        '<input type="checkbox" data-sim-idx="' + idx + '"' + (state.simChecked[idx] ? ' checked' : '') + ' />' +
        '<span>' + esc(label) + '</span>' +
        '</label>';
    }).join('');

    var passed = items.filter(function (_, idx) { return state.simChecked[idx]; }).length;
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
      verdict.textContent = '결격 사유가 확인되어 빛나는 이웃 소개 기준에 맞지 않습니다.';
      verdict.classList.add('is-danger');
    } else if (items.length && passed === items.length) {
      verdict.textContent = '모든 확인 항목을 통과했습니다. 공식 근거로 확인 가능한 후보입니다.';
      verdict.classList.add('is-good');
    } else if (passed >= 3) {
      verdict.textContent = '유망한 후보입니다. 남은 항목까지 공식 자료로 확인되면 소개할 수 있습니다.';
      verdict.classList.add('is-warn');
    } else {
      verdict.textContent = '항목을 체크하면 바로 판정해 드립니다.';
    }
  }

  /* ------------------------------------------------------------- 팁 */

  function renderTips() {
    var list = $('#tipList');
    if (!list) return;
    list.innerHTML = tips().map(function (t) {
      return '<li>' + icon('check') + '<span>' + esc(t) + '</span></li>';
    }).join('');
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

  function findNeighbor(id) {
    for (var i = 0; i < DATA.neighbors.length; i++) {
      if (DATA.neighbors[i].id === id) return DATA.neighbors[i];
    }
    return null;
  }

  function openDetailModal(id) {
    var item = findNeighbor(id);
    if (!item) return;

    var body = $('#detailModalBody');
    body.innerHTML =
      '<span class="detail-pill">' + icon('badge-check') + esc(item.category) + ' · ' + esc(item.badge) + '</span>' +
      '<h3 class="detail-name">' + esc(item.name) + '</h3>' +
      '<p class="detail-tagline">' + esc(item.tagline) + '</p>' +
      '<div class="detail-box">' +
        '<div class="detail-box__title">' + icon('square-check') + '확인한 체크리스트</div>' +
        '<ul class="detail-checks">' +
          (item.checklist || []).map(function (c) {
            return '<li>' + icon('check') + '<span>' + esc(c) + '</span></li>';
          }).join('') +
        '</ul>' +
        '<div class="detail-disq"><strong>결격 사유 점검:</strong> ' + esc(item.disqualifyNote) + '</div>' +
        '<div class="detail-disq"><strong>대상:</strong> ' + esc(item.ageNote) + '</div>' +
      '</div>' +
      '<div class="detail-foot">' +
        '<span>최종 확인일: <strong>' + esc(item.verifiedDate) + '</strong></span>' +
        '<div class="detail-foot__actions">' +
          '<button type="button" class="btn btn--ghost btn--sm" data-copy-source="' + esc(item.id) + '">' + icon('link') + '근거 링크 복사</button>' +
          (item.sourceUrl
            ? '<a class="btn btn--sage btn--sm" href="' + esc(item.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' +
                esc(item.sourceName) + ' ' + icon('external-link') + '</a>'
            : '') +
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

  /* --------------------------------------------------- 이벤트 바인딩 */

  function bindEvents() {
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

    var grid = $('#neighborsGrid');
    if (grid) {
      grid.addEventListener('click', function (e) {
        var detailBtn = e.target.closest('[data-detail-id]');
        if (!detailBtn) return;
        openDetailModal(detailBtn.dataset.detailId);
      });
    }

    var critBar = $('#criteriaFilterBar');
    if (critBar) {
      critBar.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-crit]');
        if (!btn) return;
        state.criteriaFilter = btn.dataset.crit;
        renderCriteria();
      });
    }

    var simTabs = $('#simCategoryTabs');
    if (simTabs) {
      simTabs.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-simcat]');
        if (!btn) return;
        state.simCategory = btn.dataset.simcat;
        state.simChecked = [];
        state.simDisqualified = false;
        var disq = $('#simDisqualifyCheck');
        if (disq) disq.checked = false;
        renderSimulator();
      });
    }

    var simList = $('#simChecklistItems');
    if (simList) {
      simList.addEventListener('change', function (e) {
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
        state.simChecked = [];
        state.simDisqualified = false;
        if (disqCheck) disqCheck.checked = false;
        renderSimulator();
      });
    }

    var detailModal = $('#detailModal');
    var closeDetail = $('#closeDetailModalBtn');
    if (closeDetail) closeDetail.addEventListener('click', function () { closeModal(detailModal); });
    if (detailModal) {
      detailModal.addEventListener('click', function (e) {
        if (e.target === detailModal) closeModal(detailModal);
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (detailModal && !detailModal.hidden) closeModal(detailModal);
      }
      trapFocus(e);
    });

    var detailBody = $('#detailModalBody');
    if (detailBody) {
      detailBody.addEventListener('click', function (e) {
        var copyBtn = e.target.closest('[data-copy-source]');
        if (!copyBtn) return;
        var item = findNeighbor(copyBtn.dataset.copySource);
        if (!item) return;
        copyText(item.sourceName + ' — ' + item.sourceUrl).then(function () {
          toast('근거 링크를 복사했습니다.');
        });
      });
    }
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
  }

  function boot(isRetry) {
    if (isRetry) {
      renderNeighbors();
      renderCriteria();
      renderSimulator();
    }
    loadAll().then(function () {
      applySiteMeta();
      renderNeighbors();
      renderCriteria();
      renderSimulator();
      renderTips();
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
