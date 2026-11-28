# Audio analysis of reference videos: tempo, beat grid, sound events (onsets) with a rough type, clips of each event.
# usage: uv run --with numpy --with scipy --with soundfile python analyze.py <name>   (needs <name>/audio.wav and stems/htdemucs/audio*/)
import json, sys, subprocess
import numpy as np, soundfile as sf

name = sys.argv[1]
stem_dir = sys.argv[2]  # stems/htdemucs/<folder>
SR = 44100
def load(p):
    x, sr = sf.read(p, always_2d=True); assert sr == SR, sr
    return x.mean(1)
mix = load(f'{name}/audio.wav')
st = {k: load(f'{stem_dir}/{k}.wav') for k in ['drums', 'bass', 'other', 'vocals']}
fx = st['other'] + st['drums']  # where UI sounds land; vocals/bass excluded

H, N = 512, 2048
def stft(x):
    w = np.hanning(N); fr = 1 + (len(x) - N) // H
    return np.abs(np.fft.rfft(np.stack([x[i*H:i*H+N]*w for i in range(fr)]), axis=1))
S = stft(fx); freqs = np.fft.rfftfreq(N, 1/SR); t = np.arange(len(S))*H/SR
db = lambda a: 20*np.log10(np.maximum(a, 1e-9))
rms = db(np.sqrt((S**2).mean(1))+1e-12)
flux = np.maximum(0, np.diff(np.log1p(S*50), axis=0)).sum(1); flux = np.r_[0, flux]

# tempo from the drum stem onset envelope
D = stft(st['drums']); env = np.r_[0, np.maximum(0, np.diff(np.log1p(D*50), axis=0)).sum(1)]
env = env - env.mean(); ac = np.correlate(env, env, 'full')[len(env)-1:]
lags = np.arange(len(ac))*H/SR; ok = (lags > 60/190) & (lags < 60/70)
bpm = 60/lags[ok][np.argmax(ac[ok])] if env.std() > 0 else 0
beat = 60/bpm if bpm else None
if beat:  # phase of the beat grid
    ph = np.linspace(0, beat, 64, endpoint=False)
    score = [np.interp(np.arange(p, t[-1], beat), t, env).sum() for p in ph]; phase = ph[int(np.argmax(score))]

# events: peaks of spectral flux above an adaptive threshold
thr = np.convolve(flux, np.ones(43)/43, 'same')*1.6 + flux.std()*.3
peaks = [i for i in range(2, len(flux)-2) if flux[i] > thr[i] and flux[i] == flux[i-2:i+3].max()]
ev = []
for i in peaks:
    if ev and t[i] - ev[-1]['t'] < .09: continue
    pk = rms[i:i+8].max(); j = i
    while j < len(rms)-1 and rms[j] > pk-18 and t[j]-t[i] < 3: j += 1
    seg = S[max(0, i-1):j+1] + 1e-9; spec = seg.mean(0)
    cen = (spec*freqs).sum()/spec.sum()
    flat = np.exp(np.log(spec).mean())/spec.mean()
    low = (spec[freqs < 150]**2).sum()/(spec**2).sum()
    c0 = (S[i]*freqs).sum()/(S[i].sum()+1e-9); c1 = (S[j]*freqs).sum()/(S[j].sum()+1e-9)
    pre = rms[max(0, i-40):i]; rise = len(pre) > 10 and pre[-1] - pre[0] > 12  # swelled in before the hit
    dur = t[j]-t[i]
    if dur > 1.0 and c1 > c0*1.3: kind = 'riser'
    elif low > .45 and pk > rms.max()-12: kind = 'impact/boom'
    elif flat > .25 and dur > .18: kind = 'whoosh/swoosh'
    elif dur < .09 and cen > 2500: kind = 'click/tick'
    elif flat < .08 and dur > .25: kind = 'chime/tone'
    elif dur < .25: kind = 'pop/tap'
    else: kind = 'hit/other'
    on_beat = None
    if beat:
        d = ((t[i]-phase+beat/4) % (beat/2)) - beat/4  # distance to nearest 8th note
        on_beat = bool(abs(d) < .035)
    ev.append(dict(t=round(float(t[i]), 3), dur=round(float(dur), 3), peak_db=round(float(pk), 1), centroid=int(cen),
                   flatness=round(float(flat), 3), low=round(float(low), 2), kind=kind, on_grid=on_beat, swell=bool(rise)))
# keep the loudest events so the list stays listenable
ev = sorted(sorted(ev, key=lambda e: -e['peak_db'])[:40], key=lambda e: e['t'])
vo = st['vocals']; vo_share = float((vo**2).sum()/((mix**2).sum()+1e-12))
out = dict(name=name, duration=round(len(mix)/SR, 2), bpm=round(float(bpm), 1), beat_phase=round(float(phase), 3) if beat else None,
           vocal_energy_share=round(vo_share, 3),
           stem_energy={k: round(float((v**2).sum()/((mix**2).sum()+1e-12)), 3) for k, v in st.items()}, events=ev)
json.dump(out, open(f'{name}/analysis.json', 'w'), ensure_ascii=False, indent=1)
# cut a clip of each event from the fx stem (other+drums) and from the full mix
sf.write(f'{name}/fx-stem.wav', fx, SR)
import os; os.makedirs(f'{name}/events', exist_ok=True)
for k, e in enumerate(ev):
    a = max(0, int((e['t']-.06)*SR)); b = int((e['t']+min(max(e['dur'], .3), 2.5)+.15)*SR)
    clip = fx[a:b].copy(); n = min(len(clip), int(.01*SR)); clip[:n] *= np.linspace(0, 1, n); clip[-n:] *= np.linspace(1, 0, n)
    sf.write(f"{name}/events/{k+1:02d}-{e['t']:06.2f}s-{e['kind'].split('/')[0]}.wav", clip, SR)
print(json.dumps({k: out[k] for k in ['name', 'duration', 'bpm', 'vocal_energy_share', 'stem_energy']}, ensure_ascii=False))
from collections import Counter; print(Counter(e['kind'] for e in ev), 'off-grid:', sum(1 for e in ev if e['on_grid'] is False))
