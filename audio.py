#!/usr/bin/env python3
"""Musik + efek suara orisinal (disintesis, tanpa sampel luar).
Efek suara HANYA dibuat dari work/sfx.json, yaitu daftar sentuhan yang sudah diukur jaraknya oleh `node render.mjs check`.
Kalau gerbang belum lolos, skrip ini menolak jalan. Musik: satu tema pendek yang berubah mengikuti nasib tokohnya."""
import json, os, sys, wave, numpy as np
os.chdir(os.path.dirname(os.path.abspath(__file__)))
if not os.path.exists('work/sfx.json'): sys.exit('Belum ada work/sfx.json. Jalankan dulu: node render.mjs check')
G = json.load(open('work/sfx.json'))
if not G['lolos']: sys.exit('Gerbang belum lolos: perbaiki dulu butir yang GAGAL di node render.mjs check')
if any(not k['ok'] for k in G['kontak']): sys.exit('Ada efek suara tanpa penyebab di gambar')
SR = 48000; DUR = G['TOTAL'] / 30; N = int(round(SR * DUR)); rng = np.random.default_rng(25)
T = lambda d: np.arange(int(d * SR)) / SR
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def filt(x, lo=0, hi=20000):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X *= 1 / (1 + (f / hi) ** 4) * (1 - 1 / (1 + (f / max(lo, 1)) ** 4) if lo else 1); return np.fft.irfft(X, len(x))
noise = lambda d: rng.standard_normal(int(d * SR))
def put(b, s, t, g=1.):
    i = int(round(t * SR)); j = min(N, i + len(s))
    if j > i >= 0: b[i:j] += s[:j - i] * g
E = lambda t, k: np.exp(-np.clip(t, 0, None) * k)
sweep = lambda f0, f1, t, k=30: np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t * k)) / SR)
# ---------- alat musik ----------
def petik(m, d=.5, k=9): t = T(d); return sum(np.sin(2 * np.pi * hz(m) * h * t) * E(t, k * (.7 + .35 * h)) / h ** 1.25 for h in range(1, 7)) * np.minimum(1, t / .003)
def piano(m, d=1.8): t = T(d); return sum(np.sin(2 * np.pi * hz(m) * h * (1 + .0004 * h * h) * t) * E(t, 1.5 + .8 * h) / h ** 1.6 for h in range(1, 8)) * np.minimum(1, t / .004)
def klarinet(m, d): t = T(d); v = 1 + .004 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t / .3); p = 2 * np.pi * np.cumsum(hz(m) * v) / SR; return (np.sin(p) + .38 * np.sin(3 * p) + .16 * np.sin(5 * p)) * np.minimum(1, t / .03) * np.minimum(1, (d - t) / .06).clip(0)
def pad(ms, d, a=.5): t = T(d); return sum(np.sin(2 * np.pi * hz(m) * r * t + m) / (1 + h) for m in ms for h, r in enumerate((1, 1.003, 2.001, 3.002))) * np.minimum(1, t / a) * np.minimum(1, (d - t) / a).clip(0) / len(ms)
def drum(f=60, d=.4): t = T(d); return sweep(f * 2.4, f, t, 32) * E(t, 9)
def sikat(): t = T(.12); return filt(noise(.12), 3500, 9000) * E(t, 34)
# ---------- satu tema, delapan nada; mode dan alatnya ikut nasib ----------
MINOR, MAYOR = [0, 3, 7, 5, 3, 2, 0, -5], [0, 4, 7, 5, 4, 2, 0, 7]
# (mulai, suasana): todong - mengendap - pistol - antre lucu - santai - mengaku - berjalan sendiri - sidang - hujan - geli - sel - hangat
BABAK = [(0, 'tegang'), (2.42, 'endap'), (9.98, 'tegang'), (15.46, 'lucu'), (19.9, 'santai'), (26.7, 'endap'), (28.88, 'lucu'), (30.52, 'sepi'), (35.18, 'sidang'), (36.86, 'sedih'), (42.98, 'lucu'), (47.83, 'berat'), (49.36, 'santai'), (51.86, 'hangat')]
BPM = 112; bt = 60 / BPM; music = np.zeros(N); D = 50
for i, (a, s) in enumerate(BABAK):
    b = BABAK[i + 1][0] if i + 1 < len(BABAK) else DUR; seg = np.zeros(N); n = 0; t = a
    lambat = s in ('sepi', 'sedih', 'hangat', 'sidang', 'berat'); st = bt * (1 if lambat else .5); tema = MAYOR if s in ('hangat', 'santai') else MINOR
    while t < b - .02:
        m = D + tema[n % 8]; ak = [0, 3, 7] if tema is MINOR else [0, 4, 7]
        if s == 'tegang': put(seg, petik(D - 12 + (n % 2), .3, 14), t, .55); (n % 4 == 0) and put(seg, drum(48), t, .6); n % 8 == 0 and put(seg, pad([D + 12, D + 13, D + 18], 2.2, .05), t, .14)
        elif s in ('endap', 'lucu'):
            if n % 2 == 0: put(seg, petik(m - 12, .4, 10), t, .62)
            else: put(seg, petik(m + 12, .25, 16), t, .22)
            put(seg, sikat(), t, .10 if n % 2 else .05)
            if s == 'lucu': n % 2 == 1 and put(seg, klarinet(D + 12 + tema[(n // 2) % 8], st * 1.3), t, .16)
        elif s == 'santai': put(seg, petik(m, .5, 7), t, .42); n % 4 == 0 and put(seg, petik(D - 12 + (0 if n % 8 == 0 else 7), .7, 5), t, .5); n % 2 and put(seg, sikat(), t, .07)
        elif s == 'sepi': put(seg, klarinet(m + 12, st * .95), t, .22); n % 2 == 0 and put(seg, petik(D - 12 + (0 if n % 4 == 0 else 7), 1., 4), t, .55)
        elif s == 'sidang': put(seg, pad([D - 12, D, D + 7, D + 12], st * 1.2, .08), t, .35); put(seg, drum(44, .6), t, .5)
        elif s == 'sedih': put(seg, piano(m + 12), t, .42); n % 4 == 0 and put(seg, pad([D - 12 + (0 if n % 8 == 0 else -4), D + (0 if n % 8 == 0 else -4), D + 3], 4 * st + .6), t, .22)
        elif s == 'berat': n % 2 == 0 and put(seg, petik(D - 12, 1., 4), t, .7); put(seg, drum(42, .7), t, .3)
        elif s == 'hangat': put(seg, piano(m + 12), t, .40); n % 4 == 0 and put(seg, pad([D - 12 + (0 if n % 8 == 0 else 5), D + (4 if n % 8 == 0 else 5), D + (7 if n % 8 == 0 else 9)], 4 * st + .6), t, .28)
        t += st; n += 1
    k = np.ones(N); x = np.arange(N) / SR; k *= np.clip((x - a) / .06 + 1e-3, 0, 1) * np.clip((b + .35 - x) / .35, 0, 1) if a else np.clip((b + .35 - x) / .35, 0, 1)
    seg *= k; r = np.sqrt(np.mean(seg[int(a * SR):int(b * SR)] ** 2) + 1e-12); music += seg * (.12 / r) * {'tegang': 1.05, 'sedih': .9, 'sepi': .9}.get(s, 1)
for m in (D, D + 4, D + 7, D + 12): put(music, piano(m + 12, .9), DUR - .95, .16)
music[-int(.35 * SR):] *= np.linspace(1, 0, int(.35 * SR)) ** 1.4
# ---------- efek: setiap bunyi mulai tepat di frame sentuh ----------
def lapis(*p): L = max(len(x) for x in p); o = np.zeros(L); [o.__setitem__(slice(0, len(x)), o[:len(x)] + x) for x in p]; return o
def tok(f, d=.22, k=26, n=.4): t = T(d); return sweep(f * 1.8, f, t, 60) * E(t, k) + n * filt(noise(d), 500, 5000) * E(t, 90)
def kresek(d=.4, k=9): t = T(d); g = (rng.random(len(t)) < .012).astype(float); return filt(np.convolve(g, np.exp(-np.arange(400) / 60), 'same') * noise(d), 1500, 9000) * E(t, k) * 1.6
def logam(fs, d, k): t = T(d); return sum(np.sin(2 * np.pi * f * t + i) * E(t, k * (1 + .35 * i)) for i, f in enumerate(fs)) / len(fs) * 2
def suara(f0, f1, d, form=900, k=4): t = T(d); p = 2 * np.pi * np.cumsum(f0 + (f1 - f0) * t / d) / SR; return filt(sum(np.sin(h * p) / h for h in range(1, 14)), form * .5, form * 1.7) * np.minimum(1, t / .02) * E(t, k)
def ha(f=210, n=5, form=1000): o = np.zeros(int((n * .155 + .2) * SR)); [o.__setitem__(slice(int(i * .155 * SR), int(i * .155 * SR) + int(.13 * SR)), suara(f * (1.12 - .05 * i), f * (.95 - .05 * i), .13, form, 14) + .15 * filt(noise(.13), 800, 3500) * E(T(.13), 18)) for i in range(n)]; return o
S = {
 'plastik': lambda: kresek(.42), 'sobek': lambda: lapis(kresek(.35, 7) * 1.2, filt(noise(.3), 900, 7000) * np.sin(np.pi * T(.3) / .3) ** 2 * .5), 'buka': lambda: lapis(kresek(.55, 5), tok(240, .1) * .25), 'terpal': lambda: lapis(kresek(.6, 5) * 1.3, filt(noise(.35), 150, 900) * E(T(.35), 12)),
 'kaget': lambda: suara(520, 760, .34, 1300, 6) * .8, 'uangbantam': lambda: lapis(tok(110, .4, 14, .8) * 1.2, filt(noise(.3), 900, 5000) * E(T(.3), 22) * .7), 'uang': lambda: lapis(tok(190, .16, 30, .3) * .7, filt(noise(.22), 1200, 7000) * E(T(.22), 26) * .7),
 'pintu': lambda: lapis(tok(140, .3, 18, .5), logam([620, 930], .25, 20) * .3), 'lonceng': lambda: lapis(logam([2093, 2637, 3951], 1.1, 5) * .6, np.pad(logam([2349, 3136], .9, 6) * .5, (int(.12 * SR), 0))), 'pegang': lambda: tok(330, .13, 40, .5) * .7, 'desing': lambda: filt(noise(.28), 500, 3800) * E(T(.28), 12) * np.minimum(1, T(.28) / .01), 'klik': lambda: lapis(tok(1700, .06, 90, .8), np.pad(tok(1200, .06, 90, .8), (int(.05 * SR), 0))) * .8,
 'sepatu': lambda: lapis(tok(170, .12, 40, .5), filt(noise(.09), 900, 4200) * E(T(.09), 60) * .5), 'tepuk': lambda: lapis(tok(230, .14, 34, .8), filt(noise(.1), 400, 2500) * E(T(.1), 50)) , 'tawa': lambda: ha(205, 6, 900), 'plok': lambda: lapis(tok(120, .22, 22, .5), filt(noise(.25), 300, 2200) * E(T(.25), 18)),
 'gedebuk': lambda: lapis(tok(72, .5, 10, .8) * 1.4, kresek(.4) * .6), 'cangkir': lambda: logam([2450, 3380, 5100], .4, 13) * .6, 'palu': lambda: lapis(tok(260, .3, 20, 1.) * 1.3, filt(noise(.5), 200, 1800) * E(T(.5), 11) * .35), 'bantingpintu': lambda: lapis(tok(68, .7, 8, 1.) * 1.5, filt(noise(.45), 150, 1800) * E(T(.45), 14)), 'koper': lambda: lapis(tok(105, .3, 16, .6), logam([900, 1330], .15, 26) * .25),
 'meja': lambda: tok(160, .25, 20, .7), 'ting': lambda: logam([1760, 2640, 3520], .9, 5) * .6, 'pintubesi': lambda: lapis(logam([128, 211, 349, 540, 873, 1310], 1.8, 3.2) * 1.1, tok(66, .6, 9, 1.2) * 1.3), 'kunci': lambda: lapis(logam([1900, 2870, 4300], .25, 22) * .6, np.pad(tok(520, .1, 60, .8), (int(.11 * SR), 0))), 'cap': lambda: tok(95, .35, 15, 1.) * 1.2, 'nampan': lambda: lapis(logam([780, 1240, 2010], .5, 11) * .5, tok(150, .2, 24, .6)), 'kain': lambda: filt(noise(.5), 180, 1700) * (E(T(.5), 9) + .5 * np.sin(2 * np.pi * 9 * T(.5)) ** 2 * E(T(.5), 6)), 'kupas': lambda: filt(noise(.3), 1400, 6000) * E(T(.3), 11) * .7,
}
sfx = np.zeros(N)
for k in G['kontak']:
    if k['b'] not in S: sys.exit('Bunyi tidak dikenal: ' + k['b'])
    x = S[k['b']](); x = x / np.abs(x).max(); f = round(k['t'] * 30) / 30; put(sfx, x * (.9 if k['jenis'] != 'wajah' else .55), f, k['v'])
for g in G['gambar']:  # hujan hanya terdengar selama hujannya terlihat
    if g['sus'] == 'hujan': a, b = g['fa'] / 30, (g['fb'] + 1) / 30; d = b - a; t = T(d); put(sfx, filt(noise(d), 500, 7500) * np.minimum(1, t / .15) * np.minimum(1, (d - t) / .15).clip(0), a, .035)
for p, x in (('work/music.wav', music), ('work/sfx.wav', sfx)):
    x = x / np.abs(x).max() * .9
    with wave.open(p, 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype('<i2').tobytes())
print(f"stem siap {DUR:.2f} dtk, {len(G['kontak'])} efek dari sentuhan yang terukur")
