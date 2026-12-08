'use client';

import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { Field } from './field';
import { advice, defaults, hive, launch, names, sample, trace, type Outcome, type Settings } from './physics';

const source = 'https://stokkangri.github.io/middle_school_quiz/ftc_pd_learn/pollen_shot_simulator.html';
const start: Settings = { ...defaults, angle: 68, ticks: 1500 };
type NumericKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];
type Counts = Record<Outcome,number>;
type Run = { counts: Counts; total: number; angle: number; speed: number; index: number };
const categories = Object.keys(names) as Outcome[];
const sweepSpeeds = Array.from({length:17},(_,i)=>100+i*15);

export default function Lab() {
  const [s,setS] = useState<Settings>(start);
  const [shot,setShot] = useState(0);
  const [serial,setSerial] = useState(0);
  const [size,setSize] = useState(100);
  const [runs,setRuns] = useState<Run[]>([]);
  const [busy,setBusy] = useState(false);
  const stage = useRef<HTMLElement>(null);
  const l = useMemo(()=>launch(s),[s]);
  const flight = useMemo(()=>trace(s,l.speed),[s,l]);
  const sweep = useMemo(()=>sweepSpeeds.map(v=>trace(s,v)),[s]);
  function update(patch: Partial<Settings>) { setS(prev=>({...prev,...patch})); setShot(0); }
  function fire() {
    if (window.matchMedia('(max-width: 760px)').matches) stage.current?.scrollIntoView({block:'start',behavior:'instant'});
    setSerial(serial+1);
    setShot(serial+1);
  }
  function batch() {
    setBusy(true);
    // Let the button paint before sampling the larger batch.
    window.setTimeout(()=>{
      const counts: Counts = {caught:0,short:0,high:0,rim:0,roof:0};
      for(let i=0;i<size;i++) counts[sample(s).outcome]++;
      setRuns(prev=>[{counts,total:size,angle:s.angle,speed:l.speed,index:(prev[0]?.index ?? 0)+1},...prev].slice(0,3));
      setBusy(false);
    },20);
  }
  function slider(key: NumericKey,label: string,min: number,max: number,step: number,unit='',decimals=0) {
    const id='sl-'+key;
    return <div className="sl-slider" key={key}>
      <div><label htmlFor={id}>{label}</label><output htmlFor={id}>{s[key].toFixed(decimals)}<small>{unit}</small></output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={s[key]}
        aria-valuetext={s[key].toFixed(decimals)+' '+unit}
        style={{'--fill': ((s[key]-min)/(max-min)*100)+'%'} as CSSProperties}
        onChange={e=>update({[key]:Number(e.target.value)})} />
    </div>;
  }
  return <main className="shot-lab">
    <nav className="sl-nav" aria-label="Kilowatt Chaos">
      <a className="sl-brand" href="/"><img src="/hub/play/kc-mark.png" alt="" width="44" height="40"/>Kilowatt Chaos</a>
      <a href="/">Robot tour <span aria-hidden="true">↗</span></a>
    </nav>
    <header className="sl-heading"><h1>Pollen shot lab</h1><p>Can you land a pollen ball in the upward hive cell? Tune the launcher, follow the arc, then see how many shots stick.</p></header>
    <div className="sl-grid">
      <section ref={stage} className="sl-stage" aria-label="Shot preview">
        <Field settings={s} flight={flight} shot={shot}/>
        <dl className="sl-telemetry">
          <div><dt>Exit speed</dt><dd>{l.speed.toFixed(0)} <small>in/s</small></dd></div>
          <div><dt>Peak height</dt><dd>{flight.peak.toFixed(1)} <small>in</small></dd></div>
          <div><dt>Flight time</dt><dd>{flight.seconds.toFixed(2)} <small>s</small></dd></div>
        </dl>
      </section>
      <section className="sl-settings" aria-labelledby="launcher">
        <div className="sl-sectionhead"><h2 id="launcher">Launcher</h2><button type="button" className="sl-reset" onClick={()=>update(start)}>Reset</button></div>
        {slider('angle','Exit angle',56,80,0.5,'°',1)}
        {s.linked?slider('ticks','Flywheel speed',800,2400,10,'ticks/s'):slider('speed','Exit speed',80,450,1,'in/s')}
        {slider('drive','Drive forward from wall',0,32,1,'in')}
        <details className="sl-details"><summary>Position &amp; calibration</summary><div className="sl-inner">
          {slider('side','Robot center from left wall',48,87,0.25,'in',2)}
          <p>The cell center is {hive.y} in from the left wall. The measured release angle is 59°.</p>
          <label className="sl-check"><input type="checkbox" checked={s.linked} onChange={e=>update({linked:e.target.checked})}/> Use flywheel pulse model</label>
          {s.linked && <>{slider('calibration','Speed at 1,600 ticks/s',80,450,5,'in/s')}{slider('power','Feeder power',0.15,1,0.05,'',2)}{slider('pulse','Feed pulse',0.1,1.2,0.05,'s',2)}
            {l.feed<0.55 || l.feed>1.35 ? <p>{l.feed<0.55?'A weak pulse may fail to feed a ball.':'A strong pulse can feed another ball before the wheel recovers.'}</p>:null}</>}
          <label className="sl-check"><input type="checkbox" checked={s.drag} onChange={e=>update({drag:e.target.checked})}/> Estimate air drag</label>
        </div></details>
        <button className="sl-fire" type="button" onClick={fire}><span aria-hidden="true">▶</span> Launch pollen</button>
        <div className="sl-call" role="status"><span className={'sl-dot '+flight.outcome}/><div><b>{shot?'Shot '+shot:'Prediction'} · {names[flight.outcome]}</b><p>{advice[flight.outcome]}</p></div></div>
      </section>
    </div>
    <div className="sl-analysis">
      <section><h2>Speed sweep</h2><p>Each mark is a test at a different exit speed. Pick one to try it on the field.</p>
        <div className="sl-sweep">{sweep.map((f,i)=><button key={sweepSpeeds[i]} type="button" className={f.outcome}
          aria-label={sweepSpeeds[i]+' inches per second, '+names[f.outcome]} title={sweepSpeeds[i]+' in/s · '+names[f.outcome]}
          aria-pressed={!s.linked && s.speed===sweepSpeeds[i]} onClick={()=>update({linked:false,speed:sweepSpeeds[i]})}>{f.outcome==='caught'?'✓':'·'}</button>)}</div>
        <div className="sl-scale"><span>100 in/s</span><span>340 in/s</span></div>
        <div className="sl-key"><span>✓ Catch</span><span>· Miss</span></div>
      </section>
      <section><h2>Repeatability test</h2><p>Vary the release speed, angle and sideways position on every throw. Compare up to three batches.</p>
        <details className="sl-details"><summary>Shot variation</summary><div className="sl-inner">
          {slider('angleSpread','Angle tolerance',0,3,0.5,'°',1)}
          {s.linked?<p>Flywheel calibration gives a speed tolerance of ±{l.spread.toFixed(1)} in/s.</p>:slider('speedSpread','Speed tolerance',0,80,1,'in/s')}
          {slider('width','Sideways spread (full width)',0,16,0.5,'in',1)}
        </div></details>
        <div className="sl-batch"><label>Batch size <select value={size} onChange={e=>setSize(Number(e.target.value))}>{[10,100,500,1000,2000].map(n=><option key={n} value={n}>{n} shots</option>)}</select></label>
          <button type="button" disabled={busy} onClick={batch}>{busy?'Testing…':'Run batch'}</button></div>
        <div aria-live="polite" className="sl-runs">{runs.map(r=><div key={r.index}><strong>{Math.round(r.counts.caught/r.total*100)}%</strong>
          <span>Batch {r.index} · {r.counts.caught}/{r.total} caught<br/><small>{r.angle}° · {r.speed.toFixed(0)} in/s</small></span>
          <small className="sl-breakdown">{categories.filter(k=>k!=='caught' && r.counts[k]).map(k=>r.counts[k]+' '+names[k].toLowerCase()).join(' · ')}</small></div>)}</div>
      </section>
    </div>
    <footer className="sl-footer">Field measurements and pulse model from <a href={source}>stokkangri’s original Pollen Shot simulator ↗</a>. Club edition by Kilowatt Chaos.</footer>
  </main>;
}
