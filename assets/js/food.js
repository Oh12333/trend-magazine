/* 한식 도감 — category filter over data/foods.json */
(function () {
  var MM = window.MANMOOL;
  var grid = document.getElementById('foodGrid');
  if (!grid) return;
  var dishes = [];
  var cat = 'all';
  var CAT = {
    ko: { stew: '찌개', rice: '밥', noodle: '면', grill: '구이', pancake: '전', snack: '간식' },
    en: { stew: 'Stew', rice: 'Rice', noodle: 'Noodles', grill: 'Grill', pancake: 'Pancake', snack: 'Snack' }
  };

  function render() {
    var list = dishes.filter(function (d) { return cat === 'all' || d.cat === cat; });
    grid.innerHTML = list.map(function (d) {
      var heat = '';
      for (var i = 1; i <= 5; i++) heat += '<i class="' + (i <= d.heat ? 'on' : '') + '"></i>';
      return '<article class="dish-card reveal in">' +
        '<div class="dish-top"><div><h3>' + (MM.lang === 'en' ? d.en : d.ko) + '</h3>' +
        '<span class="dish-en">' + d.roman + ' · ' + CAT[MM.lang === 'en' ? 'en' : 'ko'][d.cat] + '</span></div>' +
        '<span class="heat" title="' + MM.t('매운맛 ', 'Spice ') + d.heat + '/5" aria-label="' + MM.t('매운맛 ', 'Spice ') + d.heat + '/5">' + heat + '</span></div>' +
        '<p class="ing"><b>' + MM.t('주재료', 'Key ingredients') + '</b> · ' + (MM.lang === 'en' ? d.ing_en : d.ing) + '</p>' +
        '<p class="how"><b>' + MM.t('먹는 법', 'How to eat') + '</b> ' + (MM.lang === 'en' ? d.how_en : d.how) + '</p>' +
        '</article>';
    }).join('');
    MM.food = { count: list.length };
  }

  document.querySelectorAll('[data-cat]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[data-cat]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      cat = b.getAttribute('data-cat');
      render();
    });
  });

  MM.loadJSON('foods.json').then(function (data) {
    dishes = data;
    render();
  }).catch(function () {
    grid.innerHTML = '<p class="note">' + MM.t('자료를 불러오지 못했습니다.', 'Could not load the data.') + '</p>';
  });
})();
