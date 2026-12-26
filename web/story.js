// "The Banana Bank Job": satu tokoh, satu tujuan (atap), satu benda (kantong oranye berisi pisang).
// Kantong itu berganti arti: pistol -> bahan tertawaan -> atap saat hujan -> barang bukti -> tiket ke sel yang hangat.
// Semua waktu diambil dari kata voiceover (words.js). Struktur: BABAK (satu tempat, satu waktu) berisi GAMBAR (satu sudut kamera).
import { WORDS, ENV } from './words.js';
import { M, clamp, lerp, ramp } from './motion.js';
import { terrainH, ORG } from './world.js';
import { POSE, EXPR, UPM } from './cast.js';
import { V } from './engine.js';
export const FPS = 30, AKHIR_KATA = WORDS[WORDS.length - 1].e, TOTAL = Math.floor((AKHIR_KATA + .45) * FPS); // selesai < 0,5 detik setelah kata terakhir
const norm = (w) => w.toLowerCase().replace(/[^a-z]/g, '');
/** detik mulai kata ke-n (n mulai 1) */
export const W = (w, n = 1) => { let c = 0; for (const o of WORDS) if (norm(o.w) === w && ++c === n) return o.s; throw new Error('kata tidak ada: ' + w + n); };
export const LEAD = .067, sm = M.smooth, R3 = Math.PI / 180;

// ---------- mulut narator ----------
const VW = { a: [1, 1], e: [.66, 1.1], i: [.45, 1.18], o: [.82, .74], u: [.5, .62] };
export const mouthAt = (t) => { let o = 0, w = 1; for (const d of [-.02, .02]) { const x = t + d, wd = WORDS.find((q) => x >= q.s && x <= q.e); if (!wd) continue; const v = wd.v.find((q) => x >= q[1] - .015 && x <= q[2] + .015), env = ENV[Math.min(ENV.length - 1, Math.max(0, Math.round(x * 30)))] || 0, k = v ? (VW[v[0]] || [0, 1]) : [.35, 1]; o += .5 * k[0] * clamp(env * 6.5, .25, 1); w = v && VW[v[0]] ? k[1] : w; } return [o, w]; };

// ---------- akting berbasis kunci ----------
const NUM = ['h', 'tilt', 'headTilt', 'look', 'lookY', 'bob', 'jump', 'dir', 'lean'];
const AWAL = { L: 'hang', R: 'hang', e: 'smile', h: 0, tilt: 0, headTilt: 0, look: 0, lookY: 0, bob: 0, jump: 0, dir: 0, lean: 0 };
/** res(spec, sisi) mengubah pose bernama, koordinat gambar, atau titik dunia {w:[x,y,z]} menjadi koordinat tangan */
export function acting(t, keys, res) {
  let cur = { ...AWAL }, st = null; const N0 = (c) => ({ ...c, L: res(c.L, -1), R: res(c.R, 1), e: { ...EXPR[c.e] } });
  for (const [k0, v] of keys) {
    const k = k0 - LEAD, nx = { ...cur, ...v }; if (t < k && st) break; const u = st ? clamp((t - k) / (v.d || .22)) : 1, b = v.lurus ? sm(u) : M.back(u, 1.6), s = sm(u), N = N0(nx), P = st || N; st = {};
    const mx = (a, c) => [lerp(a[0], c[0], b), lerp(a[1], c[1], b), u > .3 ? c[2] : a[2], lerp(a[3], c[3], u)]; st.L = mx(P.L, N.L); st.R = mx(P.R, N.R); st.e = {}; for (const q in N.e) st.e[q] = lerp(P.e[q], N.e[q], clamp(u * 1.7)); for (const q of NUM) st[q] = lerp(P[q], N[q], q === 'headTilt' || q === 'tilt' ? b : s); cur = nx;
  }
  return st;
}
const blink = (t, s) => { const p = 1.9 + (s * .37) % 1.3, x = (t + s * 1.7) % p; return x < .13 ? 1 - Math.abs(x - .065) / .065 : 0; };

// ---------- langkah: telapak dikunci ke titik dunia ----------
export function gait(t, { at, len, t0, t1, n, angkat = .12 }) {
  const e = (x) => { x = clamp(x); const a = .14; return x < a ? x * x / (2 * a) / (1 - a) : x > 1 - a ? 1 - (1 - x) * (1 - x) / (2 * a) / (1 - a) : (x - a / 2) / (1 - a); };
  const T = (t - t0) / (t1 - t0), foot = [0, 0], lift = [0, 0]; for (let j = 0; j < n; j++) { const i = j % 2, u = clamp(T * n - j); if (u <= 0) break; const to = j >= n - 2 ? len : len * e((j + 1.5) / n); foot[i] = lerp(foot[i], to, sm(u)); lift[i] = u < 1 ? Math.sin(Math.PI * u) * angkat : 0; }
  return { body: at(len * e(T)), foot: foot.map(at), lift, moving: T > 0 && T < 1, ph: T * n };
}
/** jalur patah-patah dari titik-titik [x,z] */
const jalur = (P, t0, t1, n, o = {}) => { const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const len = S[S.length - 1]; return { len, t0, t1, n, ...o, P, at: (u) => { let i = 1; while (i < S.length - 1 && u > S[i]) i++; const k = clamp((u - S[i - 1]) / (S[i] - S[i - 1] || 1)), x = lerp(P[i - 1][0], P[i][0], k), z = lerp(P[i - 1][1], P[i][1], k); return [x, 0, z]; } }; };

// ---------- pembuat tokoh ----------
const SEED = { hero: 3, rob: 7, kasir: 12, pol1: 5, pol2: 9, sersan: 4, hakim: 8, pengacara: 2, sipir: 6 };
let ox = 0; // titik asal set yang sedang dibangun
const D3 = (p) => [p[0] + ox, p[1], p[2]];
/** o: walk, mouth, laugh, shiver, tutup (tinggi benda yang menutupi badan), miring (kartu ikut mendongak), pegang (tangan digambar di depan benda) */
function A(who, t, pos, keys, o = {}) {
  const sd = SEED[who] ?? 1 + (o.seed || 0) * 1.7, g = o.walk ? gait(t, o.walk) : null, p = g ? g.body : [pos[0], 0, pos[1]], B = [p[0] + ox, 0, p[2]]; B[1] = pos && pos[2] !== undefined && !g ? pos[2] : terrainH(B[0], B[2]);
  const foot = g ? g.foot.map((q) => { const x = q[0] + ox; return [x, terrainH(x, q[2]), q[2]]; }) : null; const kf = keys.map(([k, v]) => { const q = { ...v }; for (const s of ['L', 'R']) if (q[s] && q[s].w) { const w = q[s].w; q[s] = { ...q[s], w: typeof w === 'function' ? D3(w(t)) : D3(w) }; } return [k, q]; });
  let mouth = 0, mw = 1; if (who === 'hero' && o.narasi) [mouth, mw] = mouthAt(t); if (o.bicara && t > o.bicara[0] && t < o.bicara[1]) mouth = .25 + .65 * Math.abs(Math.sin(t * 17 + sd) * Math.sin(t * 7.3)); const tw = o.tawa && t > o.tawa[0] && t < o.tawa[1] ? 1 : 0; if (tw) mouth = .55 + .40 * Math.abs(Math.sin((t - o.tawa[0]) * 13));
  return { who, B, foot, lift: g ? g.lift : [0, 0], keys: kf, stance: o.stance ?? .105, moving: !!(g && g.moving), ph: g ? g.ph : 0, walk: o.walk, tutup: o.tutup || 0, miring: o.miring || 0, pegang: o.pegang || '', duduk: o.duduk, figuran: !!o.figuran, gemetar: o.gemetar ? (o.gemetar === true ? 1 : o.gemetar) : 0, tw, sd, id: o.id || who,
    dasar: { who, mouth, mw, f: t * 30, blink: blink(t, sd), hold: o.hold || null, tears: o.tears ? (t * .8) % 1 + .001 : 0, sweat: o.sweat ? (t * 1.1) % 1 + .001 : 0, steam: o.steam ? t % 1 + .001 : 0, blush: o.blush || 0 }, t };
}
const orang = (n, t, x, z, h, v, o = {}) => A('w' + n, t, [x, z], [[-1, { h, L: 'hang', R: 'hang', e: 'serious', ...v[0] }], ...v.slice(1)], { figuran: true, id: 'w' + n + '_' + x.toFixed(1) + '_' + z.toFixed(1), seed: n + x * 3 + z, ...o });
const w = (x, y, z, s = 'fist', b = -1) => ({ w: [x, y, z], s, b });

// ---------- benda ----------
const nrm = V.norm, crs = V.cross;
/** matriks benda dari arah sumbu x dan atas */
const basis = (p, x, up, s) => { x = nrm(x); let z = nrm(crs(x, up)); const y = crs(z, x), S = Array.isArray(s) ? s : [s, s, s]; return [...x.map((v) => v * S[0]), 0, ...y.map((v) => v * S[1]), 0, ...z.map((v) => v * S[2]), 0, ...p, 1]; };
const B = (m, M4, c, k) => ({ m, M4, c, k }), P_ = (p, d, s) => p.map((v, i) => v + d[i] * s);
export const pisang = (p, x, up = [0, 1, 0], s = .44) => B('banana', basis(p, x, up, s), [1, 1, 1], 20);
/** kantong diarahkan; buka 0..1 menggeser plastik ke belakang sampai pisangnya kelihatan */
export const bidik = (hand, d, buka = 0, s = .54) => { d = nrm(d); const c = P_(hand, d, .26 * s); return [pisang(P_(c, d, .05 * s), d, [0, 1, 0], s * .86), B('bagAim', basis(P_(P_(c, d, -.72 * s * buka), [0, -1, 0], .10 * s * buka), d, [0, 1, 0], [s * (1 - .42 * buka), s, s]), [1, 1, 1], 21)]; };
/** kantong dijinjing; isi: pisang mencuat, uang */
export const jinjing = (hand, { sway = 0, yaw = 0, s = .92, isi = 1, uang = 0, tegak = 0 } = {}) => { const x = [Math.cos(yaw), Math.sin(sway) * .9, -Math.sin(yaw)], up = nrm([Math.sin(-sway) * Math.cos(yaw), 1, 0]), o = [B('bagHang', basis(hand, x, up, s), [1, 1, 1], 21), B('handles', basis(hand, x, up, s), [1, 1, 1], 21)]; const d = (a, b) => P_(P_(hand, up, a * s), nrm(x), b * s); if (isi) o.push(pisang(d(-.36 + tegak, -.03), P_(up, nrm(x), .35), crs(nrm(x), up), .40)); for (let i = 0; i < uang; i++) o.push(ikat(d(-.28 + .03 * i, .05 + (i % 2) * .05 - .03 * i), yaw + i * .5, 1.15 + i * .1)); return o; };
/** satu ikat uang */
export const ikat = (p, ry = 0, rx = 0, s = 1) => B('ikat', { trs: [p, ry, [.30 * s, .055 * s, .15 * s], rx] }, [1, 1, 1], 0);
const kotak = (p, s, c, k = 3, ry = 0, rx = 0, rz = 0) => B('box', { trs: [p, ry, s, rx, rz] }, c, k), silinder = (p, s, c, k = 3, ry = 0, rx = 0, rz = 0) => B('cyl', { trs: [p, ry, s, rx, rz] }, c, k), papan = (n, p, w_, h, ry = 0, rx = 0, rz = 0, d = .03) => B('papan', { trs: [p, ry, [w_, h, d], rx, rz] }, n, 4);
const lintas = (a, b, h, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + h * 4 * u * (1 - u), lerp(a[2], b[2], u)];

// ---------- kamera ----------
/** kunci [detik, posisi, titik lihat, fov, roll]; gerak halus dan tidak pernah berhenti total */
const cam = (...K) => (t) => { const l = K.length - 1; let i = 0; while (i < l - 1 && t > K[i + 1][0]) i++; const a = K[i], b = K[Math.min(l, i + 1)], u = clamp((t - a[0]) / ((b[0] - a[0]) || 1), -.05, 1.12), k = lerp(u, sm(u), l > 1 ? .75 : .35), m = (p, q) => p.map((v, j) => lerp(v, q[j], k)); return { pos: D3(m(a[1], b[1])), look: D3(m(a[2], b[2])), fov: lerp(a[3], b[3], k), roll: lerp(a[4] || 0, b[4] || 0, k) }; };

// ---------- suasana ----------
const S_SIANG = nrm([-.80, .50, .27]);
export const SUASANA = {
  bank: { sun: S_SIANG, cSun: [2.7, 2.25, 1.55], sky: [.40, .41, .44], gnd: [.30, .25, .19], fog: [.55, .52, .46], kf: .004, langit: [1, 0, 0, 0], kartu: [.80, .79, .76], tint: [1.03, 1, .96], berkas: [.050, .042, .026], lampu: [[-2.6, 2.9, 2.2], [0, 2.9, 2.2], [2.6, 2.9, 2.2], [0, 2.9, -3.3], [3, 2.9, -3.3]], cL: [1.15, .84, .46], rL: 2.6, ext: 9.5, pusat: [0, 1, 1], lunak: 2.6 },
  bankSore: { sun: nrm([-.86, .30, .22]), cSun: [3.0, 1.75, .75], sky: [.34, .30, .34], gnd: [.27, .20, .15], fog: [.55, .40, .28], kf: .004, langit: [.35, .65, 0, 0], kartu: [.80, .75, .68], tint: [1.07, .98, .88], berkas: [.075, .044, .018], lampu: [[-2.6, 2.9, 2.2], [0, 2.9, 2.2], [2.6, 2.9, 2.2], [0, 2.9, -3.3], [3, 2.9, -3.3]], cL: [1.5, 1.0, .5], rL: 2.8, ext: 9.5, pusat: [0, 1, 1], lunak: 3 },
  siang: { sun: nrm([.42, .66, .62]), cSun: [1.55, 1.34, 1.0], sky: [.26, .33, .47], gnd: [.17, .15, .12], fog: [.50, .66, .84], kf: .0032, langit: [1, 0, 0, 0], kartu: [.80, .81, .84], tint: [1, 1, 1], ext: 15, lunak: 1.7 },
  sore: { sun: nrm([.66, .40, .64]), cSun: [1.95, 1.28, .66], sky: [.24, .26, .38], gnd: [.18, .14, .10], fog: [.72, .60, .50], kf: .0036, langit: [.62, .38, 0, 0], kartu: [.82, .78, .74], tint: [1.05, 1, .93], ext: 14, lunak: 2 },
  senja: { sun: nrm([-.30, .105, -.95]), cSun: [2.6, 1.05, .30], sky: [.20, .14, .24], gnd: [.13, .08, .09], fog: [.62, .27, .16], kf: .0040, langit: [0, 1, 0, 0], kartu: [.56, .45, .47], tint: [1.05, .97, .95], lampu: [[0, 4, -2.6], [9, 4, -2.6], [-9, 4, -2.6]], cL: [1.6, 1.0, .42], rL: 3.2, ext: 13, lunak: 2.4 },
  malam: { sun: nrm([-.8, .5, .2]), cSun: [.20, .28, .52], sky: [.150, .175, .235], gnd: [.10, .095, .09], fog: [.05, .06, .09], kf: .002, langit: [0, 0, 1, 0], kartu: [.52, .52, .56], tint: [1, .99, 1.02], lampu: [[0, 2.4, .6], [-2.6, 2.4, 2.6], [1.5, 1.7, -1.0]], cL: [2.2, 1.45, .70], rL: 2.6, ext: 7, pusat: [0, 1, 0], lunak: 3 },
  sidang: { sun: nrm([-.80, .56, .20]), cSun: [2.9, 2.05, 1.05], sky: [.30, .25, .20], gnd: [.22, .16, .10], fog: [.40, .29, .17], kf: .006, langit: [1, 0, 0, 0], kartu: [.76, .71, .64], tint: [1.05, 1, .92], berkas: [.085, .058, .026], lampu: [[-2.6, 4.9, 0], [2.6, 4.9, 0], [-1.75, 2.7, -4.3], [1.75, 2.7, -4.3], [-2.6, 4.9, 5]], cL: [1.7, 1.1, .5], rL: 3.0, ext: 11, pusat: [0, 1, 0], lunak: 3 },
  hujan: { sun: nrm([.30, .74, -.50]), cSun: [.10, .14, .26], sky: [.062, .082, .135], gnd: [.035, .042, .06], fog: [.045, .062, .105], kf: .012, langit: [0, 0, 1, 1], kartu: [.40, .43, .53], tint: [.95, 1, 1.08], lampu: [[8.4, 3.9, 4.1], [16.8, 3.9, 4.1], [11.6, 2.7, 2.3]], cL: [2.6, 1.6, .66], rL: 3.0, ext: 12, lunak: 2, basah: 1 },
  sel: { sun: nrm([.34, .60, -.76]), cSun: [.80, 1.05, 1.60], sky: [.120, .145, .205], gnd: [.075, .080, .095], fog: [.04, .05, .08], kf: .002, langit: [0, 0, 1, 0], kartu: [.52, .55, .63], tint: [.99, 1, 1.03], berkas: [.034, .046, .075], lampu: [[0, 2.3, 4.4], [0, 2.5, -.6]], cL: [1.75, 1.18, .60], rL: 2.3, ext: 6.5, pusat: [0, 1, 0], lunak: 3 },
  selHangat: { sun: nrm([.34, .60, -.76]), cSun: [.55, .72, 1.1], sky: [.175, .160, .165], gnd: [.13, .105, .085], fog: [.07, .06, .06], kf: .002, langit: [0, 0, 1, 0], kartu: [.66, .62, .60], tint: [1.05, 1, .94], berkas: [.024, .032, .052], lampu: [[0, 2.3, 4.4], [0, 2.5, -.6], [-1.4, 1.8, -1]], cL: [2.4, 1.55, .72], rL: 2.6, ext: 6.5, pusat: [0, 1, 0], lunak: 3 },
};

// ---------- kejadian bersentuhan: sumber tunggal efek suara ----------
const kontak = []; let babakKini = '';
/** jenis: 'tangan' {who,s,ke}, 'benda' {a,b} (dua titik dunia harus bertemu), 'wajah' {who,e} (suara dari mulut tokoh di layar) */
const bunyi = (t, b, v, jenis, d) => { const o = ox; kontak.push({ t: +t.toFixed(3), b, v, jenis, babak: babakKini, d: { ...d, ke: d && d.ke ? (x) => { const q = typeof d.ke === 'function' ? d.ke(x) : d.ke; return [q[0] + o, q[1], q[2]]; } : null, a: d && d.a ? (x) => d.a(x) : null, bb: d && d.bb ? (x) => d.bb(x) : null } }); };
export const BABAK = [];
const babak = (id, set, sus, isi) => { ox = ORG[set][0]; babakKini = id; const q = isi(); const o = ox; BABAK.push({ id, set, sus, ...q, akt: (t) => { ox = o; return q.akt(t); }, benda: q.benda ? (t, H) => { ox = o; return q.benda(t, (a, b) => H(a, b)); } : null, kaca: q.kaca, gambar: q.gambar.map((g) => ({ ...g, kam: (t) => { ox = o; return g.kam(t); } })) }); };
const L3 = (p) => D3(p);

// ===================== 1. TODONG (pembuka) =====================
babak('todong', 'bank', 'bank', () => {
  const tR = (t) => { const j = M.back(ramp(t, 0, .16), 2.2), g = Math.sin(t * 31) * .004, tr = sm(ramp(t, 1.62, 1.9)); return [.10 - .03 * j + .10 * tr, 1.36 + .06 * j + g - .10 * tr, -.92 - .30 * j + .22 * tr]; }, yank = W('banana') - .02, buka = (t) => M.back(ramp(t, yank - .02, yank + .20), 1.3), u0 = W('worked') - .02, uang = (i) => [.24 - .13 * i, 1.19 + .06 * (i % 2), -1.31 - .02 * i];
  bunyi(.17, 'plastik', .8, 'tangan', { who: 'rob', s: 'R', ke: (t) => tR(t) }); bunyi(yank + .05, 'sobek', .9, 'tangan', { who: 'rob', s: 'R', ke: (t) => tR(t) });  bunyi(u0 + .02, 'uangbantam', 1, 'tangan', { who: 'kasir', s: 'R', ke: [.24, 1.26, -1.52] });
  return { warna: [0, 0, 0], akt: (t) => [
    orang(3, t, .62, 4.3, 180, [{ e: 'smug' }, [.5, { L: 'cheek', R: 'cheek', e: 'shock' }]]), orang(1, t, -.62, 3.3, 180, [{ L: 'fwd', R: 'fwd' }, [.36, { L: 'high', R: 'high', e: 'shock' }]]), orang(0, t, -.92, 1.75, 180, [{ e: 'smile', L: 'belly' }, [.30, { L: 'cheek', R: 'cheek', e: 'shock', tilt: -5, jump: .06 }], [.5, { jump: 0 }]], { gemetar: 1 }),
    A('hero', t, [1.02, 2.35], [[-1, { h: 180, e: 'smile', R: 'holdHi', L: 'hip' }], [.34, { L: 'high', R: 'high', e: 'shock', tilt: 5 }], [1.7, { L: 'cheek', R: 'cheek', e: 'awe', tilt: 0 }]]),
    A('kasir', t, [0, -2.42], [[-1, { h: 0, L: 'high', R: 'high', e: 'shock' }], [1.3, { L: 'fwd', R: w(.30, 1.30, -1.86), e: 'worry' }], [u0, { R: w(.24, 1.26, -1.52), L: w(-.12, 1.26, -1.52), e: 'shock', tilt: 4, d: .13 }]], { gemetar: 1, sweat: 1, tutup: 1.16 }),
    A('rob', t, [.02, -.55], [[-1, { h: 180, L: 'cuffs', R: { w: tR, s: 'fist', b: -1 }, e: 'menace', tilt: -3 }], [.02, { tilt: 5, d: .15 }], [yank - .10, { L: { w: (q) => P_(tR(q), [0, .02, .10], 1), s: 'fist', b: 1 }, e: 'strain', d: .12 }], [yank + .06, { L: 'hold', e: 'menace' }], [u0 + .06, { e: 'awe', L: 'shrug', h: 214, tilt: -4, d: .16 }]], { pegang: 'R', bicara: [0, .5], tutup: 1.16 })],
  benda: (t, H) => [...bidik(H('rob', 'R'), [-.05, .03, -1], buka(t)), ...[0, 1, 2].map((i) => { const u = sm(ramp(t, u0 - .16 + i * .05, u0 + .03 + i * .06)); return u > 0 ? ikat(L3(lintas([.1, 1.24, -1.95], uang(i), .05, u)), .2 + i * .5) : null; })],
  gambar: [
    { id: 'pov', a: 0, ukuran: 'MCU', dof: 5, titik: () => L3([.02, 1.45, -.62]), kam: cam([0, [-.12, 1.56, -2.34], [.06, 1.45, -.6], 53, -3], [1.1, [-.06, 1.58, -2.24], [.06, 1.46, -.6], 50, 0]), kunci: 1, sub: 1500 },
    { id: 'pisang', a: 1.04, masuk: 'luncur', d: .20, ukuran: 'ECU', dof: 12, titik: (t) => L3(tR(t)), kam: cam([1.0, [.72, 1.62, -.42], [.04, 1.45, -1.40], 44, 3], [1.7, [.66, 1.60, -.50], [.04, 1.45, -1.40], 42, 0]), kunci: 1, makro: 1, sub: 1500 },
    { id: 'berhasil', a: W('it') - .02, masuk: 'luncur', d: .26, ukuran: 'M', dof: 3, titik: () => L3([.05, 1.5, -1.6]), kam: cam([1.5, [-1.80, 1.24, .25], [.16, 1.44, -1.45], 50, -4], [2.5, [-1.70, 1.20, .36], [.16, 1.46, -1.4], 49, 0]), kunci: 1, sub: 1530, guncang: [u0, .012] }] };
});

// ===================== 2. KOTA =====================
babak('kota', 'jalan', 'siang', () => {
  const T0 = 2.42, pintu = 5.15, walk = jalur([[-9.6, -4.55], [-1.6, -4.75], [-.35, -5.6], [-.1, -6.25]], 2.0, 5.5, 13); bunyi(pintu, 'pintu', .8, 'tangan', { who: 'rob', s: 'R', ke: [.16, 1.62, -6.31] });
  const lalu = (n, x0, x1, z, t, h, v = {}) => A('w' + n, t, 0, [[-1, { h, L: 'hang', R: 'hang', e: 'smile', dir: h > 0 ? 1 : -1, ...v }]], { walk: jalur([[x0, z], [x1, z]], 1.6, 6.2, 10), figuran: true, id: 'l' + n + x0, seed: n + x0 });
  return { akt: (t) => [lalu(0, 7, 2.4, -4.2, t, -90, {}), lalu(4, -14, -8.6, -5.6, t, 90, { L: 'fwd' }), lalu(1, 12, 6, 4.6, t, -90, { L: 'fwd', R: 'fwd' }), lalu(5, -4, 1.4, 4.9, t, 90), lalu(3, 4.8, 9.4, -5.4, t, 90),
    orang(2, t, 11.2, -5.35, 0, [{ e: 'happy', R: 'holdHi' }], { hold: 'es' }), A('hero', t, [4.4, -5.1], [[-1, { h: -60, L: 'hip', R: 'show', e: 'smile' }], [W('man'), { R: 'point', e: 'awe', h: -70, look: -.8 }], [W('bournemouth'), { L: 'show', R: 'show', h: -20, e: 'happy' }]], { narasi: 1 }),
    A('rob', t, 0, [[-1, { h: 90, dir: 1, L: 'pocket', R: 'hang', e: 'stern', tilt: 4 }], [4.5, { h: 165, dir: 0 }], [pintu - .14, { R: w(.16, 1.62, -6.31, 'palm', -1), d: .14 }]], { walk })],
  benda: (t, H) => jinjing(H('rob', 'L'), { sway: .18 * Math.sin(t * 11.6), yaw: t > 4.5 ? 1.2 : 0, s: .86 }),
  gambar: [{ id: 'kota', a: T0, masuk: 'whip', arah: 1, ukuran: 'XW', dof: 1.2, titik: 'rob', kunci: 1, sub: 1500, skala: 1, kam: cam([2.2, [-29, 13.5, 1.5], [6, 1.5, -4.0], 50, 5], [3.55, [-14.5, 5.6, 2.6], [-2.2, 2.4, -5.2], 47, 0], [4.7, [-3.4, 1.35, -.5], [-.7, 1.9, -5.6], 45, 0], [5.55, [-.75, 1.5, -4.0], [.02, 1.62, -6.4], 46, 0]) }] };
});

// ===================== 3. MASUK BANK =====================
babak('masuk', 'bank', 'bank', () => {
  const walk = jalur([[2.95, 7.6], [2.75, 5.2], [2.3, 2.6]], 5.2, 7.92, 11), sw = (t) => .20 * Math.sin(t * 12.7);
  const q = W('weapon'), hR = (t) => { const a = sm(ramp(t, q - .1, q + .28)); return [lerp(1.88, 2.09, a), lerp(1.10, .97, a), 2.30]; };
  bunyi(5.78, 'lonceng', .5, 'tangan', { who: 'rob', s: 'R', ke: [2.35, 1.35, 7.0], longgar: .6 });  bunyi(8.15, 'buka', .8, 'tangan', { who: 'rob', s: 'L', ke: [2.56, 1.10, 2.44] }); bunyi(q + .26, 'pegang', .8, 'tangan', { who: 'rob', s: 'R', ke: (t) => hR(t) });
  return { akt: (t) => [orang(0, t, -.95, 1.75, 180, [{ L: 'belly' }], { hold: 'tas' }), orang(1, t, -.5, 3.3, 180, [{ L: 'fwd', R: 'fwd' }], { hold: 'koran' }), orang(3, t, .55, 4.4, 180, [{}, [6.5, { h: 110, e: 'confused' }]]), A('hero', t, [.75, 2.45], [[-1, { h: 180, L: 'hip', R: 'hang', e: 'smile' }], [6.3, { h: 75, e: 'confused', L: 'chin' }]]), A('kasir', t, [0, -2.42], [[-1, { h: 0, L: 'fwd', R: 'fwd', e: 'smile' }]], { tutup: 1.16 }),
    A('rob', t, t < 7.92 ? 0 : [2.3, 2.6], [[-1, { h: 185, L: 'hang', R: w(2.35, 1.35, 7.0, 'palm'), e: 'stern', tilt: 4 }], [5.95, { R: 'swF' }], [6.6, { h: 180 }], [7.75, { h: 180, L: w(2.56, 1.10, 2.44, 'fist', 1), R: w(2.04, 1.10, 2.44, 'fist', 1), e: 'worry', tilt: 9, headTilt: -5, lookY: .8 }], [8.45, { e: 'serious', headTilt: 5 }], [q - .1, { R: { w: hR, s: 'fist', b: 1 }, e: 'menace', headTilt: -3 }]], { walk: t < 7.92 ? walk : null, pegang: t > 7.7 ? 'LR' : 'L', miring: t > 7.9 ? .72 : 0 })],
  benda: (t, H) => { if (t < 7.80) return jinjing(H('rob', 'L'), { sway: sw(t), yaw: 1.35, s: .92 }); const a = H('rob', 'L'), c = [2.29, 1.12, 2.46], o = jinjing(L3([c[0], 1.16, c[2]]), { yaw: 0, s: 1.0, isi: 0 }); const g = sm(ramp(t, q + .1, q + .5)); o.push(pisang(L3([2.14, .98 + .07 * g, 2.36]), [.42, .90, -.10], [-.90, .42, .1], .40)); return o; },
  gambar: [{ id: 'masuk', a: 5.56, masuk: 'tembus', warna: [.035, .022, .012], ukuran: 'M', dof: 4, titik: 'rob', kunci: 1, sub: 1530, kam: cam([5.3, [3.35, .52, 3.5], [2.75, 1.42, 7.0], 44, 3], [6.8, [3.5, .60, 2.7], [2.62, 1.36, 5.6], 43, 0]) },
    { id: 'kantong', a: W('plastic') - .16, masuk: 'luncur', d: .24, ukuran: 'ECU', dof: 11, titik: (t) => { const g = walk.at(walk.len * ramp(t, 5.3, 7.85)); return L3([g[0] + .25, .45, g[2]]); }, kunci: 1, makro: 1, sub: 1610, kam: (t) => { const g = walk.at(walk.len * ramp(t, 5.3, 7.85)), u = ramp(t, 6.7, 7.9); return { pos: L3([g[0] + .72 - .2 * u, .50 + .28 * u, g[2] - 1.0]), look: L3([g[0] + .23, .46, g[2] - .02]), fov: 40, roll: 3 - 5 * u }; } },
    { id: 'intip', a: W('inside') - .10, masuk: 'tembus', warna: [.62, .13, .008], ukuran: 'CU', dof: 7, titik: () => L3([2.3, 1.55, 2.55]), kunci: 1, makro: 1, sub: 1500, kam: cam([7.8, [2.31, 1.10, 1.52], [2.28, 1.34, 2.62], 60, -6], [9.95, [2.29, 1.14, 1.62], [2.28, 1.35, 2.62], 58, 4]) }] };
});

// ===================== 4. PISTOL =====================
babak('pistol', 'bank', 'bank', () => {
  const p = W('pointed'), g = W('gun'), tR = (t) => { const a = M.back(ramp(t, p - .04, p + .16), 2.0); return [.02 + .42 * a, lerp(1.95, 1.33, a), lerp(5.65, 5.40, a)]; };
  bunyi(p + .14, 'desing', .9, 'tangan', { who: 'rob', s: 'R', ke: (t) => tR(t) }); bunyi(g - .02, 'klik', .7, 'tangan', { who: 'rob', s: 'L', ke: (t) => P_(tR(t), [.02, -.06, .09], 1) });
  return { bayangan: (t) => ({ a: sm(ramp(t, p + .05, g - .05)), jadi: sm(ramp(t, g - .16, g - .02)) }), akt: (t) => [A('rob', t, [.25, 5.85], [[-1, { h: 200, R: { w: (q) => [.02, lerp(1.10, 1.95, sm(ramp(q, 9.95, 10.4))), 5.65], s: 'fist', b: 1 }, L: 'hip', e: 'hope', lookY: -.4 }], [p - .03, { R: { w: tR, s: 'fist', b: -1 }, e: 'menace', h: 130, tilt: -5, lookY: 0, lurus: 1, d: .05 }], [g - .16, { L: { w: (q) => P_(tR(q), [.02, -.06, .09], 1), s: 'fist', b: 1 }, tilt: 4, e: 'rage', d: .13 }]], { pegang: 'LR' })],
  benda: (t, H) => { const h = H('rob', 'R'), a = sm(ramp(t, p - .04, p + .14)), d = [lerp(-.2, .93, a), lerp(1, .04, a), lerp(-.25, -.36, a)]; return [pisang(P_(h, nrm(d), .17), d, a > .5 ? [0, 1, 0] : [-1, 0, 0], .50)]; },
  gambar: [{ id: 'pistol', a: 9.98, masuk: 'whip', arah: -1, ukuran: 'MCU', dof: 5, titik: (t) => tR(t).map((v, i) => v + (i ? 0 : ox)), kunci: 1, makro: 1, sub: 1530, guncang: [g, .014], kam: cam([9.9, [-.12, 1.62, 3.85], [.62, 1.74, 5.7], 46, 0], [10.7, [-.30, 1.48, 3.30], [.74, 1.62, 5.7], 48, -2], [11.7, [-.62, 1.36, 2.95], [.56, 1.72, 5.7], 52, -5]) }] };
});

// ===================== 5. UANGNYA DISERAHKAN =====================
babak('serah', 'bank', 'bank', () => {
  const c = W('cashier'), su = W('stickup'), hd = W('handed'), T = [hd + .12, W('eleven') + .22, W('hundred') + .25, W('pounds') + .08], dep = [.40, 1.17, -.93], tR = (t) => { const j = Math.max(0, Math.sin(ramp(t, su - .06, su + .24) * Math.PI)); return [.16, 1.42 + .03 * j, -.98 - .20 * j]; }, bw = (t) => [.44, 1.44, -.78];
  bunyi(c + .10, 'kaget', .7, 'wajah', { who: 'kasir', e: 'big' });  T.forEach((x, i) => bunyi(x, 'uang', .75 + .08 * i, 'benda', { a: (S) => S.benda('ikat', i), bb: (S) => P_(S.H('rob', 'L'), [0, -.42, 0], 1), tol: .22 }));
  const dari = [.12, 1.45, -1.62];
  return { akt: (t) => [orang(0, t, -.95, 1.75, 180, [{ L: 'cheek', R: 'cheek', e: 'shock' }], { gemetar: 1 }), orang(1, t, -.5, 3.3, 180, [{ L: 'high', R: 'high', e: 'shock' }]), A('hero', t, [1.55, 1.9], [[-1, { h: 200, L: 'cheek', R: 'cheek', e: 'shock' }], [hd, { L: 'high', R: 'high' }]], { gemetar: .6 }),
    A('kasir', t, [.02, -2.36], [[-1, { h: 0, L: 'fwd', R: 'fwd', e: 'smile' }], [c - .06, { L: 'high', R: 'high', e: 'shock', tilt: -6, jump: .05, d: .14 }], [c + .2, { jump: 0 }], ...T.flatMap((x, i) => [[x - .30, { R: w(.20, 1.22, -2.0), L: w(-.2, 1.3, -2.0), e: i % 2 ? 'worry' : 'shock', tilt: 0, d: .12 }], [x - .13, { R: w(...dari), tilt: 5, d: .12 }]])], { gemetar: 1, sweat: 1, tutup: 1.16 }),
    A('rob', t, [.10, -.50], [[-1, { h: 180, R: { w: tR, s: 'fist', b: -1 }, L: 'hip', e: 'menace', tilt: 4 }], [su - .06, { e: 'rage', tilt: 8, d: .1 }], [su + .3, { e: 'menace', tilt: 3 }], [hd - .22, { L: { w: bw, s: 'fist', b: 1 }, R: 'hip', e: 'awe', h: 160, tilt: 0 }], [T[2], { e: 'hope', headTilt: 5 }]], { bicara: [11.8, 13.1], pegang: t > hd - .3 ? 'L' : 'R' })],
  benda: (t, H) => { const o = []; if (t < hd - .24) return bidik(H('rob', 'R'), [-.08, .04, -1], 0); const h = H('rob', 'L'); T.forEach((x, i) => { const u = ramp(t, x - .16, x); if (u > 0 && u < 1) o.push(ikat(lintas(L3(dari), P_(h, [0, -.30, 0], 1), .22, u), u * 5, u * 3, 1.15)); else o.push({ ...ikat(u >= 1 ? P_(h, [(i % 2) * .06 - .03, -.42 + i * .05, .02], 1) : L3([.1, 1.22 + i * .06, -2.05]), i, u >= 1 ? 1.2 : 0, u >= 1 ? .9 : 1.15) }); }); return [...o, ...jinjing(h, { yaw: .5, s: 1.0, isi: 1, tegak: .10, sway: T.reduce((s, x) => s + (t > x ? .22 * Math.exp(-(t - x) * 6) * Math.sin((t - x) * 26) : 0), 0) })]; },
  gambar: [{ id: 'kasir', a: 11.67, masuk: 'potong', ukuran: 'CU', dof: 7, titik: 'kasir', kunci: 1, sub: 1530, guncang: [c, .012], kam: cam([11.6, [-.95, 1.66, .35], [.06, 1.55, -2.3], 40, 3], [12.5, [-.50, 1.62, -.25], [.03, 1.44, -2.3], 37, 0], [13.5, [-.52, 1.62, -.44], [.03, 1.43, -2.3], 37, -3]) },
    { id: 'serah', a: W('she') - .02, masuk: 'luncur', d: .30, ukuran: 'M', dof: 4, titik: () => L3([.35, 1.3, -.95]), kunci: 1, sub: 1610, kam: cam([13.4, [1.78, 2.05, .42], [.24, 1.38, -1.2], 47, 0], [15.5, [1.42, 1.95, .16], [.26, 1.36, -1.15], 45, 3]) }] };
});

// ===================== 6. BANK PERTAMA PENUH =====================
babak('antre', 'jalan', 'siang', () => {
  const by = W('busy'), ORG_ = [0, 1, 2, 3, 4, 5, 1, 3, 0, 2, 4, 5, 3, 1, 2, 0];
   
  return { akt: (t) => [...ORG_.map((n, i) => orang(n, t, -30.6 + i * .92, -4.85 - (i % 3) * .22, -90 + (i % 4) * 12, [{ L: ['hip', 'fwd', 'belly', 'hang'][i % 4], R: ['hang', 'fwd', 'chin', 'hip'][(i * 3) % 4], e: ['tired', 'stern', 'serious', 'confused'][i % 4], headTilt: (i % 3) * 5 - 5 }, [15.7 + (i % 5) * .3, { headTilt: 5 - (i % 3) * 5, L: ['belly', 'hip', 'chin', 'fwd'][i % 4] }]], i % 4 === 1 ? { hold: 'koran' } : {})),
    A('hero', t, [-16.3, -5.0], [[-1, { h: -70, L: 'hip', R: 'chin', e: 'tired' }], [16.3, { h: 20, e: 'confused', R: 'show' }]], { narasi: 1 }),
    A('rob', t, [-14.6, -4.1], [[-1, { h: -78, L: 'hang', R: 'hang', e: 'hope', headTilt: -4 }], [16.2, { h: -40, R: 'holdHi', lookY: .2, e: 'confused' }], [17.0, { h: 12, e: 'tired', headTilt: 7, tilt: -3 }], [by, { e: 'sad', lookY: .5, headTilt: -6 }]], { hold: t > 16.15 ? 'tiket' : null })],
  benda: (t, H) => jinjing(H('rob', 'L'), { sway: .06 * Math.sin(t * 4), yaw: .6, s: .86 }),
  gambar: [{ id: 'antre', a: 15.46, masuk: 'larut', ukuran: 'W', dof: 3, titik: 'rob', kunci: 1, sub: 1530, skala: 1, kam: cam([15.3, [-9.6, 3.3, 1.2], [-22, 2.6, -5.6], 42, -3], [16.6, [-12.0, 1.9, -.4], [-17.2, 1.75, -4.9], 42, 0], [18.1, [-13.75, 1.52, -1.35], [-14.75, 1.36, -4.3], 41, 2]) }] };
});
babak('pindah', 'jalan', 'siang', () => {
  const walk = jalur([[-10.4, -4.5], [-6.0, -4.7]], 17.9, 20.1, 7);
  return { akt: (t) => [orang(4, t, 3.4, -4.4, -90, [{ e: 'smile', L: 'fwd', R: 'fwd' }], { hold: 'koran' }), orang(5, t, -3.4, -5.0, -20, [{ e: 'happy', R: 'holdHi' }], { hold: 'es' }), A('hero', t, [-7.6, -5.75], [[-1, { h: -40, R: 'show', L: 'hip', e: 'smile' }], [W('simply'), { R: 'point', h: 60, e: 'awe' }]], { narasi: 1 }), A('rob', t, 0, [[-1, { h: 60, L: 'hang', R: 'shrug', e: 'smug', dir: 1, tilt: -3 }], [18.55, { h: 128, R: 'swF', L: 'hang', tilt: 6 }], [W('another'), { R: 'pointUp', headTilt: -5 }]], { walk })],
  benda: (t, H) => jinjing(H('rob', 'L'), { sway: .20 * Math.sin(t * 10), yaw: .5, s: .86 }),
  gambar: [{ id: 'pindah', a: 18.02, masuk: 'whip', arah: 1, ukuran: 'W', dof: 2, titik: 'rob', kunci: 1, sub: 1560, kam: cam([17.9, [-12.6, .62, -1.7], [-8.4, 1.75, -5.0], 47, 3], [19.95, [-10.4, .50, -1.9], [-4.6, 2.7, -5.6], 49, -3]) }] };
});

// ===================== 7. TIDAK LARI =====================
babak('santai', 'bank', 'bank', () => {
  const walk = jalur([[.7, -.35], [1.95, .9], [2.5, 3.4], [2.9, 5.9]], 19.2, 24.0, 13), st = W('strangest'), no = W('not');
   for (const i of [6, 7, 8]) bunyi(19.2 + (24.0 - 19.2) * (i + 1) / 13, 'sepatu', .8, 'langkah', { who: 'rob', i }); 
  return { alarm: (t) => sm(ramp(t, 21.0, 21.3)), akt: (t) => [orang(0, t, -.95, 1.75, 90, [{ L: 'cheek', R: 'cheek', e: 'shock', bob: 40 }]), orang(1, t, -.4, 3.35, 80, [{ L: 'high', R: 'high', e: 'shock' }]), A('kasir', t, [0, -2.36], [[-1, { h: 30, L: 'cheek', R: 'cheek', e: 'shock' }]], { tutup: 1.16, gemetar: 1 }),
    A('hero', t, [.72, 2.65], [[-1, { h: 100, L: w(1.22, 1.03, 3.2, 'fist'), R: 'hang', e: 'worry', bob: 60, tilt: 6 }], [W('then', 1) + .1, { e: 'confused', headTilt: -6 }], [st, { e: 'shock', headTilt: 6, bob: 20, R: 'cheek', d: .15 }]]),
    A('rob', t, 0, [[-1, { h: 60, L: 'hang', R: 'swF', e: 'smile', dir: 1 }], [20.9, { h: 14, dir: 0, e: 'smug', tilt: -3 }], [no, { e: 'relief', headTilt: 5, R: 'pocket' }]], { walk })],
  benda: (t, H) => jinjing(H('rob', 'L'), { sway: .16 * Math.sin(t * 8.2), yaw: t > 20.8 ? .2 : 1, s: .95, uang: 3, tegak: .1 }),
  gambar: [{ id: 'saksi', a: 19.90, masuk: 'whip', arah: -1, ukuran: 'CU', dof: 7, titik: 'hero', kunci: 1, sub: 1530, kam: cam([19.8, [2.95, 1.42, 2.95], [.95, 1.12, 2.45], 43, 2], [21.4, [2.45, 1.38, 3.25], [.86, 1.12, 2.55], 41, -3]) },
    { id: 'kaki', a: 21.44, masuk: 'luncur', d: .36, ukuran: 'W', dof: 5, titik: 'rob', kunci: 1, sub: 1640, kam: cam([21.3, [3.15, .13, 6.5], [2.35, 1.02, 2.4], 48, -5], [23.5, [2.35, .11, 6.75], [2.66, .92, 4.6], 52, 3]) }] };
});

// ===================== 8. MENGAKU =====================
babak('keluar', 'jalan', 'sore', () => {
  const walk = jalur([[0, -6.2], [.35, -5.3], [1.1, -4.0]], 22.9, 25.0, 6), ot = W('outside');
  for (const i of [1, 3]) bunyi(22.9 + 2.1 * (i + 1) / 6, 'sepatu', .6, 'langkah', { who: 'rob', i });
  return { akt: (t) => [orang(5, t, -2.6, -4.3, 90, [{ e: 'smile' }, [24.0, { e: 'confused' }]]), A('hero', t, [-1.25, -5.75], [[-1, { h: 60, L: 'cheek', R: 'point', e: 'shock' }], [ot, { L: 'high', R: 'show', e: 'confused' }]], { narasi: 1 }), A('rob', t, 0, [[-1, { h: 15, L: 'hang', R: 'hang', e: 'relief' }], [ot - .25, { R: 'show', e: 'happy', tilt: -5 }], [ot + .25, { R: 'show', h: 50, look: .7, e: 'hope' }]], { walk })],
  benda: (t, H) => jinjing(H('rob', 'L'), { sway: .14 * Math.sin(t * 9), yaw: .1, s: .95, uang: 3, tegak: .1 }),
  gambar: [{ id: 'keluar', a: 23.42, masuk: 'tembus', warna: [1.5, 1.2, .8], ukuran: 'M', dof: 2, titik: 'rob', kunci: 1, sub: 1560, kam: cam([23.3, [2.2, .42, -1.1], [.2, 2.55, -5.8], 50, -4], [24.8, [2.6, .50, -.6], [.7, 2.2, -5.0], 48, 2]) }] };
});
babak('polisi', 'jalan', 'sore', () => {
  const tw = W('two'), tp = W('police'), cf = W('confessed'), sp = W('spot'), hh = W('believe'), ES = 29.86, walk = jalur([[8.4, -4.45], [12.15, -4.5]], 23.8, 25.75, 7);
  bunyi(tp + .04, 'tepuk', .7, 'tangan', { who: 'rob', s: 'R', ke: [12.72, 1.32, -4.55] }); bunyi(cf + .02, 'buka', .9, 'tangan', { who: 'rob', s: 'R', ke: [12.62, 1.26, -4.32] });  bunyi(28.98, 'tawa', .8, 'wajah', { who: 'pol1', e: 'tawa' });  bunyi(ES, 'plok', .9, 'benda', { a: (S) => S.benda('sph', 0), bb: () => [200 + 14.42, .20, -4.05], tol: .15 });
  const es = (t) => { const u = clamp((t - (ES - .42)) / .42); return [14.42, lerp(1.62, .20, u * u), lerp(-4.30, -4.05, u)]; };
  return { akt: (t) => [orang(2, t, 20.4, -4.3, 60, [{ e: 'happy', R: 'holdHi' }]), orang(0, t, 9.6, -5.7, 80, [{ e: 'smile' }], { hold: 'tas' }), A('hero', t, [11.2, -5.75], [[-1, { h: 70, L: 'chin', R: 'hip', e: 'confused' }], [cf, { L: 'cheek', R: 'cheek', e: 'shock' }], [28.95, { L: 'hip', R: 'show', e: 'awe' }]]),
    A('pol2', t, [14.35, -4.75], [[-1, { h: -10, L: 'hip', R: 'holdHi', e: 'happy' }], [tp + .1, { h: -72, e: 'confused' }], [cf + .1, { e: 'awe', tilt: -4 }], [28.92, { e: 'laugh', tilt: 9, headTilt: 8, L: 'belly', R: t > ES - .42 ? 'point' : 'holdHi' }], [29.3, { tilt: -8, headTilt: -9 }], [29.65, { tilt: 9, headTilt: 7, R: 'point' }], [30.05, { tilt: -7, headTilt: -8 }]], { hold: t < ES - .42 ? 'es' : null, tawa: [28.9, 31] }),
    A('pol1', t, [13.05, -4.85], [[-1, { h: 30, L: 'hip', R: 'holdHi', e: 'smug' }], [tp + .06, { h: -62, e: 'shock', jump: .07, tilt: 4, d: .12 }], [tp + .24, { jump: 0, e: 'stern' }], [cf + .12, { e: 'confused', headTilt: -7 }], [28.86, { e: 'laugh', tilt: -10, headTilt: -10, L: 'belly', R: 'point' }], [29.24, { tilt: 8, headTilt: 9 }], [29.6, { tilt: -10, headTilt: -8 }], [30.0, { tilt: 8, headTilt: 8 }]], { hold: t < 28.86 ? 'donat' : null, tawa: [28.84, 31] }),
    A('rob', t, 0, [[-1, { h: 90, dir: 1, L: 'hang', R: 'swF', e: 'hope' }], [tp - .08, { dir: 0, R: w(12.72, 1.32, -4.55, 'point'), d: .12 }], [tp + .3, { R: 'hold', h: 60, e: 'serious' }], [cf - .10, { L: w(12.26, 1.26, -4.32), R: w(12.62, 1.26, -4.32), h: 52, e: 'hope', tilt: 5, d: .14 }], [sp - .06, { R: w(12.52, 1.20, -4.30), L: w(12.36, 1.20, -4.30), e: 'relief', headTilt: 6, tilt: 2 }], [28.9, { R: 'shrug', L: 'hang', e: 'confused', h: 80, tilt: -4 }], [29.7, { e: 'sad', headTilt: -7 }]], { walk, pegang: 'LR' })],
  benda: (t, H) => { const o = [], l = H('rob', 'L'), r = H('rob', 'R'), bk = t > cf - .1 && t < 28.85; const c = bk ? l.map((v, i) => (v + r[i]) / 2) : l; o.push(...jinjing(bk ? P_(c, [0, .02, 0], 1) : l, { yaw: bk ? .25 : .6, s: 1.0, uang: 3, tegak: bk ? lerp(.06, .26, M.back(ramp(t, cf, cf + .22))) : .08, sway: bk ? 0 : .1 * Math.sin(t * 8) })); if (t > ES - .42) { const e = L3(es(t)), u = ramp(t, ES, ES + .1); o.unshift(B('sph', { trs: [e, 0, [.17 + .16 * u, .17 - .12 * u, .17 + .16 * u]] }, [1, .95, .85], 3)); o.push(B('cone', { trs: [P_(e, [.03, .11 - .05 * u, 0], 1), 0, [.11, .20, .11], Math.PI - .3 * u] }, [.62, .36, .12], 3)); } return o; },
  gambar: [{ id: 'temu', a: 24.74, masuk: 'whip', arah: 1, ukuran: 'W', dof: 2.5, titik: 'pol1', kunci: 1, sub: 1530, kam: cam([24.6, [11.2, 1.25, 1.9], [12.9, 1.50, -4.7], 43, 2], [26.7, [11.9, 1.30, .9], [13.0, 1.42, -4.7], 43, 0]) },
    { id: 'mengaku', a: W('and', 3) - .02, masuk: 'luncur', d: .34, ukuran: 'CU', dof: 8, titik: () => L3([12.45, 1.2, -4.32]), kunci: 1, makro: 1, sub: 1620, kam: cam([26.6, [13.05, 1.86, -3.05], [12.42, 1.24, -4.36], 44, 0], [28.9, [12.86, 1.72, -3.20], [12.42, 1.27, -4.36], 41, 4]) },
    { id: 'tawa', a: 28.88, masuk: 'potong', ukuran: 'MCU', dof: 4, titik: 'pol1', sub: 1560, kunci: 1, kam: cam([28.8, [12.6, .85, -.8], [13.80, 1.25, -4.8], 50, -6], [30.6, [13.0, .80, -.7], [13.85, 1.22, -4.8], 50, 6]) }] };
});

// ===================== 9. DUA MIL =====================
babak('duamil', 'senja', 'senja', () => {
  const walk = jalur([[-4.3, -.6], [3.1, -.6]], 29.9, 33.6, 12), at = (t) => lerp(-3.75, 2.55, ramp(t, 30.2, 33.3)); for (const i of [4, 6]) bunyi(29.9 + 3.7 * (i + 1) / 12, 'sepatu', .5, 'langkah', { who: 'rob', i });
  return { akt: (t) => [A('hero', t, [3.9, 2.4], [[-1, { h: -120, L: 'hip', R: 'show', e: 'smile' }], [31.9, { R: 'pointUp', e: 'worry' }]], { narasi: 1 }), A('rob', t, 0, [[-1, { h: 90, dir: 1, L: 'hang', R: 'swF', e: 'tired', tilt: 6 }], [31.3, { e: 'stern', headTilt: 4 }], [32.2, { e: 'hope', headTilt: -4 }]], { walk })],
  benda: (t, H) => jinjing(H('rob', 'L'), { sway: .20 * Math.sin(t * 10.1), yaw: 0, s: .95, uang: 3, tegak: .1 }),
  gambar: [{ id: 'duamil', a: 30.52, masuk: 'whip', arah: 1, ukuran: 'W', dof: 2, titik: 'rob', kunci: 1, sub: 1560, skala: 1, kam: (t) => { const x = at(t), u = sm(ramp(t, 30.5, 32.9)); return { pos: L3([x + lerp(2.2, .5, u), lerp(.70, 1.15, u), lerp(8.4, 4.9, u) * .8]), look: L3([x + lerp(-.9, .25, u), lerp(2.3, 1.55, u), -1.2]), fov: lerp(45, 43, u), roll: lerp(-3, 1, u) }; } }] };
});
babak('lapor', 'kantor', 'malam', () => {
  const tn = W('turned'), ag = W('again'), bt = (t) => { const a = M.easeIn(ramp(t, tn - .14, tn + .03)); return [.10, lerp(2.25, 1.86, a), lerp(-.60, -1.10, a)]; }, dasar = [.10, 1.20, -1.10];
  bunyi(tn + .03, 'gedebuk', 1, 'benda', { a: (S) => P_(S.H('rob', 'R'), [0, -.66, 0], 1), bb: () => [800.1, 1.20, -1.10], tol: .16 }); bunyi(tn + .12, 'cangkir', .6, 'tangan', { who: 'sersan', s: 'R', ke: [-.52, 1.55, -1.9], longgar: .5 }); 
  return { akt: (t) => [A('hero', t, [3.45, 2.0], [[-1, { h: -120, L: 'hang', R: 'chin', e: 'confused', bob: 70 }], [ag, { e: 'awe', L: 'show' }]], { duduk: 1 }), A('sersan', t, [-.30, -2.25], [[-1, { h: 10, L: 'fwd', R: 'fwd', e: 'tired' }], [tn + .02, { e: 'shock', jump: .06, R: 'holdHi', tilt: -6, d: .11 }], [tn + .22, { jump: 0 }], [ag - .30, { tilt: 9, lookY: .9, look: .4, e: 'confused', headTilt: 5, L: w(-.05, 1.5, -1.45) }], [ag + .02, { lookY: 0, look: .3, tilt: 0, headTilt: -8, e: 'confused' }]], { hold: 'teh', tutup: 1.2 }),
    A('rob', t, [.62, -.10], [[-1, { h: 180, R: { w: bt, s: 'fist', b: -1 }, L: 'hip', e: 'stern', tilt: 3 }], [tn, { tilt: 7, d: .1 }], [tn + .3, { L: 'cuffs', R: { w: bt, s: 'fist', b: -1 }, h: 150, e: 'hope', tilt: 0 }]], { pegang: 'R' })],
  benda: (t, H) => jinjing(H('rob', 'R'), { yaw: .3, s: .92, uang: 3, tegak: .1, sway: t > tn ? .16 * Math.exp(-(t - tn) * 7) * Math.sin((t - tn) * 30) : 0 }),
  gambar: [{ id: 'lapor', a: W('station') + .30, masuk: 'larut', ukuran: 'MCU', dof: 4, titik: 'sersan', kunci: 1, sub: 1530, guncang: [tn + .03, .02], kam: cam([32.4, [-1.75, 1.72, .75], [.26, 1.50, -1.6], 50, -4], [33.7, [-1.35, 1.72, .45], [.22, 1.50, -1.6], 50, 0], [35.2, [-.95, 1.74, .30], [.10, 1.52, -1.7], 48, 3]) }] };
});

// ===================== 10. PENGADILAN =====================
const galeri = (t, x0, tw) => { const o = []; for (let row = 0; row < 3; row++) for (let i = 0; i < 7; i++) { const n = (i * 5 + row * 3) % 6, x = -4.5 + i * 1.5 + (row % 2) * .35; if (row === 0 && i === 3) continue; o.push(A('w' + n, t, [x, 4.25 + row * 1.5, row * .32], [[-1, { h: 180, L: 'fwd', R: 'fwd2', e: ['serious', 'smug', 'confused', 'awe'][(i + row) % 4], bob: 62 }], ...(tw ? [[tw + (i % 3) * .08, { e: 'laugh', tilt: (i % 2 ? 7 : -7), L: 'belly' }], [tw + .4, { tilt: (i % 2 ? -6 : 6) }], [tw + .8, { tilt: (i % 2 ? 6 : -6) }]] : [])], { figuran: true, id: 'g' + row + i, seed: i + row * 7, tawa: tw ? [tw, 60] : null, tutup: .98 + row * .32 })); } return o; };
const palu = (t, hits) => { let y = 2.72, a = 0; for (const h of hits) { const d = t - h; if (d > -.22 && d < 0) a = Math.max(a, sm((d + .22) / .13) * (d > -.07 ? 1 - Math.pow((d + .07) / .07, 2) : 1)); else if (d >= 0 && d < .5) a = Math.max(a, .10 * Math.exp(-d * 8) * Math.abs(Math.sin(d * 24))); } return a; };
babak('sidang', 'sidang', 'sidang', () => {
  const ct = W('court') - .02, H1 = [35.27, 35.62], hp = (t) => [-.62, 2.42 + .55 * palu(t, H1), -4.22]; for (const h of H1) bunyi(h, 'palu', h === H1[0] ? 1 : .8, 'benda', { a: (S) => S.benda('cyl', 0), bb: () => [1000 - .62, 2.27, -4.22], tol: .12 }); 
  return { palu: H1, akt: (t) => [...galeri(t), A('hakim', t, [-.05, -5.05, 1.15], [[-1, { h: 0, L: 'fwd', R: { w: (q) => { const p = hp(q); return [p[0], p[1] - .11, p[2] - .33]; }, s: 'fist', b: 1 }, e: 'stern' }], [35.8, { e: 'serious', headTilt: -4 }]], { tutup: 2.15, pegang: 'R' }), A('rob', t, [-3.6, -1.65, .3], [[-1, { h: 40, L: w(-3.9, 1.44, -.80), R: w(-3.3, 1.44, -.80), e: 'worry' }], [W('truth'), { e: 'sad', headTilt: 6, lookY: .5 }]], { tutup: 1.36 }), A('kasir', t, [3.6, -1.65, .3], [[-1, { h: -40, L: 'fwd', R: 'fwd2', e: 'worry' }]], { tutup: 1.36 }), A('pengacara', t, [1.75, -1.5], [[-1, { h: -30, L: 'hip', R: 'fwd', e: 'serious' }], [W('truth'), { L: 'point', h: -50, tilt: -5 }]]), A('hero', t, [2.0, .9], [[-1, { h: 20, L: 'fwd', R: 'pen', e: 'serious' }], [W('truth'), { e: 'awe', h: -20, headTilt: 5 }]], { hold: 'sketsa' })],
  benda: (t, H) => { const p = hp(t), a = palu(t, H1), h = L3([p[0], 2.27 + .55 * a, p[2]]); return [silinder(h, [.17, .27, .17], [.30, .12, .04], 14, 0, .35 * a, Math.PI / 2), silinder(P_(h, [-.0, .03, -.16], 1), [.045, .36, .045], [.42, .20, .08], 14, 0, Math.PI / 2 - .35 * a), ...[-.09, .09].map((x) => silinder(P_(h, [x, 0, 0], 1), [.178, .02, .178], [.70, .46, .12], 28, 0, 0, Math.PI / 2)), ...jinjing(L3([0, 1.665, -.12]), { s: .80, yaw: 0 })]; },
  gambar: [{ id: 'palu', a: 35.18, masuk: 'potong', ukuran: 'XW', dof: 5, titik: (t) => L3(t < 35.75 ? [-.62, 2.3, -4.2] : [0, 1.6, -2]), kunci: 1, sub: 1760, skala: 1, guncang: [H1[0], .02], kam: cam([35.1, [.52, 2.56, -3.62], [-.55, 2.46, -4.26], 40, 5], [35.66, [.72, 2.66, -3.42], [-.52, 2.48, -4.26], 41, 3], [36.4, [3.0, 3.2, 4.8], [-1.42, 1.65, -2.7], 58, 0], [37.1, [3.4, 3.4, 5.5], [-1.38, 1.6, -2.7], 58, -2]) }] };
});

// ===================== 11. HUJAN =====================
for (const D of [true, false]) babak(D ? 'usir' : 'hujan', 'jalan', 'hujan', () => {
  const ls = W('lost') + .02, ro = W('robbed', 2), ho = W('hoping'), rf = W('roof'), hh = (s) => (t) => { const a = M.back(ramp(t, rf - .12, rf + .14), 1.3), r = .012 * Math.sin(t * 22); return [10.2 + s * lerp(.20, .33, a), lerp(1.12, 2.10, a) + r, lerp(4.98, 5.02, a)]; };
  const pintu = (t) => M.easeIn(ramp(t, ls - .26, ls)); if (D) bunyi(ls, 'bantingpintu', 1, 'benda', { a: (S) => S.benda('box', 0), bb: () => [212.9, 1.25, 6.34], tol: .10 }); if (D) bunyi(ls + .30, 'koper', .7, 'benda', { a: (S) => S.benda('box', 1), bb: () => [212.0, .40, 5.52], tol: .12 });  if (!D) bunyi(rf + .10, 'terpal', .8, 'tangan', { who: 'rob', s: 'R', ke: (t) => hh(-1)(t) });
  return { hujan: 1, akt: (t) => { const d = D; return [A('rob', t, d ? [12.25, 5.05] : [10.2, 5.32], d ? [[-1, { h: 0, R: 'high', L: w(12.62, 1.5, 6.1, 'palm'), e: 'cry', tilt: -4 }], [ls + .02, { R: 'cheek', L: 'cheek', e: 'shock', tilt: 8, d: .1 }], [ls + .45, { h: 185, L: 'hang', R: 'hang', e: 'sad', tilt: 0, headTilt: 8, lookY: .6 }]] : [[-1, { h: 180, L: 'knee', R: w(10.36, 1.18, 4.98), e: 'sad', bob: 66, lookY: .4, look: .4 }], [ro + .1, { e: 'tired', headTilt: 6 }], [ho - .05, { e: 'hope', headTilt: -5, lookY: .1 }], [40.3, { e: 'sad', headTilt: 4 }], [rf - .12, { L: { w: hh(1), s: 'fist', b: 1 }, R: { w: hh(-1), s: 'fist', b: 1 }, e: 'worry', headTilt: 0, d: .2 }], [rf + .55, { e: 'relief' }]], { pegang: 'LR', tears: t > 36.9 && t < 40.2, duduk: d ? 0 : 1, gemetar: .5 }), A('hero', t, [7.7, 5.3], [[-1, { h: 150, L: 'hug', R: 'fwd', e: 'worry' }], [39.2, { e: 'sad', headTilt: 6 }]], { gemetar: .4 })]; },
  benda: (t, H) => { const a = pintu(t), o = [], y = (1 - a) * 1.25; o.push(kotak(L3([12.9 + .5 * (1 - Math.cos(y)) * 1.0, 1.25, 6.34 + (1 - a) * .02 - .5 * Math.sin(y)]), [1.0, 2.2, .07], [.022, .11, .07], 14, y)); const k = ramp(t, ls + .02, ls + .30), kp = L3(lintas([12.7, 1.3, 6.1], [12.0, .40, 5.52], .15, k)); o.push(kotak(kp, [.66, .46, .24], [.20, .085, .03], 14, .2, 0, (1 - k) * 2)); o.push(kotak(P_(kp, [0, .26, 0], 1), [.2, .05, .05], [.05, .03, .02], 3, .2)); if (D) { o.push(...jinjing(L3([11.62, .86, 5.35]), { s: .92, yaw: .3 })); return o; }
    const u = ramp(t, rf - .14, rf + .10), l = H('rob', 'L'), r = H('rob', 'R'); if (u < .5) { o.push(pisang(P_(r, [0, .10, -.02], 1), [.25, 1, 0], [-1, .2, 0], .44)); o.push(...jinjing(L3([9.62, 1.32, 5.55]), { s: .9, yaw: .4, isi: 0 })); } else { const c = l.map((v, i) => (v + r[i]) / 2); o.push(B('bagHang', { mat: basis([c[0], c[1] - .16, c[2] + .52], [1, 0, 0], [0, .16, 1], [2.35, 1.5, .9]) }, [1, 1, 1], 21)); } return o; },
  gambar: (D ? [{ id: 'usir', a: 36.86, masuk: 'larut', ukuran: 'W', dof: 2, titik: 'rob', kunci: 1, sub: 1560, guncang: [ls, .018], kam: cam([36.7, [13.9, 1.1, .3], [12.5, 1.45, 5.6], 44, 3], [38.2, [13.3, 1.2, .9], [12.35, 1.42, 5.6], 43, 0]) }
    ] : [{ id: 'bangku', a: 38.12, masuk: 'larut', ukuran: 'MCU', dof: 5, titik: 'rob', kunci: 1, sub: 1590, kam: cam([38.0, [11.0, 1.42, 2.35], [10.18, 1.18, 5.2], 42, -2], [40.5, [10.5, 1.40, 2.75], [10.14, 1.20, 5.2], 40, 2]) },
    { id: 'atap', a: W('because') - .04, masuk: 'luncur', d: .42, ukuran: 'XW', dof: 2, titik: 'rob', kunci: 1, sub: 1590, kam: cam([40.4, [10.0, .85, 1.15], [10.18, 1.55, 5.2], 44, 0], [41.6, [9.8, 1.3, .1], [10.1, 1.75, 5.2], 45, 0], [43.1, [9.0, 3.8, -3.8], [9.9, 2.0, 5.2], 47, -3]) }]) };
});

// ===================== 12. PUTUSAN =====================
babak('hakim', 'sidang', 'sidang', () => {
  const lg = W('laughable'), bt = W('but'), idk = W('idea'), bn = W('banana', 3), H2 = [43.22], hp = (t) => [-.62, 2.42 + .55 * palu(t, H2), -4.22], up = (t) => sm(ramp(t, bn - .12, bn + .24)), cl = (t) => { const a = up(t); return [.10 + .62 * a, 1.62 + .55 * a, -.14]; };
   bunyi(lg + .02, 'tawa', .6, 'wajah', { who: 'hakim', e: 'tawa' }); bunyi(bt + .10, 'meja', .6, 'tangan', { who: 'kasir', s: 'R', ke: [3.25, 1.44, -.84] });  bunyi(bn + .26, 'ting', .7, 'benda', { a: (S) => S.benda('banana', 0), bb: () => [1000, 1.22, -.12], tol: .15 });
  return { akt: (t) => [...galeri(t, 0, t < 45.1 ? lg : 0), A('hakim', t, [-.05, -5.05, 1.15], [[-1, { h: 0, L: 'fwd', R: { w: (q) => { const p = hp(q); return [p[0], p[1] - .11, p[2] - .33]; }, s: 'fist', b: 1 }, e: 'stern', tilt: 5 }], [43.75, { e: 'serious', headTilt: -5, tilt: 0 }], [W('sounded'), { L: 'shrug', e: 'smug' }], [lg, { e: 'laugh', tilt: -7, headTilt: -8, L: 'belly', d: .15 }], [lg + .3, { tilt: 7, headTilt: 7 }], [bt, { e: 'stern', tilt: 4, headTilt: 0, L: 'fwd', d: .14 }]], { tutup: 2.15, pegang: 'R', tawa: [lg, bt - .05], bicara: [43.5, 44.4] }),
    A('rob', t, [-3.6, -1.65, .3], [[-1, { h: 60, L: w(-3.9, 1.44, -.80), R: w(-3.3, 1.44, -.80), e: 'sad' }]], { tutup: 1.36 }), A('hero', t, [-1.7, 2.75], [[-1, { h: 180, L: 'fwd', R: 'pen', e: 'serious' }]], { hold: 'sketsa' }),
    A('kasir', t, [3.6, -1.65, .3], [[-1, { h: -25, L: 'fwd', R: 'fwd2', e: 'worry' }], [bt + .04, { R: w(3.25, 1.44, -.84, 'palm'), L: 'cheek', e: 'rage', tilt: 6, d: .13 }], [W('no'), { L: 'show', R: 'show', e: 'shock', tilt: -3, headTilt: -6 }], [idk, { headTilt: 7, L: 'cheek', R: 'cheek' }]], { tutup: 1.36, bicara: [45.2, 46.4], gemetar: 1 }),
    A('pengacara', t, [1.05, -.75], [[-1, { h: -40, R: 'hip', L: { w: cl, s: 'fist', b: -1 }, e: 'smug' }], [bn + .1, { e: 'awe', tilt: -4 }]], { pegang: 'L' })],
  benda: (t, H) => { const p = hp(t), a = palu(t, H2), h = L3([p[0], 2.27 + .55 * a, p[2]]), u = up(t), o = [silinder(h, [.17, .27, .17], [.30, .12, .04], 14, 0, .35 * a, Math.PI / 2), silinder(P_(h, [0, .03, -.16], 1), [.045, .36, .045], [.42, .20, .08], 14, 0, Math.PI / 2 - .35 * a), pisang(L3([0, 1.22, -.12]), [Math.cos(.5 + (t - bn) * .35), .16, Math.sin(.5 + (t - bn) * .35)], [0, 1, 0], .60)]; const g = H('pengacara', 'L'); o.push(B('bagHang', { mat: basis(P_(g, [-.04, .10, 0], 1), [1, .2 * u, 0], [0, 1, 0], .86) }, [1, 1, 1], 21)); return o; },
  gambar: [{ id: 'hakim', a: 42.98, masuk: 'larut', ukuran: 'CU', dof: 6, titik: 'hakim', sub: 1560, guncang: [H2[0], .012], kam: cam([42.8, [1.25, 2.35, -2.0], [-.12, 2.62, -4.95], 44, -4], [44.3, [.85, 2.42, -2.35], [-.12, 2.62, -4.95], 41, 0], [45.2, [.45, 2.46, -2.45], [-.08, 2.60, -4.95], 41, 5]) },
    { id: 'saksi2', a: 45.10, masuk: 'whip', arah: 1, ukuran: 'MCU', dof: 5, titik: 'kasir', sub: 1530, kam: cam([45.0, [2.75, 1.60, 1.75], [3.55, 1.70, -1.4], 42, 2], [46.3, [2.55, 1.62, 1.25], [3.52, 1.68, -1.4], 39, -2]) },
    { id: 'bukti', a: 46.20, masuk: 'luncur', d: .34, ukuran: 'ECU', dof: 12, titik: () => L3([0, 1.22, -.12]), kunci: 1, makro: 1, sub: 1590, kam: cam([46.0, [.55, 1.62, 1.12], [.02, 1.28, -.12], 39, 0], [47.9, [-.42, 1.40, .92], [.0, 1.24, -.12], 35, -4]) }] };
});

// ===================== 13. SEL =====================
const jeruji = (x) => { const o = []; for (let i = 0; i < 7; i++) o.push(silinder(L3([x + .10 + i * .20, 1.22, 2.2]), [.055, 2.38, .055], [.045, .058, .064], 28)); for (const y of [.10, 1.22, 2.34]) o.push(kotak(L3([x + .70, y, 2.2]), [1.38, .08, .08], [.045, .058, .064], 28)); o.push(kotak(L3([x + 1.26, 1.22, 2.24]), [.18, .30, .10], [.30, .22, .07], 28)); return o; };
babak('kunci', 'sel', 'sel', () => {
  const g = W('got') + .02, fm = W('fourteen'), geser = (t) => M.easeIn(ramp(t, g - .20, g)); bunyi(g, 'pintubesi', 1, 'benda', { a: (S) => S.benda('cyl', 0), bb: () => [1200.25, 1.22, 2.2], tol: .06 }); bunyi(fm + .16, 'kunci', .8, 'tangan', { who: 'sipir', s: 'L', ke: [1.42, 1.22, 2.42] }); 
  return { akt: (t) => [A('sipir', t, [2.25, 3.0], [[-1, { h: 200, R: 'hip', L: w(.9 + 0, 1.3, 2.4), e: 'stern' }], [fm + .02, { L: w(1.42, 1.22, 2.42), h: 215, tilt: -4 }], [fm + .40, { L: 'hip', e: 'smug', h: 330 }]], { hold: 'kunci' }), A('hero', t, [-.12, 3.1], [[-1, { h: 60, L: 'cheek', R: 'hip', e: 'worry' }], [g, { e: 'shock', tilt: -5, d: .12 }], [fm, { e: 'sad', h: 30, tilt: 0, headTilt: 6 }]]), A('rob', t, [.72, 1.62], [[-1, { h: 0, L: 'fwd', R: 'fwd', e: 'worry' }], [g + .02, { e: 'shock', jump: .07, tilt: -5, d: .1 }], [g + .2, { jump: 0 }], [W('prison', 2) - .14, { L: w(.45, 1.42, 2.10), R: w(1.05, 1.42, 2.10), e: 'awe', tilt: 4 }], [49.1, { e: 'hope', headTilt: 5 }]], {})],
  benda: (t) => jeruji(lerp(-1.25, .15, geser(t))),
  gambar: [{ id: 'sel', a: 47.83, masuk: 'potong', ukuran: 'M', dof: 3, titik: 'rob', sub: 1560, guncang: [g, .028], kam: cam([47.7, [-.35, 1.35, 5.7], [.75, 1.36, 1.9], 43, 5], [49.4, [.40, 1.42, 5.0], [.80, 1.36, 1.9], 42, -2]) }] };
});
babak('kembali', 'bank', 'bankSore', () => {
  const T = [W('every') + .10, W('pound') + .06, W('recovered') - .02, W('recovered') + .30], sp = [.05, 1.19, -1.36], cp = W('recovered') + .36; T.forEach((x, i) => bunyi(x, 'uang', .8, 'benda', { a: (S) => S.benda('ikat', i), bb: () => [sp[0], sp[1] + i * .062, sp[2]], tol: .06 })); bunyi(cp + .25, 'cap', .9, 'benda', { a: (S) => S.benda('papan', 0), bb: () => [.05, 1.47, -1.36], tol: .10 });
  return { akt: (t) => [A('kasir', t, [-.20, -2.36], [[-1, { h: 5, L: 'fwd', R: w(.05, 1.4, -1.75), e: 'hope' }], ...T.flatMap((x, i) => [[x - .16, { R: w(.32, 1.62, -1.72), d: .12 }], [x - .01, { R: w(.10, 1.30 + i * .06, -1.52), d: .10 }]]), [cp + .1, { L: 'cheek', R: 'heart', e: 'relief', tilt: -4 }]], { tutup: 1.16 }), A('pol1', t, [1.55, -.75], [[-1, { h: 200, L: w(.75, 1.5, -.95), R: 'hip', e: 'serious' }], [T[3], { e: 'happy', L: 'show', h: 230 }]], {}), A('hero', t, [-1.35, -.35], [[-1, { h: 160, L: 'hip', R: 'fwd', e: 'awe' }], [W('recovered'), { L: 'up', R: 'up', e: 'happy', jump: .10, d: .13 }], [W('recovered') + .22, { jump: 0 }]], { narasi: 1 }), orang(0, t, .3, 2.2, 180, [{ e: 'happy', L: 'belly' }], { hold: 'tas' })],
  benda: (t) => { const o = T.map((x, i) => { const u = sm(ramp(t, x - .20, x)); return ikat(L3(u > 0 ? lintas([.62, 1.62, -1.1], [sp[0], sp[1] + i * .062, sp[2]], .16, u) : [.70, 1.60, -1.0 + i * .02]), .1 * (i % 2 ? 1 : -1) + (1 - u) * 2.5, (1 - u) * 1.5, 1.35); }); const u = ramp(t, cp, cp + .25); if (u > 0) o.push(papan('label', L3(lintas([.05, 2.0, -1.2], [.05, 1.47, -1.36], 0, M.easeIn(u))), .34, .19, 0, -.5)); return o; },
  gambar: [{ id: 'kembali', a: 49.36, masuk: 'whip', arah: -1, ukuran: 'MCU', dof: 5, titik: () => L3([.05, 1.35, -1.4]), sub: 1610, kam: cam([49.2, [.55, 1.82, .10], [.02, 1.44, -1.7], 46, -3], [51.0, [.30, 1.72, .0], [.0, 1.45, -1.7], 44, 2], [52.0, [.20, 1.70, .05], [-.02, 1.46, -1.75], 44, 3]) }] };
});
babak('atap2', 'sel', 'selHangat', () => {
  const sh = W('shelter'), bn = W('banana', 4), gt = W('got', 2), dn = W("dont"), fo = W('follow'), tray = (t) => [lerp(.95, -.60, M.easeOut(ramp(t, bn - .26, bn + .02))), .735, lerp(1.9, .10, M.easeOut(ramp(t, bn - .26, bn + .02)))], ambil = gt + .06;
   bunyi(bn + .02, 'nampan', .9, 'benda', { a: (S) => S.benda('box', 0), bb: () => [1199.40, .735, .10], tol: .06 }); bunyi(ambil, 'pegang', .7, 'tangan', { who: 'rob', s: 'R', ke: (t) => [-.70, .93, .10] }); bunyi(dn + .16, 'kain', .9, 'benda', { a: (S) => S.benda('kain', 0), bb: () => [1199.75, 2.50, 2.42], tol: .10 }); bunyi(dn + .42, 'kupas', .6, 'tangan', { who: 'rob', s: 'L', ke: (t) => [-.80, 1.30, .56], longgar: .5 }); 
  const jt = (t) => { const x = t - (dn - .06); return x < 0 ? 0 : M.spring(x, 1.6, 6); };
  return { akt: (t) => [A('rob', t, [-1.55, .32], [[-1, { h: 20, L: 'knee', R: 'heart', e: 'awe', bob: 64, lookY: -.8, headTilt: -5 }], [W('wanted'), { e: 'hope', headTilt: 4 }], [sh, { L: w(-1.95, .72, .50, 'palm'), e: 'relief', headTilt: 7, d: .16 }], [bn - .1, { h: 60, e: 'awe', lookY: .5, look: .5, headTilt: -4, L: 'knee' }], [ambil, { R: w(-.70, .93, .10, 'fist', 1), tilt: 6, d: .16 }], [gt + .34, { R: w(-.80, 1.22, .55, 'fist', 1), L: 'knee', tilt: 0, e: 'happy', h: 20, lookY: .3 }], [dn + .24, { L: w(-.80, 1.40, .56, 'fist', 1), e: 'relief', headTilt: 6 }]], { duduk: 1, pegang: 'R' }), A('hero', t, [.32, 3.0], [[-1, { h: 200, L: 'hip', R: w(0.62, 2.3, 2.62), e: 'smile' }], [dn - .06, { R: w(0.62, 2.08, 2.62), tilt: 4, h: 340, e: 'happy', d: .14 }], [fo, { L: 'pointUp', e: 'laugh', tilt: -5, jump: .10, d: .14 }], [fo + .2, { jump: 0, L: 'point' }]], { narasi: 1, id: 'hero' }), A('sipir', t, [-2.9, 3.4], [[-1, { h: 60, e: 'confused', R: 'hold', L: 'hip' }]], { hold: 'kunci', figuran: true })],
  benda: (t, H) => { const T = L3(tray(t)), o = [kotak(T, [.62, .04, .42], [.46, .50, .52], 28), kotak(P_(T, [0, -.36, 0], 1), [.50, .68, .34], [.10, .15, .15], 14), silinder(P_(T, [.20, .07, .08], 1), [.12, .11, .12], [.62, .66, .68], 28)]; const h = H('rob', 'R'), amb = ramp(t, ambil - .02, ambil + .02), pp = P_(T, [-.10, .12, 0], 1); o.push(amb < .5 ? pisang(pp, [1, .10, .35], [0, 1, 0], .46) : pisang(P_(h, [.03, .13, 0], 1), [.16, 1, .1], [-1, .16, 0], .46)); if (t > dn + .4 && amb > .5) for (let k = 0; k < 3; k++) { const a = k * 2.1 + .5, u = sm(ramp(t, dn + .4, dn + .7)); o.push(kotak(P_(h, [.05 + Math.cos(a) * .07 * u, .26 - .05 * u, Math.sin(a) * .07 * u], 1), [.05, .17, .012], [.86, .60, .05], 3, -a, 0, -1.0 * u)); } o.push(...jeruji(.15));
    const u = jt(t), W2 = 1.84, H2 = .72; if (u > .01) { const hh = H2 * Math.min(1.05, u); o.push({ m: 'kain', c: 'banner', k: 4, kain: { p: L3([-.25, 2.86, 2.42]), w: W2, h: hh, t, ay: .05 + .16 * Math.exp(-(t - dn) * 1.6) }, pusat: L3([-.25, 2.86 - hh / 2, 2.42]) }); o.push(silinder(L3([-.25, 2.87, 2.42]), [.05, W2 + .16, .05], [.36, .20, .08], 14, 0, 0, Math.PI / 2)); for (const s of [-1, 1]) o.push(kotak(L3([-.25 + s * W2 * .42, 2.92, 2.31]), [.03, .12, .24], [.50, .36, .10], 28)); } return o; },
  gambar: [{ id: 'lega', a: 51.86, masuk: 'larut', ukuran: 'M', dof: 3, titik: 'rob', sub: 1560, kam: cam([51.7, [1.15, 1.05, 1.98], [-1.28, 1.42, .1], 47, -3], [53.3, [.95, 1.02, 1.95], [-1.32, 1.34, .1], 45, 1]) },
    { id: 'nampan', a: W('and', 7) - .02, masuk: 'luncur', d: .32, ukuran: 'CU', dof: 9, titik: () => L3([-.5, .95, .15]), kunci: 1, makro: 1, sub: 1610, kam: cam([53.4, [.72, 1.35, 1.70], [-1.00, 1.08, .22], 50, 2], [55.0, [.55, 1.38, 1.90], [-1.10, 1.20, .26], 49, -2]) },
    { id: 'banner', a: dn - .20, masuk: 'luncur', d: .46, ukuran: 'W', dof: 1.5, titik: 'hero', kunci: 1, sub: 1610, banner: 1, kam: cam([55.0, [-.28, 1.62, 6.10], [-.34, 1.72, 1.4], 54, 0], [57.2, [-.18, 1.58, 6.40], [-.34, 1.70, 1.4], 54, -1.5]) }] };
});

// ---------- susun garis waktu ----------
export const KONTAK = kontak.sort((a, b) => a.t - b.t);
const semua = BABAK.flatMap((b) => b.gambar.map((g, i) => ({ ...g, babak: b, i, g0: b.gambar[i - 1] })));
export const GAMBAR = semua.map((g, i) => ({ ...g, fa: Math.round(g.a * FPS), fb: (i + 1 < semua.length ? Math.round(semua[i + 1].a * FPS) : TOTAL) - 1, n: i }));
export const gambarAt = (f) => GAMBAR.find((g) => f >= g.fa && f <= g.fb) || GAMBAR[GAMBAR.length - 1];
const mix3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
/** kamera satu gambar, termasuk luncuran dari gambar sebelumnya di babak yang sama */
export function kamera(g, t) {
  let c = g.kam(t); const t0 = g.a; if (g.masuk === 'luncur' && g.g0 && t < t0 + g.d) { const p = kamera(g.g0, t), k = sm(ramp(t, t0, t0 + g.d)); c = { pos: mix3(p.pos, c.pos, k), look: mix3(p.look, c.look, k), fov: lerp(p.fov, c.fov, k), roll: lerp(p.roll || 0, c.roll || 0, k) }; }
  c.pos = [c.pos[0] + Math.sin(t * 1.1) * .006, c.pos[1] + Math.sin(t * 1.6 + 1) * .005, c.pos[2]]; if (g.guncang) { const d = (t - g.guncang[0]) * 30; if (d >= 0 && d < 9) { const s = (Math.floor(d) % 2 ? -1 : 1) * g.guncang[1] * (1 - d / 9); c.look = [c.look[0], c.look[1] + s * 2, c.look[2]]; c.roll = (c.roll || 0) + s * 70; } } return c;
}
/** keadaan transisi pada frame f: gambar mana saja yang dirender dan efek layarnya */
export function transisi(f) {
  const g = gambarAt(f), nx = GAMBAR[g.n + 1], pv = GAMBAR[g.n - 1], r = { g, lain: null, larut: 0, yaw: 0, kabur: 0, zoom: 0, isi: 0, warna: [0, 0, 0] }, e = (x) => x * x * x, YW = 34;
  if (g.masuk === 'whip' && f - g.fa < 7) { const x = (n) => -e(1 - (n - g.fa + 1) / 8) * YW * g.arah; r.yaw = x(f); r.kabur = Math.abs(x(f) - x(f - 1)) * 34 * g.arah; }
  if (nx && nx.masuk === 'whip' && nx.fa - f <= 5) { const x = (n) => e(1 - (nx.fa - n - 1) / 6) * YW * nx.arah; r.yaw = x(f); r.kabur = Math.max(2, Math.abs(x(f) - x(f - 1)) * 34) * nx.arah; }
  if (g.masuk === 'larut' && f - g.fa < 6) { r.lain = pv; r.larut = 1 - (f - g.fa + 6.5) / 12; } if (nx && nx.masuk === 'larut' && nx.fa - f <= 6) { r.lain = nx; r.larut = 1 - (nx.fa - f + 5.5) / 12; }
  if (g.masuk === 'tembus' && f - g.fa < 7) { const k = 1 - (f - g.fa + .5) / 7; r.isi = k; r.zoom = k * .22; r.warna = g.warna; } if (nx && nx.masuk === 'tembus' && nx.fa - f <= 6) { const k = 1 - (nx.fa - f - .5) / 6; r.isi = k; r.zoom = k * .30; r.warna = nx.warna; } return r;
}
// ---------- subtitle: maksimal 2 kata, kata berjalan kuning ----------
export const CHUNKS = (() => { const out = []; let c = []; const push = () => { if (c.length) out.push(c); c = []; }; for (const x of WORDS) { c.push(x); if (/[.,]$/.test(x.w) || c.length === 2 || c.map((q) => q.w).join(' ').length > 13) push(); } push(); return out.map((ws, i, a) => ({ ws, s: ws[0].s - .04, e: Math.min(ws[ws.length - 1].e + .22, i + 1 < a.length ? a[i + 1][0].s - .04 : 99) })); })();
export const subAt = (t) => { const c = CHUNKS.find((q) => t >= q.s && t < q.e); if (!c) return null; let k = 0; c.ws.forEach((x, i) => { if (t >= x.s - .03) k = i; }); return { words: c.ws.map((x) => x.w), k }; };
