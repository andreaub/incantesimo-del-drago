'use strict';
// L'Incantesimo del Drago: menu, films, sliding puzzle, sound.
const $ = id => document.getElementById(id);
const clamp = x => Math.max(0, Math.min(1, x));
const wait = ms => new Promise(r => setTimeout(r, ms));
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

const LEVELS = [
  { name: 'I', cols: 4, rows: 4, cell: 84, time: 180, skin: 'k1' },
  { name: 'II', cols: 4, rows: 8, cell: 57, time: 300, skin: 'k2' },
  { name: 'III', cols: 6, rows: 8, cell: 57, time: 540, skin: 'k3' },
];

/* ---------- saved progress ---------- */
const KEY = 'incantesimo-del-drago';
const save = { open: 1, best: {}, intro: false, won: false, lost: false, music: true, sfx: true, track: 'cripta' };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch {}
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };

/* ---------- fit the 390 x 844 sheet to the screen ---------- */
const stage = $('stage');
function fit() {
  const w = innerWidth, h = innerHeight, sheet = 390 / 844;
  // on short screens the empty strip above the clock may be cut away
  const cut = w / h > sheet ? 42 : 0, z = Math.min(w / 390, h / (844 - cut));
  stage.style.zoom = z;
  stage.style.left = (w / z - 390) / 2 + 'px';
  stage.style.top = Math.max(-cut, (h / z - 844) / 2) + 'px';
}
addEventListener('resize', fit); fit();

/* ---------- files, fetched ahead of use ---------- */
const files = {};
const fetchFile = name => files[name] ||= fetch('media/' + name).then(r => {
  if (!r.ok) throw new Error(name + ' ' + r.status);
  return r.blob();
}).catch(e => { delete files[name]; throw e; });
const filmUrl = {};
const film = async name => filmUrl[name] ||= URL.createObjectURL(new Blob([await fetchFile(name + '.mp4')], { type: 'video/mp4' }));

/* ---------- sound ---------- */
const TRACKS = {
  torneo: ['musica-1-torneo.mp3', 60.0, 'Torneo', 'epica'],
  cripta: ['musica-2-cripta.mp3', 62.950816, 'Cripta', 'misteriosa'],
  giostra: ['musica-3-giostra.mp3', 42.985079, 'Giostra', 'allegra'],
};
const sound = {
  ctx: null, bank: null, buffers: {}, now: null, want: null, loops: {}, level: 1,
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    this.ctx = new C();
    this.musicOut = this.ctx.createGain(); this.fxOut = this.ctx.createGain();
    this.musicOut.connect(this.ctx.destination); this.fxOut.connect(this.ctx.destination);
    this.volumes();
    this.load('suoni.mp3').then(b => { this.bank = b; }).catch(() => {});
    if (this.want) this.music(this.want, this.level);
  },
  volumes() {
    if (!this.ctx) return;
    this.musicOut.gain.setTargetAtTime(save.music ? .42 * this.level : 0, this.ctx.currentTime, .15);
    this.fxOut.gain.value = save.sfx ? .9 : 0;
  },
  async load(file) {
    const data = await (await fetchFile(file)).arrayBuffer();
    return new Promise((ok, no) => this.ctx.decodeAudioData(data, ok, no));
  },
  async music(name, level = 1) {
    this.want = name; this.level = level;
    if (!this.ctx) return;
    this.volumes();
    if (this.now?.name === name) return;
    this.stopMusic();
    if (!name) return;
    const [file, length] = TRACKS[name];
    let buf; try { buf = await (this.buffers[name] ||= this.load(file)); } catch { delete this.buffers[name]; return; }
    if (this.want !== name || this.now?.name === name) return;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    // the file repeats its own edges, so both loop points sit inside identical audio
    src.buffer = buf; src.loop = true; src.loopStart = .15; src.loopEnd = .15 + length;
    src.connect(gain).connect(this.musicOut); src.start(0, .25);
    this.now = { name, src, gain };
  },
  stopMusic() {
    if (!this.now) return;
    const { src, gain } = this.now, t = this.ctx.currentTime;
    gain.gain.setTargetAtTime(0, t, .12); src.stop(t + .7); this.now = null;
  },
  speed(rate) { if (this.now) this.now.src.playbackRate.value = rate; },
  play(name, volume = 1, loop = false) {
    if (!this.ctx || !this.bank || !SOUNDS[name]) return;
    const [at, length] = SOUNDS[name], src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = this.bank; gain.gain.value = volume; src.connect(gain).connect(this.fxOut);
    if (loop) { this.quiet(name); src.loop = true; src.loopStart = at + .04; src.loopEnd = at + .04 + length; src.start(0, at + .04); this.loops[name] = { src, gain }; }
    else { src.start(0, at, length + .06); this.voices.add(src); src.onended = () => this.voices.delete(src); }
  },
  voices: new Set(),
  quiet(name) { const l = this.loops[name]; if (l) { l.gain.gain.setTargetAtTime(0, this.ctx.currentTime, .15); l.src.stop(this.ctx.currentTime + .8); delete this.loops[name]; } },
  hush() { this.voices.forEach(s => { try { s.stop(); } catch {} }); Object.keys(this.loops).forEach(n => this.quiet(n)); },
};
for (const e of ['pointerdown', 'touchend', 'keydown']) addEventListener(e, () => sound.unlock(), { capture: true, passive: true });

/* ---------- views and panels ---------- */
function show(id) {
  for (const v of ['menu', 'game', 'film']) $(v).hidden = v !== id;
  const mv = $('menuFilm'); if (id === 'menu') mv.play?.().catch(() => {}); else mv.pause();
}
let closePanel = null;
function panel(html, onClose) {
  $('veil').innerHTML = `<div class="panel" role="dialog" aria-modal="true">${html}</div>`;
  $('veil').hidden = false; closePanel = onClose || null;
  $('veil').querySelector('button')?.focus({ preventScroll: true });
}
function shut() { $('veil').hidden = true; const f = closePanel; closePanel = null; f?.(); }
$('veil').addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (!b || b.disabled) return;
  sound.play('button'); ACTIONS[b.dataset.do]?.(b.dataset.arg);
});
async function flash(ms = 260) {
  const f = $('flash'); f.style.transition = `opacity ${ms}ms`; f.style.opacity = 1; await wait(ms);
}
const unflash = () => { $('flash').style.transition = 'opacity .45s'; $('flash').style.opacity = 0; };

/* ---------- films ---------- */
// sound cues, in seconds from the start of each film
const CUES = {
  apertura: [[2.6, 'gallop'], [6.0, 'roar'], [6.1, 'fire'], [8.55, 'whoosh'], [8.95, 'whoosh'], [10.3, 'chime'], [13.1, 'magic']],
  incantesimo: [[0, 'fall'], [.4, 'magic'], [2.4, 'fall'], [4.5, 'thud'], [5.7, 'laugh'], [6.7, 'clack'], [8.45, 'chime', .6], [8.9, 'sword'], [9.6, 'tick'], [10.1, 'tick'], [10.6, 'tick']],
  vittoria: [[.1, 'whoosh'], [.9, 'whoosh'], [1.5, 'roar', .35], [1.9, 'whoosh', .6], [3.0, 'gate'], [4.1, 'fanfare']],
  bacio: [[.3, 'gate', .25], [2.35, 'chime'], [3.4, 'whoosh', .6], [4.9, 'kiss'], [8.05, 'gallop', .7], [9.6, 'fanfare', .55], [10.7, 'gallop', .5], [12.9, 'chime']],
  sconfitta: [[.5, 'inhale'], [1.3, 'fire'], [1.45, 'roar', .5], [4.33, 'blink'], [5.03, 'blink'], [5.3, 'cough'], [6.8, 'slip'], [7.28, 'thud'], [7.5, 'laugh'], [7.93, 'crown']],
  prigioniera: [[.1, 'rain', .5, true], [.5, 'lament'], [2.5, 'thunder'], [8.7, 'thunder']],
};
const reel = { run: 0 };
// plays one film; resolves 'end' or 'skip'
function playFilm(name, { until = Infinity, dodge = null, first = true } = {}) {
  const run = ++reel.run, video = $('player');
  return new Promise(async done => {
    show('film'); $('lost').hidden = true; $('dodge').hidden = true; $('skip').hidden = false; $('load').hidden = false; video.style.opacity = 0;
    let cue = 0, over = false, dodged = !dodge, poll = 0, guard = 0;
    const finish = how => {
      if (over) return; over = true; cancelAnimationFrame(poll); clearInterval(guard);
      video.pause(); $('skip').onclick = null; $('dodge').hidden = true; done(how);
    };
    $('skip').onclick = () => { sound.hush(); finish('skip'); };
    let url; try { url = await film(name); } catch { return finish('end'); }
    if (over || run !== reel.run) return;
    video.src = url; video.muted = true;
    try { await video.play(); } catch (e) {
      if (over) return;
      $('load').textContent = 'Tocca per continuare';
      await new Promise(r => { $('film').addEventListener('pointerup', r, { once: true }); });
      $('load').textContent = 'Un attimo…';
      if (over) return;
      try { await video.play(); } catch { return finish('end'); }
    }
    $('load').hidden = true; video.style.opacity = 1; if (first) unflash();
    const list = CUES[name];
    const tick = async () => {
      if (over) return;
      const t = video.currentTime;
      while (cue < list.length && t >= list[cue][0]) { const [at, s, v, loop] = list[cue++]; if (t - at < .5) sound.play(s, v, loop); }
      if (!dodged && t >= dodge.at) { dodged = true; video.pause(); await dodge.play(() => over); if (over) return; video.play().catch(() => finish('end')); }
      if (video.ended || t >= until) return finish('end');
      poll = requestAnimationFrame(tick);
    };
    poll = requestAnimationFrame(tick);
    guard = setInterval(() => { if (video.error) finish('end'); }, 500);
  });
}
// one swipe to dodge the dragon's breath; missing it has no penalty
let bonus = 0;
async function dodgeMove(isOver) {
  const box = $('dodge'); box.hidden = false; sound.play('inhale');
  const hit = await new Promise(r => {
    let x = null, y = 0; const end = v => { clearTimeout(timer); box.onpointerdown = box.onpointermove = null; removeEventListener('keydown', key); r(v); };
    const key = e => { if (e.key.startsWith('Arrow')) end(true); };
    const timer = setTimeout(() => end(false), 2600);
    box.onpointerdown = e => { x = e.clientX; y = e.clientY; };
    box.onpointermove = e => { if (x !== null && Math.hypot(e.clientX - x, e.clientY - y) > 28) end(true); };
    addEventListener('keydown', key);
  });
  box.hidden = true; if (isOver()) return;
  if (hit) { bonus = 10; sound.play('whoosh'); sound.play('chime', .7); }
  const t = $('toast'); t.textContent = hit ? 'Schivata! +10 secondi' : 'Per un pelo!'; t.hidden = false; setTimeout(() => { t.hidden = true; }, 1700);
}
const DODGE = { at: 5.95, play: dodgeMove };

/* ---------- puzzle ---------- */
const G = { on: false };
const board = $('board'), dragon = $('dragon'), gameView = $('game');
const solvedAt = (n, i) => n === i + 1;
function scramble(cols, rows) {
  // only legal moves from the solved board, so it can always be solved
  const size = cols * rows, cells = [...Array(size - 1).keys()].map(i => i + 1).concat(0), path = [];
  let gap = size - 1, last = -1;
  const step = () => {
    const c = gap % cols, near = [];
    if (gap >= cols) near.push(gap - cols); if (gap < size - cols) near.push(gap + cols);
    if (c) near.push(gap - 1); if (c < cols - 1) near.push(gap + 1);
    const pick = near.filter(i => i !== last), i = pick[Math.floor(Math.random() * pick.length)];
    path.push(gap); cells[gap] = cells[i]; cells[i] = 0; last = gap; gap = i;
  };
  for (let k = 0; k < size * 40; k++) step();
  while (cells.filter(solvedAt).length > size / 8) step();
  return { cells, gap, path };
}
const spot = i => [(i % G.L.cols) * G.L.cell + 2, Math.floor(i / G.L.cols) * G.L.cell + 2];
const place = (n, i) => { const [x, y] = spot(i); G.tiles[n].style.transform = `translate(${x}px,${y}px)`; G.tiles[n].classList.toggle('ok', solvedAt(n, i)); };

async function startLevel(index) {
  const L = LEVELS[index], id = (G.id = (G.id || 0) + 1);
  Object.assign(G, scramble(L.cols, L.rows), { L, index, moves: 0, on: false, paused: false, over: false, left: L.time + bonus, limit: L.time + bonus, tiles: {}, flood: 0, calm: 0, stars: null, tick: 99 });
  bonus = 0;
  const W = L.cols * L.cell, H = L.rows * L.cell, top = (L.rows === 4 ? 487 : 496) - H / 2;
  G.top = top; G.leftX = 195 - W / 2;
  board.style.cssText = `left:${G.leftX - 10}px;top:${top - 10}px;width:${W + 20}px;height:${H + 20}px`;
  board.querySelectorAll('.t').forEach(t => t.remove());
  board.querySelectorAll('.paw').forEach((p, i) => { p.style.cssText = `left:${W / 2 + 10 + (i ? 1 : -1) * Math.min(W / 2 - 14, 112) - 22}px`; });
  $('name').style.top = top + H + 17 + 'px'; $('name').textContent = 'Livello ' + L.name;
  dragon.className = ''; dragon.style.top = top - 68 + 'px';
  gameView.classList.remove('hot'); $('banner').hidden = true;
  const size = L.cell - 4;
  G.cells.forEach((n, i) => {
    if (!n) return;
    const t = document.createElement('button');
    t.className = 't ' + L.skin; t.textContent = n; t.tabIndex = -1;
    t.style.cssText = `width:${size}px;height:${size}px;font-size:${size * .53}px;transform:translate(${W / 2 + Math.cos(i * 2.4) * 430}px,${H / 2 + Math.sin(i * 2.4) * 600}px) rotate(${i % 2 ? 300 : -300}deg) scale(1.8)`;
    t.dataset.n = n; board.append(t); G.tiles[n] = t;
  });
  hud(); show('game'); unflash(); loop();
  sound.music(save.track, 1); sound.speed(1);
  await wait(60); if (id !== G.id) return;
  sound.play('clack');
  const pace = 900 / G.cells.length;
  G.cells.forEach((n, i) => { if (n) { G.tiles[n].style.transition = `transform .5s ${i * pace}ms cubic-bezier(.2,.8,.3,1)`; place(n, i); } });
  banner(`<b>Livello ${L.name}</b><span>${L.cols * L.rows - 1} tessere · ${L.time / 60} minuti</span>`);
  await wait(1750); if (id !== G.id) return;
  $('banner').hidden = true; Object.values(G.tiles).forEach(t => { t.style.transition = ''; });
  G.on = true; G.last = performance.now(); if (!$('veil').hidden) G.paused = true;
}
function banner(html, kind = '') { const b = $('banner'); b.hidden = true; void b.offsetWidth; b.className = 'banner ' + kind; b.innerHTML = html; b.hidden = false; }
function hud() {
  $('time').textContent = mmss(Math.ceil(Math.max(0, G.left))); $('count').textContent = G.moves;
}
// a tile in line with the gap slides, together with those between them
function push(i) {
  if (!G.on || G.paused) return;
  const { cols } = G.L, gap = G.gap, sameRow = Math.floor(i / cols) === Math.floor(gap / cols), sameCol = i % cols === gap % cols;
  if (i === gap || !(sameRow || sameCol)) {
    const t = G.tiles[G.cells[i]]; if (t) { t.classList.remove('nope'); void t.offsetWidth; t.classList.add('nope'); sound.play('no'); } return;
  }
  const step = (sameRow ? 1 : cols) * Math.sign(i - gap); let good = false;
  for (let g = gap; g !== i; g += step) { const n = G.cells[g + step]; G.cells[g] = n; G.cells[g + step] = 0; place(n, g); G.moves++; good ||= solvedAt(n, g); }
  G.gap = i; sound.play('slide', .9); if (good) sound.play('place', .45); hud();
  if (G.gap === G.cells.length - 1 && G.cells.every((n, k) => !n || solvedAt(n, k))) win();
}
board.addEventListener('pointerdown', e => { const t = e.target.closest('.t'); if (t) { e.preventDefault(); push(G.cells.indexOf(+t.dataset.n)); } });
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('veil').hidden) { if ($('veil').querySelector('[data-do=close],[data-do=resume]')) ACTIONS.close(); } else if (!gameView.hidden && G.on) pause(); return; }
  if (gameView.hidden || !G.on || G.paused || !e.key.startsWith('Arrow')) return;
  const { cols } = G.L, c = G.gap % cols; e.preventDefault();
  const from = { ArrowUp: G.gap + cols, ArrowDown: G.gap - cols, ArrowLeft: c < cols - 1 ? G.gap + 1 : -1, ArrowRight: c ? G.gap - 1 : -1 }[e.key];
  if (from >= 0 && from < G.cells.length) push(from);
});

async function win() {
  G.on = false; G.over = true; const id = G.id, used = G.limit - G.left, L = G.L, i = G.index;
  const record = !save.best[i] || used < save.best[i]; if (record) save.best[i] = used;
  const opened = i + 2 > save.open && i < 2 ? i + 1 : null; if (opened) save.open = i + 2; save.won = true; store();
  sound.music(null); sound.play('chime'); G.stars = { t: performance.now(), hit: 0 };
  await wait(150); Object.values(G.tiles).forEach(t => { const k = G.cells.indexOf(+t.dataset.n), c = k % L.cols + Math.floor(k / L.cols); setTimeout(() => t.classList.add('gold'), c * 60); });
  dragon.classList.add('scared'); board.querySelectorAll('.paw').forEach(p => { p.style.opacity = 0; });
  gameView.classList.remove('hot'); G.calm = performance.now(); banner('<b>Incantesimo spezzato!</b>', 'low');
  await wait(1750); if (id !== G.id) return;
  $('banner').hidden = true; sound.play('whoosh');
  const list = Object.values(G.tiles), W = L.cols * L.cell;
  list.forEach((t, k) => { t.style.transition = `transform .5s ${(k * 7 % list.length) / list.length * 500}ms cubic-bezier(.5,0,.9,.5),opacity .1s ${(k * 7 % list.length) / list.length * 500 + 420}ms`; t.style.transform = `translate(${W / 2 - L.cell / 2 + (k % 5 - 2) * 16}px,${-68 - L.cell / 2}px) rotate(${k % 2 ? 420 : -420}deg) scale(.45)`; t.style.opacity = 0; });
  await wait(480); if (id !== G.id) return;
  sound.play('burst'); G.stars.hit = performance.now(); await wait(450); sound.play('roar', .6);
  dragon.classList.add('gone'); board.style.opacity = 0; await wait(700); if (id !== G.id) return;
  await flash(); sound.music('giostra', .55);
  if (await playFilm('vittoria') === 'end') await playFilm('bacio', { first: false });
  sound.hush(); G.id++; openMenu(opened);
  const next = i < 2;
  panel(`<h2>Livello ${L.name} superato!</h2><div class="stat"><div><small>Tempo</small>${mmss(used)}</div><div><small>Mosse</small>${G.moves}</div></div>${record ? '<p>È il tuo nuovo record.</p>' : `<p>Il tuo record è ${mmss(save.best[i])}.</p>`}` +
    (next ? `<button class="big" data-do="level" data-arg="${i + 1}">Livello ${LEVELS[i + 1].name}</button>` : '<p>Hai spezzato tutti gli incantesimi del drago.</p>') + '<button class="mid" data-do="close">Menu</button>');
}

async function lose() {
  G.on = false; G.over = true; G.left = 0; hud(); const id = G.id; save.lost = true; store();
  sound.music(null); sound.play('over'); dragon.classList.add('laugh'); setTimeout(() => sound.play('laugh'), 500);
  banner('<b>Tempo scaduto!</b>', 'bad');
  await wait(700); if (id !== G.id) return;
  Object.values(G.tiles).forEach(t => { const [x, y] = spot(G.cells.indexOf(+t.dataset.n)), r = Math.random(); t.style.transition = `transform .95s ${r * 650}ms cubic-bezier(.5,-.25,.9,.6)`; t.style.transform = `translate(${x + (r - .5) * 130}px,${y + 900}px) rotate(${(Math.random() - .5) * 500}deg)`; });
  sound.play('clack'); await wait(1050); if (id !== G.id) return;
  sound.play('fire', .8); G.flood = performance.now(); await wait(880); if (id !== G.id) return;
  $('flash').style.transition = 'none'; $('flash').style.opacity = 1;
  if (await playFilm('sconfitta') === 'end') await playFilm('prigioniera', { until: 10.3, first: false });
  else { sound.play('rain', .5, true); }
  captive();
}
// the last film stays on screen behind "Ritenta"
async function captive() {
  G.id++; show('film'); unflash(); $('skip').hidden = true; $('load').hidden = true; $('dodge').hidden = true; $('lost').hidden = false;
  const v = $('player');
  if (v.src !== filmUrl.prigioniera) { v.style.opacity = 0; try { v.src = await film('prigioniera'); v.currentTime = 10.3; } catch {} }
  v.style.opacity = 1; v.play().catch(() => {});
}
$('retry').onclick = () => { sound.play('button'); reel.run++; $('player').pause(); sound.hush(); startLevel(G.index); };
$('lostMenu').onclick = () => { sound.play('button'); reel.run++; $('player').pause(); sound.hush(); openMenu(); };

function pause() { if (!G.on || G.paused) return; G.paused = true; sound.volumes();
  panel('<h2>Pausa</h2><button class="big" data-do="resume">Riprendi</button><button class="mid" data-do="restart">Ricomincia</button><button class="mid" data-do="audio">Audio</button><button class="mid" data-do="menu">Menu</button>'); }
function resume() { if (G.paused) { G.paused = false; G.last = performance.now(); } }
$('pause').onclick = () => { sound.play('button'); pause(); };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (!gameView.hidden) pause(); sound.ctx?.suspend(); } else sound.ctx?.resume();
});

/* ---------- drawing: rising fire, embers, victory stars ---------- */
const back = $('back').getContext('2d'), front = $('front').getContext('2d');
const ratio = Math.min(2, devicePixelRatio || 1);
for (const c of [back, front]) { c.canvas.width = 390 * ratio; c.canvas.height = 844 * ratio; c.scale(ratio, ratio); }
const rnd = n => { const x = Math.sin(n * 127.1) * 43758.5; return x - Math.floor(x); };
function flames(c, t, height, seed, base) {
  [['#c4243f', 1, .85], ['#ff7a2a', .74, .9], ['#ffd24a', .45, .95]].forEach(([color, m, alpha], l) => {
    const w = 430 / 9; c.beginPath(); c.moveTo(-20, base + 62); c.lineTo(-20, base);
    for (let i = 0; i < 9; i++) {
      const a = -20 + i * w, b = a + w, mid = (a + b) / 2, x = mid + Math.sin(t * 6 + i * 2 + l + seed) * 9;
      const h = height * m * (1 + .55 * ((mid - 195) / 195) ** 2) * (.55 + .45 * rnd(i + l * 10 + seed)) * (1 + .22 * Math.sin(t * 9 + i * 1.9 + l * 2 + seed));
      c.bezierCurveTo(a + 6, base - h * .35, x - 9, base - h * .6, x, base - h); c.bezierCurveTo(x + 7, base - h * .55, b - 4, base - h * .4, b, base - height * m * .12);
    }
    c.lineTo(410, base + 62); c.closePath(); c.fillStyle = color; c.globalAlpha = alpha; c.fill();
  });
  c.globalAlpha = 1;
}
function star(c, x, y, r, a, alpha, color) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(r, r); c.globalAlpha = alpha; c.fillStyle = color; c.beginPath();
  for (let i = 0; i < 8; i++) { const k = i % 2 ? 3.4 : 10, q = i * Math.PI / 4; c.lineTo(Math.cos(q) * k, Math.sin(q) * k); } c.fill(); c.restore();
}
let running = false, frame = 0;
function loop() { if (!running) { running = true; requestAnimationFrame(draw); } }
function draw(now) {
  if (gameView.hidden) { running = false; return; }
  requestAnimationFrame(draw);
  if (G.on && !G.paused) {
    G.left -= Math.min(1, (now - G.last) / 1000); G.last = now;
    const s = Math.ceil(G.left); if (s !== G.shown) { G.shown = s; hud(); if (s <= 10 && s > 0) sound.play('tick'); }
    if (G.left <= 0) lose();
  }
  if (frame++ % 2) return;
  const t = now / 1000; let used = 1 - clamp(G.left / G.limit); if (G.calm) used *= 1 - clamp((now - G.calm - 500) / 900);
  const heat = clamp((.35 - (1 - used)) / .35), hot = used > .75 && !G.calm;
  if (hot !== gameView.classList.contains('hot')) { gameView.classList.toggle('hot', hot); if (hot) sound.speed(1.06); }
  if (!G.over) dragon.style.transform = `scale(${.6 + heat * .2})`; else if (!dragon.classList.contains('gone')) dragon.style.transform = `scale(${G.calm ? .74 : .92})`;
  $('heat').style.opacity = .05 + .6 * used ** 2; $('sand').setAttribute('transform', `translate(0 ${-22 * (1 - used) + 0}) scale(1 ${1 - used})`);
  back.clearRect(0, 0, 390, 844); front.clearRect(0, 0, 390, 844);
  for (let i = 0; i < 30; i++) {
    const v = (rnd(i) + t * (.12 + heat * .08)) % 1; back.globalAlpha = Math.sin(v * 3.14) * .8; back.fillStyle = (heat > .1 ? ['#ffb347', '#ff6a2a'] : ['#b7ff6a', '#e39bff'])[i % 2];
    back.beginPath(); back.arc(rnd(i + 40) * 390 + Math.sin(t + i) * 8, 844 - v * 860, 1 + rnd(i + 8) * 2.4, 0, 7); back.fill();
  }
  back.globalAlpha = 1;
  const high = 10 + used ** 1.3 * 200; flames(back, t, high, 1, 846); flames(front, t + 3, high * .3, 5, 850);
  if (G.flood) { const k = clamp((now - G.flood) / 850), base = 850 - k * k * 1010; flames(front, t, 90 + k * 170, 5, base); front.fillStyle = '#ffd24a'; front.fillRect(0, base + 58, 390, 1100); }
  if (G.stars) {
    const u = (now - G.stars.t) / 1000, cy = G.top + G.L.rows * G.L.cell / 2, fade = G.stars.hit ? 1 - clamp((now - G.stars.hit) / 600) : 1;
    back.fillStyle = '#fff0a0'; back.globalAlpha = .2 * fade * clamp(u * 3);
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283 + u * .4; back.beginPath(); back.moveTo(195, cy); back.lineTo(195 + Math.cos(a - .085) * 800, cy + Math.sin(a - .085) * 800); back.lineTo(195 + Math.cos(a + .085) * 800, cy + Math.sin(a + .085) * 800); back.fill(); }
    back.globalAlpha = 1;
    for (let i = 0; i < 24; i++) { const v = (u * .8 + rnd(i)) % 1; star(front, rnd(i + 9) * 390, 300 + rnd(i + 20) * 380 - v * 70, .4 + rnd(i), v * 3, Math.sin(v * 3.14) * fade, '#fff6c0'); }
    if (G.stars.hit) { const h = (now - G.stars.hit) / 1000; for (let i = 0; i < 44; i++) { const v = (h - rnd(i) * .5) / .55; if (v > 0 && v < 1) star(front, 195 + Math.cos(i * 2.1) * v * 180, G.top - 68 + Math.sin(i * 2.1) * v * 160, 1.7 * (1 - v) + .3, v * 4, 1 - v, '#fff2a0'); } }
  }
}

/* ---------- menu ---------- */
const PLAY = '<svg class="go" viewBox="-22 -22 44 44"><circle r="22" fill="url(#gold)"/><path d="M-7-11 11 0-7 11Z" fill="#5a1a30" stroke="#5a1a30" stroke-width="3" stroke-linejoin="round"/></svg>';
const LOCK = '<svg class="go" viewBox="-22 -24 44 44"><path d="M-9-2V-9A9 9 0 0 1 9-9V-2" stroke="#b9b2dc" stroke-width="5" fill="none"/><rect x="-14" y="-4" width="28" height="22" rx="5" fill="#b9b2dc"/><circle cy="5" r="3.500" fill="#211a45"/><path d="M0 6V12" stroke="#211a45" stroke-width="3"/></svg>';
function openMenu(opened) {
  show('menu'); unflash(); sound.music('giostra', .85); sound.speed(1);
  $('levels').innerHTML = LEVELS.map((L, i) => {
    const open = i < save.open, best = save.best[i];
    return `<button class="lv ${open ? '' : 'locked'} ${opened === i ? 'opened' : ''}" data-i="${i}" ${open ? '' : `aria-label="Livello ${L.name}, bloccato"`}><span class="n ${L.skin}">${L.name}</span><span><b>Livello ${L.name}</b><small>${L.cols * L.rows - 1} tessere · ${L.time / 60} minuti</small></span>${open ? PLAY : LOCK}${best ? `<i>Record ${mmss(best)}</i>` : ''}</button>`;
  }).join('');
  if (opened) setTimeout(() => sound.play('unlock'), 250);
}
$('levels').addEventListener('click', e => {
  const b = e.target.closest('.lv'); if (!b) return; const i = +b.dataset.i;
  if (i >= save.open) { sound.play('no'); return panel(`<h2>Livello ${LEVELS[i].name}</h2><p>Si apre quando vinci il livello ${LEVELS[i - 1].name}.</p><button class="mid" data-do="close">Ho capito</button>`); }
  sound.play('button'); enter(i);
});
async function enter(i) {
  shut(); sound.music('torneo', .5); let how = 'end'; bonus = 0;
  if (i === 0 && !save.intro) { how = await playFilm('apertura', { dodge: DODGE }); save.intro = true; store(); }
  // the puzzle in this film has 15 tiles, so the larger levels stop before it appears
  if (how === 'end') await playFilm('incantesimo', { until: i ? 6.35 : Infinity, first: i > 0 || !!save.intro });
  await flash(160); sound.hush(); startLevel(i);
}
async function story(names) {
  shut(); bonus = 0; sound.music(names[0] === 'sconfitta' ? null : names[0] === 'vittoria' ? 'giostra' : 'torneo', .5);
  for (const n of names) if (await playFilm(n, { until: n === 'prigioniera' ? 12.6 : Infinity, dodge: n === 'apertura' ? DODGE : null }) === 'skip') break;
  bonus = 0; sound.hush(); openMenu();
}
const tracks = () => Object.entries(TRACKS).map(([k, [, , name, mood]]) => `<button class="opt" data-do="track" data-arg="${k}" aria-pressed="${save.track === k}">${name}<span>${mood}</span></button>`).join('');
function audioPanel() {
  panel(`<h2>Audio</h2><button class="opt" data-do="music" aria-pressed="${save.music}">Musica<span>${save.music ? 'accesa' : 'spenta'}</span></button><button class="opt" data-do="sfx" aria-pressed="${save.sfx}">Effetti sonori<span>${save.sfx ? 'accesi' : 'spenti'}</span></button><h3>Musica del rompicapo</h3>${tracks()}<button class="mid" data-do="close">Fatto</button>`);
}
const inGame = () => !gameView.hidden;
const ACTIONS = {
  close() { shut(); if (inGame()) resume(); else if (!$('menu').hidden) sound.music('giostra', .85); if (inGame()) sound.music(save.track, 1); },
  resume() { ACTIONS.close(); }, restart() { shut(); startLevel(G.index); }, menu() { shut(); G.id++; G.on = false; openMenu(); },
  level(i) { enter(+i); }, audio: audioPanel,
  music() { save.music = !save.music; store(); sound.volumes(); audioPanel(); }, sfx() { save.sfx = !save.sfx; store(); sound.volumes(); audioPanel(); },
  track(k) { save.track = k; save.music = true; store(); sound.music(k, 1); audioPanel(); },
  story(n) { story(n.split(',')); },
};
$('audioBtn').onclick = () => { sound.play('button'); audioPanel(); };
$('helpBtn').onclick = () => { sound.play('button'); panel('<h2>Come si gioca</h2><p>Rimetti le tessere in ordine, da sinistra a destra e dall\'alto in basso, con lo spazio vuoto in fondo.</p><p>Tocca una tessera sulla stessa riga o colonna dello spazio vuoto: scivola, insieme a quelle in mezzo. Il bordo dorato segna le tessere al posto giusto.</p><p>Fai presto: più il tempo scade, più salgono le fiamme.</p><button class="mid" data-do="close">Ho capito</button>'); };
$('storyBtn').onclick = () => { sound.play('button'); panel(`<h2>Storia</h2><button class="opt" data-do="story" data-arg="apertura,incantesimo">L'arrivo e l'incantesimo</button><button class="opt" data-do="story" data-arg="vittoria,bacio" ${save.won ? '' : 'disabled'}>La vittoria${save.won ? '' : '<span>vinci un livello</span>'}</button><button class="opt" data-do="story" data-arg="sconfitta,prigioniera" ${save.lost ? '' : 'disabled'}>La sconfitta${save.lost ? '' : '<span>perdi una partita</span>'}</button><button class="mid" data-do="close">Chiudi</button>`); };

openMenu();
(async () => {
  // the next films to be needed come first
  for (const n of ['menu', 'apertura', 'incantesimo', 'sconfitta', 'prigioniera', 'vittoria', 'bacio']) {
    try { const url = await film(n); if (n === 'menu') { $('menuFilm').src = url; if (!$('menu').hidden) $('menuFilm').play().catch(() => {}); } } catch {}
  }
  for (const f of ['suoni.mp3', ...Object.values(TRACKS).map(t => t[0])]) fetchFile(f).catch(() => {});
})();
