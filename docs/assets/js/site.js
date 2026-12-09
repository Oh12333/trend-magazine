/* 만물 example site — shared behaviour: navigation drawer, notice banner,
   advertising placeholders, scroll reveal and small helpers. */
(function () {
  var script = document.currentScript;
  var BASE = script ? script.src.replace(/assets\/js\/site\.js.*$/, '') : '';
  var LANG = document.documentElement.lang === 'en' ? 'en' : 'ko';
  var T = function (ko, en) { return LANG === 'en' ? en : ko; };

  var MM = window.MANMOOL = window.MANMOOL || {};
  MM.lang = LANG;
  MM.t = T;
  MM.base = BASE;

  MM.loadJSON = function (name) {
    return fetch(BASE + 'data/' + name, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('data ' + name + ': ' + r.status);
      return r.json();
    });
  };

  MM.escape = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  MM.fmtDate = function (d) {
    if (LANG === 'en') {
      return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    }
    var wd = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + wd + '요일';
  };

  MM.fmtShort = function (d) {
    return (d.getMonth() + 1) + T('월 ', '/') + d.getDate() + T('일', '');
  };

  function onReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }

  /* ---------- mobile drawer ---------- */
  onReady(function () {
    var toggle = document.querySelector('.menu-toggle');
    var drawer = document.getElementById('drawer');
    if (toggle && drawer) {
      var setOpen = function (open) {
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        drawer.classList.toggle('open', open);
        document.body.style.overflow = open ? 'hidden' : '';
      };
      toggle.addEventListener('click', function () {
        setOpen(toggle.getAttribute('aria-expanded') !== 'true');
      });
      drawer.addEventListener('click', function (e) {
        if (e.target.closest('a')) setOpen(false);
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && drawer.classList.contains('open')) setOpen(false);
      });
      window.addEventListener('resize', function () {
        if (window.innerWidth > 980 && drawer.classList.contains('open')) setOpen(false);
      });
    }

    /* dropdown hubs: click support for touch/keyboard */
    document.querySelectorAll('.nav-item').forEach(function (item) {
      var btn = item.querySelector('button.nav-link');
      if (!btn) return;
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        var open = btn.getAttribute('aria-expanded') === 'true';
        document.querySelectorAll('.nav-item button.nav-link').forEach(function (b) {
          b.setAttribute('aria-expanded', 'false');
          b.parentElement.classList.remove('open');
        });
        btn.setAttribute('aria-expanded', open ? 'false' : 'true');
        item.classList.toggle('open', !open);
      });
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.nav-item')) {
        document.querySelectorAll('.nav-item button.nav-link').forEach(function (b) {
          b.setAttribute('aria-expanded', 'false');
          b.parentElement.classList.remove('open');
        });
      }
    });

    /* ---------- scroll reveal ---------- */
    var items = document.querySelectorAll('.reveal');
    if (items.length) {
      if (!('IntersectionObserver' in window)) {
        items.forEach(function (el) { el.classList.add('in'); });
      } else {
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
          });
        }, { rootMargin: '0px 0px -8% 0px' });
        items.forEach(function (el) { io.observe(el); });
        // safety net: never leave content invisible
        setTimeout(function () {
          items.forEach(function (el) { el.classList.add('in'); });
        }, 1200);
      }
    }

    renderNotice();
    renderAds();
    window.addEventListener('manmool:config', function () {
      renderNotice();
      renderAds();
    });
  });

  /* ---------- notice banner ---------- */
  var noticeClosed = false;
  function renderNotice() {
    var cfg = MM.config();
    var existing = document.getElementById('notice-root');
    if (!cfg.notice.on || !cfg.notice.text || noticeClosed) {
      if (existing) existing.remove();
      return;
    }
    if (!existing) {
      existing = document.createElement('div');
      existing.id = 'notice-root';
      document.body.insertBefore(existing, document.body.firstElementChild);
    }
    existing.className = 'notice';
    existing.innerHTML = '<div class="wrap"><span class="n-badge">' + T('공지', 'NOTICE') + '</span>' +
      '<p>' + MM.escape(cfg.notice.text) + '</p>' +
      '<button type="button" aria-label="' + T('공지 닫기', 'Close notice') + '">×</button></div>';
    existing.querySelector('button').addEventListener('click', function () {
      noticeClosed = true;
      existing.remove();
    });
  }

  /* ---------- advertising: themed mock ads ----------
     Every corner has its own fictional sponsor so the banner reads like a real
     display ad while staying unmistakably a mock (AD badge + fine print).
     Home and /hwacheop/ carry no [data-ad] slot, so they stay ad-free. */
  var ADS = {
    words: {
      ink: '#1F5588', tint: '#E8EFF7', art: 'book',
      ko: { brand: '낱말서재', brandEn: 'NATMAL BOOKS', head: '하루 10분, 한국어 어휘 노트', sub: '뜻·예문·발음 카드 300장. 책상 위에 한 장씩, 한 달이면 한 권.', cta: '노트 미리 보기' },
      en: { brand: 'Natmal Books', brandEn: 'SEOUL WORD PRESS', head: 'Ten Minutes a Day — Korean Vocabulary Notes', sub: '300 word cards with meaning, example and a native recording.', cta: 'Preview the notebook' }
    },
    games: {
      ink: '#8A6516', tint: '#F7EDD5', art: 'yut', flip: true,
      ko: { brand: '다담공방', brandEn: 'DADAM WORKSHOP', head: '옻칠 윷놀이 · 오목 원목 세트', sub: '국산 느티나무를 손으로 다듬어 말 네 개까지. 선물 상자에 담아 보냅니다.', cta: '세트 구경하기' },
      en: { brand: 'Dadam Workshop', brandEn: 'HANDMADE IN GYEONGGI', head: 'Lacquered Yut and Omok Set', sub: 'Solid zelkova, hand-finished pieces, packed in a gift box.', cta: 'See the set' }
    },
    stamp: {
      ink: '#AE3B2C', tint: '#F7E4DE', art: 'seal',
      ko: { brand: '인사동 필방', brandEn: 'INSADONG PILBANG', head: '천연 수제도장 & 한지 편지지', sub: '이름 석 자를 새기는 데 사흘. 붉은 인주와 한지 봉투를 함께 보냅니다.', cta: '도장 맡기기' },
      en: { brand: 'Insadong Pilbang', brandEn: 'SEAL CARVING SINCE 1987', head: 'Hand-carved Name Seal & Hanji Stationery', sub: 'Three days to carve your name; red ink paste and hanji envelopes included.', cta: 'Order a seal' }
    },
    naming: {
      ink: '#6A3C5F', tint: '#F0E5ED', art: 'name', flip: true,
      ko: { brand: '온이름 작명소', brandEn: 'ONIREUM NAMING STUDIO', head: '아이 이름, 한자까지 함께', sub: '태어난 시각과 항렬을 살펴 세 가지 이름을 골라 드립니다.', cta: '이름 상담하기' },
      en: { brand: 'Onireum Naming Studio', brandEn: 'KOREAN NAME CONSULTANCY', head: 'A Korean Name, Hanja Included', sub: 'We read the birth hour and generation name, then offer three names.', cta: 'Book a consult' }
    },
    map: {
      ink: '#2C6A4B', tint: '#E3EDE6', art: 'hanok',
      ko: { brand: '경주유람', brandEn: 'GYEONGJU STAYS', head: '첨성대 곁 한옥 스테이 & 야간 투어', sub: '달빛 아래 별을 읽는 밤 9시 해설. 조식은 한 상 차림으로.', cta: '코스 보기' },
      en: { brand: 'Gyeongju Stays', brandEn: 'HANOK STAY & NIGHT TOUR', head: 'Hanok Stay beside Cheomseongdae', sub: 'A stargazing walk at nine, breakfast served on a full table.', cta: 'See the itinerary' }
    },
    food: {
      ink: '#9C4A22', tint: '#F8E8D8', art: 'bowl', flip: true,
      ko: { brand: '팔도미식', brandEn: 'PALDO KITCHEN', head: '지역 장인 한식 밀키트', sub: '전주 콩나물국밥부터 안동 찜닭까지, 주문 뒤 사흘 안에 식탁으로.', cta: '이번 주 메뉴' },
      en: { brand: 'Paldo Kitchen', brandEn: 'REGIONAL KOREAN TABLE', head: 'Regional Korean Meal Kits', sub: 'From Jeonju bean-sprout soup to Andong braised chicken — three days to your table.', cta: "This week's menu" }
    },
    dialect: {
      ink: '#33636E', tint: '#E4EEF0', art: 'postcard',
      ko: { brand: '말모이상회', brandEn: 'MALMOI & CO.', head: '사투리 손편지 세트', sub: '팔도 말투 그대로 새긴 엽서 여덟 장과 우표 한 장.', cta: '엽서 보기' },
      en: { brand: 'Malmoi & Co.', brandEn: 'LETTERPRESS & STATIONERY', head: 'Dialect Letter Set', sub: 'Eight postcards printed in regional speech, with stamps and envelopes.', cta: 'See the postcards' }
    },
    calendar: {
      ink: '#4E5578', tint: '#E9EAF2', art: 'calendar', flip: true,
      ko: { brand: '달빛문화재', brandEn: 'MOONLIGHT HERITAGE', head: '24절기 달력 & 박물관 굿즈', sub: '국립박물관 도록에서 고른 절기 그림 24장. 벽에 걸면 한 해가 보입니다.', cta: '굿즈 보기' },
      en: { brand: 'Moonlight Heritage', brandEn: 'MUSEUM EDITIONS', head: '24-Season Calendar & Museum Goods', sub: 'Twenty-four seasonal prints selected from national museum catalogues.', cta: 'Browse the goods' }
    },
    morning: {
      ink: '#6B7C36', tint: '#F1F1DE', art: 'sun',
      ko: { brand: '새벽숲', brandEn: 'DAWN FOREST', head: '아침을 여는 유기농 리넨', sub: 'GOTS 인증 면 100%. 햇살이 비치는 창가에 두기 좋은 색으로 물들였습니다.', cta: '리빙 보기' },
      en: { brand: 'Dawn Forest', brandEn: 'SLOW LIVING LINEN', head: 'Organic Linen for Slow Mornings', sub: '100% GOTS-certified cotton, dyed for a sunlit windowsill.', cta: 'Shop the range' }
    },
    neighbors: {
      ink: '#35695F', tint: '#E4EFEC', art: 'shop', flip: true,
      ko: { brand: '함께가게', brandEn: 'TOGETHER SHOP', head: '이웃이 만든 물건, 사회적 기업 굿즈', sub: '장애인 작업장에서 만든 가죽 필통. 수익은 다시 이웃의 일자리로 갑니다.', cta: '이웃 가게 가기' },
      en: { brand: 'Together Shop', brandEn: 'SOCIAL ENTERPRISE GOODS', head: 'Goods Made by Neighbours', sub: 'Leather pencil cases from a supported workshop; profits return as local jobs.', cta: 'Visit the shop' }
    }
  };

  /* line-art spot illustrations, drawn on a 168 × 120 canvas */
  var ART = {
    book: '<path class="a-paper" d="M84 38c-9-6-21-9-35-9-4 0-7 .4-10 1.2v54c3-.8 6-1.2 10-1.2 14 0 26 3 35 9z"/>' +
      '<path class="a-paper" d="M84 38c9-6 21-9 35-9 4 0 7 .4 10 1.2v54c-3-.8-6-1.2-10-1.2-14 0-26 3-35 9z"/>' +
      '<path d="M84 38v54"/>' +
      '<g stroke-opacity=".45"><path d="M50 51h22M50 61h18M50 71h22M96 51h22M96 61h18M96 71h22"/></g>' +
      '<path class="a-seal" d="M114 30v22l-6-4-6 4V30z"/>',
    yut: '<circle cx="84" cy="62" r="40" stroke-opacity=".28"/>' +
      '<circle cx="84" cy="62" r="27" stroke-opacity=".14"/>' +
      '<g transform="rotate(-12 84 62)">' +
      '<rect class="a-paper" x="32" y="41" width="104" height="10" rx="5"/>' +
      '<rect class="a-paper" x="32" y="56" width="104" height="10" rx="5"/>' +
      '<rect class="a-paper" x="32" y="71" width="104" height="10" rx="5"/>' +
      '<rect class="a-paper" x="32" y="86" width="104" height="10" rx="5"/>' +
      '<g class="a-seal"><circle cx="45" cy="46" r="2.9"/><circle cx="45" cy="61" r="2.9"/><circle cx="45" cy="76" r="2.9"/><circle cx="45" cy="91" r="2.9"/></g>' +
      '</g>',
    seal: '<path class="a-paper" d="M64 44h40l-4 46c-.3 3-2.7 5-5.7 5H73.7c-3 0-5.4-2-5.7-5z"/>' +
      '<rect class="a-paper" x="70" y="31" width="28" height="13" rx="6"/>' +
      '<path d="M64 44h40" stroke-opacity=".45"/>' +
      '<g stroke-opacity=".4"><path d="M80 60h8M80 70h8M80 80h8"/></g>' +
      '<rect class="a-seal" x="96" y="68" width="38" height="38" rx="5"/>' +
      '<g stroke="#FFF9EC" stroke-width="2.6"><path d="M106 78v18M116 78v18M126 78v18M106 89h20"/></g>',
    name: '<rect class="a-paper" x="62" y="26" width="54" height="80" rx="3" transform="rotate(-8 89 66)" stroke-opacity=".55"/>' +
      '<rect class="a-paper" x="44" y="16" width="60" height="86" rx="3"/>' +
      '<path d="M44 29h60" stroke-opacity=".4"/>' +
      '<g stroke-opacity=".55"><rect x="61" y="38" width="18" height="18" rx="1"/><path d="M65 45h10M70 42v10"/></g>' +
      '<g stroke-opacity=".55"><rect x="61" y="62" width="18" height="18" rx="1"/><path d="M70 66v10M65 71h10"/></g>' +
      '<g class="a-seal"><rect x="86" y="82" width="12" height="12" rx="2"/></g>' +
      '<path d="M52 90h24" stroke-opacity=".35"/>',
    hanok: '<circle class="a-paper" cx="122" cy="26" r="11"/>' +
      '<path class="a-paper" d="M22 82C38 77 46 62 58 51c7-7 15-11 26-11s19 4 26 11c12 11 20 26 36 31z"/>' +
      '<path d="M22 82C38 77 46 62 58 51c7-7 15-11 26-11s19 4 26 11c12 11 20 26 36 31"/>' +
      '<path class="a-paper" d="M48 78h72v26H48z"/>' +
      '<path d="M48 78v26M120 78v26"/>' +
      '<g stroke-opacity=".5"><path d="M64 80v22M104 80v22"/></g>' +
      '<path d="M76 104V88h16v16"/>' +
      '<path d="M42 106h84"/>',
    bowl: '<path class="a-paper" d="M40 58h88c0 26-20 42-44 42S40 84 40 58z"/>' +
      '<path d="M40 58h88"/>' +
      '<path d="M76 100v6M108 100v6M74 106h36" stroke-opacity=".55"/>' +
      '<g stroke-opacity=".4"><path d="M68 50c-5-7 5-11 0-18M84 48c-5-7 5-11 0-18M100 50c-5-7 5-11 0-18"/></g>' +
      '<g stroke-width="2" stroke-opacity=".6"><path d="M118 42l28 15M113 51l29 13"/></g>',
    postcard: '<rect class="a-paper" x="30" y="34" width="90" height="58" rx="3" transform="rotate(-7 75 63)" stroke-opacity=".55"/>' +
      '<rect class="a-paper" x="42" y="30" width="92" height="58" rx="3"/>' +
      '<g stroke-opacity=".45"><path d="M52 44h44M52 54h40M52 64h30"/></g>' +
      '<rect x="110" y="38" width="16" height="18" rx="2" stroke-opacity=".6"/>' +
      '<g stroke-opacity=".35"><path d="M114 44h8M114 50h8M52 74h64"/></g>' +
      '<g class="a-seal"><circle cx="118" cy="76" r="5"/></g>',
    calendar: '<rect class="a-paper" x="42" y="26" width="84" height="72" rx="4"/>' +
      '<path d="M42 42h84" stroke-opacity=".5"/>' +
      '<g stroke-opacity=".55"><path d="M62 20v12M106 20v12"/></g>' +
      '<g stroke-opacity=".25"><path d="M63 42v56M84 42v56M105 42v56M42 56h84M42 70h84M42 84h84"/></g>' +
      '<rect class="a-seal" x="85" y="71" width="19" height="13" rx="2"/>' +
      '<path d="M52 90h30" stroke-opacity=".3"/>',
    sun: '<circle class="a-paper" cx="84" cy="54" r="18"/>' +
      '<g stroke-opacity=".55"><path d="M84 24v8M84 74v2M56 54h8M104 54h8M65 35l5 5M103 73l-5-5M103 35l-5 5M65 73l5-5"/></g>' +
      '<path d="M32 90h104" stroke-opacity=".5"/>' +
      '<path d="M40 99h88" stroke-opacity=".25"/>' +
      '<g stroke-opacity=".4"><path d="M122 88c0-6 4-10 9-11-1 6-4 10-9 11z"/><path d="M122 88c-5-2-8-6-8-11 5 1 8 5 8 11z"/></g>',
    shop: '<path class="a-seal" d="M84 38c0-4-3-7-7-7-4 0-6 3-6 6 0 5 6 9 13 15 7-6 13-10 13-15 0-3-2-6-6-6-4 0-7 3-7 7z"/>' +
      '<rect class="a-paper" x="48" y="58" width="72" height="42" rx="3"/>' +
      '<path class="a-paper" d="M40 58l7-16h74l7 16z"/>' +
      '<path d="M40 58h88"/>' +
      '<g stroke-opacity=".3"><path d="M56 42v16M70 42v16M84 42v16M98 42v16M112 42v16"/></g>' +
      '<path d="M78 100V74h14v26"/>' +
      '<path d="M58 74h10v10H58z" stroke-opacity=".45"/>'
  };

  function artSvg(name) {
    return '<svg class="ad-art-svg" viewBox="0 0 168 120" fill="none" stroke="currentColor" ' +
      'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      (ART[name] || ART.book) + '</svg>';
  }

  function adMarkup(corner) {
    var ad = ADS[corner];
    if (!ad) return '';
    var c = ad[LANG] || ad.ko;
    return '<aside class="ad-card' + (ad.flip ? ' flip' : '') + '" data-adcorner="' + corner + '"' +
      ' style="--ad-ink:' + ad.ink + ';--ad-tint:' + ad.tint + '"' +
      ' aria-label="' + T('예시 광고', 'Example advertisement') + '">' +
      '<button class="ad-hit" type="button" data-ad-hit="' + corner + '"' +
      ' title="' + T('예시 광고입니다 — 실제 광고가 아닙니다', 'This is a mock ad — not a real advertisement') + '">' +
      '<span class="ad-art">' + artSvg(ad.art) + '</span>' +
      '<span class="ad-body">' +
      '<span class="ad-brand"><b>' + MM.escape(c.brand) + '</b><i>' + MM.escape(c.brandEn) + '</i></span>' +
      '<span class="ad-head">' + MM.escape(c.head) + '</span>' +
      '<span class="ad-sub">' + MM.escape(c.sub) + '</span>' +
      '<span class="ad-foot"><span class="ad-cta">' + MM.escape(c.cta) + '<i aria-hidden="true">→</i></span>' +
      '<span class="ad-fine">' + T('예시 광고 · 실제 광고 아님', 'Mock ad · not a real ad') + '</span></span>' +
      '</span>' +
      '</button>' +
      '<span class="ad-badge" aria-hidden="true">AD</span>' +
      '</aside>';
  }

  /* a section that holds nothing but the ad slot collapses with it */
  function adOnlySection(slot) {
    var sec = slot.closest('section');
    if (!sec) return null;
    var wrap = slot.parentElement;
    var others = 0;
    Array.prototype.forEach.call(wrap.children, function (el) {
      if (el !== slot && el.tagName !== 'BR') others++;
    });
    return others ? null : sec;
  }

  function toggleSection(sec, hide) {
    if (!sec) return;
    if (hide) { sec.hidden = true; sec.dataset.adHidden = '1'; }
    else if (sec.dataset.adHidden === '1') { sec.hidden = false; delete sec.dataset.adHidden; }
  }

  function renderAds() {
    var cfg = MM.config();
    document.querySelectorAll('[data-ad]').forEach(function (slot) {
      var corner = slot.getAttribute('data-ad');
      var only = adOnlySection(slot);
      if (!cfg.ads[corner]) {
        slot.innerHTML = '';
        slot.dataset.rendered = '';
        slot.hidden = true;
        toggleSection(only, true);
        return;
      }
      slot.hidden = false;
      toggleSection(only, false);
      if (slot.dataset.rendered === '1') return;
      slot.dataset.rendered = '1';
      slot.innerHTML = adMarkup(corner);
    });
  }

  /* ---------- mock ad clicks → localStorage → /admin/ ---------- */
  var toastEl = null, toastTimer = null;
  function adToast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'ad-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2800);
  }

  document.addEventListener('click', function (e) {
    var hit = e.target.closest ? e.target.closest('[data-ad-hit]') : null;
    if (!hit) return;
    e.preventDefault();
    var corner = hit.getAttribute('data-ad-hit');
    var cfg = MM.config();
    cfg.stats = cfg.stats || { visitors: 0, clicks: 0 };
    cfg.stats.clicks = Number(cfg.stats.clicks || 0) + 1;
    cfg.adClicks = cfg.adClicks || {};
    cfg.adClicks[corner] = Number(cfg.adClicks[corner] || 0) + 1;
    MM.saveConfig(cfg);
    adToast(T('예시 광고 클릭됨 — 관리자에서 클릭 수가 올라갑니다', 'Mock ad clicked — the click count in /admin/ has gone up'));
  });
})();
