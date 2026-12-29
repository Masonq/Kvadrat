// a map of Belgrade on a plain canvas; the data comes from OpenStreetMap and Overture Maps
/* Kvart: векторная карта на обычном canvas, без библиотек. Данные: OpenStreetMap, Overture Maps */
const LIGHT = { land: '#F6F4F0', green: '#DCE9D5', water: '#B9D6E4', build: '#EBE7E0', bline: '#DDD8CF', rail: '#CFCAC2', casing: '#DAD5CC', road: '#FFFFFF', main: '#FFF3DC', mcas: '#E6D3AE' };
const DARK = { land: '#0D1418', green: '#11231F', water: '#123344', build: '#1A242A', bline: '#2A363D', rail: '#26323A', casing: '#0D1418', road: '#3B4A52', main: '#F2A65A', mcas: '#0D1418', dark: true };
const AREAS = [['СТАРИ-ГРАД', 250, 800], ['ДОРЧОЛ', 650, 1450], ['ВРАЧАР', 1650, -1180], ['САВСКИ-ВЕНАЦ', -60, -1650], ['НОВЫЙ БЕЛГРАД', -3000, 250], ['ЗЕМУН', -3700, 3300], ['ПАЛИЛУЛА', 2300, 480], ['ЗВЕЗДАРА', 3700, -900], ['СЕНЯК', -500, -2350], ['УШЧЕ', -1700, 900]];
const WL = [['Сава', -870, 230, 1.15], ['Сава', -1500, -1500, 0.75], ['Дунай', 1500, 2650, -0.12], ['Дунай', -2200, 3500, -0.6]];
const PTS = [['Храм Святого Саввы', 1121, -1551], ['Калемегдан', -420, 1230], ['Площадь Славия', 895, -1040], ['Площадь Республики', 402, 465]];
// ширина дороги в метрах и самая тонкая линия в пикселях; с какого масштаба (px на метр) видна
const W = [[17, 2.6, 0], [14, 2.2, 0], [12, 1.7, 0], [10, 1.1, 0.045], [8, 0.8, 0.11], [6, 0.7, 0.2], [4, 0.6, 0.42], [1.6, 0.8, 0.8]];
const mixc = (a, b, t) => 'rgb(' + a.map((x, i) => Math.round(x + (b[i] - x) * t)) + ')';
// the names on the map: Russian for Russian readers, the way the streets are signed for everyone else
const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š' }
const NAMES = { 'СТАРИ-ГРАД': 'STARI GRAD', 'ДОРЧОЛ': 'DORĆOL', 'ВРАЧАР': 'VRAČAR', 'САВСКИ-ВЕНАЦ': 'SAVSKI VENAC', 'НОВЫЙ БЕЛГРАД': 'NOVI BEOGRAD', 'ЗЕМУН': 'ZEMUN', 'ПАЛИЛУЛА': 'PALILULA', 'ЗВЕЗДАРА': 'ZVEZDARA', 'СЕНЯК': 'SENJAK', 'УШЧЕ': 'UŠĆE', 'Сава': 'Sava', 'Дунай': 'Dunav', 'Храм Святого Саввы': 'Hram Svetog Save', 'Калемегдан': 'Kalemegdan', 'Площадь Славия': 'Slavija', 'Площадь Республики': 'Trg republike' }
export const latin = (s) => s.replace(/[а-џ]/gi, (c) => { const l = LAT[c.toLowerCase()]; return l ? (c === c.toLowerCase() ? l : l[0].toUpperCase() + l.slice(1)) : c })
const say = (t, lat) => (lat ? NAMES[t] || latin(t) : t)
const cache = {}, raw = {};      // raw: the packed data, the film worker gets a copy and does not download it again
const sheet = (w, h) => { if (typeof document === 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const load = (u, buf) => cache[u] || (cache[u] = (buf ? Promise.resolve(buf) : fetch(u).then((r) => { if (!r.ok) throw new Error('map'); return r.arrayBuffer(); })).then((b) => { raw[u] = b; return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).json(); }).then((d) => {
const G = 600, cells = new Map(), key = (x, y) => Math.floor(x / G) + ',' + Math.floor(y / G);
const cell = (k) => { let c = cells.get(k); if (!c) cells.set(k, c = { b: new Path2D(), r: d.road.map(() => null), box: [1e9, 1e9, -1e9, -1e9] }); return c; };
const walk = (a, p, close, lamp) => { let x = 0, y = 0, b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; const X = x / d.s, Y = -y / d.s; if (lamp) lamp(X, Y, i); i ? p.lineTo(X, Y) : p.moveTo(X, Y); b = [Math.min(b[0], X), Math.min(b[1], Y), Math.max(b[2], X), Math.max(b[3], Y)]; } if (close) p.closePath(); return b; };
const grow = (c, b) => { const o = c.box; o[0] = Math.min(o[0], b[0]); o[1] = Math.min(o[1], b[1]); o[2] = Math.max(o[2], b[2]); o[3] = Math.max(o[3], b[3]); };
const all = (l) => { const p = new Path2D(); l.forEach((q) => q.forEach((r) => walk(r, p, true))); return p; };
const pts = (a) => { let x = 0, y = 0; const o = new Float32Array(a.length); for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; o[i] = x / d.s; o[i + 1] = -y / d.s; } return o; };
d.build.forEach((q) => { const H = q[0], R = q.slice(1), c = cell(key(R[0][0] / d.s, -R[0][1] / d.s)); (c.p || (c.p = [])).push({ h: H, r: R.map(pts), x: R[0][0] / d.s, y: -R[0][1] / d.s }); R.forEach((r) => grow(c, walk(r, c.b, true))); });
d.road.forEach((l, k) => l.forEach((a) => { const c = cell(key(a[0] / d.s, -a[1] / d.s)); let px = 0, py = 0, left = 14, sd = 1; const lamp = k > 5 ? null : (X, Y, i) => { if (i) { const L = Math.hypot(X - px, Y - py); let s = left; while (s < L) { const t = s / L, o = (W[k][0] / 2 + 1) * sd; (c.l || (c.l = [])).push(px + (X - px) * t - (Y - py) / L * o, py + (Y - py) * t + (X - px) / L * o); sd = -sd; s += 27; } left = s - L; } px = X; py = Y; };
grow(c, walk(a, c.r[k] || (c.r[k] = new Path2D()), false, lamp)); }));
for (let i = 0; i < (d.tree || []).length; i += 3) { const c = cell(key(d.tree[i], -d.tree[i + 1])); (c.t || (c.t = [])).push([d.tree[i], -d.tree[i + 1], d.tree[i + 2]]); }
return { cells: [...cells.values()], water: all(d.water), green: all(d.green), lab: d.lab, park: d.park };
}));
// host = null: без страницы, только рисует кадры (в фоновом потоке, kfilm.js)
export const KMap = (host, o) => {
let D = null, dead = false, raf = 0, anim = null, w = 0, h = 0, dpr = 1, v = { x: o.x, y: o.y, z: o.z };
const C = o.dark ? DARK : LIGHT, inside = (r, x, y) => { let t = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) t = !t; return t; };
let mk = null, hush = false, g = null;
const cv = host && document.createElement('canvas'), front = cv && cv.getContext('2d'), calm = !!host && matchMedia('(prefers-reduced-motion: reduce)').matches;
if (cv) { cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;' + (o.still ? 'pointer-events:none;' : 'cursor:grab;touch-action:' + (o.touch ? 'none' : 'pan-y') + ';') + 'opacity:0;transition:opacity .35s'; host.prepend(cv); }
const clamp = () => { v.z = Math.min(o.max || 2.6, Math.max(Math.max(w / 13600, h / 9900), v.z)); const mx = w / 2 / v.z, my = h / 2 / v.z; v.x = Math.min(6850 - mx, Math.max(-6850 + mx, v.x)); v.y = Math.min(5250 - my, Math.max(-4650 + my, v.y)); };
const project = (x, y) => [(x - v.x) * v.z + w / 2, (v.y - y) * v.z + h / 2];
// обычный кадр: всё рисуется заново. На полёте вместо него работает film (ниже)
const draw = () => {
raf = 0; if (dead || !D || !w || hush || (o.lazy && !plan)) return; clamp();
if (reel.length && compose()) { if (o.onMove) o.onMove(); return; }
g = front; paint(); if (o.onMove) o.onMove(); cv.style.opacity = 1;
};
const paint = () => {
const z = v.z, x0 = v.x - w / 2 / z, x1 = v.x + w / 2 / z, y0 = -v.y - h / 2 / z, y1 = -v.y + h / 2 / z;
g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = C.land; g.fillRect(0, 0, w, h);
g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (w / 2 - v.x * z), dpr * (h / 2 + v.y * z)); g.lineJoin = 'round'; g.lineCap = 'round';
g.fillStyle = C.green; g.fill(D.green, 'evenodd'); g.fillStyle = C.water; g.fill(D.water, 'evenodd');
const vis = D.cells.filter((c) => c.box[0] < x1 && c.box[2] > x0 && c.box[1] < y1 && c.box[3] > y0);
if (z > 0.13 && z < 1.5) { g.globalAlpha = Math.min(1, (z - 0.13) / 0.1); g.fillStyle = C.build; g.strokeStyle = C.bline; g.lineWidth = 0.7 / z; for (const c of vis) { g.fill(c.b, 'evenodd'); if (z > 0.32) g.stroke(c.b); } g.globalAlpha = 1; }
const line = (k, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; for (const c of vis) if (c.r[k]) g.stroke(c.r[k]); };
if (z > 0.1) line(8, C.rail, 1.2 / z);
const wd = (k) => Math.max(W[k][0] * Math.min(1, 0.55 + z * 0.5), W[k][1] / z), on = (k) => z >= W[k][2];
if (on(7)) { g.setLineDash([3 / z, 3.5 / z]); line(7, '#CFC8BC', 1.1 / z); g.setLineDash([]); }
for (const k of [6, 5, 4, 3, 2, 1, 0]) if (on(k)) line(k, k < 2 ? C.mcas : C.casing, wd(k) + (k > 4 ? 1.2 : 1.8) / z);
if (C.dark) { const a = z < 0.6 ? 1 : Math.max(0, 1 - (z - 0.6) / 2); if (a) for (const [m, q] of [[7, 0.05], [3.4, 0.09]]) for (const k of [2, 1, 0]) line(k, 'rgba(255,150,64,' + q * a * (k === 2 ? 0.6 : 1) + ')', wd(k) + m / z); }
for (const k of [6, 5, 4, 3, 2, 1, 0]) if (on(k)) line(k, C.dark ? mixc(k < 2 ? [246, 179, 110] : k === 2 ? [201, 141, 85] : k === 3 ? [124, 106, 87] : [69, 83, 90], k < 3 ? [98, 78, 62] : [50, 62, 69], Math.min(1, Math.max(0, (z - 0.5) / 1))) : k < 2 ? C.main : k === 5 ? '#FBF8F2' : C.road, wd(k));
if (z > 0.8) detail(z, vis);
if (z > 1.1) rise(z, vis);
labels(z);
};
// деревья и свет фонарей вблизи
let spr = null; const glow = () => { if (spr) return spr; spr = sheet(128, 128); const q = spr.getContext('2d'), a = q.createRadialGradient(64, 64, 0, 64, 64, 64); a.addColorStop(0, 'rgba(255,196,124,.75)'); a.addColorStop(0.08, 'rgba(255,176,96,.42)'); a.addColorStop(0.4, 'rgba(255,150,70,.12)'); a.addColorStop(1, 'rgba(255,140,60,0)'); q.fillStyle = a; q.fillRect(0, 0, 128, 128); return spr; };
const detail = (z, vis) => {
const a = Math.min(1, (z - 0.8) / 0.7), t = vis.filter((c) => c.t); g.globalAlpha = a;
if (C.dark) { const s = glow(), R = 15; g.globalCompositeOperation = 'lighter'; const X = w / 2 / z + R, Y = h / 2 / z + R; for (const c of vis) if (c.l) for (let i = 0; i < c.l.length; i += 2) if (Math.abs(c.l[i] - v.x) < X && Math.abs(c.l[i + 1] + v.y) < Y) g.drawImage(s, c.l[i] - R, c.l[i + 1] - R, R * 2, R * 2); g.globalCompositeOperation = 'source-over'; }
for (const [f, dx, col] of C.dark ? [[1, 0, '#13291F'], [0.68, -0.18, '#1E3B2C']] : [[1, 0, '#BFD6B4'], [0.66, -0.18, '#CFE2C5']]) { g.fillStyle = col; g.beginPath(); for (const c of t) for (const e of c.t) { const r = e[2] * f, x = e[0] + e[2] * dx, y = e[1] + e[2] * dx; g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } g.fill(); }
g.globalAlpha = 1;
};
// дома поднимаются, когда камера подлетает близко
const rise = (z, vis) => {
const up = Math.min(1, (z - 1.1) / 1.2), F = 0.0075 * up * Math.min(1, 0.12 + z / 6), X = v.x, Y = -v.y, L = [], mx = w / 2 / z + 60, my = h / 2 / z + 60;
for (const c of vis) if (c.p) for (const b of c.p) if (Math.abs(b.x - X) < mx && Math.abs(b.y - Y) < my) L.push(b);
L.sort((a, b) => Math.hypot(b.x - X, b.y - Y) - Math.hypot(a.x - X, a.y - Y)); g.lineWidth = 0.8 / z;
const D0 = C.dark ? ['#131C21', '#202C33', '#263239', '#36454E'] : ['#D9D3C8', '#E3DED4', '#F1EDE6', '#D5CEC2'];
for (const b of L) { const me = b === mk, k = 1 + Math.min(60, b.h) * F, q = (a, i) => [X + (a[i] - X) * k, Y + (a[i + 1] - Y) * k];
for (const s of [0, 1]) { g.fillStyle = me ? (s ? '#8E2C18' : '#6E2010') : D0[s]; g.beginPath(); for (const r of b.r) for (let i = 0, n = r.length; i < n; i += 2) { const j = (i + 2) % n, ax = r[i], ay = r[i + 1], bx = r[j], by = r[j + 1]; if ((Math.abs(bx - ax) > Math.abs(by - ay) ? 1 : 0) !== s) continue; const p = q(r, i), t = q(r, j); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(t[0], t[1]); g.lineTo(p[0], p[1]); g.closePath(); } g.fill('nonzero'); }
if (C.dark && z > 1.9 && b.h > 7) { g.strokeStyle = me ? 'rgba(255,214,160,' + 0.9 * Math.min(1, (z - 1.9) / 1.2) + ')' : 'rgba(255,190,120,' + 0.5 * Math.min(1, (z - 1.9) / 1.2) + ')'; const lw = g.lineWidth, n = Math.min(6, Math.max(2, Math.round(b.h / 3.4))); g.lineWidth = Math.min(0.55, b.h * F * 14 / n * 0.5); g.lineCap = 'butt'; g.setLineDash([1.2, 2.6, 1.2, 6.5, 1.2, 11]); g.lineDashOffset = b.x % 17; g.beginPath(); for (let s = 1; s < n; s++) { const e = 1 + Math.min(60, b.h) * F * s / n; for (const r of b.r) for (let i = 0, m = r.length; i < m; i += 2) { const j = (i + 2) % m; if (Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]) < 6) continue; g.moveTo(X + (r[i] - X) * e, Y + (r[i + 1] - Y) * e); g.lineTo(X + (r[j] - X) * e, Y + (r[j + 1] - Y) * e); } } g.stroke(); g.setLineDash([]); g.lineWidth = lw; g.lineCap = 'round'; }
g.beginPath(); for (const r of b.r) { for (let i = 0; i < r.length; i += 2) { const p = q(r, i); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.closePath(); } g.fillStyle = me ? '#C9492D' : D0[2]; g.fill('evenodd'); g.strokeStyle = me ? '#F0896D' : D0[3]; g.stroke(); }
};
const labels = (z) => {
g.setTransform(dpr, 0, 0, dpr, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
const top = v.top || (o.top ? o.top(z) : 0), taken = [], put = (t, x, y, a, size, col, wt, sp, halo) => {
t = say(t, o.lat);
g.font = wt + ' ' + size + 'px "Golos Text Variable",sans-serif'; if ('letterSpacing' in g) g.letterSpacing = (sp || 0) + 'px';
const m = g.measureText(t).width, s = Math.abs(Math.sin(a)), c = Math.abs(Math.cos(a)), bw = (m * c + size * s) / 2 + 8, bh = (m * s + size * c) / 2 + 6;
if (y < top) return false;
if (x + bw < 0 || x - bw > w || y + bh < 0 || y - bh > h) return false;
const n = Math.max(1, Math.round(m / 26)), pts = []; for (let i = 0; i <= n; i++) { const q = (i / n - 0.5) * m; pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
if (pts.some((p) => taken.some((q) => Math.abs(p[0] - q[0]) < 18 && Math.abs(p[1] - q[1]) < size + 5))) return false;
taken.push(...pts); g.save(); g.translate(x, y); g.rotate(a); if (halo) { g.strokeStyle = halo; g.lineWidth = 3.5; g.strokeText(t, 0, 0); } g.fillStyle = col; g.fillText(t, 0, 0); g.restore(); return m; };
const P = (x, y) => project(x, y), dk = C.dark, H = dk ? 'rgba(13,20,24,.85)' : 'rgba(255,255,255,.92)', T = (a, b) => dk ? b : a;
WL.forEach(([t, x, y, a]) => { const p = P(x, y); put(t, p[0], p[1], -a, z > 0.2 ? 17 : 15, T('#4F87A3', '#5F9DB8'), 500, 2, null); });
if (z < 0.75) AREAS.forEach(([t, x, y]) => { const p = P(x, y); put(t, p[0], p[1], 0, z > 0.2 ? 14 : 12, T('#4A5259', '#AEBBC2'), 600, 1.4, H); });
if (z > 0.13) PTS.forEach(([t, x, y]) => { if (o.still && o.quiet) return; const p = P(x, y), m = put(t, p[0], p[1] - 13, 0, 13, T('#33505C', '#E8EEF1'), 600, 0, H); if (m) { g.beginPath(); g.arc(p[0], p[1], 4, 0, 7); g.fillStyle = '#33505C'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.stroke(); } });
D.park.forEach(([t, x, y, s]) => { if (s * z > 70) { const p = P(x, y); put(t, p[0], p[1], 0, 12.5, T('#4B7A4A', '#5E8F78'), 500, 0, dk ? null : 'rgba(236,244,232,.9)'); } });
const mn = [0.1, 0.1, 0.17, 0.27, 0.45, 0.45];
for (const [t, k, x, y, a, sp] of D.lab) { if (z < mn[k]) continue; const p = P(x, y); if (p[0] < -60 || p[0] > w + 60 || p[1] < -60 || p[1] > h + 60) continue; const size = (k < 3 ? 12.5 : 11.5) + Math.min(5, Math.max(0, z - 1.2) * 1.6); if (t.length * size * 0.56 > sp * z * 1.25) continue; put(t, p[0], p[1], -a, size, T(k < 3 ? '#5B5348' : '#757069', k < 3 ? '#E2D3C2' : '#93A0A7'), 500, 0, H); }
if ('letterSpacing' in g) g.letterSpacing = '0px';
};
// Полёт без рывков. Перерисовать город за 1/60 секунды нельзя, поэтому кадры пути готовятся заранее,
// а при прокрутке только растягиваются и плавно сменяют друг друга. Когда движение стихло, рисуется точный кадр.
// Рисует их фоновый поток (kfilm.js), страница его не ждёт. Где он не поддерживается, кадры рисуются здесь же, по одному.
const M = 1.16; let reel = [], plan = null, job = 0, calmT = 0, fadeR = 0, wk = null, ask = 0, spot = null; const wait4 = new Map();
const snap = (f, W, H, R) => { const c = sheet(Math.round(W * R), Math.round(H * R)), old = [g, w, h, dpr, v]; g = c.getContext('2d', { alpha: false }); w = W; h = H; dpr = R; v = { ...f }; paint(); [g, w, h, dpr, v] = old; return { ...f, W, H, R, c }; };
const free = (f) => { if (f && f.c.close) f.c.close(); };
const frame = (i) => { const W = Math.ceil(w * M), H = Math.ceil(h * M), f = plan.views[i]; return [f, W, H, f.full ? dpr : Math.min(dpr, Math.sqrt((plan.px || 2.6e6) / (W * H)))]; };
const shoot = (i) => { reel[i] = snap(...frame(i)); };
const next = () => { job = 0; if (dead || !plan) return; const i = plan.views.findIndex((_, n) => !reel[n]); if (i < 0) return; shoot(i); job = setTimeout(next, 30); };
// кадр от фонового потока; done(null), если поток отказал
const order = (a, done) => { if (!wk) return done(null); const id = ++ask; wait4.set(id, done); wk.postMessage({ id, f: { ...a[0], top: o.top ? o.top(a[0].z) : 0 }, W: a[1], H: a[2], R: a[3], spot }); };
const lost = () => { if (wk) wk.terminate(); wk = null; o.worker = null; const l = [...wait4.values()]; wait4.clear(); l.forEach((d) => d(null)); };
const hire = () => { if (wk || !o.worker || !raw[o.data]) return !!wk; try { wk = o.worker(); } catch { wk = null; o.worker = null; return false; }
wk.onerror = lost; wk.onmessage = ({ data: m }) => { if (m.bad) return lost(); const d = wait4.get(m.id); wait4.delete(m.id); if (d) d({ ...m.f, W: m.W, H: m.H, R: m.R, c: m.c }); else m.c.close(); };
wk.postMessage({ data: o.data, buf: raw[o.data], lat: o.lat, dark: o.dark, still: o.still, quiet: o.quiet }); return true; };
// сначала каждый третий кадр, потом между ними: пролистать можно сразу, резкость добирается следом
const roll = () => { const pl = plan, n = pl.views.length, line = []; for (const s of [3, 1]) for (let i = s === 3 ? 1 : 0; i < n; i += s) if (!line.includes(i)) line.push(i);
const go = () => { if (dead || plan !== pl) return; let i; do i = line.shift(); while (i !== undefined && reel[i]); if (i === undefined) return;
order(frame(i), (f) => { if (dead || plan !== pl) return free(f); if (!f) { clearTimeout(job); job = setTimeout(next, 30); return; } reel[i] = f; go(); }); }; go(); go(); };
const film = (views, first, wait, px) => { o.lazy = false; clearTimeout(job); reel.forEach(free); reel = []; plan = null; if (!D || !w || calm) return; plan = { views, px, w, h }; const bg = hire(); for (let i = 0; i < (bg ? 1 : first); i++) shoot(i); if (bg) roll(); else job = setTimeout(next, wait || 0); };
// насколько кадр перекрывает экран: 0 и меньше значит, что виден его край
const slack = (f) => { const s = v.z / f.z, X = (f.x - v.x) * v.z, Y = (v.y - f.y) * v.z; return Math.min((f.W * s / 2 - Math.abs(X)) / w - 0.5, (f.H * s / 2 - Math.abs(Y)) / h - 0.5); };
const lay = (f, a) => { const s = v.z / f.z; front.globalAlpha = a; front.drawImage(f.c, (f.x - v.x) * v.z + w / 2 - f.W * s / 2, (v.y - f.y) * v.z + h / 2 - f.H * s / 2, f.W * s, f.H * s); front.globalAlpha = 1; };
const compose = () => {
let base = -1, top = null, a = 0;
for (let i = 0; i < reel.length; i++) { const f = reel[i]; if (!f) continue; const e = slack(f); if (e <= 0) continue; const q = Math.min(1, e / 0.055); if (q === 1 || base < 0) { base = i; top = null; } else { top = f; a = q; break; } }
if (base < 0) return false;
cancelAnimationFrame(fadeR); clearTimeout(calmT);
front.setTransform(dpr, 0, 0, dpr, 0, 0); front.imageSmoothingQuality = 'low'; lay(reel[base], 1); if (top) lay(top, a * a * (3 - 2 * a)); cv.style.opacity = 1;
const b = reel[base]; if (top || Math.abs(v.z / b.z - 1) > 0.004 || b.R < dpr - 0.01) calmT = setTimeout(settle, 240);
return true;
};
const settle = () => { if (dead || !D || !w || hush) return; if (o.busy && o.busy()) { calmT = setTimeout(settle, 240); return; }
const at = { ...v }, same = () => !dead && !hush && at.x === v.x && at.y === v.y && at.z === v.z && !raf;
const show = (f) => { if (!same()) return free(f); const t0 = performance.now(); const step = () => { const a = Math.min(1, (performance.now() - t0) / 200); front.setTransform(dpr, 0, 0, dpr, 0, 0); front.globalAlpha = a < 1 ? 0.3 : 1; front.drawImage(f.c, 0, 0, w, h); front.globalAlpha = 1; if (a < 1) fadeR = requestAnimationFrame(step); else free(f); }; step(); };
if (wk) order([at, w, h, dpr], (f) => (f ? show(f) : same() && show(snap(at, w, h, dpr)))); else show(snap(at, w, h, dpr)); };
const mark = (x, y) => { spot = [x, y]; mk = null; if (D) for (const c of D.cells) if (c.p) for (const b of c.p) if (inside(b.r[0], x, -y)) mk = b; if (!mk && D) { let q = 1e9; for (const c of D.cells) if (c.p) for (const b of c.p) { const t = Math.hypot(b.x - x, b.y + y); if (b.h > 12 && b.r[0].length < 16 && t < q) { q = t; mk = b; } } } if (!mk) return null; const r = mk.r[0]; let a = 1e9, e = 1e9, c = -1e9, f = -1e9; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); e = Math.min(e, -r[i + 1]); f = Math.max(f, -r[i + 1]); } return { x: (a + c) / 2, y: (e + f) / 2, w: c - a, h: f - e, r }; };
if (!host) return { load: (u, buf) => load(u, buf).then((d) => { D = d; }), mark, shot: (f, W, H, R) => snap(f, W, H, R).c.transferToImageBitmap() };
const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(draw); };
const size = () => { const r = host.getBoundingClientRect(); w = host.clientWidth; h = host.clientHeight; dpr = Math.min(o.dpr || 3, Math.max(1, window.devicePixelRatio || 1) * (w && r.width / w > 1.05 ? r.width / w : 1)); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); raf && cancelAnimationFrame(raf); raf = 0; if (plan && (Math.abs(w / plan.w - 1) > 0.02 || Math.abs(h / plan.h - 1) > 0.12)) { const p = plan; film(p.views, 2, 400, p.px); } draw(); };
const fly = (t, ms) => { cancelAnimationFrame(anim); const a = { ...v }, b = { ...v, ...t }, T = performance.now(); if (calm || ms === 0) { v = b; return kick(); } const dist = Math.hypot(b.x - a.x, b.y - a.y) * Math.min(a.z, b.z), len = ms || Math.min(1100, 450 + dist * 0.6);
const step = (n) => { if (dead) return; const q = Math.min(1, (n - T) / len), e = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2; v = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, z: a.z * Math.pow(b.z / a.z, e) }; draw(); if (q < 1) anim = requestAnimationFrame(step); }; anim = requestAnimationFrame(step); };
// один палец двигает карту, два пальца приближают
let hold = null; const fing = new Map(), from = new Map(), at = (e) => { const r = cv.getBoundingClientRect(), k = r.width / w || 1; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
const grip = () => { const f = [...fing.values()]; if (!f.length) { hold = null; return; } const c = f.length > 1 ? [(f[0][0] + f[1][0]) / 2, (f[0][1] + f[1][1]) / 2] : f[0]; hold = { x: v.x + (c[0] - w / 2) / v.z, y: v.y - (c[1] - h / 2) / v.z, d: f.length > 1 ? Math.hypot(f[0][0] - f[1][0], f[0][1] - f[1][1]) : 0, z: v.z }; };
const dn = (e) => { if (e.button) return; cancelAnimationFrame(anim); if (fing.size < 2) fing.set(e.pointerId, at(e)); from.set(e.pointerId, [e.clientX, e.clientY]); if (e.currentTarget === cv) cv.setPointerCapture(e.pointerId); grip(); cv.style.cursor = 'grabbing'; }, mv = (e) => { if (!hold || !fing.has(e.pointerId)) return; const s0 = from.get(e.pointerId); if (s0 && fing.size < 2 && Math.hypot(e.clientX - s0[0], e.clientY - s0[1]) < 6) return; if (s0) { from.delete(e.pointerId); if (e.currentTarget !== cv) try { cv.setPointerCapture(e.pointerId); } catch (x) {} } fing.set(e.pointerId, at(e)); const f = [...fing.values()], c = f.length > 1 ? [(f[0][0] + f[1][0]) / 2, (f[0][1] + f[1][1]) / 2] : f[0]; if (hold.d) v.z = hold.z * Math.hypot(f[0][0] - f[1][0], f[0][1] - f[1][1]) / hold.d; clamp(); v.x = hold.x - (c[0] - w / 2) / v.z; v.y = hold.y + (c[1] - h / 2) / v.z; kick(); }, up = (e) => { fing.delete(e.pointerId); grip(); if (!fing.size) cv.style.cursor = 'grab'; };
for (const el of o.over ? [cv, o.over] : [cv]) { el.addEventListener('pointerdown', dn); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); }
cv.addEventListener('dblclick', () => fly({ z: v.z * 1.7 }, 350));
const wh = (e) => { if (!o.touch && !e.ctrlKey && !e.metaKey) return; e.preventDefault(); v.z *= Math.exp(-e.deltaY * (o.touch && !e.ctrlKey ? 0.002 : 0.01)); kick(); }; cv.addEventListener('wheel', wh, { passive: false });
const ro = new ResizeObserver(size); ro.observe(host); size();
load(o.data).then((d) => { D = d; draw(); if (o.onReady) o.onReady(); if (document.fonts) document.fonts.load('500 12px "Golos Text Variable"', 'Аб').then(kick, () => {}); }).catch(() => { delete cache[o.data]; host.classList.add('nomap'); if (o.onBad) o.onBad(); });
return { project: (x, y) => project(x, y), get view() { return { ...v }; }, get size() { return [w, h]; }, film, set(n) { if (reel.length && n.x === v.x && n.y === v.y && n.z === v.z) return; v = { x: n.x, y: n.y, z: n.z }; raf && cancelAnimationFrame(raf); draw(); }, mark, get ready() { return !!D; }, sleep(x) { if (hush === x) return; hush = x; if (!x) kick(); }, zoom: (k) => fly({ z: v.z * k }, 300), fly, fit: (pts, pad, ms) => { if (!pts.length) return; const X = pts.map((p) => p[0]), Y = pts.map((p) => p[1]), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y); fly({ x: (a + b) / 2, y: (c + d) / 2, z: Math.min(0.55, (w - pad * 2) / Math.max(400, b - a), (h - pad * 2) / Math.max(400, d - c)) }, ms); }, destroy() { dead = true; clearTimeout(job); clearTimeout(calmT); cancelAnimationFrame(fadeR); if (wk) wk.terminate(); wk = null; wait4.clear(); reel.forEach(free); reel = []; plan = null; if (o.over) for (const [n, f] of [['pointerdown', dn], ['pointermove', mv], ['pointerup', up], ['pointercancel', up]]) o.over.removeEventListener(n, f); ro.disconnect(); cv.remove(); } };
};
