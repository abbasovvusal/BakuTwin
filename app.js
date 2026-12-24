{
'use strict';
const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const nf = n => Math.round(n).toString().replace(/\B(?=(\d{3})+$)/g, ' ');
const hm = h => { const m = Math.floor(h * 60 + .01) % 1440; return String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const cv = [$('c0'), $('c1'), $('c2'), $('c3')], cx = cv.map(c => c.getContext('2d'));
const get = async f => { const r = await fetch('data/' + f + '.json'); if (!r.ok) throw Error(f); return r.json(); };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SIG = ['#12b347', '#ffbe0b', '#e4002b'];
let microSet = new Set(), layers = { bus: true, micro: true, jam: true }, jamK = 'm', openBus = false, sim, raw, view = { x: 0, y: 0, k: .1 }, W = 0, H = 0, D = 1, col = {}, base = true, play = !calm, rate = 3, frac = 0, last = 0, tT = 0, uT = 0, sel = null, hi = null, sigs = [], cur = 0, acts = [], actId = 0, preset = 'morning', date = today(), time = '08:00', busy = 0, streets, water, places, labels, jobs = [], full = .05;
let mode = 'plan', start = null, ends = null, diff = null, minutes = 10, count = 30, avenues = [], rankIds = [];
function today() { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }
const HOUR = { morning: 8, day: 13, evening: 18, night: 3 };
// Qeyri-iş günləri. Ramazan və Qurban tarixləri il üzrə dəyişir.
const FIXED = ['01-01', '01-02', '01-20', '03-08', '03-20', '03-21', '03-22', '03-23', '03-24', '05-09', '05-28', '06-15', '06-26', '11-08', '11-09', '12-31'];
const MOVING = ['2025-03-30', '2025-03-31', '2025-06-06', '2025-06-07', '2026-03-20', '2026-03-21', '2026-05-27', '2026-05-28', '2027-03-10', '2027-03-11', '2027-05-17', '2027-05-18'];
// Gün növünün tələbə təsiri. Ölçülmüş rəqəm deyil, fərziyyədir.
function dayInfo(iso) {
  const d = new Date(iso + 'T12:00'), w = d.getDay(), md = iso.slice(5), hol = FIXED.includes(md) || MOVING.includes(iso);
  const name = ['Bazar', 'Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə'][w];
  let type = 'iş günü', f = 1, rest = false;
  if (hol) type = 'bayram və ya qeyri-iş günü', f = .6, rest = true;
  else if (w === 0) type = 'istirahət günü', f = .7, rest = true;
  else if (w === 6) type = 'istirahət günü', f = .82, rest = true;
  else if (w === 5) f = 1.05;
  if (md >= '06-15' && md < '09-15') type += ', yay', f *= .85;
  return { name, type, f: Math.round(f * 100) / 100, rest };
}
const warm = {}, set = { demand: 100, guided: 60, cycle: 90, adaptive: false };

/* ---------- xəritə ---------- */
function colors() {
  const p = document.createElement('i'); document.body.append(p);
  for (const n of ['sea', 'land', 'street', 'case', 'b0', 'b1', 'b2', 'b3', 'car', 'taxi', 'bus', 'truck', 'better', 'ink', 'mute', 'act', 'bg', 'sealbl']) { p.style.color = `var(--${n})`; col[n] = getComputedStyle(p).color; }
  p.remove(); base = true; tT = 0;
}
function size() {
  const r = $('map').getBoundingClientRect(); W = r.width; H = r.height; D = Math.min(devicePixelRatio || 1, 2);
  for (const c of cv) { c.width = W * D; c.height = H * D; } full = Math.min(W / 88500, H / 53500); base = true; tT = 0;
}
const world = c => c.setTransform(view.k * D, 0, 0, view.k * D, (W / 2 - view.x * view.k) * D, (H / 2 - view.y * view.k) * D);
const clear = c => { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); };
const sx = x => (x - view.x) * view.k + W / 2, sy = y => (y - view.y) * view.k + H / 2;
const seen = (e, m = 40) => sx(e.bx1) > -m && sx(e.bx0) < W + m && sy(e.by1) > -m && sy(e.by0) < H + m;
const FONT = '"Sofia Sans Semi Condensed","Segoe UI",sans-serif';
const laneW = e => Math.max(e.q.length * 3.4, ([4.2, 3.6, 3, 2.3, 1.7][e.cls] - (e.link ? .8 : 0)) * Math.min(1.5, .55 + view.k * 3) / view.k);

function drawBase() {
  const c = cx[0]; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = col.land; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  world(c); c.fillStyle = col.sea; c.fill(water, 'evenodd');
  if (view.k > .07 && streets) { c.strokeStyle = col.street; c.lineCap = 'round'; c.lineWidth = Math.max(4.5, .8 / view.k); for (const t of streets) { const m = 900 * view.k; if (sx(t.x * 2500 + 2500) < -m || sx(t.x * 2500) > W + m || sy(t.y * 2500 + 2500) < -m || sy(t.y * 2500) > H + m) continue; c.stroke(t.path ||= tile(t.l)); } }
  c.lineCap = 'butt'; c.strokeStyle = col.case; c.lineJoin = 'round';
  for (const e of sim.E) if (seen(e) && !small(e)) { c.lineWidth = laneW(e) + 2.4 * Math.min(1, view.k * 14) / view.k; c.stroke(e.path); }
  base = false;
}
function tile(L) { const p = new Path2D(); for (const l of L) { let x = l[0], y = l[1]; p.moveTo(x / 2, y / 2); for (let k = 2; k < l.length; k += 2) { x += l[k]; y += l[k + 1]; p.lineTo(x / 2, y / 2); } } return p; }
const small = e => view.k < .022 && e.cls > 3 || view.k < .04 && e.link;   // uzaqdan yalnız əsas yollar
const LANES = .12; // zolaqlar yalnız yaxınlaşdırdıqda: uzaqdan əsas olan tıxac rəngləridir
function drawTraffic() {
  const c = cx[1]; clear(c); world(c); c.lineJoin = 'round'; c.lineCap = view.k < .3 ? 'round' : 'butt';
  if (mode === 'diff' && diff) { drawDiff(c); drawText(cx[3]); return; }
  const bins = [[], [], [], []];
  for (const e of sim.E) if (seen(e) && !small(e) && !sim.closed.has(e.i)) { const r = e.vs / e.vf; bins[r > .68 || !e.n ? 0 : r > .45 ? 1 : r > .24 ? 2 : 3].push(e); }
  if (layers.jam) { const J = raw.jams.find(j => j.k === jamK); c.strokeStyle = '#d312a6'; c.globalAlpha = .5; c.lineCap = 'round'; for (const it of J.items) for (const i of it.e) { const e = sim.E[i]; if (seen(e)) { c.lineWidth = laneW(e) + 11 / view.k; c.stroke(e.path); } } c.globalAlpha = 1; c.lineCap = view.k < .3 ? 'round' : 'butt'; }
  bins.forEach((b, i) => { c.strokeStyle = col['b' + i]; for (const e of b.sort((p, q) => p.lv - q.lv || q.cls - p.cls)) { c.lineWidth = laneW(e); c.stroke(e.path); } });
  // Zolaqlar: avtobus (bütöv) və velo/skuter (qırıq) xətt yolun sağ kənarında
  if (view.k >= LANES) { c.lineCap = 'butt';
    if (layers.micro) { c.strokeStyle = '#1fbf5b'; c.setLineDash([6 / view.k, 4 / view.k]); c.lineWidth = 3 / view.k; for (const i of microSet) { const e = sim.E[i]; if (seen(e)) c.stroke(e.right ||= side(e, -1)); } c.setLineDash([]); }
    if (layers.bus) { c.strokeStyle = '#8b2be2'; c.setLineDash([6 / view.k, 4 / view.k]); c.lineWidth = 3.4 / view.k; for (const e of sim.E) if (e.bus && seen(e)) c.stroke(e.left ||= side(e, 1)); c.setLineDash([]); } }
  if (hi) { c.strokeStyle = col.ink; for (const e of hi) { c.lineWidth = laneW(e) + 5 / view.k; c.globalAlpha = .45; c.stroke(e.path); } c.globalAlpha = 1; }
  if (sel) { c.strokeStyle = col.ink; c.lineWidth = laneW(sel) + 6 / view.k; c.stroke(sel.path); c.strokeStyle = col.bg; c.lineWidth = laneW(sel); c.stroke(sel.path); }
  c.lineCap = 'butt';
  for (const i of sim.closed) { const e = sim.E[i], w = laneW(e) + 2 / view.k; c.strokeStyle = col.bg; c.lineWidth = w; c.stroke(e.path); c.strokeStyle = col.act; c.setLineDash([7 / view.k, 5 / view.k]); c.stroke(e.path); c.setLineDash([]); }
  drawText(cx[3]);
}
// Fərq xəritəsi: ssenaridə itirilən vaxtın cari vəziyyətə nisbətən dəyişməsi
function drawDiff(c) {
  c.strokeStyle = col.street; for (const e of sim.E) if (seen(e) && !small(e)) { c.lineWidth = laneW(e); c.stroke(e.path); }
  for (const [e, w, bad] of diff.edges) if (seen(e)) { c.strokeStyle = bad ? col.b3 : col.better; c.lineWidth = laneW(e) + (1.5 + 5 * w) / view.k; c.stroke(e.path); }
  c.lineCap = 'butt';
}
// Yolun mərkəz xəttindən sürüşdürülmüş yol (hər k üçün sabit, metrlə)
function side(e, dir) { const p = new Path2D(), n = e.x.length, d = e.off + dir * (e.q.length * 1.7 + (dir > 0 ? .5 : 3)); for (let k = 0; k < n; k++) { const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), h = Math.atan2(e.y[b] - e.y[a], e.x[b] - e.x[a]); p[k ? 'lineTo' : 'moveTo'](e.x[k] - Math.sin(h) * d, e.y[k] + Math.cos(h) * d); } return p; }
// İşıqfor: dayanacaq xəttində küçəyə perpendikulyar, işığın rəngində
function drawSignals(c) {
  const k = view.k, picked = new Set(sigs.map(s => s.j.id + 1));
  if (k <= .045 && !picked.size) return;
  c.lineCap = 'butt';
  for (const e of sim.E) {
    if (!e.sig || !seen(e) || sim.closed.has(e.i) || k <= .045 && !picked.has(e.sig)) continue;
    const [x, y, a] = at(e, Math.max(0, e.len - Math.min(4, e.len * .2))), o = e.one ? 0 : e.off, h = Math.max(laneW(e) / 2 + 1.5 / k, 6 / k), nx = -Math.sin(a), ny = Math.cos(a), t = Math.max(.8, 2.5 / k);
    for (const [col_, wd] of [[col.ink, t + 1.3 / k], [SIG[sim.light(e)], t]]) { c.strokeStyle = col_; c.lineWidth = wd; c.beginPath(); c.moveTo(x + nx * (o - h), y + ny * (o - h)); c.lineTo(x + nx * (o + h), y + ny * (o + h)); c.stroke(); }
  }
}
function drawText(c) {
  clear(c);
  c.setTransform(D, 0, 0, D, 0, 0); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  sigs.forEach((s, i) => { if (i !== cur) dot(s, i); }); if (sigs[cur]) dot(sigs[cur], cur);
  function dot(s, i) { const x = sx(s.x) - 22, y = sy(s.y) - 26, on = i === cur, r = on ? 14 : 11; c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = on ? col.act : s.j.g ? col.bg : col.ink; c.fill(); c.lineWidth = 2; c.strokeStyle = s.j.g ? col.act : col.bg; c.stroke(); c.fillStyle = on ? col.bg : s.j.g ? col.ink : col.bg; c.font = `700 ${on ? 16 : 13}px ${FONT}`; c.fillText(i + 1, x, y + 1); }
  const box = sigs.map(s => [sx(s.x) - 22, sy(s.y) - 26, 13, 13]), ok = (x, y, w, h) => { if (x + w < 0 || x - w > W || y + h < 0 || y - h > H) return false; for (const b of box) if (Math.abs(b[0] - x) < b[2] + w && Math.abs(b[1] - y) < b[3] + h) return false; box.push([x, y, w, h]); return true; };
  const put = (t, x, y, a, fill, halo) => { c.save(); c.translate(x, y); c.rotate(a); c.strokeStyle = halo; c.lineWidth = 4; if (halo) c.strokeText(t, 0, 0); c.fillStyle = fill; c.fillText(t, 0, 0); c.restore(); };
  c.font = `600 ${view.k > .12 ? 24 : 18}px ${FONT}`; { for (const [n, X, Y, lo, hi] of [['Bakı buxtası', 1500, 4000, .03, 9], ['Xəzər dənizi', 26000, 13000, 0, 9], ['Xəzər dənizi', 12000, -27500, 0, 9]]) { const x = sx(X), y = sy(Y); if (view.k > lo && view.k < hi && ok(x, y, 70, 14)) put(n, x, y, 0, col.sealbl); } }
  if (view.k < .4) { c.font = `700 ${view.k > .1 ? 17 : 15}px ${FONT}`; for (const p of places) { if (view.k < p.min || p.n === 'Bakı' && view.k > .05) continue; const x = sx(p.x), y = sy(p.y); if (ok(x, y, c.measureText(p.n).width / 2 + 5, 11)) put(p.n, x, y, 0, col.ink, col.land); } }
  if (view.k > .16) { c.font = `600 14px ${FONT}`; for (const l of labels) { const x = sx(l.x), y = sy(l.y); if (x < 0 || y < 0 || x > W || y > H) continue; const w = l.w ||= c.measureText(l.t).width; if (w > l.len * view.k) continue; const ca = Math.abs(Math.cos(l.a)), sa = Math.abs(Math.sin(l.a)); if (ok(x, y, w / 2 * ca + 9, w / 2 * sa + 9)) put(l.t, x, y, l.a, col.ink, col.bg); } }
}
function at(e, s) { let k = 1; const d = e.d, n = d.length - 1; while (k < n && d[k] < s) k++; const t = Math.min(1, Math.max(0, (s - d[k - 1]) / (d[k] - d[k - 1] || 1))); return [e.x[k - 1] + (e.x[k] - e.x[k - 1]) * t, e.y[k - 1] + (e.y[k] - e.y[k - 1]) * t, Math.atan2(e.y[k] - e.y[k - 1], e.x[k] - e.x[k - 1])]; }
// Avtomobilin ekrandakı yeri: addımlar arasında interpolyasiya, kəsişmədə bir yoldan o birinə hamar keçid
function lat(e, y) { return (y - (e.q.length - 1) / 2) * (laneW(e) / e.q.length) + (e.one ? 0 : e.off); }
function onRoad(e, s, y) { const [x, z, a] = at(e, s), o = lat(e, y); return [x - Math.sin(a) * o, z + Math.cos(a) * o, a]; }
function place(v, e, s, y) {
  const f = v.from != null && s < 12 ? sim.E[v.from] : null;
  if (s < 0) return f ? onRoad(f, f.len + s, v.fy) : onRoad(e, 0, y);
  const p = onRoad(e, s, y); if (!f) return p;
  const q = onRoad(f, f.len, v.fy), t = s / 12, m = t * t * (3 - 2 * t), x = q[0] + Math.cos(q[2]) * s, z = q[1] + Math.sin(q[2]) * s;
  return [x + (p[0] - x) * m, z + (p[1] - z) * m, p[2]];
}
function drawCars() {
  const c = cx[2]; clear(c); if (mode === 'diff') return; world(c);
  const k = view.k, big = k > .45, g = Math.max(1, 2.1 / (k * 4.4)), wid = Math.max(1.9, Math.min(1.7, 1 + k * 7) / k), back = Sim.DT * (1 - frac), B = { car: new Path2D(), taxi: new Path2D(), bus: new Path2D(), truck: new Path2D() };
  if (k > .055) for (const e of sim.E) {
    if (!seen(e)) continue;
    for (const q of e.q) for (const v of q) {
      if (v.inc) continue;
      const s = Math.min(e.len, v.s - v.v * back), y = v.py == null ? v.y : v.py + (v.y - v.py) * frac;
      // gövdənin istiqaməti ön və arxa nöqtədən: döngədə tədricən dönür
      const h = place(v, e, s, y), t = place(v, e, s - v.len, y), dx = h[0] - t[0], dy = h[1] - t[1], d = Math.hypot(dx, dy), a = d > .5 ? Math.atan2(dy, dx) : h[2];
      const X = (h[0] + t[0]) / 2, Y = (h[1] + t[1]) / 2, L = v.len;
      if (big) {
        c.save(); c.translate(X, Y); c.rotate(a);
        c.fillStyle = col[v.type]; c.beginPath(); c.roundRect(-L / 2, -wid / 2, L, wid, Math.min(.6, wid / 3)); c.fill();
        c.fillStyle = col.bg; c.globalAlpha = .6;
        if (v.type === 'bus') c.fillRect(-L / 2 + .8, -wid / 2 + .35, L - 2.6, wid - .7); else c.fillRect(L / 2 - (v.type === 'truck' ? 1.6 : 2), -wid / 2 + .22, .75, wid - .44);
        c.globalAlpha = 1;
        if (v.br) { c.fillStyle = '#ff2b2b'; c.fillRect(-L / 2, -wid / 2 + .1, .45, .45); c.fillRect(-L / 2, wid / 2 - .55, .45, .45); }
        c.restore();
      } else { const l = L * g / 2, ux = Math.cos(a) * l, uy = Math.sin(a) * l, p = B[v.type]; p.moveTo(X - ux, Y - uy); p.lineTo(X + ux, Y + uy); }
    }
  }
  if (!big) { c.lineWidth = wid; for (const t in B) { c.strokeStyle = col[t]; c.stroke(B[t]); } }
  drawSignals(c);
  c.setTransform(D, 0, 0, D, 0, 0); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 18px ${FONT}`;
  for (const [i, b] of sim.incidents) { const e = sim.E[i], p = at(e, b.s), x = sx(p[0]), y = sy(p[1]); c.beginPath(); c.moveTo(x, y - 15); c.lineTo(x + 16, y + 12); c.lineTo(x - 16, y + 12); c.closePath(); c.lineJoin = 'round'; c.lineWidth = 6; c.strokeStyle = col.act; c.stroke(); c.fillStyle = col.bg; c.fill(); c.fillStyle = col.ink; c.fillText('!', x, y + 3); }
}
function paint(t) { if (base) { drawBase(); tT = 0; } if (t - tT > 400 || !tT) { drawTraffic(); tT = t; } drawCars(); }

/* ---------- xəritədə hərəkət ---------- */
function zoom(f, px = W / 2, py = H / 2) { const x = view.x + (px - W / 2) / view.k, y = view.y + (py - H / 2) / view.k; view.k = Math.min(6, Math.max(full * .7, view.k * f)); view.x = x - (px - W / 2) / view.k; view.y = y - (py - H / 2) / view.k; moved(); }
function moved() { view.x = Math.max(-39000, Math.min(48300, view.x)); view.y = Math.max(-30500, Math.min(22200, view.y)); base = true; }
function fit(es) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const e of es) { a = Math.min(a, e.bx0); b = Math.max(b, e.bx1); c = Math.min(c, e.by0); d = Math.max(d, e.by1); } view.x = (a + b) / 2; view.y = (c + d) / 2; view.k = Math.min(.9, Math.max(full, Math.min(W / (b - a + 200), H / (d - c + 200)) * .85)); moved(); }
const P = new Map(); let drag = 0, dist0 = 0;
const pos = e => { const r = cv[2].getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
cv[2].addEventListener('pointerdown', e => { cv[2].setPointerCapture(e.pointerId); if (!P.size) drag = 0; P.set(e.pointerId, pos(e)); dist0 = 0; });
cv[2].addEventListener('pointermove', e => {
  if (!P.has(e.pointerId)) return; const o = P.get(e.pointerId), n = pos(e); P.set(e.pointerId, n);
  if (P.size === 1) { drag += Math.hypot(n[0] - o[0], n[1] - o[1]); if (drag > 5) { view.x -= (n[0] - o[0]) / view.k; view.y -= (n[1] - o[1]) / view.k; moved(); } }
  else { drag = 99; const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (dist0) zoom(d / dist0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); dist0 = d; }
});
const up = e => { if (P.delete(e.pointerId) && e.type === 'pointerup' && drag <= 5 && sim) pick(...pos(e)); dist0 = 0; };
cv[2].addEventListener('pointerup', up); cv[2].addEventListener('pointercancel', up);
cv[2].addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)), ...pos(e)); }, { passive: false });
cv[2].addEventListener('keydown', e => { const m = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key]; if (m) { view.x += m[0] / view.k; view.y += m[1] / view.k; moved(); e.preventDefault(); } else if (e.key === '+' || e.key === '=') zoom(1.4); else if (e.key === '-') zoom(1 / 1.4); else if (e.key === ' ') { e.preventDefault(); $('play').click(); } else if (e.key === 'Escape') pickEdge(null); });
$('zi').onclick = () => zoom(1.6); $('zo').onclick = () => zoom(1 / 1.6); $('zf').onclick = () => { view = { x: 4600, y: -4100, k: full }; moved(); };
function pick(px, py) {
  for (const s of sigs) if (Math.hypot(sx(s.x) - 22 - px, sy(s.y) - 26 - py) < 16) return pickEdge(sel, s.j.id);
  const x = view.x + (px - W / 2) / view.k, y = view.y + (py - H / 2) / view.k; let b = null, bd = 16 / view.k;
  for (const e of sim.E) { if (x < e.bx0 - bd || x > e.bx1 + bd || y < e.by0 - bd || y > e.by1 + bd) continue;
    for (let k = 1; k < e.x.length; k++) { const ax = e.x[k - 1], ay = e.y[k - 1], dx = e.x[k] - ax, dy = e.y[k] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), ex = x - ax - dx * t, ey = y - ay - dy * t, right = -dy * ex + dx * ey > 0;
      const d = Math.hypot(ex, ey) + (e.one || right ? 0 : 1 / view.k); if (d < bd) { bd = d; b = e; } } }
  pickEdge(b);
}
function pickEdge(e, jn) { sel = e; hi = null; sigs = e ? lights(e) : []; cur = Math.max(0, jn != null ? sigs.findIndex(s => s.j.id === jn) : near(e)); tT = 0; const r = $('road'); r.hidden = !e; if (!e) return;
  const inc = sim.incidents.has(e.i), cl = sim.closed.has(e.i);
  r.innerHTML = `<h3>${esc(title(e))}</h3><button class="x" aria-label="Bağla">×</button><p id="rs"></p><div id="sig"></div><div>${cl || inc ? '<button data-a="undo">Müdaxiləni götür</button>' : `<button data-a="close">Bu hissəni bağla</button>${e.name ? '<button data-a="street">Bütün küçəni bağla</button>' : ''}<button data-a="inc">Qəza yarat</button>${!e.bus && e.q.length > 1 ? '<button data-a="bus">Avtobus zolağı ayır</button>' : ''}`}${avenues.some(a => a.n === e.name) ? '<button data-a="wave">Yaşıl dalğa qur</button>' : ''}</div>`;
  sigCard(); roadInfo(); }
const KIND = ['Magistral', 'Sürətli yol', 'Əsas küçə', 'Küçə', 'Yerli küçə'], title = e => e.name || (e.link ? 'Birləşdirici yol' : KIND[e.cls]);
/* ---------- işıqforlar ---------- */
// Seçilmiş küçənin bütün işıqforları, küçə boyu sıra ilə
function lights(e) {
  const m = new Map(); for (const x of [e, ...(e.name ? named(e.name) : [])]) if (x.sig && !m.has(x.sig)) m.set(x.sig, x);
  const a = [...m.values()].map(x => { const j = sim.J[x.sig - 1], me = title(e), o = [...new Set([...j.ph[1 - x.ph], ...j.ph[x.ph]].map(y => y.name))].filter(n => n && n !== e.name); return { e: x, j, me, x: j.x, y: j.y, ped: !j.ph[1 - x.ph].length, cross: o[0] || '' }; });
  const X = a.map(s => s.x), Y = a.map(s => s.y), h = Math.max(...X) - Math.min(...X) > Math.max(...Y) - Math.min(...Y);
  return a.sort((p, q) => h ? p.x - q.x : p.y - q.y);
}
function near(e) { if (!e) return 0; const n = e.x.length - 1; let b = 0, bd = 1e9; sigs.forEach((s, i) => { const d = s.e === e ? -1 : Math.hypot(s.x - e.x[n], s.y - e.y[n]); if (d < bd) { bd = d; b = i; } }); return b; }
const sigName = s => s.cross ? s.cross + ' ilə kəsişmə' : s.ped ? 'Piyada keçidi' : 'Kəsişmə';
function sigCard() {
  const d = $('sig'); if (!d) return; if (!sigs.length) { d.innerHTML = '<p>Bu yolda işıqfor yoxdur.</p>'; return; }
  const s = sigs[cur], g = sim.greens(s.j), p = s.e.ph;
  d.innerHTML = `<label for="sj">İşıqfor <output>${cur + 1} / ${sigs.length}</output></label><select id="sj">${sigs.map((x, i) => `<option value="${i}"${i === cur ? ' selected' : ''}>${i + 1}. ${esc(sigName(x))}${x.j.g ? ' (dəyişdirilib)' : ''}</option>`).join('')}</select>
  <p id="sl"><i></i><span></span></p>
  <label for="ga"><span>Yaşıl: ${esc(s.me)}</span><output id="gaO"></output></label><input type="range" id="ga" min="5" max="120" value="${g[p]}">
  <label for="gb"><span>Yaşıl: ${esc(s.ped ? 'piyadalar' : s.cross || 'kəsişən yol')}</span><output id="gbO"></output></label><input type="range" id="gb" min="5" max="120" value="${g[1 - p]}">
  <button id="gr"${acts.some(x => x.sig === s.j.id) ? '' : ' hidden'}>Bu dəyişikliyi götür</button>`;
  sigOut();
  $('sj').onchange = () => { cur = +$('sj').value; const q = sigs[cur]; if (sx(q.x) < 20 || sx(q.x) > W - 20 || sy(q.y) < 20 || sy(q.y) > H - 20 || !$('road').hidden) { view.x = q.x; view.y = q.y + (W < 600 ? 0 : 60 / view.k); moved(); } sigCard(); roadInfo(); tT = 0; };
  $('ga').oninput = $('gb').oninput = () => { const v = [+$('ga').value, +$('gb').value]; setSig(s, p ? [v[1], v[0]] : v); $('gr').hidden = false; sigOut(); roadInfo(); };
  $('gr').onclick = () => { const a = acts.find(x => x.sig === s.j.id); if (a) drop(a.id); sigCard(); roadInfo(); $('sj').focus(); };
}
function sigOut() { $('gaO').textContent = $('ga').value + ' san'; $('gbO').textContent = $('gb').value + ' san'; }
function setSig(s, g) {
  const was = mode; begin(); sim.timing(s.j.id, g); const a = acts.find(x => x.sig === s.j.id) || { id: ++actId, ids: [], inc: -1, sig: s.j.id };
  acts = acts.filter(x => x !== a).concat(a); const p = s.e.ph; a.g = g; a.off = s.j.off; a.name = `İşıqfor: ${s.me}, ${sigName(s)} (${g[p]} / ${g[1 - p]} san)`; changed(); if (was !== 'plan') pickEdge(s.e, s.j.id);
}
function sigLive() { const s = sigs[cur], d = $('sl'); if (!d || !s) return; const l = sim.light(s.e); d.firstElementChild.style.background = `var(--${['b0', 'b1', 'act'][l]})`; d.lastElementChild.textContent = `İndi ${['yaşıl', 'sarı', 'qırmızı'][l]}, ${Math.max(0, Math.ceil(sim.left(s.e)))} san qalıb · dövr ${Math.round(sim.cycle(s.j))} san`; }
/* ---------- NİİM tıxac siyahıları və zolaqlar ---------- */
function jamList() {
  const J = raw.jams.find(j => j.k === jamK); press('jamwhen', jamK);
  for (const b of $('jamwhen').children) b.textContent = raw.jams.find(j => j.k === b.dataset.v).l;
  $('jamsrc').innerHTML = `<a href="${esc(J.u)}">NİİM-in siyahısı, ${esc(J.l)}</a>`;
  if ($('jamT').matches(':hover,:focus-within')) return;
  $('jamT').innerHTML = J.items.map((it, i) => { let a = 0, n = 0; for (const k of it.e) for (const q of sim.E[k].q) for (const v of q) if (!v.inc) { a += v.v; n++; } return `<li><button data-i="${i}"><span>${esc(it.n)}<small>${esc(it.d)}</small></span><b>${n > 2 ? Math.round(a / n * 3.6) + ' km/saat' : '–'}</b></button></li>`; }).join('');
}
$('jamT').onclick = e => { const b = e.target.closest('button'); if (!b || !sim) return; const it = raw.jams.find(j => j.k === jamK).items[b.dataset.i]; pickEdge(null); layers.jam = true; $('ljam').checked = true; fit(it.e.map(i => sim.E[i])); };
$('jamwhen').onclick = e => { const b = e.target.closest('button'); if (b && sim) { jamK = b.dataset.v; b.blur(); jamList(); tT = 0; save(); } };
for (const k of ['bus', 'micro', 'jam']) $('l' + k).onchange = () => { layers[k] = $('l' + k).checked; tT = 0; save(); };
$('obus').onchange = () => { begin(); openBus = $('obus').checked; if (sim) { sim.openBus(openBus); sim.E.forEach(e => e.left = e.right = null); changed(); } };
function laneInfo() {
  const L = raw.lanes, li = a => a.map(x => `<li><a href="${esc(L.src[x.s][1])}">${esc(x.n)}</a> <span>${esc(L.src[x.s][0])}</span></li>`).join('');
  $('busL').innerHTML = li(L.bus); $('microL').innerHTML = li(L.micro); $('obus').checked = openBus; for (const k in layers) $('l' + k).checked = layers[k];
}
function roadInfo() { sigLive(); if (sel && $('rs')) $('rs').textContent = sim.closed.has(sel.i) ? 'Bağlıdır' : `${sel.n ? 'Sürət ' + Math.round(sel.vs * 3.6) + ' km/saat' : 'Hazırda boşdur'} · ${sel.n || 0} avtomobil · saatda ${nf(sel.flow)} keçid`; }
$('road').onclick = ev => { const b = ev.target.closest('button'); if (!b) return; const e = sel, a = b.dataset.a;
  if (a === 'close') add('Bağlı: ' + title(e), [e.i, e.rev].filter(i => i >= 0));
  if (a === 'street') add('Bağlı: ' + e.name + ', bütün küçə', sim.E.filter(x => x.name === e.name).map(x => x.i));
  if (a === 'inc') add('Qəza: ' + title(e), [], e.i);
  if (a === 'wave') { $('wst').value = e.name; waveDirs(); pickEdge(null); $('wbox').open = true; $('wbox').scrollIntoView({ block: 'center' }); $('wgo').focus({ preventScroll: true }); return; }
  if (a === 'bus') { begin(); const ids = (e.name ? named(e.name) : [e]).filter(x => !x.bus && x.q.length > 1 && !x.link).map(x => x.i); if (ids.length) { sim.addBus(ids, true); sim.E.forEach(x => x.left = x.right = null); acts.push({ id: ++actId, ids: [], inc: -1, bus: ids, name: 'Avtobus zolağı: ' + title(e) + ' (bir zolaq avtobuslara)' }); changed(); } }
  if (a === 'undo') acts.filter(x => x.inc === e.i || x.ids.includes(e.i)).forEach(x => drop(x.id));
  pickEdge(null); };

/* ---------- müdaxilələr ---------- */
const CYCLE = 90;
// Ssenari = müdaxilələr + işıqfor və zolaq şərtləri. Cari vəziyyətdə bunların heç biri yoxdur.
const extras = () => [set.cycle !== CYCLE && ['cycle', `Ümumi işıqfor dövrü: ${set.cycle} san`], set.adaptive && ['adaptive', 'Ağıllı işıqfor'], openBus && ['obus', 'Avtobus zolaqları hamıya açıqdır']].filter(Boolean);
const planned = () => acts.length > 0 || extras().length > 0;
// Hər işıqfora ən son müdaxilənin vaxtı tətbiq olunur
function timings(list = acts) { const m = new Map(); for (const a of list) { if (a.sig != null) m.set(a.sig, [a.sig, a.g, a.off]); for (const t of a.tim || []) m.set(t[0], t); } return [...m.values()]; }
function config(on, list = acts) {
  return on ? { closed: [...new Set(list.flatMap(a => a.ids))], incidents: list.filter(a => a.inc >= 0).map(a => a.inc), timings: timings(list), opt: { cycle: set.cycle, adaptive: set.adaptive, openBus, added: [...new Set(list.flatMap(a => a.bus || []))] } }
    : { closed: [], incidents: [], timings: [], opt: { cycle: CYCLE, adaptive: false, openBus: false, added: [] } };
}
// Xəritədəki şəhəri cari vəziyyətə və ya ssenariyə keçirir; ardınca sim.load() çağırılmalıdır
function install(on) {
  const c = config(on);
  for (const i of sim.incidents.keys()) sim.E[i].inc = null;
  sim.incidents = new Map(c.incidents.map(i => [i, 1])); sim.closed = new Set(c.closed); sim.stale = true;
  Object.assign(sim.o, c.opt); sim.added = new Set(c.opt.added);
  sim.J.forEach((j, i) => j && sim.timing(i, null)); c.timings.forEach(t => sim.timing(...t));
  sim.E.forEach(e => e.left = e.right = null);
}
function begin() { if (!sim) return; if (mode !== 'plan') setMode('plan'); if (!planned()) start = sim.dump(); }
// Cari vəziyyət və ssenari eyni andan göstərilir: müqayisə hesablanıbsa, hər ikisinin sonundan
function setMode(m) {
  if (m === mode || busy || m === 'diff' && !diff) return;
  const was = mode; mode = m; pickEdge(null);
  if (!(was === 'diff' && shown === m)) { if (m !== 'diff') { install(m === 'plan'); sim.load(ends ? ends[m === 'plan' ? 1 : 0] : start, false); sim.log = [[sim.hour, sim.speed(), sim.n, 0]]; frac = 0; shown = m; } }
  modes(); stats(); tT = 0;
}
let shown = 'plan';
function modes() {
  const on = planned(); press('mode', on ? mode : 'now');
  for (const b of $('mode').children) b.disabled = b.dataset.v === 'plan' ? !on : b.dataset.v === 'diff' ? !diff : false;
  $('modeinfo').textContent = !on ? 'Xəritədə cari vəziyyətin modelidir. Aşağıdan ssenari qurun, sonra ikisini müqayisə edin.'
    : mode === 'now' ? `Xəritədə cari vəziyyət: ssenari tətbiq olunmayıb. ${ends ? 'Ssenari ilə eyni saatdan göstərilir.' : 'Ssenari silinməyib, geri keçə bilərsiniz.'}`
    : mode === 'diff' ? 'Xəritədə fərq: yaşıl yollarda itirilən vaxt azalıb, tünd qırmızı yollarda artıb. Xırda dəyişikliklər göstərilmir.'
    : 'Xəritədə ssenari tətbiq olunub.';
  document.documentElement.classList.toggle('diff', mode === 'diff');
}
$('mode').onclick = e => { const b = e.target.closest('button'); if (b && sim && planned()) setMode(b.dataset.v); };
function add(name, ids, inc = -1, more) { if (inc >= 0 && sim.incidents.has(inc)) return; begin(); acts.push({ id: ++actId, name, ids, inc, ...more }); if (ids.length) sim.close(ids, false); if (inc >= 0) sim.addIncident(inc); if (more?.tim) more.tim.forEach(t => sim.timing(...t)); changed(); }
function drop(id) {
  begin(); const a = acts.find(x => x.id === id); acts = acts.filter(x => x !== a);
  const keep = new Set(acts.flatMap(x => x.ids)), o = a.ids.filter(i => !keep.has(i)); if (o.length) sim.open(o, false);
  if (a.inc >= 0) sim.delIncident(a.inc);
  const left = new Map(timings().map(t => [t[0], t])); for (const i of [a.sig, ...(a.tim || []).map(t => t[0])]) if (i != null) sim.timing(...(left.get(i) || [i, null]));
  if (a.bus) sim.addBus(a.bus.filter(i => !acts.some(x => x.bus?.includes(i))), false);
  sim.E.forEach(e => e.left = e.right = null); changed();
}
function changed() {
  const li = (n, d) => `<li><span>${esc(n)}</span><button ${d} aria-label="${esc(n)}: götür">Götür</button></li>`, on = planned();
  $('acts').innerHTML = acts.map(a => li(a.name, `data-id="${a.id}"`)).join('') + extras().map(x => li(x[1], `data-x="${x[0]}"`)).join('');
  $('cmp').hidden = !on; $('nohit').hidden = $('ideas').hidden = on; stale(); tT = 0; save();
}
// Müqayisənin nəticəsi köhnəldi
function stale() { stopJobs(); ends = diff = null; $('res').textContent = ''; if (mode === 'diff') setMode('plan'); modes(); }
$('acts').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.x) { begin(); if (b.dataset.x === 'cycle') set.cycle = CYCLE; if (b.dataset.x === 'adaptive') set.adaptive = false; if (b.dataset.x === 'obus') { $('obus').checked = openBus = false; sim.openBus(false); } apply(); changed(); } else drop(+b.dataset.id); pickEdge(null); };
// Bütün ssenarini sil və başlanğıc ana qayıt
$('clear').onclick = () => { if (!sim || busy) return; pickEdge(null); const st = start; acts = []; set.cycle = CYCLE; set.adaptive = openBus = $('obus').checked = false; mode = shown = 'plan'; install(false); if (st) sim.load(st, false); start = null; sim.log = [[sim.hour, sim.speed(), sim.n, 0]]; apply(); changed(); stats(); };
const named = n => sim.E.filter(e => e.name === n), IDEAS = [
  ['Neftçilər prospekti bağlıdır', () => { const s = named('Neftçilər prospekti'); add('Bağlı: Neftçilər prospekti, bütün küçə', s.map(e => e.i)); fit(s); }],
  ['Heydər Əliyev prospektində qəza', () => { const e = named('Heydər Əliyev prospekti').filter(e => !e.link && e.lanes > 1).sort((a, b) => b.flow * Math.min(b.len, 200) - a.flow * Math.min(a.len, 200))[0]; add('Qəza: Heydər Əliyev prospekti', [], e.i); fit([e]); }]];
$('ideas').innerHTML = IDEAS.map((x, i) => `<button data-i="${i}">${x[0]}</button>`).join(''); $('ideas').onclick = e => { const b = e.target.closest('button'); if (b && sim) IDEAS[b.dataset.i][1](); };

function stopJobs() { jobs.forEach(w => w.terminate()); jobs = []; for (const [id, t] of BTN) { $(id).textContent = t; $(id).disabled = false; } $('prog').hidden = true; }
const BTN = ['go', 'wgo', 'wbest', 'ogo'].map(id => [id, $(id).textContent]);
$('stop').onclick = stopJobs;
// Worker-də hesablama: tasks = [[iş, parametrlər], ...], hamısı eyni başlanğıc andan
function compute(text, tasks, then) {
  stopJobs(); for (const [id] of BTN) $(id).disabled = true; $('prog').hidden = false;
  const pr = tasks.map(() => 0), out = [], show = () => { const p = pr.reduce((a, b) => a + b, 0) / tasks.length; $('ptext').textContent = `${text}: ${Math.round(p * 100)}%`; $('pbar').value = p; };
  const fail = () => { stopJobs(); $('res').textContent = 'Hesablama alınmadı. Yenidən cəhd edin.'; }; show();
  $('prog').scrollIntoView({ block: 'nearest' });
  tasks.forEach(([job, more], k) => {
    let w; try { w = new Worker('sim.js'); } catch { return fail(); } jobs.push(w); w.onerror = fail;
    w.onmessage = ({ data: d }) => { if (d.p) { pr[k] = d.p; show(); } if (d.r) { out[k] = d.r; if (tasks.every((_, i) => out[i])) { stopJobs(); then(out); } } };
    w.postMessage({ job, roads: raw.roads, signals: raw.signals, zones: raw.zones, cal: raw.cal, opt: { demand: sim.o.demand, guided: sim.o.guided, day: sim.o.day, bus: sim.o.bus }, minutes, state: start || sim.dump(), ...more });
  });
}
$('go').onclick = () => { if (!planned()) return; const h = start.hour; compute('Müqayisə hesablanır', [['compare', { plan: config(false) }], ['compare', { plan: config(true) }]], o => result(o, h)); };
$('mins').onclick = e => { const b = e.target.closest('button'); if (b) { minutes = +b.dataset.v; press('mins', minutes); if (sim) stale(); } };
const dec = (x, n = 1) => x.toFixed(n).replace('.', ','), sum = a => a.reduce((x, y) => x + y, 0);
function result([a, b], h) {
  ends = [a.end, b.end]; const E = sim.E, wait = r => { let l = 0, f = 0; for (const d of r.delays) if (d) l += d.rate, f += d.flow; return f ? l * 3600 / f : 0; };
  // Fərqin rəngi: + yaxşıdır, 1%-dən az fərq təsadüfi sayılır
  const row = (n, x, y, f, up) => { const p = x ? (y - x) / x * 100 : 0, c = Math.abs(p) < 1 ? '' : p > 0 === up ? 'good' : 'bad'; return `<tr><th scope="row">${esc(n)}</th><td>${f(x)}</td><td>${f(y)}</td><td class="${c}">${c ? (p > 0 ? '+' : '−') + Math.abs(p).toFixed(0) + '%' : '≈'}</td></tr>`; };
  let html = row('Tıxacda və işıqforda itən vaxt, maşın-saat', a.lost, b.lost, nf, false) + row('İşıqfora çatanda orta itki, san', wait(a), wait(b), dec, false) + row('Orta sürət, km/saat', a.speed, b.speed, dec, true) + row('Bitən səfər', a.done, b.done, nf, true);
  for (const w of acts.filter(x => x.cor)) {
    const own = new Set(w.cor.flatMap(c => c.e)), v = (r, c) => sum(c.e.map(i => r.sum.dist[i])) / Math.max(1, sum(c.e.map(i => r.sum.veh[i]))) * 3.6;
    html += `<tr><th colspan="4" class="sub">${esc(w.street)}</th></tr>` + w.cor.map(c => row(`Sürət, ${c.l}${c.on ? ' (dalğa)' : ''}`, v(a, c), v(b, c), dec, true)).join('');
    const cr = r => sum(w.tim.flatMap(t => sim.J[t[0]].zone.filter(i => !own.has(i)).map(i => r.sum.lost[i]))) / 3600; html += row('Kəsişən yollarda itən vaxt, maşın-saat', cr(a), cr(b), dec, false);
  }
  const p = (b.lost - a.lost) / a.lost * 100, st = new Map(); diff = { edges: [] };
  for (const e of E) {
    const x = a.sum.lost[e.i], y = b.sum.lost[e.i], d = (y - x) * 10 / minutes;
    if (e.name && !e.link) { const o = st.get(e.name) || [0, 0]; o[0] += x; o[1] += y; st.set(e.name, o); }
    // Hədlər eyni şəhərin iki təsadüfi hesablaması arasındakı fərqdən yuxarı seçilib
    if (Math.abs(d) > 400 && Math.abs(y - x) > .3 * Math.max(x, y)) diff.edges.push([e, Math.min(1, Math.abs(d) / 1500), d > 0]);
  }
  diff.edges.sort((x, y) => x[1] - y[1]);
  const S = [...st].map(([n, o]) => ({ n, d: (o[1] - o[0]) / 3600, p: o[0] ? (o[1] - o[0]) / o[0] * 100 : 100 })).filter(o => Math.abs(o.d) > 1.2 * Math.sqrt(minutes / 10)).sort((x, y) => x.d - y.d);
  const list = (t, L) => L.length ? `<h3>${t}</h3><ul>${L.map(o => `<li><button data-n="${esc(o.n)}"><span>${esc(o.n)}</span><b>${o.d > 0 ? '+' : '−'}${dec(Math.abs(o.d))} maşın-saat</b></button></li>`).join('')}</ul>` : '';
  $('res').innerHTML = `<p class="verdict">${Math.abs(p) < 1 ? 'Şəhər üzrə nəzərəçarpan fərq yoxdur' : `Ssenari şəhər üzrə itən vaxtı ${Math.abs(p).toFixed(0)}% ${p < 0 ? 'azaldır' : 'artırır'}`}</p>
  <table><tr><th>${hm(h)}–${hm(h + minutes / 60)}</th><th>Cari</th><th>Ssenari</th><th>Fərq</th></tr>${html}</table>${list('Ən çox yaxşılaşan küçələr', S.filter(o => o.d < 0).slice(0, 4))}${list('Ən çox pisləşən küçələr', S.filter(o => o.d > 0).reverse().slice(0, 4))}
  <p class="hint">«Fərq» düyməsi dəyişikliyi xəritədə göstərir. 1%-dən kiçik fərq (≈) təsadüfi ola bilər.</p>`;
  const m = mode; mode = ''; shown = ''; setMode(m === 'now' ? 'now' : 'plan'); $('mode').scrollIntoView({ block: 'nearest' });
}
$('res').onclick = e => { const b = e.target.closest('button'); if (b) { const m = mode; show(b.dataset.n); if (m === 'diff') hi = null; } };

/* ---------- yaşıl dalğa və optimallaşdırma ---------- */
const COMPASS = ['şərqə', 'cənub-şərqə', 'cənuba', 'cənub-qərbə', 'qərbə', 'şimal-qərbə', 'şimala', 'şimal-şərqə'], compass = d => COMPASS[(Math.round(Math.atan2(d[1], d[0]) / (Math.PI / 4)) + 8) % 8];
function waveInit() {
  const m = new Map(); for (const e of sim.E) if (e.sig && e.name && !e.link) (m.get(e.name) || m.set(e.name, new Set()).get(e.name)).add(e.sig);
  avenues = [...m].filter(x => x[1].size > 2).map(([n]) => ({ n, c: sim.corridor(n) })).map(a => ({ ...a, k: Math.max(0, ...a.c.map(c => c.sigs.length)) })).filter(a => a.k > 2).sort((a, b) => b.k - a.k || a.n.localeCompare(b.n, 'az'));
  $('wst').innerHTML = avenues.map(a => `<option value="${esc(a.n)}">${esc(a.n)} (${a.k} işıqfor)</option>`).join(''); waveDirs();
}
function waveDirs() {
  const a = avenues.find(x => x.n === $('wst').value); if (!a) return; const ok = a.c.map((c, i) => [c, i]).filter(x => x[0].sigs.length > 1);
  $('wdir').innerHTML = ok.map(([c, i]) => `<option value="${i}">${compass(c.dir)} doğru (${c.sigs.length} işıqfor)</option>`).join('') + (ok.length > 1 ? '<option value="2">Hər iki istiqamət</option>' : '');
}
$('wst').onchange = () => { waveDirs(); if (sim) { const n = $('wst').value; show(n); } };
$('wv').oninput = () => $('wvO').textContent = $('wv').value + ' km/saat'; $('wv').oninput();
function addWave(n, dir, kmh, w) {
  const a = avenues.find(x => x.n === n), old = acts.find(x => x.street === n), st = start; if (old) drop(old.id);
  const cor = a.c.filter(c => c.e.length > 1 && c.sigs.length > 1).map(c => ({ e: c.e, l: compass(c.dir) + ' doğru', on: dir === 2 || a.c[dir] === c }));
  add(`Yaşıl dalğa: ${n}, ${dir === 2 ? 'hər iki istiqamət' : compass(a.c[dir].dir) + ' doğru'} (${w.set.length} işıqfor, ${kmh} km/saat, dövr ${w.C} san)`, [], -1, { tim: w.set, cor, street: n }); if (old) start = st; show(n); $('go').click();
}
const waveIn = () => ({ n: $('wst').value, dir: +$('wdir').value, kmh: +$('wv').value, C: +$('wc').value || null });
$('wgo').onclick = () => { if (!sim || busy) return; const { n, dir, kmh, C } = waveIn(), a = avenues.find(x => x.n === n), w = sim.wave(a.c, dir, kmh, C || (dir === 2 ? null : CYCLE)); if (w) addWave(n, dir, kmh, w); };
$('wbest').onclick = () => {
  if (!sim || busy) return; const { n, dir } = waveIn(), rest = acts.filter(x => x.street !== n);
  compute('5 variant sınanır', [['wave', { plan: config(true, rest), name: n, dir }]], ([r]) => {
    if (r.rate > r.base * .98) { $('res').textContent = `${n}: sınanan 5 variantın heç biri bu saatda itkini azaltmadı. Ssenariyə əlavə edilmədi.`; $('cmp').hidden = false; return; }
    $('wv').value = r.kmh; $('wv').oninput(); $('wc').value = r.cycle; addWave(n, dir, r.kmh, { set: r.set, C: r.cycle });
  });
};
$('oscope').onclick = e => { const b = e.target.closest('button'); if (b) { count = +b.dataset.v; press('oscope', count); } };
$('ogo').onclick = () => {
  if (!sim || busy) return; const rest = acts.filter(x => !x.auto), skip = timings(rest).map(t => t[0]);
  compute('İşıqfor vaxtları axtarılır', [['optimize', { plan: config(true, rest), count, skip }]], ([r]) => {
    if (!r.timings.length) { $('res').textContent = 'Bu saat üçün daha yaxşı işıqfor vaxtı tapılmadı.'; $('cmp').hidden = false; return; }
    const old = acts.find(x => x.auto), st = start; if (old) drop(old.id);
    add(`Optimallaşdırılmış vaxtlar: ${r.timings.length} işıqfor`, [], -1, { auto: 1, tim: r.timings }); if (old) start = st; $('go').click();
  });
};

/* ---------- problemli kəsişmələr ---------- */
function crossName(j) {
  const n = []; for (const p of [j.ph[0], j.ph[1]]) { const x = p.find(e => e.name && !n.includes(e.name)); if (x) n.push(x.name); }
  if (n.length < 2) for (const p of j.ph) for (const e of p) for (const k of e.succ) { const m = sim.E[k].name; if (n.length < 2 && m && !n.includes(m)) n.push(m); }
  return n.length > 1 ? n.join(' × ') : n.length ? n[0] + (j.ph[1].length ? ', adsız yolla kəsişmə' : ', piyada keçidi') : 'Adsız kəsişmə';
}
function rank() {
  if ($('rank').matches(':hover,:focus-within')) return;
  const L = sim.worst(10), top = L[0]?.rate || 1;
  $('rank').innerHTML = L.map(x => `<li><button data-j="${x.id}"><span>${esc(crossName(sim.J[x.id]))}<small>${x.wait ? `Bir maşına ${nf(x.wait)} san itki` : ''}${x.worst?.name ? `, ən uzun növbə: ${esc(x.worst.name)}` : ''}</small></span><b>${nf(x.rate)}</b><i style="--w:${Math.max(3, x.rate / top * 100)}%;--c:var(--b3)"></i></button></li>`).join('') || '<li>Hazırda işıqforlarda nəzərəçarpan növbə yoxdur.</li>';
}
$('rank').onclick = e => { const b = e.target.closest('button'); if (!b || !sim) return; if (mode === 'diff') setMode('plan'); const j = sim.J[b.dataset.j], x = j.zone.map(i => sim.E[i]).filter(x => x.sig === j.id + 1).sort((p, q) => q.n - p.n)[0]; view.x = j.x; view.y = j.y; view.k = Math.max(view.k, .5); moved(); pickEdge(x, j.id); b.blur(); };

/* ---------- fon ---------- */
// Seçim bu brauzerdə yadda qalır; «auto» cihazın və ya claude.ai-nin görünüşünə uyğundur
let fon = 'auto'; try { fon = localStorage.getItem('fon') || fon; } catch {}
function setFon(v) { fon = ['white', 'dark'].includes(v) ? v : 'auto'; if (fon === 'auto') delete document.documentElement.dataset.fon; else document.documentElement.dataset.fon = fon; press('fon', fon); colors(); }
$('fon').onclick = e => { const b = e.target.closest('button'); if (!b) return; setFon(b.dataset.v); try { localStorage.setItem('fon', fon); } catch {} save(); };

/* ---------- idarəetmə ---------- */
const FMT = { demand: v => v + '%', guided: v => v + '%', cycle: v => v + ' san' };
for (const k in FMT) $(k).oninput = () => { const v = +$(k).value; if (k === 'cycle') begin(); set[k] = v; apply(); if (sim) changed(); };
$('adaptive').onchange = () => { const v = $('adaptive').checked; begin(); set.adaptive = v; apply(); if (sim) changed(); };
function apply() { for (const k in FMT) { $(k).value = set[k]; $(k + 'O').textContent = FMT[k](set[k]); } $('adaptive').checked = set.adaptive; if (sim) { const g = set.guided / 100; if (sim.o.guided !== g) for (const e of sim.E) for (const q of e.q) for (const v of q) if (!v.inc) v.g = (v.id * .618034) % 1 < g; Object.assign(sim.o, { demand: set.demand / 100, guided: g }, mode === 'now' ? null : { cycle: set.cycle, adaptive: set.adaptive }); } save(); }
const press = (id, v) => { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === String(v)); };
$('rate').onclick = e => { const b = e.target.closest('button'); if (b) { rate = +b.dataset.v; press('rate', rate); save(); } };
$('play').onclick = () => { play = !play; label(); }; const label = () => $('play').textContent = play ? 'Dayandır' : 'Başlat';
$('when').onclick = async e => { const b = e.target.closest('button'); if (b && sim) { time = String(HOUR[b.dataset.v]).padStart(2, '0') + ':00'; await retime(); } };
$('date').onchange = () => { if ($('date').value && sim) { date = $('date').value; retime(); } };
$('time').onchange = () => { if ($('time').value && sim) { time = $('time').value; retime(); } };
async function retime() { pickEdge(null); if (mode === 'diff') setMode('plan'); stale(); await go(); save(); }
// Seçilmiş tarix və saat: hazır vəziyyət uyğundursa birbaşa, əks halda ən yaxınından qurulur
async function go() {
  const job = ++busy, info = dayInfo(date), [hh, mm] = time.split(':').map(Number), h = hh + mm / 60, day = { f: info.f, rest: info.rest };
  $('date').value = date; $('time').value = time; sim.o.day = day;
  $('dayinfo').textContent = `${info.name}: ${info.type}. Tələb adi iş gününün pik saatına nisbətən ${Math.round(sim.level(h) * 100)}%.`;
  jamK = h >= 15 ? 'e' : 'm';
  const usual = !day.rest && day.f >= .95 && day.f <= 1.05;
  const near = Object.keys(HOUR).map(p => [p, Math.abs(Math.log(sim.level(HOUR[p], null) / sim.level(h))) + Math.min(Math.abs(h - HOUR[p]), 24 - Math.abs(h - HOUR[p])) / 24]).sort((x, y) => x[1] - y[1])[0][0];
  const exact = usual && Object.keys(HOUR).find(p => HOUR[p] === h), p = exact || near;
  preset = p; press('when', Object.keys(HOUR).find(k => HOUR[k] === h) || '');
  $('load').hidden = false; $('load').textContent = 'Trafik hazırlanır';
  if (!warm[p]) { try { warm[p] = await get(p); } catch { if (job === busy) { busy = 0; $('load').textContent = 'Bu saatın məlumatı yüklənmədi'; setTimeout(() => $('load').hidden = true, 3000); } return; } }
  if (job !== busy) return;
  install(false);   // başlanğıc trafik həmişə cari vəziyyətlə qurulur
  const [st, ...cars] = warm[p], ratio = sim.level(h) / sim.level(HOUR[p], null);
  const steps = exact ? 0 : ratio > 1.1 ? 1200 : 360, t0 = (h - steps * Sim.DT / 3600 + 24) % 24;
  sim.load({ ...st, hour: exact ? st.hour : t0, cars: ratio < 1 && !exact ? cars.filter((c, i) => (i * .618034) % 1 < ratio) : cars }, false);
  for (let k = 0; k < steps;) {
    const lim = performance.now() + 40;
    while (performance.now() < lim && k < steps) if (sim.ready) sim.step(), k++; else sim.work(20);
    $('load').textContent = `Trafik hazırlanır: ${Math.round(k / steps * 100)}%`;
    await new Promise(q => setTimeout(q)); if (job !== busy) return;
  }
  busy = 0; $('load').hidden = true; start = null;
  if (planned()) { start = sim.dump(); shown = mode; install(mode === 'plan'); sim.load(start, false); } else mode = shown = 'plan';
  modes(); sim.log = [[sim.hour, sim.speed(), sim.n, 0]]; tT = 0; stats();
}
$('find').onsubmit = e => { e.preventDefault(); find(); }; $('q').onchange = () => find();
function find() { const s = $('q').value.trim().toLocaleLowerCase('az'); if (!s || !sim) return; const n = [...new Set(sim.E.map(e => e.name))].filter(Boolean), m = n.find(x => x.toLocaleLowerCase('az') === s) || n.find(x => x.toLocaleLowerCase('az').includes(s)); $('q').setCustomValidity(m ? '' : 'Belə küçə tapılmadı'); if (m) { $('q').value = m; street(m); } else $('q').reportValidity(); }
$('q').oninput = () => $('q').setCustomValidity('');
// Küçə adı ilə seçim: ən uzun hissə seçilir, işıqforların hamısı görünür
function street(n) { show(n); const s = named(n), h = hi; pickEdge(s.reduce((a, b) => b.len > a.len ? b : a)); hi = h; }
function show(n) { pickEdge(null); hi = named(n); fit(hi); }
$('top').onclick = e => { const b = e.target.closest('button'); if (b) street(b.dataset.n); };

function stats() {
  const t = sim.trips(); $('clock').textContent = hm(sim.hour);
  $('sv').innerHTML = Math.round(sim.speed()) + ' <small>km/saat</small>'; $('sn').textContent = nf(sim.n); $('st').innerHTML = t.n > 30 ? (t.time / 60).toFixed(1).replace('.', ',') + ' <small>dəq</small>' : '–'; $('sd').textContent = nf(sim.done); $('lost').textContent = nf(sim.lost);
  const top = sim.streets(6), key = r => r > .68 ? 0 : r > .45 ? 1 : r > .24 ? 2 : 3;
  if (!$('top').matches(':hover,:focus-within')) $('top').innerHTML = top.map(s => `<li><button data-n="${esc(s.name)}"><span>${esc(s.name)}</span><b>${Math.round(s.v)} km/saat</b><i style="--w:${Math.max(3, s.r * 100)}%;--c:var(--b${key(s.r)})"></i></button></li>`).join('');
  roadInfo(); chart(); if ($('real').open) real(); rank(); $('sb').innerHTML = Math.round(sim.busSpeed()) + ' <small>km/saat</small>'; jamList();
}
// Modelin sürətləri NİİM-in açıqladığı pik saat sürətləri ilə yanaşı
function real() { $('realT').innerHTML = '<tr><th>Küçə</th><th>NİİM</th><th>Model, indi</th></tr>' + Object.entries(raw.cal._obs).map(([n, o]) => { const v = sim.street(n); return `<tr><th scope="row">${esc(n)}</th><td>${o[1]}–${o[0]}</td><td>${v ? Math.round(v) : '–'}</td></tr>`; }).join(''); }
$('real').ontoggle = () => sim && real();
function chart() {
  const s = $('chart'), w = s.clientWidth, h = 92, L = sim.log; if (!w) return;
  const t0 = L.length ? L[0][3] : 0, t1 = Math.max(sim.time, t0 + 900), X = t => 26 + (t - t0) / (t1 - t0) * (w - 30), Y = v => 70 - Math.min(v, 60) / 60 * 62;
  const pts = [...L.map(l => [l[3], l[1]]), [sim.time, sim.speed()]];
  s.innerHTML = [0, 30, 60].map(v => `<line x1="26" x2="${w}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="20" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('') + `<path d="M${pts.map(p => X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('L')}" fill="none" stroke="var(--data)" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${X(sim.time)}" cy="${Y(sim.speed())}" r="4" fill="var(--data)"/><text x="26" y="88">${hm(sim.hour - (sim.time - t0) / 3600 + 24)}</text><text x="${w - 2}" y="88" text-anchor="end">${hm(sim.hour + (t1 - sim.time) / 3600)}</text>`;
}
function frame(t) {
  const dt = Math.min(.1, (t - last) / 1000); last = t;
  if (sim.todo.length) sim.work(sim.ready ? 5 : 14);
  if (play && !busy && mode !== 'diff' && !document.hidden && sim.ready) { frac += dt * rate / Sim.DT; const lim = performance.now() + 14; while (frac >= 1) { sim.step(); frac--; if (performance.now() > lim) { frac = Math.min(frac, .99); break; } } }
  if (t - uT > 500) { stats(); uT = t; }
  paint(t); requestAnimationFrame(frame);
}
/* ---------- başlanğıc ---------- */
const save = () => window.claude?.hot?.snapshot?.(() => ({ set, rate, date, time, preset, view, acts, layers, jamK, openBus, minutes, fon }));
async function boot(old) {
  try {
    setFon(old.fon || fon); size(); if (old.set) Object.assign(set, old.set); if (old.rate) rate = old.rate; press('rate', rate); minutes = old.minutes || minutes; press('mins', minutes); press('oscope', count); label(); apply();
    const [roads, signals, map, zones, cal, w, lanes, jams] = await Promise.all([get('roads'), get('signals'), get('map'), get('zones'), get('cal'), get(old.preset || 'morning'), get('lanes'), get('jams')]);
    const busIds = [...new Set(lanes.bus.flatMap(x => x.e))]; microSet = new Set(lanes.micro.flatMap(x => x.e)); if (old.layers) Object.assign(layers, old.layers); jamK = old.jamK || jamK; openBus = !!old.openBus;
    raw = { roads, signals, zones, cal, lanes, jams }; preset = old.preset || 'morning'; date = old.date || date; time = old.time || time; warm[preset] = w; sim = new Sim(roads, signals, zones, cal, { lazy: true, bus: busIds, openBus }); apply();
    const best = {}; let km = 0;
    for (const e of sim.E) {
      const p = e.path = new Path2D(), n = e.x.length; e.off = e.one ? 0 : Math.max(e.lanes * 1.7, 2);
      for (let k = 0; k < n; k++) { const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), h = Math.atan2(e.y[b] - e.y[a], e.x[b] - e.x[a]); p[k ? 'lineTo' : 'moveTo'](e.x[k] - Math.sin(h) * e.off, e.y[k] + Math.cos(h) * e.off); }
      e.bx0 = Math.min(...e.x); e.bx1 = Math.max(...e.x); e.by0 = Math.min(...e.y); e.by1 = Math.max(...e.y); km += e.len / 1000;
      if (e.name && !e.link) { let bl = 0, bk = 1; for (let k = 1; k < n; k++) if (e.d[k] - e.d[k - 1] > bl) { bl = e.d[k] - e.d[k - 1]; bk = k; } let a = Math.atan2(e.y[bk] - e.y[bk - 1], e.x[bk] - e.x[bk - 1]); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; (best[e.name] ||= []).push({ n: e.name, t: e.name.split(', ')[0], cls: e.cls, len: Math.max(bl * 1.15, e.len * .8), x: (e.x[bk] + e.x[bk - 1]) / 2, y: (e.y[bk] + e.y[bk - 1]) / 2, a }); }
    }
    labels = Object.values(best).flatMap(a => a.sort((p, q) => q.len - p.len).slice(0, 4).map((l, i) => ({ ...l, o: l.cls + i * 3 }))).sort((p, q) => p.o - q.o); $('km').textContent = nf(km);
    get('streets').then(t => { streets = t; base = true; }).catch(() => {});
    water = new Path2D(); for (const m of map) if (m.t === 'w') for (const r of m.p) { for (let k = 0; k < r.length; k += 2) water[k ? 'lineTo' : 'moveTo'](r[k] / 2, r[k + 1] / 2); water.closePath(); }
    const drop0 = /YK|siəd|Villa|kompleksi|Massiv|Time|Motodrom|Cıdır|Südçülük|Atçılıq|Bağları|Sovxoz|Villas|Yaşıl Dərə|Elektrotok|meydanı|mikrorayon/i;
    places = map.filter(m => m.t === 'l' && !drop0.test(m.n)).map(m => ({ n: m.n.replace(' rayonu', ''), x: m.p[0] / 2, y: m.p[1] / 2, h: m.h, r: { locality: 0, neighborhood: 1, macrohood: 1 }[m.k] ?? 2, min: m.n === 'Bakı' || m.h > 150000 && m.n !== 'Suraxanı' ? 0 : m.h > 20000 ? .012 : m.h > 5000 ? .02 : m.k === 'locality' ? .035 : .06 })).filter((m, i, a) => m.n !== 'Bakı' || a.findIndex(z => z.n === 'Bakı') === i).sort((a, b) => a.min - b.min || a.r - b.r || b.h - a.h);
    $('names').innerHTML = Object.keys(best).sort((a, b) => a.localeCompare(b, 'az')).map(n => `<option value="${esc(n)}">`).join('');
    // Yadda saxlanmış ssenari: əvvəl siyahıya, go() onu başlanğıc vəziyyətin üstündən tətbiq edir
    acts = (old.acts || []).map(a => ({ ...a, id: ++actId, ids: a.ids.filter(i => sim.E[i]) })).filter(a => (a.inc < 0 || sim.E[a.inc]) && (a.sig == null || sim.J[a.sig]));
    waveInit(); laneInfo(); await go(); $('load').hidden = false;
    while (!sim.ready) { sim.work(60); const m = sim.Z.length, d = sim.todo.length - m; $('load').textContent = `Marşrutlar hesablanır: ${Math.round((1 - Math.max(0, d) / m) * 100)}%`; await new Promise(q => setTimeout(q)); }
    view = old.view || { x: W < 600 ? -1000 : 1500, y: W < 600 ? -1500 : -4500, k: Math.max(full * 1.5, W < 600 ? .032 : .036) }; moved();
    changed();
    new ResizeObserver(size).observe($('map')); new MutationObserver(colors).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', colors); document.fonts?.ready.then(() => tT = 0);
    $('load').hidden = true; window.__sim = sim; requestAnimationFrame(t => { last = t; frame(t); });
  } catch (e) { console.error(e); $('load').textContent = 'Xəritə yüklənmədi. Səhifəni yeniləyin.'; }
}
const hot = window.claude?.hot; hot?.ready ? hot.ready(d => boot(d || {})) : boot(hot?.data ?? {});
}
