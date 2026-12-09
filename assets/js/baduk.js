/* 미니 바둑 — 9×9, 사람(흑) vs 컴퓨터(백) */
(function () {
  var MM = window.MANMOOL;
  var cvs = document.getElementById('baduk');
  if (!cvs) return;
  var N = 9, PAD = 30, SIZE = 600;
  var ctx = cvs.getContext('2d');
  var board, turn, captures, over, lastMove, koPoint, passStreak, history, thinking, hover;
  var CELL = (SIZE - PAD * 2) / (N - 1);

  var elTurn = document.getElementById('stTurn');
  var elText = document.getElementById('stText');
  var elMoves = document.getElementById('stMoves');
  var elScore = document.getElementById('badukScore');

  function idx(x, y) { return y * N + x; }
  function xy(i) { return { x: i % N, y: Math.floor(i / N) }; }
  function inb(x, y) { return x >= 0 && y >= 0 && x < N && y < N; }

  function reset() {
    board = new Array(N * N).fill(0);
    turn = 1; captures = { 1: 0, 2: 0 }; over = false; lastMove = null;
    koPoint = -1; passStreak = 0; history = []; thinking = false; hover = null;
    if (elScore) elScore.textContent = '';
    setStatus(); draw();
  }

  function setStatus() {
    if (over) { renderScore(); return; }
    var human = turn === 1;
    elTurn.style.background = human ? '#1D1A14' : '#F7F2E6';
    elTurn.style.border = human ? '1px solid #1D1A14' : '1px solid #8B8471';
    if (thinking) {
      elText.textContent = MM.lang === 'en' ? 'Computer is thinking…' : '컴퓨터가 두는 중…';
    } else {
      elText.textContent = human
        ? (MM.lang === 'en' ? 'Your turn · black' : '내 차례 · 흑')
        : (MM.lang === 'en' ? "Computer's turn" : '컴퓨터 차례');
    }
    elMoves.textContent = (MM.lang === 'en' ? 'captures ' : '따낸 돌 ') + captures[1] + ' / ' + captures[2];
    if (elScore && !over) elScore.textContent = koPoint >= 0 ? (MM.lang === 'en' ? 'Ko: play elsewhere first.' : '패 — 다른 곳에 먼저 두어야 합니다.') : '';
  }

  function neighbors(i) {
    var p = xy(i), out = [];
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
      var x = p.x + d[0], y = p.y + d[1];
      if (inb(x, y)) out.push(idx(x, y));
    });
    return out;
  }

  function groupAt(b, i) {
    var color = b[i], stones = [], libs = {}, seen = {};
    var stack = [i]; seen[i] = 1;
    while (stack.length) {
      var cur = stack.pop(); stones.push(cur);
      neighbors(cur).forEach(function (n) {
        if (seen[n]) return;
        if (b[n] === 0) { libs[n] = 1; seen[n] = 1; }
        else if (b[n] === color) { seen[n] = 1; stack.push(n); }
      });
    }
    return { stones: stones, libs: Object.keys(libs).map(Number) };
  }

  function play(b, i, color) {
    if (b[i] !== 0) return null;
    var nb = b.slice();
    nb[i] = color;
    var opp = color === 1 ? 2 : 1;
    var taken = [];
    neighbors(i).forEach(function (n) {
      if (nb[n] !== opp) return;
      var g = groupAt(nb, n);
      if (g.libs.length === 0) {
        g.stones.forEach(function (s) { nb[s] = 0; taken.push(s); });
      }
    });
    var own = groupAt(nb, i);
    if (own.libs.length === 0) return null; // suicide
    return { board: nb, taken: taken };
  }

  function tryPlay(i, color) {
    if (over) return false;
    if (board[i] !== 0) return false;
    if (i === koPoint) { flash(MM.lang === 'en' ? 'Ko: play elsewhere first.' : '패 — 다른 곳에 먼저 두어야 합니다.'); return false; }
    var res = play(board, i, color);
    if (!res) { flash(MM.lang === 'en' ? 'Suicide is not allowed.' : '자충수는 둘 수 없습니다.'); return false; }
    var before = board.join('');
    history.push({ board: board.slice(), ko: koPoint, turn: turn, captures: { 1: captures[1], 2: captures[2] }, last: lastMove });
    board = res.board;
    captures[color] += res.taken.length;
    // simple ko: if a single stone was captured by a single stone, the point becomes ko
    koPoint = (res.taken.length === 1 && groupAt(board, i).stones.length === 1)
      ? res.taken[0] : -1;
    lastMove = i; passStreak = 0;
    return true;
  }

  function pass(color) {
    if (over) return;
    history.push({ board: board.slice(), ko: koPoint, turn: turn, captures: { 1: captures[1], 2: captures[2] }, last: lastMove });
    passStreak++;
    koPoint = -1;
    if (passStreak >= 2) { endGame(); return; }
    turn = color === 1 ? 2 : 1;
    setStatus(); draw();
    if (turn === 2) aiTurn();
  }

  function endGame() {
    over = true;
    elText.textContent = MM.lang === 'en' ? 'Game over — area score' : '대국 종료 — 집 계산';
    renderScore();
    draw();
  }

  function score() {
    var b = 0, w = 0, seen = new Array(N * N).fill(false);
    for (var i = 0; i < N * N; i++) if (board[i] === 1) b++;
    for (i = 0; i < N * N; i++) if (board[i] === 2) w++;
    for (i = 0; i < N * N; i++) {
      if (board[i] !== 0 || seen[i]) continue;
      var region = [], borders = {}, stack = [i]; seen[i] = true;
      while (stack.length) {
        var c = stack.pop(); region.push(c);
        neighbors(c).forEach(function (n) {
          if (board[n] === 0) { if (!seen[n]) { seen[n] = true; stack.push(n); } }
          else borders[board[n]] = true;
        });
      }
      if (borders[1] && !borders[2]) b += region.length;
      else if (borders[2] && !borders[1]) w += region.length;
    }
    return { black: b, white: w + 5.5, komi: 5.5 };
  }

  function renderScore() {
    if (!elScore) return;
    var s = score();
    var diff = s.black - s.white;
    var txt = MM.lang === 'en'
      ? 'Black ' + s.black + ' · White ' + (Math.round(s.white * 10) / 10) + ' (komi 5.5) — ' + (diff > 0 ? 'Black wins by ' + (Math.round(diff * 10) / 10) : 'White wins by ' + (Math.round(-diff * 10) / 10))
      : '흑 ' + s.black + '집 · 백 ' + (Math.round(s.white * 10) / 10) + '집(덤 5.5) — ' + (diff > 0 ? '흑 ' + (Math.round(diff * 10) / 10) + '집 승' : '백 ' + (Math.round(-diff * 10) / 10) + '집 승');
    elScore.textContent = txt;
  }

  var flashTimer = null;
  function flash(msg) {
    if (!elScore) return;
    elScore.textContent = msg;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { if (!over) elScore.textContent = koPoint >= 0 ? (MM.lang === 'en' ? 'Ko: play elsewhere first.' : '패 — 다른 곳에 먼저 두어야 합니다.') : ''; }, 2200);
  }

  /* ---------- drawing ---------- */
  function draw() {
    var w = SIZE;
    cvs.width = w; cvs.height = w;
    var g = ctx.createLinearGradient(0, 0, w, w);
    g.addColorStop(0, '#E6C489'); g.addColorStop(1, '#CFA768');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);

    ctx.strokeStyle = 'rgba(58,40,18,.72)'; ctx.lineWidth = 1.15;
    for (var k = 0; k < N; k++) {
      var p = PAD + k * CELL;
      ctx.beginPath(); ctx.moveTo(PAD, p); ctx.lineTo(w - PAD, p); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p, PAD); ctx.lineTo(p, w - PAD); ctx.stroke();
    }
    [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]].forEach(function (s) {
      ctx.beginPath(); ctx.arc(PAD + s[0] * CELL, PAD + s[1] * CELL, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(58,40,18,.9)'; ctx.fill();
    });
    ctx.fillStyle = 'rgba(58,40,18,.78)'; ctx.font = '600 11px system-ui,sans-serif'; ctx.textAlign = 'center';
    for (k = 0; k < N; k++) {
      ctx.fillText(String.fromCharCode(65 + k), PAD + k * CELL, 13);
      ctx.fillText(String(N - k), 13, PAD + k * CELL + 3);
    }

    for (var i = 0; i < N * N; i++) if (board[i]) drawStone(i, board[i]);

    if (hover !== null && board[hover] === 0 && turn === 1 && !over && !thinking) {
      ctx.save(); ctx.globalAlpha = .28; drawStone(hover, 1); ctx.restore();
    }
    if (lastMove !== null && board[lastMove]) {
      var p2 = xy(lastMove);
      ctx.beginPath(); ctx.arc(PAD + p2.x * CELL, PAD + p2.y * CELL, 4, 0, Math.PI * 2);
      ctx.fillStyle = board[lastMove] === 1 ? '#F7F2E6' : '#AE3B2C'; ctx.fill();
    }
  }

  function drawStone(i, color) {
    var p = xy(i), cx = PAD + p.x * CELL, cy = PAD + p.y * CELL, r = CELL * .45;
    ctx.beginPath(); ctx.arc(cx + 1.5, cy + 2, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fill();
    var gr = ctx.createRadialGradient(cx - r * .35, cy - r * .4, r * .15, cx, cy, r);
    if (color === 1) {
      gr.addColorStop(0, '#5A564E'); gr.addColorStop(.6, '#23211C'); gr.addColorStop(1, '#0C0B09');
    } else {
      gr.addColorStop(0, '#FFFFFF'); gr.addColorStop(.65, '#F5F1E6'); gr.addColorStop(1, '#C7C0AC');
    }
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = gr; ctx.fill();
    ctx.strokeStyle = color === 1 ? 'rgba(0,0,0,.5)' : 'rgba(90,80,60,.3)'; ctx.lineWidth = 1; ctx.stroke();
  }

  /* ---------- AI ---------- */
  function aiTurn() {
    thinking = true; setStatus();
    setTimeout(function () {
      var mv = chooseMove(2);
      if (mv === null) {
        pass(2);
        thinking = false;
        if (!over) { turn = 1; setStatus(); draw(); }
        return;
      }
      tryPlay(mv, 2);
      thinking = false;
      turn = 1; setStatus(); draw();
    }, 240);
  }

  function boardKey(b) { return b.join(''); }

  function chooseMove(color) {
    var opp = color === 1 ? 2 : 1;
    var best = null, bestV = -1;
    var stones = board.filter(function (v) { return v !== 0; }).length;
    for (var i = 0; i < N * N; i++) {
      if (board[i] !== 0) continue;
      if (i === koPoint) continue;
      var res = play(board, i, color);
      if (!res) continue;
      var v = 0;
      v += res.taken.length * 120;
      // saving own group in atari
      neighbors(i).forEach(function (n) {
        if (board[n] === color) {
          var g = groupAt(board, n);
          if (g.libs.length === 1 && g.libs[0] === i) v += 45;
        }
        if (board[n] === opp) {
          var go = groupAt(board, n);
          if (go.libs.length === 2 && go.libs.indexOf(i) >= 0) v += 14;
        }
      });
      var own = groupAt(res.board, i);
      v += Math.min(own.libs.length, 6) * 2.4;
      // prefer playing near existing stones early, centre later
      var neighboursMine = 0, neighboursAny = 0;
      neighbors(i).forEach(function (n) { if (board[n] !== 0) { neighboursAny++; if (board[n] === color) neighboursMine++; } });
      v += neighboursAny * 3.2 + neighboursMine * 1.4;
      if (stones < 12) {
        var p = xy(i);
        v += 6 - (Math.abs(p.x - 4) + Math.abs(p.y - 4)) * .9;
      }
      // avoid filling own eye
      if (neighboursMine === neighbors(i).length && neighboursMine > 0) v -= 30;
      v += Math.random() * 2.5;
      if (v > bestV) { bestV = v; best = i; }
    }
    if (best === null) return null;
    if (stones > 58 && bestV < 12) return null; // pass when there is nothing left to gain
    return best;
  }

  /* ---------- events ---------- */
  function pointFromEvent(ev) {
    var r = cvs.getBoundingClientRect();
    var s = SIZE / r.width;
    var x = Math.round((((ev.clientX - r.left) * s) - PAD) / CELL);
    var y = Math.round((((ev.clientY - r.top) * s) - PAD) / CELL);
    if (!inb(x, y)) return null;
    return idx(x, y);
  }

  cvs.addEventListener('click', function (ev) {
    if (over || thinking || turn !== 1) return;
    var i = pointFromEvent(ev);
    if (i === null) return;
    if (!tryPlay(i, 1)) return;
    turn = 2; setStatus(); draw();
    aiTurn();
  });
  cvs.addEventListener('mousemove', function (ev) {
    if (over || turn !== 1 || thinking) return;
    var i = pointFromEvent(ev);
    if (i !== hover) { hover = i; draw(); }
  });
  cvs.addEventListener('mouseleave', function () { hover = null; draw(); });

  document.getElementById('btnRestart').addEventListener('click', reset);
  var btnCount = document.getElementById('btnCount');
  if (btnCount) btnCount.addEventListener('click', function () { if (!over) endGame(); });
  document.getElementById('btnPass').addEventListener('click', function () {
    if (over || turn !== 1 || thinking) return;
    pass(1);
  });
  document.getElementById('btnUndo').addEventListener('click', function () {
    if (thinking) return;
    if (over) { over = false; }
    var steps = 0;
    while (history.length && steps < 2) {
      var h = history.pop();
      board = h.board; koPoint = h.ko; turn = h.turn; captures = h.captures; lastMove = h.last;
      steps++;
      if (h.turn === 1) break;
    }
    over = false; passStreak = 0; turn = 1;
    if (elScore) elScore.textContent = '';
    setStatus(); draw();
  });

  reset();
})();
