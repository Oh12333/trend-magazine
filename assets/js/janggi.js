/* 장기 — 9×10, 사람(한·아래) vs 컴퓨터(초·위) */
(function () {
  var MM = window.MANMOOL;
  var root = document.getElementById('janggiBoard');
  if (!root) return;
  var W = 9, H = 10;
  var GLYPH = {
    hanja: { cha: '車', po: '砲', ma: '馬', sang: '象', sa: '士', wang: '漢', jol: '卒', cwang: '楚', cjol: '兵' },
    latin: { cha: 'R', po: 'C', ma: 'N', sang: 'B', sa: 'A', wang: 'K', jol: 'P' },
    icon: { cha: '┼', po: '◎', ma: '♞', sang: '♝', sa: '⛨', wang: '♚', jol: '▲' }
  };
  var VALUE = { cha: 13, po: 7, ma: 5, sang: 3, sa: 3, wang: 1000, jol: 2 };
  var NAME = {
    ko: { cha: '차', po: '포', ma: '마', sang: '상', sa: '사', wang: '왕', jol: '졸' },
    en: { cha: 'Chariot', po: 'Cannon', ma: 'Horse', sang: 'Elephant', sa: 'Guard', wang: 'General', jol: 'Soldier' }
  };
  var ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var board, turn, selected, legal, history, over, thinking, lastMove, mode = 'hanja';

  var elTurn = document.getElementById('stTurn');
  var elText = document.getElementById('stText');
  var elMoves = document.getElementById('stMoves');
  var elCaptured = document.getElementById('jjCaptured');

  function i(x, y) { return y * W + x; }
  function inb(x, y) { return x >= 0 && x < W && y >= 0 && y < H; }
  function insidePalace(side, x, y) {
    if (x < 3 || x > 5) return false;
    return side === 1 ? (y >= 7 && y <= 9) : (y >= 0 && y <= 2);
  }
  function mk(t, s) { return { t: t, s: s }; }

  function initial() {
    var b = new Array(W * H).fill(null);
    var back = ['cha', 'ma', 'sang', 'sa', 'wang', 'sa', 'sang', 'ma', 'cha'];
    for (var x = 0; x < 9; x++) {
      b[i(x, 0)] = mk(back[x], 2); if (back[x] === 'wang') b[i(x, 0)].t = 'wang';
      b[i(x, 9)] = mk(back[x], 1);
    }
    b[i(1, 2)] = mk('po', 2); b[i(7, 2)] = mk('po', 2);
    b[i(1, 7)] = mk('po', 1); b[i(7, 7)] = mk('po', 1);
    [0, 2, 4, 6, 8].forEach(function (x) { b[i(x, 3)] = mk('jol', 2); b[i(x, 6)] = mk('jol', 1); });
    return b;
  }

  function reset() {
    board = initial(); turn = 1; selected = null; legal = []; history = [];
    over = false; thinking = false; lastMove = null;
    setStatus(); render();
  }

  function setStatus() {
    var human = turn === 1;
    elTurn.style.background = human ? '#AE3B2C' : '#1F5588';
    elTurn.style.border = '1px solid ' + (human ? '#AE3B2C' : '#1F5588');
    if (over) return;
    if (thinking) elText.textContent = MM.lang === 'en' ? 'Computer is thinking…' : '컴퓨터가 두는 중…';
    else elText.textContent = human
      ? (MM.lang === 'en' ? 'Your turn · Han (bottom)' : '내 차례 · 한(아래)')
      : (MM.lang === 'en' ? "Computer's turn · Cho (top)" : '컴퓨터 차례 · 초(위)');
    elMoves.textContent = (MM.lang === 'en' ? 'Your pieces ' : '내 말 ') + count(1) + ' / ' + count(2);
  }
  function count(side) { return board.filter(function (p) { return p && p.s === side; }).length; }

  /* ---------- move generation ---------- */
  function movesFrom(b, from) {
    var p = b[from];
    if (!p) return [];
    var x = from % W, y = Math.floor(from / W), out = [];
    var add = function (nx, ny) {
      if (!inb(nx, ny)) return false;
      var q = b[i(nx, ny)];
      if (q && q.s === p.s) return false;
      out.push(i(nx, ny));
      return !q;
    };
    if (p.t === 'cha') {
      ORTH.forEach(function (d) {
        var nx = x + d[0], ny = y + d[1];
        while (add(nx, ny)) { nx += d[0]; ny += d[1]; }
      });
    } else if (p.t === 'po') {
      ORTH.forEach(function (d) {
        var nx = x + d[0], ny = y + d[1], screen = false;
        while (inb(nx, ny)) {
          var q = b[i(nx, ny)];
          if (!screen) {
            if (q) {
              if (q.t === 'po') break;
              screen = true;
            }
          } else {
            if (!q) out.push(i(nx, ny));
            else { if (q.s !== p.s && q.t !== 'po') out.push(i(nx, ny)); break; }
          }
          nx += d[0]; ny += d[1];
        }
      });
    } else if (p.t === 'ma') {
      [[1, 2, 0, 1], [-1, 2, 0, 1], [1, -2, 0, -1], [-1, -2, 0, -1],
       [2, 1, 1, 0], [2, -1, 1, 0], [-2, 1, -1, 0], [-2, -1, -1, 0]].forEach(function (m) {
        var lx = x + m[2], ly = y + m[3];
        if (!inb(lx, ly) || b[i(lx, ly)]) return;
        var nx = x + m[0], ny = y + m[1];
        if (inb(nx, ny)) { var q = b[i(nx, ny)]; if (!q || q.s !== p.s) out.push(i(nx, ny)); }
      });
    } else if (p.t === 'sang') {
      [[2, 3, 0, 1], [-2, 3, 0, 1], [2, -3, 0, -1], [-2, -3, 0, -1],
       [3, 2, 1, 0], [-3, 2, -1, 0], [3, -2, 1, 0], [-3, -2, -1, 0]].forEach(function (m) {
        var bx = x + m[2], by = y + m[3];
        if (!inb(bx, by) || b[i(bx, by)]) return;
        var nx = x + m[0], ny = y + m[1];
        if (!inb(nx, ny)) return;
        var q = b[i(nx, ny)];
        if (!q || q.s !== p.s) out.push(i(nx, ny));
      });
    } else if (p.t === 'sa') {
      ORTH.forEach(function (d) {
        var nx = x + d[0], ny = y + d[1];
        if (!inb(nx, ny) || !insidePalace(p.s, nx, ny)) return;
        var q = b[i(nx, ny)];
        if (!q || q.s !== p.s) out.push(i(nx, ny));
      });
    } else if (p.t === 'wang') {
      ORTH.forEach(function (d) {
        var nx = x + d[0], ny = y + d[1];
        if (!inb(nx, ny) || !insidePalace(p.s, nx, ny)) return;
        var q = b[i(nx, ny)];
        if (!q || q.s !== p.s) out.push(i(nx, ny));
      });
    } else if (p.t === 'jol') {
      var fwd = p.s === 1 ? -1 : 1;
      [[0, fwd], [1, 0], [-1, 0]].forEach(function (d) {
        var nx = x + d[0], ny = y + d[1];
        if (!inb(nx, ny)) return;
        var q = b[i(nx, ny)];
        if (!q || q.s !== p.s) out.push(i(nx, ny));
      });
    }
    return out;
  }

  function generalsFacing(b) {
    var a = -1, c = -1;
    for (var k = 0; k < b.length; k++) {
      if (b[k] && b[k].t === 'wang') { if (b[k].s === 1) a = k; else c = k; }
    }
    if (a < 0 || c < 0) return false;
    if (a % W !== c % W) return false;
    var col = a % W, y1 = Math.min(Math.floor(a / W), Math.floor(c / W)), y2 = Math.max(Math.floor(a / W), Math.floor(c / W));
    for (var y = y1 + 1; y < y2; y++) if (b[i(col, y)]) return false;
    return true;
  }

  function legalMoves(b, from) {
    var p = b[from];
    if (!p) return [];
    return movesFrom(b, from).filter(function (to) {
      var nb = b.slice();
      nb[to] = nb[from]; nb[from] = null;
      return !generalsFacing(nb);
    });
  }

  function applyMove(b, from, to) {
    var nb = b.slice();
    nb[to] = nb[from]; nb[from] = null;
    return nb;
  }

  /* ---------- game flow ---------- */
  function doMove(from, to) {
    var captured = board[to];
    history.push({ board: board.slice(), turn: turn, last: lastMove });
    board = applyMove(board, from, to);
    lastMove = { from: from, to: to };
    selected = null; legal = [];
    if (captured && captured.t === 'wang') {
      over = true;
      elText.textContent = captured.s === 2
        ? (MM.lang === 'en' ? 'Checkmate — you win!' : '외통 — 당신의 승리입니다!')
        : (MM.lang === 'en' ? 'The computer wins.' : '컴퓨터가 이겼습니다.');
      render(); return;
    }
    turn = turn === 1 ? 2 : 1;
    setStatus(); render();
    if (turn === 2 && !over) aiTurn();
  }

  function aiTurn() {
    thinking = true; setStatus();
    setTimeout(function () {
      var mv = pickMove(board, 2);
      thinking = false;
      if (!mv) {
        over = true;
        elText.textContent = MM.lang === 'en' ? 'No legal moves — you win!' : '둘 수 있는 수가 없습니다 — 당신의 승리!';
        setStatus(); render(); return;
      }
      doMove(mv[0], mv[1]);
    }, 260);
  }

  function allMoves(b, side) {
    var out = [];
    for (var k = 0; k < b.length; k++) {
      if (!b[k] || b[k].s !== side) continue;
      var ms = legalMoves(b, k);
      for (var j = 0; j < ms.length; j++) out.push([k, ms[j]]);
    }
    return out;
  }

  function evaluate(b) {
    var s = 0;
    for (var k = 0; k < b.length; k++) {
      var p = b[k];
      if (!p) continue;
      var v = VALUE[p.t];
      if (p.t === 'jol') {
        var y = Math.floor(k / W);
        v += p.s === 2 ? (y / 9) * 0.9 : ((9 - y) / 9) * 0.9;
      }
      s += p.s === 2 ? v : -v;
    }
    return s;
  }

  function pickMove(b, side) {
    var moves = allMoves(b, side);
    if (!moves.length) return null;
    moves.sort(function (a, c) {
      var ca = b[a[1]] ? VALUE[b[a[1]].t] : 0;
      var cc = b[c[1]] ? VALUE[b[c[1]].t] : 0;
      return cc - ca;
    });
    var best = null, bestV = -Infinity, alpha = -1e9;
    for (var k = 0; k < moves.length && k < 48; k++) {
      var from = moves[k][0], to = moves[k][1];
      var nb = applyMove(b, from, to);
      if (generalsFacing(nb)) continue;
      var v = -search(nb, side === 1 ? 2 : 1, 2, -1e9, -alpha);
      v += Math.random() * 0.02;
      if (v > bestV) { bestV = v; best = moves[k]; alpha = Math.max(alpha, v); }
      if (bestV > 500) break;
    }
    return best;
  }

  function search(b, side, depth, alpha, beta) {
    if (depth === 0) return evaluate(b);
    var moves = allMoves(b, side);
    if (!moves.length) return side === 2 ? -5000 : 5000;
    moves.sort(function (a, c) {
      var ca = b[a[1]] ? VALUE[b[a[1]].t] : 0;
      var cc = b[c[1]] ? VALUE[b[c[1]].t] : 0;
      return cc - ca;
    });
    var best = side === 2 ? -Infinity : Infinity;
    for (var k = 0; k < moves.length && k < 46; k++) {
      var nb = applyMove(b, moves[k][0], moves[k][1]);
      if (generalsFacing(nb)) continue;
      var v = search(nb, side === 1 ? 2 : 1, depth - 1, alpha, beta);
      if (side === 2) {
        best = Math.max(best, v); alpha = Math.max(alpha, v);
      } else {
        best = Math.min(best, v); beta = Math.min(beta, v);
      }
      if (beta <= alpha) break;
    }
    return best;
  }

  /* ---------- rendering ---------- */
  function glyph(p) {
    if (p.t === 'wang') return p.s === 1 ? (mode === 'hanja' ? '漢' : (mode === 'latin' ? 'K' : '♚')) : (mode === 'hanja' ? '楚' : (mode === 'latin' ? 'K' : '♚'));
    if (p.t === 'jol') {
      if (mode === 'hanja') return p.s === 1 ? '卒' : '兵';
      return mode === 'latin' ? 'P' : '▲';
    }
    return GLYPH[mode][p.t] || '?';
  }

  function render() {
    root.innerHTML = '';
    var grid = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    grid.setAttribute('class', 'jj-grid');
    grid.setAttribute('viewBox', '0 0 900 1000');
    grid.setAttribute('aria-hidden', 'true');
    var ns = 'http://www.w3.org/2000/svg';
    var mkLine = function (x1, y1, x2, y2, w, op) {
      var l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', x1); l.setAttribute('y1', y1); l.setAttribute('x2', x2); l.setAttribute('y2', y2);
      l.setAttribute('stroke', 'rgba(60,44,24,' + (op || .55) + ')'); l.setAttribute('stroke-width', w || 1.4);
      grid.appendChild(l);
    };
    for (var x = 0; x < W; x++) mkLine(50 + x * 100, 50, 50 + x * 100, 950);
    for (var y = 0; y < H; y++) mkLine(50, 50 + y * 100, 850, 50 + y * 100);
    // palace diagonals
    mkLine(350, 50, 550, 250); mkLine(550, 50, 350, 250);
    mkLine(350, 750, 550, 950); mkLine(550, 750, 350, 950);
    root.appendChild(grid);

    var cells = document.createElement('div');
    cells.className = 'jj-cells';
    for (var k = 0; k < W * H; k++) {
      (function (k) {
        var p = board[k];
        var cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'jj-cell';
        cell.setAttribute('data-k', k);
        var cx = k % W, cy = Math.floor(k / W);
        cell.setAttribute('aria-label', (p ? (MM.lang === 'en' ? NAME.en[p.t] : NAME.ko[p.t]) : '') + ' ' + cx + ',' + cy);
        if (lastMove && (lastMove.from === k || lastMove.to === k)) cell.classList.add('last');
        if (selected === k) cell.classList.add('sel');
        if (legal.indexOf(k) >= 0) cell.classList.add('legal');
        if (p) {
          var s = document.createElement('span');
          s.className = 'jj-piece s' + p.s + ' t-' + p.t;
          s.textContent = glyph(p);
          cell.appendChild(s);
        }
        cell.addEventListener('click', function () { onCell(k); });
        cells.appendChild(cell);
      })(k);
    }
    root.appendChild(cells);
    renderCaptured();
  }

  function renderCaptured() {
    if (!elCaptured) return;
    var lost1 = [], lost2 = [];
    var start = initial();
    var remain = { 1: {}, 2: {} }, initialCount = { 1: {}, 2: {} };
    start.forEach(function (p) { if (p) initialCount[p.s][p.t] = (initialCount[p.s][p.t] || 0) + 1; });
    board.forEach(function (p) { if (p) remain[p.s][p.t] = (remain[p.s][p.t] || 0) + 1; });
    [1, 2].forEach(function (side) {
      Object.keys(initialCount[side]).forEach(function (t) {
        var n = initialCount[side][t] - (remain[side][t] || 0);
        for (var q = 0; q < n; q++) (side === 1 ? lost1 : lost2).push(t);
      });
    });
    var fmt = function (arr) { return arr.map(function (t) { return MM.lang === 'en' ? NAME.en[t] : NAME.ko[t]; }).join(' · ') || '—'; };
    elCaptured.innerHTML = '<div><b>' + (MM.lang === 'en' ? 'Lost by you' : '내가 잃은 말') + '</b><span>' + fmt(lost1) + '</span></div>' +
      '<div><b>' + (MM.lang === 'en' ? 'Lost by computer' : '컴퓨터가 잃은 말') + '</b><span>' + fmt(lost2) + '</span></div>';
  }

  function onCell(k) {
    if (over || thinking || turn !== 1) return;
    if (selected !== null && legal.indexOf(k) >= 0) {
      doMove(selected, k);
      return;
    }
    var p = board[k];
    if (p && p.s === 1) {
      selected = k; legal = legalMoves(board, k); render();
    } else {
      selected = null; legal = []; render();
    }
  }

  document.getElementById('btnRestart').addEventListener('click', reset);
  document.getElementById('btnUndo').addEventListener('click', function () {
    if (thinking) return;
    var steps = 0;
    while (history.length && steps < 2) {
      var h = history.pop();
      board = h.board; turn = h.turn; lastMove = h.last; steps++;
      if (h.turn === 1) break;
    }
    over = false; selected = null; legal = [];
    setStatus(); render();
  });
  document.querySelectorAll('[data-jj-mode]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      mode = btn.getAttribute('data-jj-mode');
      document.querySelectorAll('[data-jj-mode]').forEach(function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
      render();
    });
  });

  reset();
})();
