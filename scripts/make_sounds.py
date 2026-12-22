"""Renders the dojo's original sound set. Usage: python scripts/make_sounds.py public/sounds (needs numpy and ffmpeg)."""
import numpy as np, subprocess, os, sys, tempfile, wave
SR=44100
rng=np.random.default_rng(7)
out=sys.argv[1] if len(sys.argv)>1 else 'public/sounds'; os.makedirs(out,exist_ok=True); tmp=tempfile.mkdtemp()
def env(n,a,d):
    t=np.arange(n)/SR
    return np.minimum(1,t/a)*np.exp(-t/d)
def bp(x,lo,hi):
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR)
    w=1/(1+(lo/np.maximum(f,1))**4)*1/(1+(f/hi)**4)
    return np.fft.irfft(X*np.sqrt(w),len(x))
def knock(f,dur=.22,decay=.028,gain=1,click=.5,bright=1.0,thump=.35):
    n=int(dur*SR); t=np.arange(n)/SR; y=np.zeros(n)
    # modal wood block: inharmonic partials, higher modes die faster
    for r,g,k in [(1,1,1),(1.58,.32,.8),(2.33,.5,.6),(3.41,.26,.45),(4.72,.2,.34),(6.9,.12,.22)]:
        fr=f*r*(1+rng.uniform(-.006,.006))
        y+=g*(bright if r>2 else 1)*np.sin(2*np.pi*fr*t+rng.uniform(0,.4))*env(n,.0006,decay*k)
    y+=thump*np.sin(2*np.pi*(f*.46)*t)*env(n,.002,decay*1.5)
    c=bp(rng.standard_normal(n),900,7500)*env(n,.0003,.0045)
    y=y*.5+click*c*.55
    return gain*y
def bell(f,dur,gain,dec=.16,at=.004):
    n=int(dur*SR); t=np.arange(n)/SR; y=np.zeros(n)
    for r,g,k in [(1,1,1),(2,.28,.55),(3.01,.12,.35),(4.2,.05,.2)]:
        y+=g*np.sin(2*np.pi*f*r*t)*env(n,at,dec*k)
    return gain*y
def mix(total,*parts):
    y=np.zeros(int(total*SR))
    for at,x in parts:
        i=int(at*SR); m=min(len(x),len(y)-i); y[i:i+m]+=x[:m]
    return y
def room(y,amt=.12):
    n=len(y); z=y.copy()
    for d,g in [(.011,.5),(.017,.38),(.023,.3),(.031,.22),(.043,.15)]:
        k=int(d*SR); z[k:]+=amt*g*y[:n-k]
    return z
S={}
S['move']=mix(.26,(0,knock(296,decay=.030,click=.5)))
S['capture']=mix(.30,(0,knock(410,decay=.018,click=.95,gain=.85,bright=1.3)),(.032,knock(248,decay=.034,click=.4,gain=1.0)))
S['castle']=mix(.40,(0,knock(305,decay=.026,gain=.85)),(.115,knock(262,decay=.032,gain=1)))
S['premove']=mix(.16,(0,knock(505,dur=.14,decay=.014,click=.3,gain=.45,thump=.1)))
S['check']=mix(.46,(0,knock(340,decay=.024,gain=.8)),(.03,bell(987.8,.4,.26,.09)),(.105,bell(1318.5,.35,.24,.10)))
S['promote']=mix(.85,(0,knock(320,decay=.026,gain=.7)),*[(.05+i*.065,bell(f,.6,.24,.15)) for i,f in enumerate([659.3,830.6,987.8,1318.5])])
S['illegal']=mix(.30,(0,bell(164.8,.2,.55,.05,.006)),(.085,bell(138.6,.2,.55,.055,.006)))
S['gameStart']=mix(.80,(0,knock(290,decay=.03,gain=.75)),(.08,bell(523.3,.6,.3,.17)),(.19,bell(784,.6,.32,.2)))
S['gameEnd']=mix(1.15,(0,bell(784,.8,.3,.2)),(.15,bell(659.3,.8,.3,.22)),(.30,bell(523.3,.85,.36,.28)),(.30,bell(392,.85,.2,.28)))
S['lowTimeTick']=mix(.10,(0,knock(880,dur=.09,decay=.009,click=.28,gain=.42,thump=0)))
S['blunderAlert']=mix(.70,(0,bell(440,.4,.42,.11)),(.17,bell(311.1,.5,.46,.16)),(.17,bell(155.6,.5,.25,.18)))
S['puzzleCorrect']=mix(.60,(0,bell(784,.4,.3,.11)),(.095,bell(1174.7,.5,.34,.16)))
S['puzzleWrong']=mix(.50,(0,bell(261.6,.3,.42,.08)),(.13,bell(196,.36,.46,.11)))
PEAK={'move':.62,'capture':.78,'castle':.66,'premove':.34,'check':.62,'promote':.6,'illegal':.5,'gameStart':.55,'gameEnd':.55,'lowTimeTick':.3,'blunderAlert':.62,'puzzleCorrect':.5,'puzzleWrong':.52}
for k,y in S.items():
    y=room(y); f=int(.012*SR); y[-f:]*=np.linspace(1,0,f)
    y=y/np.max(np.abs(y))*PEAK[k]
    w=os.path.join(tmp,k+'.wav')
    with wave.open(w,'wb') as h:
        h.setnchannels(1);h.setsampwidth(2);h.setframerate(SR);h.writeframes((y*32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',w,'-codec:a','libmp3lame','-b:a','96k','-ac','1',f'{out}/{k}.mp3'],check=True)
    c=np.fft.rfftfreq(len(y),1/SR); m=np.abs(np.fft.rfft(y)); print(f"{k:14s} {len(y)/SR:.2f}s centroid={np.sum(c*m)/np.sum(m):6.0f}Hz rms={np.sqrt(np.mean(y**2)):.3f} {os.path.getsize(f'{out}/{k}.mp3')}B")
