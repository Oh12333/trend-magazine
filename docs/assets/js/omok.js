/* 오목 — 15×15, 사람(흑) vs 컴퓨터(백) */
(function () {
  var MM = window.MANMOOL;
  var cvs = document.getElementById('omok');
  if (!cvs) return;
  var N = 15, PAD = 26;
  var BOARD_PX = 640;
  var ctx = cvs.getContext('2d');
  var board = [];
  var history = [];        // {x,y,player}
  var turn = 1;            // 1 black (human), 2 white (AI)
  var over = false;
  var winLine = null;
  var thinking = false;
  var hover = null;

  var elTurn = document.getElementById('stTurn');
  var elText = document.getElementById('stText');
  var elMoves = document.getElementById('stMoves');
  var elInfo = document.getElementById('omokInfo');

  function reset() {
    board = [];
    for (var y = 0; y < N; y++) {
      board.push(new Array(N).fill(0));
    }
    history = [];
    turn = 1; over = false; winLine = null; thinking = false; hover = null;
    setStatus();
    draw();
  }

  function setStatus() {
    if (over) return;
    var human = turn === 1;
    elTurn.style.background = human ? '#1D1A14' : '#F7F2E6';
    elTurn.style.border = human ? '1px solid #1D1A14' : '1px solid #8B8471';
    elText.textContent = human
      ? (MM.lang === 'en' ? 'Your turn · black' : '내 차례 · 흑')
      : (MM.lang === 'en' ? 'Computer is thinking…' : '컴퓨터가 두는 중…');
    elMoves.textContent = (MM.lang === 'en' ? 'moves ' : '수 ') + history.length;
    if (elInfo) {
      elInfo.innerHTML = history.length
        ? (MM.lang === 'en'
          ? 'Last move: ' + String.fromCharCode(65 + history[history.length - 1].x) + (N - history[history.length - 1].y)
          : '마지막 수: ' + String.fromCharCode(65 + history[history.length - 1].x) + (N - history[history.length - 1].y) + '점')
        : (MM.lang === 'en' ? 'Black moves first. You are black.' : '흑이 먼저 둡니다. 당신은 흑입니다.');
    }
  }

  var CELL = (BOARD_PX - PAD * 2) / (N - 1);

  function draw() {
    var w = BOARD_PX;
    cvs.width = w; cvs.height = w;
    ctx.clearRect(0, 0, w, w);
    // wood
    var g = ctx.createLinearGradient(0, 0, w, w);
    g.addColorStop(0, '#E3C084'); g.addColorStop(.5, '#D8B171'); g.addColorStop(1, '#C99F5F');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
    ctx.save();
    ctx.globalAlpha = .06; ctx.strokeStyle = '#6B4A22'; ctx.lineWidth = 1;
    for (var i = 0; i < 46; i++) {
      ctx.beginPath();
      var y0 = Math.random() * w;
      ctx.moveTo(0, y0);
      ctx.bezierCurveTo(w * .3, y0 + 8, w * .7, y0 - 8, w, y0 + 2);
      ctx.stroke();
    }
    ctx.restore();

    // grid
    ctx.strokeStyle = 'rgba(58,40,18,.72)';
    ctx.lineWidth = 1.15;
    for (var k = 0; k < N; k++) {
      var p = PAD + k * CELL;
      ctx.beginPath(); ctx.moveTo(PAD, p); ctx.lineTo(w - PAD, p); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p, PAD); ctx.lineTo(p, w - PAD); ctx.stroke();
    }
    // star points
    [[3, 3], [11, 3], [3, 11], [11, 11], [7, 7]].forEach(function (s) {
      ctx.beginPath();
      ctx.arc(PAD + s[0] * CELL, PAD + s[1] * CELL, 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(58,40,18,.9)'; ctx.fill();
    });
    // coordinates
    ctx.fillStyle = 'rgba(58,40,18,.78)';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (var c = 0; c < N; c++) {
      ctx.fillText(String.fromCharCode(65 + c), PAD + c * CELL, 12);
      ctx.fillText(String(N - c), 12, PAD + c * CELL + 3);
    }

    // stones
    for (var yy = 0; yy < N; yy++) {
      for (var xx = 0; xx < N; xx++) {
        if (board[yy][xx]) stone(xx, yy, board[yy][xx], false);
      }
    }
    // hover ghost
    if (hover && !over && turn === 1 && !board[hover.y][hover.x]) {
      ctx.save(); ctx.globalAlpha = .28; stone(hover.x, hover.y, 1, false); ctx.restore();
    }
    // last move marker
    if (history.length) {
      var lm = history[history.length - 1];
      ctx.beginPath();
      ctx.arc(PAD + lm.x * CELL, PAD + lm.y * CELL, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#AE3B2C'; ctx.fill();
    }
    // win line
    if (winLine) {
      ctx.strokeStyle = 'rgba(174,59,44,.92)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(PAD + winLine[0].x * CELL, PAD + winLine[0].y * CELL);
      ctx.lineTo(PAD + winLine[1].x * CELL, PAD + winLine[1].y * CELL);
      ctx.stroke();
    }
  }

  function stone(x, y, p, small) {
    var cx = PAD + x * CELL, cy = PAD + y * CELL, r = CELL * .44;
    var grad = ctx.createRadialGradient(cx - r * .35, cy - r * .4, r * .15, cx, cy, r);
    if (p === 1) {
      grad.addColorStop(0, '#54514B'); grad.addColorStop(.55, '#26241F'); grad.addColorStop(1, '#0E0D0B');
    } else {
      grad.addColorStop(0, '#FFFFFF'); grad.addColorStop(.6, '#F3EFE3'); grad.addColorStop(1, '#C9C2AF');
    }
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = p === 1 ? 'rgba(0,0,0,.5)' : 'rgba(90,80,60,.35)';
    ctx.lineWidth = 1; ctx.stroke();
  }

  function place(x, y, p) {
    board[y][x] = p;
    history.push({ x: x, y: y, player: p });
    var wl = findWin(x, y, p);
    if (wl) {
      winLine = wl; over = true;
      elTurn.style.background = p === 1 ? '#1D1A14' : '#F7F2E6';
      elText.textContent = p === 1
        ? (MM.lang === 'en' ? 'You win!' : '당신의 승리입니다!')
        : (MM.lang === 'en' ? 'Computer wins.' : '컴퓨터가 이겼습니다.');
      elMoves.textContent = (MM.lang === 'en' ? 'moves ' : '수 ') + history.length;
      draw(); return true;
    }
    if (history.length === N * N) {
      over = true;
      elText.textContent = MM.lang === 'en' ? 'A draw.' : '무승부입니다.';
    }
    return false;
  }

  function findWin(x, y, p) {
    var dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (var d = 0; d < 4; d++) {
      var dx = dirs[d][0], dy = dirs[d][1];
      var a = { x: x, y: y }, b = { x: x, y: y }, n = 1;
      while (inb(a.x - dx, a.y - dy) && board[a.y - dy][a.x - dx] === p) { a.x -= dx; a.y -= dy; n++; }
      while (inb(b.x + dx, b.y + dy) && board[b.y + dy][b.x + dx] === p) { b.x += dx; b.y += dy; n++; }
      if (n >= 5) return [a, b];
    }
    return null;
  }

  function inb(x, y) { return x >= 0 && y >= 0 && x < N && y < N; }

  function lineInfo(x, y, dx, dy, p) {
    var n = 1, openA = false, openB = false, i;
    for (i = 1; inb(x - dx * i, y - dy * i) && board[y - dy * i][x - dx * i] === p; i++) n++;
    if (inb(x - dx * i, y - dy * i) && board[y - dy * i][x - dx * i] === 0) openA = true;
    for (i = 1; inb(x + dx * i, y + dy * i) && board[y + dy * i][x + dx * i] === p; i++) n++;
    if (inb(x + dx * i, y + dy * i) && board[y + dy * i][x + dx * i] === 0) openB = true;
    return { n: n, open: (openA ? 1 : 0) + (openB ? 1 : 0) };
  }

  function pointScore(x, y, p) {
    var dirs = [[1, 0], [0, 1], [1, 1], [1, -1]], s = 0;
    for (var d = 0; d < 4; d++) {
      var li = lineInfo(x, y, dirs[d][0], dirs[d][1], p);
      var v = 0;
      if (li.n >= 5) v = 10000000;
      else if (li.n === 4) v = li.open === 2 ? 800000 : (li.open === 1 ? 90000 : 0);
      else if (li.n === 3) v = li.open === 2 ? 12000 : (li.open === 1 ? 1400 : 0);
      else if (li.n === 2) v = li.open === 2 ? 260 : (li.open === 1 ? 40 : 0);
      else if (li.n === 1) v = li.open === 2 ? 12 : 2;
      s += v;
    }
    return s;
  }

  function candidates() {
    var out = [], seen = {};
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      if (board[y][x]) continue;
      var near = false;
      for (var dy = -2; dy <= 2 && !near; dy++) for (var dx = -2; dx <= 2; dx++) {
        if (inb(x + dx, y + dy) && board[y + dy][x + dx]) { near = true; break; }
      }
      if (near) out.push({ x: x, y: y });
    }
    return out;
  }

  function aiMove() {
    var cands = candidates();
    if (!cands.length) { reset(); return; }
    // 1. win now, 2. block win, 3. heuristic
    var best = null, bestV = -1;
    cands.forEach(function (c) {
      board[c.y][c.x] = 2;
      var mine = pointScore(c.x, c.y, 2);
      board[c.y][c.x] = 1;
      var theirs = pointScore(c.x, c.y, 1);
      board[c.y][c.x] = 0;
      var v = mine * 1.05 + theirs;
      // tiny centre bias and randomness for variety
      v += (7 - Math.abs(c.x - 7)) + (7 - Math.abs(c.y - 7)) * .6 + Math.random() * 3;
      if (v > bestV) { bestV = v; best = c; }
    });
    if (best) {
      if (place(best.x, best.y, 2)) return;
      turn = 1; thinking = false;
      setStatus(); draw();
    }
  }

  function clickPoint(ev) {
    var r = cvs.getBoundingClientRect();
    var scale = BOARD_PX / r.width;
    var x = ((ev.clientX - r.left) * scale - PAD) / CELL;
    var y = ((ev.clientY - r.top) * scale - PAD) / CELL;
    x = Math.round(x); y = Math.round(y);
    if (!inb(x, y)) return null;
    return { x: x, y: y };
  }

  cvs.addEventListener('click', function (ev) {
    if (over || thinking || turn !== 1) return;
    var pt = clickPoint(ev);
    if (!pt || board[pt.y][pt.x]) return;
    if (place(pt.x, pt.y, 1)) { draw(); return; }
    turn = 2; thinking = true; setStatus(); draw();
    setTimeout(function () { aiMove(); draw(); }, 280);
  });

  cvs.addEventListener('mousemove', function (ev) {
    if (over || turn !== 1) return;
    var pt = clickPoint(ev);
    if (!pt) return;
    if (!hover || hover.x !== pt.x || hover.y !== pt.y) { hover = pt; draw(); }
  });
  cvs.addEventListener('mouseleave', function () { hover = null; draw(); });

  document.getElementById('btnRestart').addEventListener('click', function () { reset(); });
  document.getElementById('btnUndo').addEventListener('click', function () {
    if (over && winLine) { over = false; winLine = null; }
    var last = history[history.length - 1];
    if (!last) return;
    var toRemove = last.player === 2 ? 2 : 1;
    for (var i = 0; i < toRemove && history.length; i++) {
      var h = history.pop();
      board[h.y][h.x] = 0;
    }
    turn = 1; over = false; thinking = false; winLine = null;
    setStatus(); draw();
  });

  reset();
})();
