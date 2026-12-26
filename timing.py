#!/usr/bin/env python3
"""Penyelaras paksa naskah <-> voiceover (tanpa internet, tanpa whisper).
   python3 timing.py assets/voiceover.wav assets/naskah.txt
Hasil: web/words.js (kata + bunyi vokal untuk gerak mulut) dan work/words.json.
Metode: HMM monofon flat-start (MFCC) khusus ejaan Indonesia, jeda opsional antar kata."""
import sys, re, json, wave, os
import numpy as np
from scipy.fftpack import dct
SR_HOP = 0.01
def load(p):
    w = wave.open(p); sr = w.getframerate(); x = np.frombuffer(w.readframes(-1), '<i2').astype(float) / 32768
    if w.getnchannels() == 2: x = x.reshape(-1, 2).mean(1)
    return x, sr
def feats(x, sr):
    hop = int(sr * SR_HOP); win = int(sr * .025); n = (len(x) - win) // hop + 1
    xp = np.append(x[0], x[1:] - .97 * x[:-1])
    F = np.lib.stride_tricks.sliding_window_view(xp, win)[::hop][:n] * np.hamming(win)
    P = np.abs(np.fft.rfft(F, 1024)) ** 2; fr = np.fft.rfftfreq(1024, 1 / sr)
    mel = lambda f: 2595 * np.log10(1 + f / 700); e = np.linspace(mel(80), mel(sr / 2 * .95), 28)
    B = np.array([np.clip(np.minimum((mel(fr) - e[i]) / (e[i+1] - e[i]), (e[i+2] - mel(fr)) / (e[i+2] - e[i+1])), 0, None) for i in range(26)])
    L = np.log(P @ B.T + 1e-7); C = dct(L, norm='ortho', axis=1)[:, :13]
    D = np.gradient(C, axis=0); X = np.hstack([C, D * 2.])
    raw = np.lib.stride_tricks.sliding_window_view(x, win)[::hop][:n]
    return (X - X.mean(0)) / X.std(0), 20 * np.log10(np.sqrt((raw ** 2).mean(1)) + 1e-6)
EN = {k: v.split() for k, v in {
 'he':'h i','robbed':'r o b d','a':'a','bank':'b e ng k','with':'w i d','banana':'b a n a n a','and':'e n d','it':'i t','worked':'w a k t','in':'i n','twenty':'t w e n t i','nineteen':'n ai n t i n','man':'m e n','walked':'w o k t','into':'i n t u','bournemouth':'b o n m a f','england':'i ng l a n d','holding':'h o l d i ng','plastic':'p l e s t i k','bag':'b e g','inside':'i n s ai d','the':'d a','was':'w o z','his':'h i z','weapon':'w e p a n','one':'w a n','pointed':'p o i n t i d','like':'l ai k','gun':'g a n','told':'t o l d','cashier':'k e s i a','stick':'s t i k','stickup':'s t i k a p','up':'a p','she':'s i','handed':'h e n d i d','him':'h i m','eleven':'i l e v a n','hundred':'h a n d r a d','pounds':'p au n d z','first':'f a s t','tried':'t r ai d','had':'h e d','been':'b i n','too':'t u','busy':'b i z i','so':'s o','simply':'s i m p l i','to':'t u','another':'a n a d a','then':'d e n','did':'d i d','strangest':'s t r e n j i s t','part':'p a t','not':'n o t','run':'r a n','outside':'au t s ai d','found':'f au n d','two':'t u','police':'p o l i s','officers':'o f i s a z','confessed':'k o n f e s t','on':'o n','spot':'s p o t','they':'d e','believe':'b i l i v','miles':'m ai l z','station':'s t e s a n','turned':'t a n d','himself':'h i m s e l f','again':'a g e n','court':'k o t','truth':'t r u f','came':'k e m','out':'au t','lost':'l o s t','home':'h o m','hoping':'h o p i ng','be':'b i','arrested':'a r e s t i d','because':'b i k o z','prison':'p r i z a n','meant':'m e n t','roof':'r u f','over':'o v a','head':'h e d','judge':'j a j','said':'s e d','sounded':'s au n d i d','laughable':'l a f a b a l','but':'b a t','no':'n o','idea':'ai d i a','got':'g o t','fourteen':'f o t i n','months':'m a n f s','every':'e v r i','pound':'p au n d','recovered':'r i k a v a d','wanted':'w o n t i d','shelter':'s e l t a','cell':'s e l','dont':'d o n t','forget':'f o g e t','follow':'f o l o','aeydmotion':'e d m o s a n'}.items()}
def phones(w):
    w = re.sub('[^a-z]', '', w.lower().replace('stick-up','stickup')); o = []
    for p in EN[w]: o += {'ai': ['a', 'i'], 'au': ['a', 'u']}.get(p, [p])
    return o
def main(wav, txt):
    x, sr = load(wav); X, db = feats(x, sr); T = len(X); words = open(txt).read().split()
    st = [('sil', -1)]
    for i, w in enumerate(words):
        st += [(p, i) for p in phones(w)] + [('sil', i)]
    S = len(st); names = sorted({p for p, _ in st}); V = set('aiueo')
    issil = np.array([p == 'sil' for p, _ in st]); end = np.array([p == 'sil' and i >= 0 and words[i][-1] in '.,' for p, i in st])
    q = db < (np.percentile(db, 95) - 28)
    # inisialisasi: sebar bunyi merata pada frame bersuara
    sp = np.where(~q)[0]; ph = [k for k in range(S) if not issil[k]]
    lab = np.array(['sil'] * T, dtype=object); wt = np.array([1.4 if st[k][0] in V else 1. for k in ph]); c = np.cumsum(wt) / wt.sum()
    for j, t in enumerate(sp): lab[t] = st[ph[min(len(ph) - 1, np.searchsorted(c, (j + .5) / len(sp)))]][0]
    MIN = 3; N = S * MIN
    M = np.zeros((T, S)); wi = np.array([i for _, i in st]); tt_ = np.arange(T) * SR_HOP
    aj = os.path.join(os.path.dirname(txt) or '.', 'jangkar.json')
    if os.path.exists(aj):
        for k, te in json.load(open(aj)).items():
            if k == '_' or not te: continue
            k = int(k); M[np.ix_(tt_ > te + .03, (wi <= k) & ~issil)] = -1e4; M[np.ix_(tt_ < te - .03, wi > k)] = -1e4
    for it in range(40):
        G = {}
        for n in names:
            m = lab == n; k = m.sum(); a = 8.
            pool = X[~q] if n != 'sil' else X[q]
            mu = (X[m].sum(0) + a * pool.mean(0)) / (k + a); va = (((X[m] - mu) ** 2).sum(0) + 20 * pool.var(0)) / (k + 20) + .02
            G[n] = -.5 * (((X - mu) ** 2) / va + np.log(va)).sum(1)
        E = np.stack([G[p] for p, _ in st], 1) * .35
        E[:, issil] += np.where(q, 1.5, -3.5)[:, None]; E[:, ~issil] += np.where(q, -.9, 0)[:, None]
        E = E + M
        # viterbi: tiap bunyi minimal 3 frame, sil boleh dilewati (penalti bila ada tanda baca)
        stay = np.array([np.log(.97) if s else np.log(.75) for s in issil]); go = np.log(1 - np.exp(stay))
        D = np.full((S, MIN), -1e18); D[0, 0] = E[0, 0]; D[1, 0] = E[0, 1]; bp = np.zeros((T, S, MIN), np.int8)
        for t in range(1, T):
            nD = np.full_like(D, -1e18); fin = D[:, MIN - 1]
            c1 = np.full(S, -1e18); c1[1:] = fin[:-1] + go[:-1]
            c2 = np.full(S, -1e18); c2[2:] = np.where(issil[1:-1], fin[:-2] + go[:-2] - np.where(end[1:-1], 25., 0.), -1e18)
            nD[:, 0] = np.maximum(c1, c2); bp[t, :, 0] = np.where(c1 >= c2, 1, 2)
            nD[:, 1:] = D[:, :-1]
            s2 = D[:, MIN - 1] + stay; b = s2 > nD[:, MIN - 1]; nD[:, MIN - 1] = np.where(b, s2, nD[:, MIN - 1]); bp[t, :, MIN - 1] = np.where(b, 3, 0)
            D = nD + E[t][:, None]
        s, m = S - 1, MIN - 1; path = np.zeros(T, int)
        if D[S-2, MIN-1] > D[s, m]: s = S - 2
        for t in range(T - 1, -1, -1):
            path[t] = s; b = bp[t, s, m]
            if m == 0: s -= int(b); m = MIN - 1
            elif m == MIN - 1 and b == 3: pass
            else: m -= 1
        new = np.array([st[k][0] for k in path], dtype=object); ch = (new != lab).mean(); lab = new
        if ch < 1e-4: break
    out = []
    for i, w in enumerate(words):
        ks = [k for k in range(S) if st[k][1] == i and not issil[k]]
        ph_ = []
        for k in ks:
            tt = np.where(path == k)[0]
            if len(tt): ph_.append([st[k][0], round(tt[0] * SR_HOP + .005, 3), round((tt[-1] + 1) * SR_HOP + .005, 3)])
        out.append({'w': w, 's': ph_[0][1], 'e': ph_[-1][2], 'v': [p for p in ph_ if p[0] in V or p[0] in 'mbp']})
    os.makedirs('work', exist_ok=True); json.dump(out, open('work/words.json', 'w'), indent=0)
    hop = int(sr / 30); env = [round(float(np.sqrt((x[i:i+hop] ** 2).mean())), 3) for i in range(0, len(x), hop)]
    open('web/words.js', 'w').write('// dibuat oleh timing.py, jangan diedit manual\nexport const VO_DUR = %.3f;\nexport const WORDS = %s;\nexport const ENV = %s;\n' % (len(x) / sr, json.dumps(out, separators=(',', ':')), json.dumps(env, separators=(',', ':'))))
    print('iterasi', it + 1)
    for i, o in enumerate(out):
        nx = out[i + 1]['s'] if i + 1 < len(out) else len(x) / sr
        print('%6.2f %6.2f %s%s' % (o['s'], o['e'], o['w'], '   |jeda %.2f' % (nx - o['e']) if nx - o['e'] > .12 else ''))
main(*sys.argv[1:3])
