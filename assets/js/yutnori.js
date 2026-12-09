/* 윷놀이 — 29자리 판, 사람(청) vs 컴퓨터(홍), 업기·잡기·지름길 */
(function () {
  var MM = window.MANMOOL;
  var boardEl = document.getElementById('yutBoard');
  if (!boardEl) return;
  var NS = 'http://www.w3.org/2000/svg';

  // 29 positions: 24 on the outer ring (6 per side) + 4 diagonal midpoints + centre
  var NODE = {
    0: [80, 540], 1: [153, 540], 2: [227, 540], 3: [300, 540], 4: [373, 540], 5: [447, 540],
    6: [520, 540], 7: [520, 467], 8: [520, 393], 9: [520, 320], 10: [520, 247], 11: [520, 173],
    12: [520, 100], 13: [447, 100], 14: [373, 100], 15: [300, 100], 16: [227, 100], 17: [153, 100],
    18: [80, 100], 19: [80, 173], 20: [80, 247], 21: [80, 320], 22: [80, 393], 23: [80, 467],
    24: [300, 320], 25: [190, 430], 26: [410, 210], 27: [410, 430], 28: [190, 210]
  };
  var OUT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
  var CORNER = [0, 6, 12, 18];

  function outerRoute(from) { return OUT.slice(OUT.indexOf(from)).concat(['home']); }
  function shortRoute(from) {
    if (from === 0) return [0, 25, 24, 26, 12].concat(OUT.slice(13)).concat(['home']);
    if (from === 6) return [6, 27, 24, 28, 18].concat(OUT.slice(19)).concat(['home']);
    if (from === 12) return [12, 26, 24, 25, 0, 'home'];
    return [18, 28, 24, 27, 6].concat(OUT.slice(7)).concat(['home']);
  }
  function bestRoute(from) {
    var a = outerRoute(from);
    if (CORNER.indexOf(from) < 0) return a;
    var b = shortRoute(from);
    return b.length < a.length ? b : a;
  }

  var pieces, turn, phase, result, extraThrow, over, animated, selectedNode, logLines, moving;
  var elTurn = document.getElementById('stTurn'), elText = document.getElementById('stText'),
      elMoves = document.getElementById('stMoves'), elResult = document.getElementById('yutResult'),
      elLog = document.getElementById('yutLog'), sticksEl = document.getElementById('yutSticks'),
      btnThrow = document.getElementById('btnThrow');

  var NAMES = {
    ko: { do: '도', gae: '개', geol: '걸', yut: '윷', mo: '모', back: '빽도' },
    en: { do: 'Do (1)', gae: 'Gae (2)', geol: 'Geol (3)', yut: 'Yut (4)', mo: 'Mo (5)', back: 'Back-do (-1)' }
  };
  var STEPS = { do: 1, gae: 2, geol: 3, yut: 4, mo: 5, back: -1 };

  function reset() {
    pieces = [];
    for (var s = 1; s <= 2; s++) {
      for (var k = 0; k < 4; k++) pieces.push({ side: s, node: 0, pos: 0, route: null, done: false });
    }
    turn = 1; phase = 'throw'; result = null; extraThrow = false; over = false;
    selectedNode = null; logLines = []; moving = false;
    elResult.textContent = MM.lang === 'en' ? 'Throw the four sticks to begin.' : '윷가락 네 개를 던져 시작하세요.';
    renderSticks([0, 0, 0, 0]);
    setStatus(); draw(); renderLog();
  }

  function setStatus() {
    var human = turn === 1;
    elTurn.style.background = human ? '#1F5588' : '#AE3B2C';
    elTurn.style.border = 'none';
    if (over) return;
    elText.textContent = moving
      ? (MM.lang === 'en' ? 'Moving…' : '말을 옮기는 중…')
      : human
        ? (phase === 'throw' ? (MM.lang === 'en' ? 'Your turn — throw' : '내 차례 — 던지세요') : (MM.lang === 'en' ? 'Choose a piece to move' : '옮길 말을 고르세요'))
        : (phase === 'throw' ? (MM.lang === 'en' ? 'Computer is throwing…' : '컴퓨터가 던지는 중…') : (MM.lang === 'en' ? 'Computer is moving…' : '컴퓨터가 말을 옮기는 중…'));
    var home = { 1: 0, 2: 0 };
    pieces.forEach(function (p) { if (p.done) home[p.side]++; });
    elMoves.textContent = (MM.lang === 'en' ? 'Home ' : '들어온 말 ') + home[1] + ' / ' + home[2];
    btnThrow.disabled = !(turn === 1 && phase === 'throw' && !over && !animated);
  }

  function renderSticks(vals) {
    sticksEl.innerHTML = '';
    vals.forEach(function (v, k) {
      var d = document.createElement('div');
      d.className = 'yut-stick' + (v ? ' back' : ' flat') + (k === 0 ? ' marked' : '');
      d.setAttribute('aria-hidden', 'true');
      sticksEl.appendChild(d);
    });
  }

  function renderLog() {
    elLog.innerHTML = logLines.slice(-6).reverse().map(function (l) {
      return '<li>' + MM.escape(l) + '</li>';
    }).join('') || '<li class="muted">' + (MM.lang === 'en' ? 'The record of this game appears here.' : '이 판의 기록이 여기에 쌓입니다.') + '</li>';
  }

  function throwSticks() {
    if (turn !== 1 || phase !== 'throw' || over || animated) return;
    animated = true; setStatus();
    var vals = [0, 0, 0, 0].map(function () { return Math.random() < .5 ? 1 : 0; });
    var els = sticksEl.querySelectorAll('.yut-stick');
    els.forEach(function (e) { e.classList.add('throw'); });
    setTimeout(function () {
      renderSticks(vals);
      var r = readThrow(vals);
      result = r;
      var nm = NAMES[MM.lang === 'en' ? 'en' : 'ko'][r];
      elResult.textContent = nm + (r === 'yut' || r === 'mo'
        ? (MM.lang === 'en' ? ' — one more throw!' : ' — 한 번 더!')
        : (r === 'back' ? (MM.lang === 'en' ? ' — one step back.' : ' — 한 칸 뒤로.') : ''));
      logLines.push((MM.lang === 'en' ? 'You threw ' : '나: ') + nm);
      renderLog();
      animated = false;
      phase = 'move';
      selectableNodes();
      setStatus(); draw();
      if (!selectableNodes().length) {
        logLines.push(MM.lang === 'en' ? 'No piece can move — turn passes.' : '옮길 말이 없어 차례를 넘깁니다.');
        renderLog(); endTurn(); return;
      }
      // a single option is played automatically
      var opts = selectableNodes();
      if (opts.length === 1) setTimeout(function () { if (turn === 1 && phase === 'move') moveNode(opts[0]); }, 420);
    }, 520);
  }

  function readThrow(vals) {
    var flat = vals.filter(function (v) { return v === 0; }).length; // 0 = flat side up
    if (flat === 0) return 'mo';
    if (flat === 4) return 'yut';
    if (flat === 1) return vals[0] === 0 ? 'back' : 'do';
    if (flat === 2) return 'gae';
    return 'geol';
  }

  function selectableNodes() {
    var seen = {}, out = [];
    if (!result) return out;
    var steps = STEPS[result];
    pieces.forEach(function (p) {
      if (p.side !== turn || p.done) return;
      if (seen[p.node]) return;
      if (steps < 0 && p.pos <= 0) return;
      seen[p.node] = 1;
      out.push(p.node);
    });
    return out;
  }

  function targetFor(p, steps) {
    if (p.done) return null;
    if (steps < 0) {
      if (p.pos <= 0) return null;
      var r0 = p.route;
      return { route: r0, pos: p.pos - 1, node: r0[p.pos - 1] };
    }
    var route = p.route, pos = p.pos;
    if (!route) { route = bestRoute(0); pos = 0; }
    else if (CORNER.indexOf(route[pos]) >= 0) { route = bestRoute(route[pos]); pos = 0; }
    var np = pos + steps;
    if (np >= route.length - 1) return { route: route, pos: route.length - 1, node: 'home' };
    return { route: route, pos: np, node: route[np] };
  }

  function moveNode(node) {
    if (turn !== 1 || phase !== 'move' || over) return;
    animateMove(node);
  }

  function animateMove(node) {
    moving = true; setStatus();
    setTimeout(function () {
      applyMove(node);
      moving = false;
      if (over) return;
      if (extraThrow) {
        extraThrow = false;
        phase = 'throw'; result = null;
        elResult.textContent = MM.lang === 'en' ? 'One more throw.' : '한 번 더 던지세요.';
        setStatus(); draw();
        if (turn === 2) setTimeout(aiThrow, 650);
      } else {
        endTurn();
      }
    }, 180);
  }

  function applyMove(node) {
    var steps = STEPS[result];
    var group = pieces.filter(function (p) { return p.side === turn && !p.done && p.node === node; });
    if (!group.length) return;
    var t = targetFor(group[0], steps);
    if (!t) return;
    var captured = 0;
    if (t.node !== 'home' && t.node !== 0) {
      pieces.forEach(function (p) {
        if (p.side !== turn && !p.done && p.node === t.node) {
          p.node = 0; p.pos = 0; p.route = null; p.done = false;
          captured++;
        }
      });
    }
    group.forEach(function (p) {
      p.route = t.route; p.pos = t.pos;
      if (t.node === 'home') { p.done = true; p.node = 'home'; }
      else p.node = t.node;
    });
    if (captured) extraThrow = true;
    if (steps === 4 || steps === 5) extraThrow = true;
    var who = turn === 1 ? (MM.lang === 'en' ? 'You' : '나') : (MM.lang === 'en' ? 'Computer' : '컴퓨터');
    var nm = NAMES[MM.lang === 'en' ? 'en' : 'ko'][result];
    var where = t.node === 'home' ? (MM.lang === 'en' ? 'goes home' : '골인') : (MM.lang === 'en' ? 'to ' + t.node : t.node + '번 자리로');
    logLines.push(who + ': ' + nm + ' → ' + where + (captured ? (MM.lang === 'en' ? ' · captured ' + captured : ' · ' + captured + '개 잡음') : ''));
    renderLog();
    var home = { 1: 0, 2: 0 };
    pieces.forEach(function (p) { if (p.done) home[p.side]++; });
    if (home[turn] === 4) {
      over = true; moving = false;
      elText.textContent = turn === 1
        ? (MM.lang === 'en' ? 'All four home — you win!' : '네 말 모두 들어왔습니다 — 승리!')
        : (MM.lang === 'en' ? 'The computer won this round.' : '컴퓨터가 이겼습니다.');
      draw(); setStatus();
      return;
    }
    draw();
  }

  function endTurn() {
    turn = turn === 1 ? 2 : 1;
    phase = 'throw'; result = null; extraThrow = false;
    setStatus(); draw();
    if (turn === 2) setTimeout(aiThrow, 720);
  }

  function aiThrow() {
    if (over) return;
    var vals = [0, 0, 0, 0].map(function () { return Math.random() < .5 ? 1 : 0; });
    renderSticks(vals);
    result = readThrow(vals);
    var nm = NAMES[MM.lang === 'en' ? 'en' : 'ko'][result];
    elResult.textContent = (MM.lang === 'en' ? 'Computer threw ' : '컴퓨터: ') + nm;
    logLines.push((MM.lang === 'en' ? 'Computer threw ' : '컴퓨터: ') + nm);
    renderLog();
    phase = 'move';
    var opts = selectableNodes();
    draw();
    if (!opts.length) {
      logLines.push(MM.lang === 'en' ? 'No move — turn passes.' : '옮길 말이 없어 차례를 넘깁니다.');
      renderLog(); endTurn(); return;
    }
    setTimeout(function () { aiChoose(opts); }, 620);
  }

  function aiChoose(opts) {
    var best = null, bestScore = -1e9;
    opts.forEach(function (node) {
      var group = pieces.filter(function (p) { return p.side === 2 && !p.done && p.node === node; });
      var t = targetFor(group[0], STEPS[result]);
      if (!t) return;
      var sc = t.pos;
      if (t.node === 'home') sc += 60;
      if (t.node !== 'home' && t.node !== 0) {
        var cap = pieces.filter(function (p) { return p.side === 1 && !p.done && p.node === t.node; }).length;
        sc += cap * 45;
      }
      sc += group.length * 2;
      sc += Math.random();
      if (sc > bestScore) { bestScore = sc; best = node; }
    });
    if (best === null) { endTurn(); return; }
    applyMove(best);
    if (over) return;
    if (extraThrow) {
      extraThrow = false; phase = 'throw'; result = null; setStatus();
      setTimeout(aiThrow, 650);
    } else endTurn();
  }

  /* ---------- board drawing ---------- */
  function svg(tag, attrs) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }

  function draw() {
    boardEl.innerHTML = '';
    var lines = svg('g', {});
    var edge = function (a, b) {
      lines.appendChild(svg('line', {
        x1: NODE[a][0], y1: NODE[a][1], x2: NODE[b][0], y2: NODE[b][1],
        stroke: 'rgba(58,40,18,.45)', 'stroke-width': 2.4, 'stroke-linecap': 'round'
      }));
    };
    for (var k = 0; k < OUT.length; k++) edge(OUT[k], OUT[(k + 1) % OUT.length]);
    edge(0, 25); edge(25, 24); edge(24, 26); edge(26, 12);
    edge(6, 27); edge(27, 24); edge(24, 28); edge(28, 18);
    boardEl.appendChild(lines);

    // nodes
    Object.keys(NODE).forEach(function (key) {
      var n = +key, p = NODE[n];
      var isCorner = CORNER.indexOf(n) >= 0;
      var c = svg('circle', {
        cx: p[0], cy: p[1], r: isCorner ? 10 : (n === 24 ? 13 : 7),
        fill: isCorner ? '#F7F2E6' : 'rgba(58,40,18,.45)',
        stroke: isCorner ? 'rgba(58,40,18,.6)' : 'none', 'stroke-width': 1.8
      });
      boardEl.appendChild(c);
    });

    // labels on corners
    var labels = { 0: '출발', 6: '', 12: '', 18: '' };
    var lbl0 = svg('text', { x: 80, y: 575, 'text-anchor': 'middle', 'font-size': 11, fill: 'rgba(60,44,24,.55)', 'font-family': 'system-ui, sans-serif' });
    lbl0.textContent = MM.lang === 'en' ? 'START' : '출발';
    boardEl.appendChild(lbl0);

    // highlights for selectable pieces
    if (turn === 1 && phase === 'move' && !over) {
      selectableNodes().forEach(function (n) {
        if (n === 'home') return;
        var p = NODE[n];
        var ring = svg('circle', { cx: p[0], cy: p[1], r: 20, fill: 'none', stroke: '#1F5588', 'stroke-width': 2.5, 'stroke-dasharray': '5 4', class: 'yut-pick' });
        boardEl.appendChild(ring);
      });
    }

    // pieces grouped by node
    var groups = {};
    pieces.forEach(function (p) {
      if (p.done) return;
      var key = p.node;
      if (!groups[key]) groups[key] = [];
      groups[key].push(p);
    });
    Object.keys(groups).forEach(function (key) {
      if (key === 'home') return;
      var n = +key, p = NODE[n];
      var list = groups[key];
      list.forEach(function (piece, idx) {
        var off = list.length > 1 ? (idx - (list.length - 1) / 2) * 8 : 0;
        var c = svg('circle', {
          cx: p[0] + off, cy: p[1] - (idx % 2 ? 3 : 0), r: 10,
          fill: piece.side === 1 ? '#1F5588' : '#AE3B2C',
          stroke: '#FFFDF6', 'stroke-width': 2
        });
        c.setAttribute('class', 'yut-piece');
        boardEl.appendChild(c);
      });
      if (list.length > 1) {
        var t = svg('text', { x: p[0], y: p[1] - 14, 'text-anchor': 'middle', 'font-size': 10, fill: '#1D1A14', 'font-weight': 700 });
        t.textContent = list.length;
        boardEl.appendChild(t);
      }
    });

    // home trays
    var homeCount = { 1: 0, 2: 0 };
    pieces.forEach(function (p) { if (p.done) homeCount[p.side]++; });
    var tray = function (side, x, label) {
      var g = svg('g', {});
      var r = svg('rect', { x: x, y: 596, width: 120, height: 30, rx: 8, fill: side === 1 ? 'rgba(31,85,136,.1)' : 'rgba(174,59,44,.1)', stroke: side === 1 ? '#1F5588' : '#AE3B2C', 'stroke-width': 1 });
      g.appendChild(r);
      var t = svg('text', { x: x + 60, y: 616, 'text-anchor': 'middle', 'font-size': 12, fill: side === 1 ? '#1F5588' : '#AE3B2C', 'font-family': 'system-ui, sans-serif', 'font-weight': 700 });
      t.textContent = label + ' ' + homeCount[side] + '/4';
      g.appendChild(t);
      boardEl.appendChild(g);
    };
    tray(1, 20, MM.lang === 'en' ? 'YOU' : '나');
    tray(2, 460, MM.lang === 'en' ? 'CPU' : '컴퓨터');

    boardEl.setAttribute('viewBox', '0 0 600 640');
  }

  boardEl.addEventListener('click', function (ev) {
    if (turn !== 1 || phase !== 'move' || over || moving) return;
    var pt = boardEl.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    var loc = pt.matrixTransform(boardEl.getScreenCTM().inverse());
    var best = null, bd = 34;
    selectableNodes().forEach(function (n) {
      if (n === 'home') return;
      var p = NODE[n];
      var d = Math.hypot(p[0] - loc.x, p[1] - loc.y);
      if (d < bd) { bd = d; best = n; }
    });
    if (best !== null) moveNode(best);
  });

  btnThrow.addEventListener('click', throwSticks);
  document.getElementById('btnRestart').addEventListener('click', reset);

  reset();
})();
