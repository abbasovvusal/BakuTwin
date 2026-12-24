/* Nəqliyyat axını mühərriki: hər avtomobil ayrıca hesablanır.
   Sürət: Intelligent Driver Model. Marşrut: təyinat nöqtəsinə görə ən qısa vaxt ağacları.
   Vahidlər: metr, saniyə. Brauzerdə, Worker-də və Node-da eyni cür işləyir. */
(function (root) {
'use strict';
const DT = 0.5, A = 1.8, BR = 2.5, T = 1.25, S0 = 2;
// Saat üzrə tələb payı (0..1). Təxmini profildir: səhər və axşam pikləri.
const PROFILE = [.12,.07,.05,.04,.06,.14,.36,.74,1,.92,.74,.7,.73,.75,.74,.78,.86,.97,1,.9,.68,.5,.36,.22];
const CENTER = [-900, 800];            // şəhər mərkəzi, 28 May / Fəvvarələr meydanı arası
const BASE = 60000;                      // pik saatda avtomobil səfəri (100% tələb), NİİM sürətlərinə uyğunlaşdırılıb
const TYPES = { car: 4.6, taxi: 4.6, bus: 11.5, truck: 8.5 };

// İstirahət günü profili: səhər piki yoxdur, hərəkət günorta və axşama yayılır. O da təxminidir.
const REST = [.2,.13,.09,.06,.06,.08,.14,.24,.38,.52,.66,.76,.82,.84,.84,.84,.84,.85,.86,.82,.7,.56,.42,.3];
function profile(h, rest) {
  const P = rest ? REST : PROFILE, i = Math.floor(h) % 24, f = h - Math.floor(h);
  return P[i] * (1 - f) + P[(i + 1) % 24] * f;
}
// Səfərlərin payı: [evdən işə, işdən evə], qalanı hər iki istiqamətdə
const shares = (h, rest) => rest ? [.15, .15] : [.1 + .68 * Math.exp(-(((h - 8.2) / 2) ** 2)), .1 + .58 * Math.exp(-(((h - 18.3) / 2.6) ** 2))];

class Sim {
  constructor(roads, clusters, zones, cal, opt = {}) {
    this.cal = cal || {};
    this.o = Object.assign({ hour: 8, demand: 1, guided: .6, adaptive: false, cycle: 90, seed: 7, max: 32000 }, opt);
    this.seed = this.o.seed;
    this.build(roads, clusters, zones);
    this.closed = new Set(); this.incidents = new Map(); this.stale = this.fresh = true; this.time = 0;
    if (!opt.lazy) this.reset();
  }
  rnd() { let t = this.seed += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }

  build(roads, clusters, zones) {
    const E = this.E = roads.map((r, i) => {
      const n = r.p.length / 2, x = new Float32Array(n), y = new Float32Array(n), d = new Float32Array(n);
      for (let k = 0; k < n; k++) { x[k] = r.p[2 * k] / 2; y[k] = r.p[2 * k + 1] / 2; if (k) d[k] = d[k - 1] + Math.hypot(x[k] - x[k - 1], y[k] - y[k - 1]); }
      return { i, u: r.u, v: r.v, cls: r.c, link: r.k, name: r.n, lanes: r.l, base: r.l, bus: false, v0: r.s / 3.6 * (r.c < 2 ? 1 : .88), lv: r.z, one: r.o, gate: r.g, rev: r.r,
        succ: r.x, pred: [], turn: [], vt: [], pen: [], mx: 0, my: 0, w: 0, vf: 0, fr: 1, ring: 0, sig: 0, ph: 0, yield: [], merge: false, sink: -1, q: [], es: 0, vs: 0, cnt: 0, flow: 0, n: 0, inc: null, x, y, d, len: Math.max(d[n - 1], 1),
        h0: Math.atan2(y[1] - y[0], x[1] - x[0]), h1: Math.atan2(y[n - 1] - y[n - 2], x[n - 1] - x[n - 2]) };
    });
    const into = {};
    for (const e of E) (into[e.v] ||= []).push(e);
    for (const e of E) {
      e.turn = e.succ.map(j => { let a = E[j].h0 - e.h1; a = Math.atan2(Math.sin(a), Math.cos(a)); return a; });
      e.succ.forEach((j, k) => E[j].pred.push([e.i, k]));
      e.vt = e.turn.map((a, k) => { const b = Math.abs(a); return b > 2.4 ? 3.5 : b > 1 ? 6 : b > .5 ? 10 : 40; });
      e.pen = e.turn.map((a, k) => e.succ[k] === e.rev ? 60 : a < -.7 ? 8 : Math.abs(a) > .7 ? 3 : 0);
      e.mx = e.x[0]; e.my = e.y[0];
      const mid = e.x.length >> 1; e.mx = e.x[mid]; e.my = e.y[mid];
      e.w = Math.exp(-((Math.hypot(e.mx - CENTER[0], e.my - CENTER[1]) / 3200) ** 2));
      // Sürtünmə: parklanma, piyada, dayanacaq. Küçə üzrə NİİM sürətlərindən, qalanında mərkəzə yaxınlığa görə.
      e.vf = e.v0; e.fr = this.cal[e.name] ?? 1 - (this.cal._center || 0) * e.w * (e.cls > 1 ? 1 : .5);
    }
    // Dairəvi hərəkət: yumşaq sola dönmələrlə özünə qayıdan birtərəfli yollar
    for (const s of E) {
      if (!s.one || s.len > 150) continue;
      let e = s, L = s.len, turn = 0; const path = [s];
      for (let k = 0; k < 24 && L < 600; k++) {
        let b = -1, ba = 9;
        e.succ.forEach((j, q) => { if (E[j].one && Math.abs(e.turn[q]) < 1 && e.turn[q] < ba) { ba = e.turn[q]; b = j; } });
        if (b < 0) break;
        if (b === s.i) { if (path.length > 2) path.forEach(p => p.ring = 1); break; }
        e = E[b]; L += e.len; path.push(e);
      }
    }
    const rank = e => e.ring ? -5 : e.cls + (e.link ? 1.5 : 0);
    // Siqnallar: yaxınlaşma istiqamətinə görə iki faza
    this.J = clusters.map((ns, id) => {
      const set = new Set(ns), ap = [];
      for (const n of ns) for (const e of into[n] || []) if (!set.has(e.u) || e.len > 60) ap.push(e);
      if (!ap.length) return null;
      const main = ap.reduce((a, b) => rank(b) < rank(a) || (rank(b) === rank(a) && b.len > a.len) ? b : a);
      const ph = [[], []];
      for (const e of ap) { const c = Math.abs(Math.cos(e.h1 - main.h1)); e.sig = id + 1; e.ph = c > .7 ? 0 : 1; ph[e.ph].push(e); }
      let x = 0, y = 0; for (const e of ap) { x += e.x[e.x.length - 1]; y += e.y[e.y.length - 1]; }
      const w = p => p.length ? Math.max(...p.map(e => e.lanes)) : 0;
      const base = ph[1].length ? Math.min(.7, Math.max(.4, w(ph[0]) / (w(ph[0]) + w(ph[1])))) : .75;
      return { id, ph, x: x / ap.length, y: y / ap.length, base, split: base, off: (id * 37) % 90, t: 0, st: [0, 0] };
    });
    // Hər işıqforun növbə sahəsi: yaxınlaşan yollar və onlardan əvvəl 250 metrə qədər düz davam edən hissələr
    this.owner = new Int16Array(E.length).fill(-1);
    for (const j of this.J) if (j) j.zone = [];
    const heads = E.filter(e => e.sig).map(e => [e, e.len]);
    for (const [e] of heads) { this.owner[e.i] = e.sig - 1; this.J[e.sig - 1].zone.push(e.i); }
    for (let k = 0; k < heads.length; k++) {
      const [e, L] = heads[k]; if (L > 250) continue;
      for (const [i, q] of e.pred) { const f = E[i]; if (f.sig || f.i === e.rev || this.owner[i] >= 0 || Math.abs(f.turn[q]) > .7) continue; this.owner[i] = this.owner[e.i]; this.J[this.owner[i]].zone.push(i); heads.push([f, L + f.len]); }
    }
    for (const e of E) {
      e.yield = e.sig ? [] : into[e.v].filter(f => f !== e && f.i !== e.rev && rank(f) < rank(e) - .4 && f.u !== e.u).map(f => f.i);
      // Qovuşma: çoxzolaqlı yola sağdan daxil olan yalnız sağ zolağa yol verir
      e.merge = !e.sig && e.succ.length === 1 && E[e.succ[0]].lanes > 1 && e.yield.every(i => E[i].succ.length === 1);
    }
    // Zonalar: ev (əhali) və cazibə (obyektlər); şəbəkənin kənar çıxışları ayrıca zonadır
    const en = E.filter(e => e.gate & 1).map(e => e.i), ex = E.filter(e => e.gate & 2).map(e => e.i);
    const P = zones.reduce((a, z) => a + z.p, 0), Q = zones.reduce((a, z) => a + z.a, 0);
    this.Z = zones.map(z => ({ x: z.x, y: z.y, p: z.p / P, a: z.a / Q, o: z.o, s: z.s }));
    for (const i of ex) { const o = en.slice().sort((a, b) => Math.hypot(E[a].mx - E[i].mx, E[a].my - E[i].my) - Math.hypot(E[b].mx - E[i].mx, E[b].my - E[i].my))[0]; this.Z.push({ x: E[i].mx, y: E[i].my, p: .012, a: .012, o: o == null ? [] : [o], s: [i], gate: 1 }); }
    this.gravity();
    const n = E.length, m = this.Z.length;
    let np = 0; for (const e of E) np += e.pred.length;
    this.ps = new Int32Array(n + 1); this.pi = new Int32Array(np); this.pq = new Int8Array(np); this.pp = new Float32Array(np); this.shut = new Uint8Array(n);
    np = 0; for (const e of E) { this.ps[e.i] = np; for (const [a, b] of e.pred) { this.pi[np] = a; this.pq[np] = b; this.pp[np++] = E[a].pen[b]; } } this.ps[n] = np;
    this.stat = { nx: Array.from({ length: m }, () => new Int8Array(n)), d: Array.from({ length: m }, () => new Float32Array(n)) };
    this.dyn = { nx: Array.from({ length: m }, () => new Int8Array(n)), d: Array.from({ length: m }, () => new Float32Array(n)) };
    this.cS = new Float32Array(n); this.cD = new Float32Array(n);
    this.hk = new Float32Array(n * 6); this.hv = new Int32Array(n * 6);
  }

  // Təyinatdan geriyə Dijkstra; nx[e] = e yolundan sonra seçilən dönmənin nömrəsi
  tree(k, cost, tr) {
    const D = tr.d[k].fill(1e9), nx = tr.nx[k].fill(-1), hk = this.hk, hv = this.hv, { ps, pi, pq, pp, shut } = this, sinks = this.sinks[k]; let n = 0;
    for (let i = 0; i < sinks.length; i++) { D[sinks[i]] = 0; hk[n] = 0; hv[n++] = sinks[i]; }
    while (n) {
      const key = hk[0], v = hv[0], lk = hk[--n], lv = hv[n]; let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= lk) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; }
      hk[i] = lk; hv[i] = lv;
      if (key > D[v]) continue;
      const base = key + cost[v], sv = shut[v];   // bağlı yola yalnız artıq bağlı hissədə olanlar (çıxmaq üçün) keçir
      for (let z = ps[v], ze = ps[v + 1]; z < ze; z++) {
        const p = pi[z]; if (sv && !shut[p]) continue;
        const d = Math.fround(base + pp[z]);
        if (d < D[p]) { D[p] = d; nx[p] = pq[z]; let a = n++; while (a) { const b = a - 1 >> 1; if (hk[b] <= d) break; hk[a] = hk[b]; hv[a] = hv[b]; a = b; } hk[a] = d; hv[a] = p; }
      }
    }
  }
  // Qravitasiya modeli: səfər = əhali x cazibə x məsafə təsiri
  gravity() {
    const Z = this.Z, m = Z.length, L = 8500, am = new Float64Array(m * m);
    for (let i = 0; i < m; i++) {
      let s = 0; const row = Z.map((z, j) => { if (i === j || z.gate && Z[i].gate) return 0; const d = Math.hypot(z.x - Z[i].x, z.y - Z[i].y); const f = z.gate || Z[i].gate ? 1 : Math.exp(-d / L) * Math.min(1, d / 2500); s += z.a * f; return z.a * f; });
      row.forEach((v, j) => am[i * m + j] = Z[i].o.length && s ? Z[i].p * v / s : 0);
    }
    const cum = f => { const c = new Float64Array(m * m); let s = 0; for (let k = 0; k < m * m; k++) c[k] = s += f(k / m | 0, k % m); return c; };
    const ok = (i, j) => Z[i].o.length ? 1 : 0;
    this.cAm = cum((i, j) => am[i * m + j]); this.cPm = cum((i, j) => am[j * m + i] * ok(i, j)); this.cMid = cum((i, j) => (am[i * m + j] + am[j * m + i]) * ok(i, j));
  }
  // Ağaclar növbə ilə hesablanır: sync=false olduqda səhifə donmur, work() hissə-hissə bitirir.
  // Əvvəl statik ağaclar (k), sonra tıxacı nəzərə alanlar (~k).
  routes(sync = true) {
    const E = this.E, m = this.Z.length, near = i => { let b = i, bd = 1e12; for (const e of E) if (!this.closed.has(e.i) && e.cls >= 2 && !e.link && !e.gate) { const d = (e.mx - E[i].mx) ** 2 + (e.my - E[i].my) ** 2; if (d < bd) { bd = d; b = e.i; } } return b; };
    if (this.stale) {
      for (const e of E) { e.sink = -1; this.shut[e.i] = this.closed.has(e.i) ? 1 : 0; this.cS[e.i] = e.len / e.vf + (e.sig ? 14 : 0); }
      this.sinks = this.Z.map((z, k) => { let q = z.s.filter(i => !this.closed.has(i)); if (!q.length) q = [near(z.s[0])]; for (const i of q) E[i].sink = k; return q; });
    }
    this.costs(); this.todo = [];
    for (let k = m - 1; k >= 0; k--) this.todo.push(~k);
    if (this.stale) for (let k = m - 1; k >= 0; k--) this.todo.push(k);
    this.stale = false; if (sync) this.work(1e9);
  }
  work(ms) { const t = Date.now(); while (this.todo.length && Date.now() - t < ms) { const k = this.todo.pop(); if (k < 0) this.tree(~k, this.cD, this.dyn); else { this.tree(k, this.cS, this.stat); if (this.fresh) { this.dyn.nx[k].set(this.stat.nx[k]); } } } if (!this.todo.length) this.fresh = false; }
  get ready() { return !this.todo.length || this.todo[this.todo.length - 1] < 0; }
  costs() { for (const e of this.E) this.cD[e.i] = Math.max(e.len / Math.max(e.es, .7), e.len / e.v0 + (e.sig ? 6 : 0)); }

  // Avtobus zolağı = q massivinin sonuncu (sağ) zolağı; e.lanes yalnız ümumi zolaqlardır
  lane(e) { e.bus = e.q.length > 1 && (this.added.has(e.i) || this.realBus.has(e.i) && !this.o.openBus); e.lanes = e.q.length - (e.bus ? 1 : 0); }
  addBus(ids, on) { for (const i of ids) { on ? this.added.add(i) : this.added.delete(i); this.lane(this.E[i]); } }
  openBus(on) { this.o.openBus = on; for (const e of this.E) this.lane(e); }
  reset(hour, sync = true) {
    if (hour != null) this.o.hour = hour;
    this.seed = this.o.seed; this.time = 0; this.tick = 0; this.n = 0; this.id = 0; this.rk = 0; this.acc = 0;
    this.done = 0; this.lost = 0; this.full = 0; this.log = []; this.win = [];
    this.weights();
    this.realBus ||= new Set(this.o.bus || []); this.added ||= new Set(this.o.added || []);
    for (const e of this.E) { e.q = Array.from({ length: e.base + (this.realBus.has(e.i) ? 1 : 0) }, () => []); this.lane(e); e.es = e.vs = e.v0; e.cnt = 0; e.flow = 0; }
    const inc = [...this.incidents.keys()]; this.incidents.clear(); inc.forEach(i => this.addIncident(i));
    this.routes(sync);
  }
  get hour() { return (this.o.hour + this.time / 3600) % 24; }
  // Həmin saat və gün növü üçün tələb səviyyəsi (iş günü pik saatı = 1)
  level(h, day = this.o.day) { return profile(h, day?.rest) * (day?.f ?? 1); }
  weights() {
    const { rest, f } = this.o.day || {}; [this.pA, this.pP] = shares(this.hour, rest); const act = Math.sqrt(profile(this.hour, rest) * Math.min(1, f ?? 1));
    for (const e of this.E) e.v0 = e.vf * (1 - (1 - e.fr) * act);
  }
  draw(c) { const r = this.rnd() * c[c.length - 1]; let a = 0, b = c.length - 1; while (a < b) { const m = a + b >> 1; if (c[m] < r) a = m + 1; else b = m; } return a; }

  spawn() {
    const h = this.rnd(), od = this.draw(h < this.pA ? this.cAm : h < this.pA + this.pP ? this.cPm : this.cMid), m = this.Z.length, z = this.Z[od / m | 0], k = od % m;
    const e = this.E[z.o[this.rnd() * z.o.length | 0]], gate = z.gate;
    const r = this.rnd(), type = r < .76 ? 'car' : r < .92 ? 'taxi' : r < .95 ? 'bus' : 'truck';
    const guided = this.rnd() < this.o.guided, u = this.rnd(), f = .88 + this.rnd() * .24, hue = this.rnd();
    if (!e || this.closed.has(e.i) || e.sink === k || this.stat.nx[k][e.i] < 0) return true;
    const L = TYPES[type], s = gate ? Math.min(L + 1, e.len) : e.len * (.15 + .6 * u);
    for (let l = e.lanes - (type === 'bus' && e.bus ? 0 : 1); l >= 0; l--) {
      const q = e.q[l]; let i = q.length; while (i && q[i - 1].s < s) i--;
      const a = q[i - 1], b = q[i];
      if (a && a.s - a.len - s < 4 || b && s - L - b.s < 4 + b.v) continue;
      const v = a ? Math.min(a.v, e.v0) : e.v0 * .6;
      q.splice(i, 0, { id: this.id++, e: e.i, l, y: l, s, v, len: L, type, k, g: guided, f: type === 'truck' || type === 'bus' ? f * .85 : f, hue, t0: this.time, ff: this.stat.d[k][e.i], w: 0, tk: this.tick, end: .2 + .7 * u, inc: false });
      this.n++; return true;
    }
    this.full++; return false;
  }
  next(v, e) { const tr = v.g ? this.dyn : this.stat; let q = tr.nx[v.k][e.i]; if (q < 0) q = this.stat.nx[v.k][e.i]; return q; }

  signals() {
    const Y = 3, R = 2;
    for (const j of this.J) {
      if (!j) continue;
      const C = this.cycle(j);
      const t = (this.time + j.off) % C;
      if (t < j.t || !j.split) {
        if (j.g) j.split = (j.g[0] + 5) / C;
        else if (this.o.adaptive && j.ph[1].length) {
          const Q = p => { let m = 0; for (const e of p) for (const q of e.q) { let c = 0; for (const v of q) if (v.v < 3 && e.len - v.s < 220) c++; m = Math.max(m, c); } return m + 1.5; };
          const a = Q(j.ph[0]), b = Q(j.ph[1]); j.split = Math.min(.8, Math.max(.2, a / (a + b)));
        } else j.split = j.base;
      }
      j.t = t; const g = j.split * C;
      j.st[0] = t < g - Y - R ? 0 : t < g - R ? 1 : 2;
      j.st[1] = t < g ? 2 : t < C - Y - R ? 0 : t < C - R ? 1 : 2;
    }
  }
  // Fərdi vaxt: g = [1-ci fazanın yaşılı, 2-ci fazanın yaşılı], saniyə; null = ümumi ayar.
  // Hər yaşıldan sonra 3 san sarı və 2 san hamıya qırmızı gəlir.
  cycle(j) { return j.g ? j.g[0] + j.g[1] + 10 : this.o.cycle; }
  greens(j) { const C = this.cycle(j), s = j.split || j.base; return j.g ? j.g.slice() : [Math.round(s * C - 5), Math.round((1 - s) * C - 5)]; }
  // off verilərsə, işıqforlar bir-birinə uyğunlaşdırılır (yaşıl dalğa); əks halda faza olduğu yerdən davam edir.
  timing(id, g, off) {
    const j = this.J[id], f = j.t / this.cycle(j); j.g = g; const C = this.cycle(j);
    j.off = g && off != null ? off : g ? ((f * C - this.time) % C + C) % C : (id * 37) % 90; j.split = g ? (g[0] + 5) / C : 0; j.t = 0;
  }
  // Bu yolda işığın dəyişməsinə qalan vaxt
  left(e) {
    const j = this.J[e.sig - 1], C = this.cycle(j), g = j.split * C, t = j.t, a = e.ph ? g : 0, b = e.ph ? C : g;
    return j.st[e.ph] === 2 ? ((a - t) % C + C) % C : j.st[e.ph] ? b - 2 - t : b - 5 - t;
  }
  light(e) { return e.sig ? this.J[e.sig - 1].st[e.ph] : 0; }

  mustYield(e, v) {
    if (v.w > 7) return false;
    for (const i of e.yield) {
      const f = this.E[i]; if (f.sig && this.light(f) === 2) continue;
      const t = e.merge ? 1.1 : 2.4;
      for (let l = e.merge ? f.q.length - 1 : 0; l < f.q.length; l++) { const w = f.q[l][0]; if (w && w.v > 1 && f.len - w.s < w.v * t + 3) return true; }
    }
    return false;
  }
  room(e, from, type) { if (type === 'bus' && e.bus) { const q = e.q[e.lanes], z = q[q.length - 1]; if (!z || z.s - z.len > 14) return e.lanes; } if (from.merge && from.yield.length) return e.lanes - 1; let b = -1e9, bl = 0; for (let l = 0; l < e.lanes; l++) { const q = e.q[l], z = q[q.length - 1], s = z ? z.s - z.len + (z.v * 1.5) : 1e6 - l; if (s > b) { b = s; bl = l; } } return bl; }

  step() {
    const E = this.E; this.time += DT; this.tick++;
    this.signals();
    // tələb
    this.acc += BASE * this.level(this.hour) * this.o.demand / 3600 * DT;
    while (this.acc >= 1) { this.acc--; if (this.n < this.o.max) this.spawn(); }
    // marşrut ağaclarını növbə ilə təzələ
    if (this.tick % 10 === 0) this.measure();
    if (this.tick % 4 === 0 && !this.todo.length) { this.tree(this.rk, this.cD, this.dyn); this.rk = (this.rk + 1) % this.Z.length; }
    if (this.tick % 600 === 0) this.weights();

    const lc = [];
    for (const e of E) for (let l = 0; l < e.q.length; l++) {
      const q = e.q[l]; if (!q.length) continue;
      for (let i = 0; i < q.length; i++) {
        const v = q[i]; if (v.tk === this.tick || v.inc) continue; v.tk = this.tick;
        let v0 = e.v0 * v.f, gap = 1e6, lv = 0, hold = false;
        if (e.inc && v.s > e.inc.s - 40 && v.s < e.inc.s + 12) v0 = Math.min(v0, 3.2);
        if (i) { const a = q[i - 1]; gap = a.s - a.len - v.s; lv = a.v; }
        else if (e.sink !== v.k) {
          let d = e.len - v.s, c = e; const see = v.v * v.v / 3 + 22;
          while (d < see) {
            const s = this.light(c);
            if (s === 2 || s === 1 && d > v.v * v.v / 6) { gap = d + 1; lv = 0; hold = c === e; break; }
            if (c.yield.length && d < 25 && this.mustYield(c, v)) { gap = d + 1; lv = 0; hold = c === e; break; }
            if (c.sink === v.k) break;
            const k = this.next(v, c); if (k < 0) break;
            const n = E[c.succ[k]]; if (this.closed.has(n.i) && c !== e) break;
            v0 = Math.min(v0, Math.sqrt(c.vt[k] ** 2 + 3 * d), Math.sqrt(n.v0 ** 2 + 3 * d));
            const nl = this.room(n, c, v.type), z = n.q[nl][n.q[nl].length - 1];
            if (z) {
              const sp = z.s - z.len;
              if (sp < v.len + 1.5 && z.v < 1.5 && n.len > 14) { gap = d + 1; lv = 0; hold = c === e; }
              else { gap = d + sp; lv = z.v; }
              break;
            }
            d += n.len; c = n;
          }
        }
        const dv = v.v - lv, ss = S0 + Math.max(0, v.v * T + v.v * dv / (2 * Math.sqrt(A * BR)));
        let a = A * (1 - (v.v / v0) ** 4 - (gap < 1e5 ? (ss / Math.max(gap, .3)) ** 2 : 0));
        if (a < -7) a = -7;
        v.v = Math.max(0, v.v + a * DT);
        let mv = v.v * DT; if (i || !hold) { if (i && mv > gap - .5) { mv = Math.max(0, gap - .5); v.v = Math.min(v.v, mv / DT); } }
        v.s += mv;
        v.br = a < -1.2 || v.v < .5; v.py = v.y;
        if (hold && v.s > e.len - .3) { v.s = Math.max(v.s - mv, e.len - .3); v.v = 0; }
        v.w = v.v < .5 ? (i ? 0 : v.w + DT) : 0;
        v.y += (v.l - v.y) * .22;
        // təyinat
        if (e.sink === v.k && (v.s >= e.len || v.s > e.len * v.end && !(e.gate & 2))) { this.finish(v, e); q.splice(i--, 1); continue; }
        if (v.w > 180 && this.light(e) !== 2) { this.lost++; this.n--; q.splice(i--, 1); continue; }
        if (v.s >= e.len) { if (this.pass(v, e, l)) i--; continue; }
        if (e.q.length > 1 && (v.id + this.tick) % 4 === 0 && e.len - v.s > 12 && (e.bus && (v.type === 'bus') !== (l === e.lanes) || i && gap < 12 + v.v * 2 && lv < v0 * .75)) lc.push(v);
      }
    }
    for (const v of lc) this.change(v);
  }
  pass(v, e, l) {
    const E = this.E; let hop = 0, c = e;
    while (v.s >= c.len && hop++ < 6) {
      if (c.sink === v.k) { this.finish(v, c); c.q[v.l].splice(c.q[v.l].indexOf(v), 1); return c === e; }
      const k = this.next(v, c);
      if (k < 0) { this.lost++; this.n--; c.q[v.l].splice(c.q[v.l].indexOf(v), 1); return c === e; }
      const n = E[c.succ[k]], nl = this.room(n, c, v.type), q = n.q[nl], z = q[q.length - 1];
      if (c !== e && this.light(c) === 2 || this.closed.has(n.i) && !this.closed.has(c.i) || z && z.s - z.len < .5) { v.s = c.len - .01; v.v = 0; break; }
      const s = Math.min(v.s - c.len, z ? Math.max(0, z.s - z.len - .5) : 1e9);
      c.q[v.l].splice(c.q[v.l].indexOf(v), 1); c.cnt++;
      v.from = c.i; v.fy = v.y;
      v.s = s; v.e = n.i; v.y = v.py = Math.min(v.y, n.q.length - 1); v.l = nl; v.w = 0; q.push(v); c = n;
    }
    return c !== e;
  }
  change(v) {
    const e = this.E[v.e], q = e.q[v.l], i = q.indexOf(v); if (i < 0) return;
    // yerini tapmayan: avtobus zolağa keçməlidir, başqası oradan çıxmalıdır
    const must = e.bus && (v.type === 'bus') !== (v.l === e.lanes); if (i < 1 && !must) return;
    const cur = i ? q[i - 1].s - q[i - 1].len - v.s : 1e5; let best = must ? 2 : cur + 6, bl = -1, bi = 0;
    for (const l of [v.l - 1, v.l + 1]) {
      if (e.bus && (v.type === 'bus' ? l < v.l && must : l >= e.lanes)) continue;
      const p = e.q[l]; if (!p) continue;
      let k = p.length; while (k && p[k - 1].s < v.s) k--;
      const a = p[k - 1], b = p[k], ga = a ? a.s - a.len - v.s : 1e5, gb = b ? v.s - v.len - b.s : 1e5;
      if (a && a.inc && ga < 60) continue;
      if (ga > best && gb > 1.5 + Math.max(0, b ? (b.v - v.v) * 1.5 + b.v * .4 : 0)) { best = ga; bl = l; bi = k; }
    }
    if (bl >= 0) { q.splice(i, 1); e.q[bl].splice(bi, 0, v); v.l = bl; }
  }
  // Vəziyyəti yığcam yadda saxla / bərpa et
  dump() {
    const K = Object.keys(TYPES), cars = [];
    for (const e of this.E) for (const q of e.q) for (const v of q) if (!v.inc) cars.push([v.e, v.l, Math.floor(v.s * 10), Math.round(v.v * 10), K.indexOf(v.type), v.k, v.g ? 1 : 0, Math.round(this.time - v.t0), Math.round(v.ff)]);
    return { hour: this.hour, es: this.E.map(e => Math.round(e.es * 10)), fl: this.E.map(e => Math.round(e.flow)), cars };
  }
  load(st, sync = true) {
    const K = Object.keys(TYPES), E = this.E; this.reset(st.hour, sync); this.time = 0;
    st.es.forEach((x, i) => { E[i].es = E[i].vs = x / 10; E[i].flow = st.fl[i]; });
    for (const c of st.cars) {
      const e = E[c[0]], lane = e.q[c[1]] ? c[1] : 0, type = K[c[4]], f = .88 + this.rnd() * .24, q = e.q[c[1]] || e.q[0]; let k = q.length; const s = c[2] / 10;
      while (k && q[k - 1].s < s) k--;
      if (q[k - 1] && q[k - 1].inc && q[k - 1].s - 9 < s) continue;
      q.splice(k, 0, { id: this.id++, e: e.i, l: lane, y: lane, s, v: c[3] / 10, len: TYPES[type], type, k: c[5], g: !!c[6], f: c[4] > 1 ? f * .85 : f, hue: this.rnd(), t0: -c[7], ff: c[8], w: 0, tk: 0, end: .2 + .7 * this.rnd(), inc: false });
      this.n++;
    }
    this.costs(); if (sync) for (let k = 0; k < this.Z.length; k++) this.tree(k, this.cD, this.dyn);
    this.weights();
    this.measure0();
  }
  // Ölçmə: bu andan itirilən vaxt (maşın-saniyə), gedilən yol və yolda keçən vaxt yol hissələri üzrə yığılır
  tally() { const n = this.E.length; this.sum = { t0: this.time, lost: new Float64Array(n), dist: new Float64Array(n), veh: new Float64Array(n), out: new Float64Array(n) }; }
  // İşıqfor üzrə itki: saatda itirilən maşın-saat və bir maşına düşən gecikmə (san)
  delays() {
    const S = this.sum, h = (this.time - S.t0) / 3600;
    return this.J.map(j => { if (!j || !h) return null; let a = 0, n = 0; for (const i of j.zone) a += S.lost[i]; for (const p of j.ph) for (const e of p) n += S.out[e.i]; return { rate: a / 3600 / h, wait: n ? a / n : 0, flow: n / h }; });
  }

  // Prospektin iki istiqaməti: eyniadlı yolların bir ucdan o biri uca ardıcıllığı (300 m-ə qədər boşluq keçilir) və üzərindəki işıqforlar
  corridor(name) {
    const E = this.E, own = e => e.name === name && !e.link, src = E.filter(own), paths = [];
    for (const s of src) {
      const D = new Map([[s.i, 0]]), from = new Map(), gap = new Map([[s.i, 0]]), todo = new Set([s.i]), done = new Set(); let far = s.i, fd = 0;
      while (todo.size) {
        let b = -1, bd = 1e12; for (const i of todo) if (D.get(i) < bd) { bd = D.get(i); b = i; }
        todo.delete(b); done.add(b); const e = E[b], z = Math.hypot(e.mx - s.mx, e.my - s.my); if (own(e) && z > fd) { fd = z; far = b; }
        e.succ.forEach((j, k) => { const f = E[j], w = own(f) ? 0 : gap.get(b) + f.len; if (done.has(j) || j === e.rev || Math.abs(e.turn[k]) > 1.1 || w > 300) return; const d = bd + f.len * (own(f) ? 1 : 3); if (d < (D.get(j) ?? 1e12)) { D.set(j, d); gap.set(j, w); from.set(j, b); todo.add(j); } });
      }
      const p = [far]; while (from.has(p[0])) p.unshift(from.get(p[0]));
      paths.push({ e: p, z: fd, len: p.reduce((a, i) => a + E[i].len, 0) });
    }
    const vec = p => { const a = E[p.e[0]], b = E[p.e[p.e.length - 1]]; return [b.mx - a.mx, b.my - a.my]; };
    paths.sort((a, b) => b.z - a.z); if (!paths.length) return [];
    const v = vec(paths[0]), back = paths.find(p => { const w = vec(p); return v[0] * w[0] + v[1] * w[1] < 0; });
    return [paths[0], back].filter(Boolean).map(p => {
      let s = 0; const at = new Map(); for (const i of p.e) { s += E[i].len; if (E[i].sig && !at.has(E[i].sig - 1)) at.set(E[i].sig - 1, { id: E[i].sig - 1, ph: E[i].ph, s, k: p.e.indexOf(i) }); }
      return { e: p.e, len: p.len, dir: vec(p), sigs: [...at.values()] };
    });
  }
  // Yaşıl dalğa. dir: 0, 1 və ya 2 (hər iki istiqamət); kmh: dalğanın sürəti; cycle: ümumi dövr və ya null (seçilir).
  // Yaşılın yollar arasında bölgüsü dəyişmir, yalnız başlanğıc vaxtları uyğunlaşdırılır.
  wave(cor, dir, kmh, cycle) {
    const use = (dir === 2 ? cor : [cor[dir]]).filter(Boolean), ids = [...new Set(use.flatMap(c => c.sigs.map(s => s.id)))], share = {};
    for (const i of ids) { const g = this.greens(this.J[i]); share[i] = g[0] / (g[0] + g[1]); }
    const V = kmh / 3.6, mod = (a, C) => (a % C + C) % C;
    const plan = C => {
      const g = {}, off = {}; for (const i of ids) { const a = Math.max(7, Math.min(C - 17, Math.round((C - 10) * share[i]))); g[i] = [a, C - 10 - a]; }
      // Yaşıl pəncərənin dalğa ilə hərəkət edən çərçivədəki başlanğıcı
      const start = (s, o) => mod((s.ph ? g[s.id][0] + 5 : 0) - o - s.s / V, C), G = s => g[s.id][s.ph];
      const over = (a, b, oa, ob) => { const d = mod(start(b, ob) - start(a, oa), C), x = G(a), y = G(b); return Math.max(0, Math.min(x, d + y) - d) + Math.max(0, Math.min(x, d - C + y)); };
      const pairs = use.flatMap(c => c.sigs.flatMap((s, k) => [1, 2].filter(q => k + q < c.sigs.length).map(q => [s, c.sigs[k + q], 1 / q])));
      const first = use[0].sigs; first.forEach((s, k) => off[s.id] = mod((s.ph ? g[s.id][0] + 5 : 0) - s.s / V + 2, C));
      for (const i of ids) off[i] ??= 0;
      const val = () => pairs.reduce((a, [p, q, w]) => a + w * over(p, q, off[p.id], off[q.id]) / Math.min(G(p), G(q)), 0) / pairs.reduce((a, p) => a + p[2], 0);
      let best = val();
      if (use.length > 1) for (let pass = 0; pass < 6; pass++) { let up = false; for (const i of ids) { const keep = off[i]; let bo = keep; for (let o = 0; o < C; o += 2) { off[i] = o; const v = val(); if (v > best + 1e-6) { best = v; bo = o; up = true; } } off[i] = bo; } if (!up) break; }
      return { C, fit: best, set: ids.map(i => [i, g[i], Math.round(off[i])]) };
    };
    if (!ids.length) return null;
    if (cycle) return plan(cycle);
    let b = null; for (let C = 70; C <= 120; C += 5) { const p = plan(C); if (!b || p.fit > b.fit + .02) b = p; } return b;
  }
  // Vebster düsturu: axına və növbəyə görə dövr və yaşılın bölgüsü. S = tally() ölçməsi
  webster(id) {
    const j = this.J[id], S = this.sum, h = (this.time - S.t0) / 3600; if (!j.ph[1].length) return null;
    const y = j.ph.map(p => Math.max(.04, ...p.map(e => (S.out[e.i] / h + e.q.reduce((a, q) => a + q.filter(v => v.v < 2).length, 0) * 4) / (1700 * e.lanes))));
    const Y = Math.min(.88, y[0] + y[1]), C = Math.max(50, Math.min(130, Math.round(20 / (1 - Y)))), a = Math.max(10, Math.min(C - 20, Math.round((C - 10) * y[0] / (y[0] + y[1]))));
    return [a, C - 10 - a];
  }
  measure0() { for (const e of this.E) { e.n = 0; for (const q of e.q) for (const v of q) if (!v.inc) e.n++; e.mv = e.n * Math.min(e.es, e.v0); } for (const j of this.J) if (j) j.dl = this.queueLoss(j); }
  // İşıqforun növbə sahəsində eyni anda itirilən maşın sayı = saatda itirilən maşın-saat
  queueLoss(j) { let a = 0; for (const i of j.zone) { const e = this.E[i]; if (e.n) a += Math.max(0, e.n - e.mv / e.v0); } return a; }
  // Problemli kəsişmələr: işıqforda itirilən vaxta görə sıralama (son bir neçə dəqiqənin orta qiyməti)
  worst(k = 10) {
    return this.J.filter(j => j && j.dl > .5).sort((a, b) => b.dl - a.dl).slice(0, k).map(j => {
      let f = 0, w = null, m = 0; for (const p of j.ph) for (const e of p) f += e.flow;
      for (const i of j.zone) { const e = this.E[i], l = e.n ? e.n - e.mv / e.v0 : 0; if (l > m) { m = l; w = e; } }
      return { id: j.id, rate: j.dl, wait: f > 30 ? j.dl * 3600 / f : NaN, worst: w };
    });
  }
  finish(v, e) { this.n--; this.done++; e.cnt++; this.win.push([this.time, this.time - v.t0, Math.max(v.ff, 20)]); }

  measure() {
    for (const e of this.E) {
      let s = 0, n = 0; for (const q of e.q) for (const v of q) if (!v.inc) { s += v.v; n++; }
      const m = n ? Math.min(s / n, e.v0) : e.v0;
      e.es += (m - e.es) * .1; e.vs += (m - e.vs) * .16; e.flow += (e.cnt * 720 - e.flow) * .03; e.out = e.cnt; e.cnt = 0; e.n = n; e.mv = s;
    }
    const S = this.sum, cs = this.E;
    for (const j of this.J) if (j) j.dl += (this.queueLoss(j) - j.dl) * .02;
    if (S) for (const e of cs) { if (e.n) { S.lost[e.i] += Math.max(0, e.n - e.mv / e.v0) * 10 * DT; S.dist[e.i] += e.mv * 10 * DT; S.veh[e.i] += e.n * 10 * DT; } S.out[e.i] += e.out; }
    this.costs();
    while (this.win.length && this.win[0][0] < this.time - 900) this.win.shift();
    if (this.tick % 120 === 0) this.log.push([this.hour, this.speed(), this.n, this.time]);
    if (this.log.length > 1440) this.log.shift();
  }
  // Bütün avtomobillərin orta sürəti, km/s
  speed() { let s = 0, n = 0; for (const e of this.E) for (const q of e.q) for (const v of q) if (!v.inc) { s += v.v; n++; } return n ? s / n * 3.6 : 0; }
  // Avtobusların orta sürəti, km/s
  busSpeed() { let a = 0, n = 0; for (const e of this.E) for (const q of e.q) for (const v of q) if (v.type === 'bus') { a += v.v; n++; } return n ? a / n * 3.6 : 0; }
  // Küçə üzrə maşınların orta sürəti (km/s), NİİM ilə müqayisə üçün
  street(name) { let a = 0, n = 0; for (const e of this.E) if (e.name === name && !e.link) for (const q of e.q) for (const v of q) if (!v.inc) { a += v.v; n++; } return n > 4 ? a / n * 3.6 : NaN; }
  // Son 15 dəqiqədə bitən səfərlər: orta müddət (san) və boş yola nisbətən itki
  trips() { let a = 0, f = 0; for (const w of this.win) { a += w[1]; f += w[2]; } const n = this.win.length; return { n, time: n ? a / n : 0, tti: f ? a / f : 1 }; }
  streets(k = 6) {
    const m = new Map();
    for (const e of this.E) { if (!e.name || e.link || !e.n) continue; const o = m.get(e.name) || { name: e.name, n: 0, len: 0, t: 0, f: 0, sv: 0 }; o.n += e.n; o.len += e.len; o.sv += e.vs * e.n; o.f += e.vf * e.n; m.set(e.name, o); }
    return [...m.values()].filter(o => o.len > 700 && o.n > 12).map(o => ({ name: o.name, n: o.n, v: o.sv / o.n * 3.6, r: o.sv / o.f })).sort((a, b) => b.n * (1 - b.r) - a.n * (1 - a.r)).slice(0, k);
  }
  close(ids, sync) { ids.forEach(i => this.closed.add(i)); this.stale = true; this.routes(sync); }
  open(ids, sync) { ids.forEach(i => this.closed.delete(i)); this.stale = true; this.routes(sync); }
  addIncident(i) {
    const e = this.E[i], s = Math.max(e.len * .6, Math.min(8, e.len)), b = { id: -1, e: i, l: 0, y: 0, s, v: 0, len: 8, type: 'inc', k: -1, g: false, f: 1, hue: 0, t0: 0, ff: 0, w: 0, tk: -1, end: 1, inc: true };
    e.inc = b; this.incidents.set(i, b);
    if (e.lanes > 1) { const q = e.q[0]; let k = q.length; while (k && q[k - 1].s < s) k--; q.splice(k, 0, b); }
  }
  delIncident(i) { const e = this.E[i], b = e.inc; if (!b) return; e.inc = null; this.incidents.delete(i); const k = e.q[0].indexOf(b); if (k >= 0) e.q[0].splice(k, 1); }
}
Sim.DT = DT; Sim.profile = profile; Sim.BASE = BASE;
root.Sim = Sim;
/* Ssenari hesablamaları: hamısı eyni başlanğıc vəziyyətdən (m.state) gedir.
   plan = { closed, incidents, timings: [[işıqfor, yaşıllar, sürüşmə]], opt: { cycle, adaptive, openBus, added } } */
function setup(m, plan, seed) {
  const s = new Sim(m.roads, m.signals, m.zones, m.cal, { ...m.opt, ...plan.opt, seed, lazy: true });
  plan.closed.forEach(i => s.closed.add(i)); plan.incidents.forEach(i => s.incidents.set(i, 1));
  plan.timings.forEach(t => s.timing(...t));
  s.load(m.state); s.tally(); return s;
}
function advance(s, minutes, tick) { const N = minutes * 120; for (let k = 1; k <= N; k++) { s.step(); if (k % 60 === 0) tick(k / N); } return s; }
const total = a => a.reduce((x, y) => x + y, 0), SEED = 7, CHECK = 11;   // axtarış və yoxlama fərqli təsadüfi ədədlərlə aparılır
function compare(m, tick) {
  const s = advance(setup(m, m.plan, CHECK), m.minutes, tick), S = s.sum;
  return { lost: total(S.lost) / 3600, speed: total(S.dist) / total(S.veh) * 3.6, done: s.done, n: s.n, sum: S, delays: s.delays(), end: s.dump() };
}
// Optimallaşdırma: Vebster vaxtları, sonra hər işıqfor üzrə dəyişikliyi simulyasiyada sına, yalnız itkini azaldanı saxla
function optimize(m, tick) {
  const R = 4, run = (t, k) => advance(setup(m, { ...m.plan, timings: [...m.plan.timings, ...t] }, SEED), 10, p => tick((k + p) / R));
  let s = run([], 0), d = s.delays(); const base = d, skip = new Set(m.skip);
  const ids = d.map((x, i) => i).filter(i => d[i] && s.J[i].ph[1].length && d[i].rate > .5 && !skip.has(i)).sort((a, b) => d[b].rate - d[a].rate).slice(0, m.count);
  const side = (s, i) => s.J[i].ph.map(p => total(p.map(e => s.sum.lost[e.i])));
  const best = new Map(ids.map(i => [i, { g: null, rate: d[i].rate }])); let cand = new Map(ids.map(i => [i, s.webster(i)]));
  for (let k = 1; k < R; k++) {
    s = run([...cand], k); d = s.delays(); const next = new Map();
    for (const i of ids) {
      const b = best.get(i); if (d[i].rate < b.rate * .98) { b.g = cand.get(i); b.rate = d[i].rate; b.side = side(s, i); }
      const g = (b.g || cand.get(i)).slice(), q = b.side || side(s, i), w = q[0] > q[1] ? 0 : 1, st = Math.max(3, Math.round((g[0] + g[1]) * .08));
      if (k % 2) { g[w] += st; g[1 - w] -= st; } else { g[0] = Math.round(g[0] * .85); g[1] = Math.round(g[1] * .85); }
      next.set(i, g.map(x => Math.max(10, x)));
    }
    cand = next;
  }
  return { tried: ids.length, timings: ids.filter(i => best.get(i).g).map(i => [i, best.get(i).g, null]), before: total(ids.map(i => base[i].rate)), after: total(ids.map(i => best.get(i).rate)) };
}
// Yaşıl dalğa üçün sürət və dövr axtarışı: əvvəl sürət, sonra dövr
function tuneWave(m, tick) {
  const R = 6; let k = 0, cor, base;
  const run = t => { const s = advance(setup(m, { ...m.plan, timings: [...m.plan.timings, ...t] }, SEED), 10, p => tick((k + p) / R)); k++; const d = s.delays(), ids = new Set(cor.flatMap(c => c.sigs.map(x => x.id))); return total([...ids].map(i => d[i].rate)); };
  const s0 = setup(m, m.plan, SEED); cor = s0.corridor(m.name); base = run([]);
  let best = null; const test = (v, C) => { const w = s0.wave(cor, m.dir, v, C), rate = run(w.set); if (!best || rate < best.rate) best = { kmh: v, cycle: C, rate, set: w.set }; };
  for (const v of [35, 45, 55]) test(v, 90);
  for (const C of [75, 110]) test(best.kmh, C);
  return { ...best, base };
}
Sim.jobs = { compare, optimize, wave: tuneWave };
if (typeof importScripts === 'function') root.onmessage = ({ data: m }) => root.postMessage({ r: Sim.jobs[m.job](m, p => root.postMessage({ p })) });
if (typeof module !== 'undefined') module.exports = Sim;
})(typeof self !== 'undefined' ? self : globalThis);
