'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Field } from './field';
import { advice, defaults, hive, laneResult, launch, names, robotDepth, sample, trace, type Outcome, type Settings } from './physics';
import { HeightChart, Measurements, type Trial } from './plots';

const source = 'https://stokkangri.github.io/middle_school_quiz/ftc_pd_learn/pollen_shot_simulator.html';
type NumericKey = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];
type Counts = Record<Outcome,number>;
type Run = { counts: Counts; total: number; settings: Settings; speed: number; index: number };
const categories = Object.keys(names) as Outcome[];
const sweepSpeeds = Array.from({length:75},(_,i)=>80+i*5);

type PreviewState = {privateContent?:{settings?:Settings}};
type ChatHost = {
  widgetState?:PreviewState;
  setWidgetState?:(state:PreviewState & {modelContent:{angle:number;speed:number}})=>Promise<void>;
};
const chatHost=()=> (window as Window & {openai?:ChatHost}).openai;
export default function Lab({standalone=false,inline=false}:{standalone?:boolean;inline?:boolean}={}) {
  const [s,setS] = useState<Settings>(defaults);
  const [shot,setShot] = useState(0);
  const [serial,setSerial] = useState(0);
  const [size,setSize] = useState('100');
  const [runs,setRuns] = useState<Run[]>([]);
  const [busy,setBusy] = useState(false);
  const stage = useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!inline)return;
    function restore(state?:PreviewState){
      const saved=state?.privateContent?.settings;
      if(saved && (Object.keys(defaults) as (keyof Settings)[]).every(k=>typeof saved[k]===typeof defaults[k] && (typeof saved[k]!=='number'||Number.isFinite(saved[k]))))setS(saved);
    }
    restore(chatHost()?.widgetState);
    const apply=(e:Event)=>restore((e as CustomEvent).detail?.globals?.widgetState);
    window.addEventListener('openai:set_globals',apply);
    return ()=>window.removeEventListener('openai:set_globals',apply);
  },[inline]);
  const l = useMemo(()=>launch(s),[s]);
  const cases = useMemo<Trial[]>(()=>{
    const trial=(label:string,speed:number,angle:number)=>({label,speed,angle,flight:trace(s,speed,angle)});
    return [
      trial('Nominal',l.speed,s.angle),trial('Low speed',Math.max(20,l.speed-l.spread),s.angle),
      trial('High speed',l.speed+l.spread,s.angle),trial('Low angle',l.speed,s.angle-s.angleSpread),
      trial('High angle',l.speed,s.angle+s.angleSpread),
    ];
  },[s,l]);
  const flight = cases[0].flight;
  const caughtCases=cases.filter(c=>laneResult(c.flight,s.side,s.width)==='caught').length;
  const sweep = useMemo(()=>sweepSpeeds.map(speed=>({speed,flight:trace(s,speed)})),[s]);
  function update(patch: Partial<Settings>) {
    const settings={...s,...patch};
    setS(settings); setShot(0);
    if(inline)void chatHost()?.setWidgetState?.({modelContent:{angle:settings.angle,speed:launch(settings).speed},privateContent:{settings}}).catch(()=>{});
  }
  function fire() {
    if (window.matchMedia('(max-width: 760px)').matches) stage.current?.scrollIntoView({block:'start',behavior:'instant'});
    setSerial(serial+1);
    setShot(serial+1);
  }
  function batch() {
    const total=Math.max(10,Math.min(2000,Math.round(Number(size))||100));
    setSize(String(total));
    setBusy(true);
    // Let the button paint before sampling the larger batch.
    window.setTimeout(()=>{
      const counts: Counts = {caught:0,short:0,high:0,rim:0,roof:0};
      for(let i=0;i<total;i++) counts[sample(s).outcome]++;
      setRuns(prev=>[{counts,total,settings:{...s},speed:l.speed,index:(prev[0]?.index ?? 0)+1},...prev].slice(0,3));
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
  const Diagnostics=inline?'details':'div';
  return <main className={'shot-lab'+(inline?' sl-inline':'')}>
    {!inline && <nav className="sl-nav" aria-label="Kilowatt Chaos">
      <a className="tour-brand" aria-label="Kilowatt Chaos home" href={standalone?'https://kilowatt-chaos.vercel.app/':'/'}><span className="brand-mark"><svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg></span><span>Kilowatt Chaos</span></a>
      <div className="sl-navlinks">{!standalone && <a className="btn soft pill" href="/pollen-shot-lab-offline.html" download>Save offline copy</a>}
        <a className="btn soft pill" href={source}>Original simulator <span aria-hidden="true">↗</span></a></div>
    </nav>}
    <header className="sl-heading"><h1>Pollen shot lab</h1><p>Pick a release angle and a spot on the field. Predict where the ball will go, then launch it toward the upward hive cell.</p></header>
    <div className="sl-grid">
      <section ref={stage} className="sl-stage" aria-label="Shot preview">
        <Field settings={s} flight={flight} shot={shot} initialView={inline?'Robot':'Orbit'}/>
        <dl className="sl-telemetry">
          <div><dt>Exit speed</dt><dd>{l.speed.toFixed(0)} <small>in/s</small></dd></div>
          <div><dt>Highest tracked point</dt><dd>{flight.peak.toFixed(1)} <small>in</small></dd></div>
          <div><dt>Tracked time</dt><dd>{flight.seconds.toFixed(2)} <small>s</small></dd></div>
        </dl>
      </section>
      <section className="sl-settings" aria-labelledby="launcher">
        <div className="sl-sectionhead"><h2 id="launcher">Launcher</h2><button type="button" className="sl-reset" onClick={()=>update(defaults)}>Reset to measured setup</button></div>
        {slider('angle','Exit angle',56,80,0.5,'°',1)}
        {slider('drive','Drive forward from wall',0,32,1,'in')}
        {slider('side','Robot center from left wall',57,87,0.25,'in',2)}
        {s.linked?slider('ticks','Flywheel speed',800,2400,10,'ticks/s'):slider('speed','Exit speed',80,450,1,'in/s')}
        <details className="sl-details"><summary>Launcher calibration</summary><div className="sl-inner">
          <p>The cell center is {hive.y} in from the left wall. The measured release angle is 59°.</p>
          <label className="sl-check"><input type="checkbox" checked={s.linked} onChange={e=>update({linked:e.target.checked})}/> Use flywheel pulse model</label>
          {s.linked && <>{slider('calibration','Speed at 1,600 ticks/s',80,450,5,'in/s')}{slider('power','Feeder power',0.15,1,0.05,'',2)}{slider('pulse','Feed pulse',0.1,1.2,0.05,'s',2)}
            {l.feed<0.55 || l.feed>1.35 ? <p>{l.feed<0.55?'A weak pulse may fail to feed a ball.':'A strong pulse can feed another ball before the wheel recovers.'}</p>:null}</>}
          {slider('flex','Grid flex',0,7,1,'%')}
          <p>The source records flex as a setup note. The selected exit angle controls the release point.</p>
          <label className="sl-check"><input type="checkbox" checked={s.drag} onChange={e=>update({drag:e.target.checked})}/> Estimate air drag</label>
        </div></details>
        <button className="sl-fire" type="button" onClick={fire}><span aria-hidden="true">▶</span> Launch pollen</button>
        <div className="sl-call" role="status"><span className={'sl-dot '+flight.outcome}/><div><b>{shot?'Shot '+shot:'Prediction'} · {names[flight.outcome]}</b><p>{advice[flight.outcome]}</p></div></div>
      </section>
    </div>
    <Diagnostics className="sl-diagnostics">{inline && <summary>Measurements, charts and batch tests</summary>}
    <Measurements s={s} cases={cases}/>
    <div className="sl-analysis">
      <section><h2>Height at the opening</h2><p>The curve shows where the ball crosses the plane of the slanted opening. The large dot marks your speed. Blue dots mark its tolerance limits.</p>
        <HeightChart rows={sweep} cases={cases}/>
        <details className="sl-details"><summary>Compare exit speeds</summary><div className="sl-inner">
          <p>Select a speed to try it in direct-speed mode. The result tests the full {s.width.toFixed(1)} in lane.</p>
          <table className="sl-table"><thead><tr><th scope="col">Speed (in/s)</th><th scope="col">Height (in)</th><th scope="col">Lane result</th></tr></thead>
            <tbody>{sweep.filter(r=>r.speed>=140 && r.speed<=360 && r.speed%20===0).map(r=><tr key={r.speed}>
              <th scope="row"><button type="button" aria-label={'Try '+r.speed+' inches per second'} onClick={()=>update({linked:false,speed:r.speed})}>{r.speed}</button></th>
              <td>{r.flight.planeHeight?.toFixed(1)??'No crossing'}</td><td>{names[laneResult(r.flight,s.side,s.width)]}</td>
            </tr>)}</tbody></table>
        </div></details>
      </section>
      <section><h2>Repeatability test</h2><p>Run a batch, then change only the angle or the starting spot. Which setup catches more pollen? What would you ask the team to test on the real field?</p>
        <div className="sl-band"><b>{caughtCases} of 5 test paths fit</b><span>Each test includes the full {s.width.toFixed(1)} in lane.</span></div>
        <details className="sl-details"><summary>Five test paths</summary>
          <table className="sl-table"><thead><tr><th scope="col">Test</th><th scope="col">in/s</th><th scope="col">Angle</th><th scope="col">Lane result</th></tr></thead>
            <tbody>{cases.map(c=><tr key={c.label}><th scope="row">{c.label}</th><td>{c.speed.toFixed(1)}</td><td>{c.angle.toFixed(1)}°</td>
              <td>{names[laneResult(c.flight,s.side,s.width)]}</td></tr>)}</tbody></table>
        </details>
        <details className="sl-details"><summary>Shot variation</summary><div className="sl-inner">
          {slider('angleSpread','Angle tolerance',0,3,0.5,'°',1)}
          {s.linked?<p>Flywheel calibration gives a speed tolerance of ±{l.spread.toFixed(1)} in/s.</p>:slider('speedSpread','Speed tolerance',0,80,1,'in/s')}
          {slider('width','Sideways spread (full width)',0,16,0.5,'in',1)}
        </div></details>
        <div className="sl-batch"><label>Batch size <input type="number" min="10" max="2000" step="1" value={size} onChange={e=>setSize(e.target.value)}/></label>
          <button type="button" disabled={busy} onClick={batch}>{busy?'Testing…':'Run batch'}</button></div>
        <div aria-live="polite" className="sl-runs">{runs.map(r=><div key={r.index}><strong>{Math.round(r.counts.caught/r.total*100)}%</strong>
          <span>Batch {r.index} · {r.counts.caught}/{r.total} caught<br/><small>{r.settings.angle}° ±{r.settings.angleSpread}° · {r.speed.toFixed(0)} ±{launch(r.settings).spread.toFixed(1)} in/s</small></span>
          <small className="sl-breakdown">{categories.filter(k=>k!=='caught' && r.counts[k]).map(k=>r.counts[k]+' '+names[k].toLowerCase()).join(' · ')}</small>
          <small className="sl-runsetup">Drive {r.settings.drive} in · left wall {r.settings.side} in · lane {r.settings.width} in · drag {r.settings.drag?'on':'off'}</small></div>)}</div>
      </section>
    </div>
    <section className="sl-notes"><h2>Launch measurements</h2>
      <dl>{[
        ['Robot depth',robotDepth.toFixed(2)+' in'],['Release from wall',l.x.toFixed(2)+' in'],
        ['Release height',l.z.toFixed(2)+' in'],['Horizontal gap to lip',(hive.x-l.x).toFixed(2)+' in'],
        ['Offset from cell center',Math.abs(s.side-hive.y).toFixed(2)+' in'],
        ['Opening entry',flight.entry===null?'Missed opening':flight.entry.toFixed(2)+' in · '+(flight.falling?'falling':'rising')],
      ].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <details className="sl-details"><summary>Geometry and equations</summary><div className="sl-inner">
        <p>The 2.8 in pollen ball leaves a 96 mm wheel whose axle sits 175.2 mm above the floor. The measured grid releases the ball at about 59° and continues to about 68°. The tightest measured gap is 66.2 mm, about 7% compression. At this angle the bumper-against-wall release is {(l.x-s.drive).toFixed(2)} in from the wall.</p>
        <p>The lip sits 52.7 in from the bottom wall and 53.5 in high. The 20 in wide opening rises to 65.62 in and narrows above the eaves. A ball clearing the lip still needs room under the roof.</p>
        <p>Without drag, the ideal height at horizontal travel d is <code>z = z₀ + d tan(θ) − g d² / (2 v² cos²(θ))</code>, with g = 386.09 in/s². The simulation advances in 4 ms steps. The optional drag estimate adds acceleration opposing the ball’s velocity, proportional to its speed squared.</p>
        <p>The pulse model uses <code>feed = (power / 0.75) × (pulse / 0.40 s)</code> and <code>exit speed = calibration × (ticks/s / 1600) × (1 − 0.08 × min(feed, 2))</code>. {s.linked?'Current feed is '+l.feed.toFixed(2)+' times the reference pulse.':'Direct-speed mode uses your entered speed.'}</p>
      </div></details>
    </section>
    </Diagnostics>
    <footer className="sl-footer">Field measurements and pulse model from <a href={source}>stokkangri’s original Pollen Shot simulator ↗</a>. StarterBot CAD by goBILDA, club modifications by Kilowatt Chaos, and hive geometry from the BIOBUZZ field CAD.</footer>
  </main>;
}
