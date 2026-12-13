"use client";

import {
  useEffect, useLayoutEffect, useMemo, useRef, useState,
  type PointerEvent, type KeyboardEvent,
} from "react";
import {
  AudioLines, Captions, Film, Lock, LockOpen, Magnet, Minus, Plus, Scan,
  Scissors, Trash2, Volume2, VolumeX, ArrowLeft, ArrowRight,
} from "lucide-react";
import { mediaOf, revise, type Plan, type Revision } from "@/lib/cut-project";
import {
  clamp, moveClip, splitClip, timelineCaptions, timelineSpans, trimEdge, type Edge,
} from "@/lib/timeline-ops";
import css from "./CutTimeline.module.css";

type Props = {
  plan: Plan;
  file: File;
  duration: number;
  active: number;
  time: number;
  seek: (seconds:number) => void;
  commit: (rev:Revision) => void;
  disabled: boolean;
  openCaptions: () => void;
  report: (message:string) => void;
};

type Drag = {
  kind: Edge | "move" | "seek";
  id: number;
  pointer: number;
  start: number;
  origin: number;
  revision?: Revision | null;
};

function clock(n: number, decimals = false) {
  const ticks = Math.round(n * 100);
  const pad = (v:number) => String(v).padStart(2,"0");
  return pad(Math.floor(ticks/6000)) + ":" + pad(Math.floor(ticks/100)%60) +
    (decimals ? "." + pad(ticks%100) : "");
}

// Decode at low sample rate, then retain only the source peaks. Replacement
// video always keeps the original sound; waveform follows the edited clips.
function useWave(file: File) {
  const [wave, setWave] = useState<Float32Array | string>("读取音轨…");
  useEffect(() => {
    let alive = true;
    setWave("读取音轨…");
    if (file.size > 96 * 1024 ** 2 || !window.OfflineAudioContext) {
      setWave("波形预览不可用");
      return;
    }
    const ctx = new OfflineAudioContext(1, 1, 8000);
    void file.arrayBuffer().then(bytes => {
      if (alive) return ctx.decodeAudioData(bytes);
    }).then(buffer => {
      if (!buffer || !alive) return;
      const peaks = new Float32Array(Math.min(16000, buffer.length));
      let max = 0;
      for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
        const data = buffer.getChannelData(ch);
        for (let i = 0; i < data.length; i++) {
          const j = Math.floor(i * peaks.length / data.length);
          peaks[j] = Math.max(peaks[j], Math.abs(data[i]));
          max = Math.max(max, peaks[j]);
        }
      }
      if (max) setWave(peaks.map(v => v / max));
      else setWave("静音音轨");
    }).catch(() => { if (alive) setWave("无音轨或音频格式不支持"); });
    return () => { alive = false; };
  }, [file]);
  return wave;
}

type Strip = { id:number; source:File; start:number; end:number; count:number };

// One decoder at a time, sampling the actual pictures for each retained slice.
// A seek timeout must never leave the timeline waiting on a corrupt video.
function useStrips(strips: Strip[]) {
  const nodes = useRef(new Map<number, HTMLCanvasElement>());
  useEffect(() => {
    const ctrl = new AbortController();
    const groups = new Map<File, Strip[]>();
    for (const strip of strips) {
      if (!groups.has(strip.source)) groups.set(strip.source, []);
      groups.get(strip.source)!.push(strip);
    }
    async function draw(file:File, group:Strip[]) {
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      const url = URL.createObjectURL(file);
      const wait = (event:string, start:()=>void) => new Promise<void>((resolve,reject) => {
        const done = () => { clean(); resolve(); };
        const fail = () => { clean(); reject(new Error("无法读取缩略图")); };
        const timer = setTimeout(fail, 7000);
        function clean() {
          clearTimeout(timer);
          video.removeEventListener(event,done);
          video.removeEventListener("error",fail);
          ctrl.signal.removeEventListener("abort",fail);
        }
        video.addEventListener(event,done);
        video.addEventListener("error",fail);
        ctrl.signal.addEventListener("abort",fail);
        start();
      });
      try {
        await wait("loadeddata", () => { video.src = url; });
        const aspect = video.videoWidth / video.videoHeight;
        for (const strip of group) {
          const node = nodes.current.get(strip.id);
          const ctx = node?.getContext("2d");
          if (!node || !ctx) continue;
          node.width = strip.count * 144;
          node.height = 100;
          const w = Math.max(144,100 * aspect), h = w / aspect;
          const lastFrame = Math.max(0, video.duration - 0.01);
          for (let k=0; k<strip.count; k++) {
            if (ctrl.signal.aborted) return;
            const at = Math.min(lastFrame, strip.start + (k + .5) * (strip.end - strip.start)/strip.count);
            if (Math.abs(at - video.currentTime) > .001) {
              await wait("seeked", () => { video.currentTime = at; });
            }
            ctx.save();
            ctx.beginPath();
            ctx.rect(k * 144,0,144,100);
            ctx.clip();
            ctx.drawImage(video,k * 144 + (144-w)/2,(100-h)/2,w,h);
            ctx.restore();
          }
          node.dataset.ready = "true";
        }
      } catch {
        if (!ctrl.signal.aborted) {
          for (const strip of group) {
            const node = nodes.current.get(strip.id);
            if (node) {
              node.width = 1;
              node.title = "浏览器未能解码缩略图";
            }
          }
        }
      } finally {
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
      }
    }
    const timer = setTimeout(async () => {
      for (const [file, group] of groups) {
        if (ctrl.signal.aborted) break;
        await draw(file,group);
      }
    },100);
    return () => { clearTimeout(timer); ctrl.abort(); };
  },[strips]);
  return nodes;
}

export function CutTimeline({plan,file,duration,active,time,seek,commit,disabled,openCaptions,report}:Props) {
  const [zoom,setZoom] = useState(1);
  const [locked,setLocked] = useState(false);
  const [snap,setSnap] = useState(true);
  const [width,setWidth] = useState(940);
  const [guide,setGuide] = useState<{x:number;label:string;id:number} | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const pendingSeek = useRef<{plan:Plan;time:number} | null>(null);
  const spans = useMemo(() => timelineSpans(plan),[plan]);
  const length = spans.at(-1)?.to || 0.01;
  const pixels = width * zoom;
  const ratio = pixels / length;
  const now = clamp(time,0,length);
  const pct = (n:number) => (100*n/length) + "%";
  const index = spans.findIndex(c => c.id === active);
  const media = useMemo(() => mediaOf(plan),[plan]);
  const blocked = disabled || locked;
  const captions = useMemo(() => timelineCaptions(plan,spans),[plan,spans]);
  const peaks = useWave(file);
  const steps = [.01,.02,.05,.1,.2,.25,.5,1,2,5,10,15,30,60,120,300,600];
  const major = steps.find(n => n * ratio >= 70) ?? 600;
  const ticks = Array.from({length:Math.ceil(length / major)},(_,i) => i*major);
  const strips = useMemo(() => spans.map(c => {
    const replacement = media.find(r => r.id === c.id);
    const start = replacement?.offset ?? c.start;
    const count = clamp(Math.round((c.to - c.from)*Math.min(pixels, 9600)/length/76), 1, 96);
    return { id:c.id, source:replacement?.file || file, start, end:start+c.end-c.start, count };
  }), [file,spans,media,pixels,length]);
  const nodes = useStrips(strips);
  const wavePath = useMemo(() => {
    if (typeof peaks === "string") return "";
    const bars = Math.max(1,Math.floor(pixels/3));
    const commands = [];
    let j = 0;
    for (let i=0; i<bars; i++) {
      const at = length * i / bars;
      while (j + 1 < spans.length && at >= spans[j].to) j++;
      const clip = spans[j];
      const sourceTime = clip.start + (at-clip.from)*plan.speed;
      const start = Math.floor(sourceTime / duration * peaks.length);
      const end = Math.ceil(Math.min(clip.end,sourceTime+length*plan.speed/bars) / duration * peaks.length);
      let peak = 0;
      for (let k=start; k<end && k<peaks.length; k++) peak = Math.max(peak,peaks[k]);
      const h = Math.max(.5,Math.round(peak * 13));
      commands.push("M"+(i*3+1)+" "+(14-h)+"v"+(h*2));
    }
    return commands.join("");
  }, [peaks,pixels,duration,spans,length,plan.speed]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const resize = () => { if (el.clientWidth) setWidth(el.clientWidth); };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    return () => observer.disconnect();
  },[]);
  useEffect(() => {
    const el = scroller.current;
    if (!el || drag.current) return;
    const x = now*ratio;
    if (x < el.scrollLeft || x > el.scrollLeft+width-3) el.scrollLeft = Math.max(0,x-width*.35);
  },[now,ratio,width]);
  useEffect(() => { drag.current = null; setGuide(null); },[plan,blocked]);

  useEffect(() => {
    const pending = pendingSeek.current;
    if (!pending || pending.plan !== plan) return;
    pendingSeek.current = null;
    seek(pending.time);
  }, [plan,seek]);

  function apply(action:()=>Revision | null, select?:number) {
    if (blocked) return;
    try {
      const rev = action();
      if (rev) {
        const moved = timelineSpans(rev.plan).find(c=>c.id===select);
        if (moved) pendingSeek.current = {plan:rev.plan, time:moved.from};
        commit(rev);
      }
    } catch (e) { report(e instanceof Error ? e.message : "修改未完成"); }
  }
  const split = () => apply(() => splitClip(plan,now,file.size));
  const remove = () => apply(() => revise(plan,{type:"shot",mode:"remove",id:active}));
  const mute = () => apply(() => revise(plan,{type:"mute",value:!plan.mute}));
  const nudge = (dir:number) => apply(() => moveClip(plan,active,index+(dir < 0 ? -1 : 2)),active);

  function key(e:KeyboardEvent<HTMLElement>) {
    if (disabled || e.target instanceof HTMLInputElement) return;
    const k = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && k !== "b") return;
    if (k === "escape") { drag.current=null; setGuide(null); }
    else if (k === "l") setLocked(v=>!v);
    else if (k === "n") setSnap(v=>!v);
    else if (k==="arrowleft" || k==="arrowright") {
      const sign = k==="arrowleft" ? -1 : 1;
      if (e.altKey) nudge(sign);
      else seek(clamp(now+sign*(e.shiftKey?1:1/24),0,length));
    } else if (k==="home" || k==="end") seek(k==="home"?0:length);
    else if (k==="s" || (mod && k==="b")) split();
    else if (k==="delete" || k==="backspace") remove();
    else if (k==="m") mute();
    else if (k==="+" || k==="=") setZoom(z=>Math.min(12,z+.5));
    else if (k==="-") setZoom(z=>Math.max(1,z-.5));
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  function seconds(x:number) {
    const el = track.current!;
    return clamp((x - el.getBoundingClientRect().left)/ratio,0,length);
  }
  function magnet(t:number,alt:boolean) {
    if (!snap || alt) return t;
    let near=t, best=6/ratio;
    for (const point of [0,...spans.map(s=>s.to),...captions.flatMap(c=>[c.from,c.to])]) {
      if (Math.abs(point-t)<best) { near=point; best=Math.abs(point-t); }
    }
    return near;
  }
  function startDrag(e:PointerEvent<HTMLDivElement>) {
    if (disabled || e.button!==0 || !e.isPrimary) return;
    const node = (e.target as Element).closest<HTMLElement>("[data-clip]");
    const kind = node && !locked ? (e.target as HTMLElement).dataset.edge as Edge || "move" : "seek";
    e.currentTarget.focus({preventScroll:true});
    e.currentTarget.setPointerCapture(e.pointerId);
    const at = seconds(e.clientX);
    drag.current = { kind, id:Number(node?.dataset.clip), pointer:e.pointerId, start:at, origin:e.clientX };
    if (kind==="seek") seek(magnet(at,e.altKey));
  }
  function moveDrag(e:PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.pointer!==e.pointerId || disabled) return;
    const el=scroller.current!;
    const box=el.getBoundingClientRect();
    if (e.clientX<box.left+10) el.scrollLeft-=12;
    if (e.clientX>box.right-10) el.scrollLeft+=12;
    const at = seconds(e.clientX);
    if (d.kind==="seek") { seek(magnet(at,e.altKey)); return; }
    if (Math.abs(e.clientX-d.origin)<4 && !guide) return;
    if (d.kind==="move") {
      const next = spans.findIndex(c=>at<(c.from+c.to)/2);
      const slot = next < 0 ? spans.length : next;
      d.revision = moveClip(plan,d.id,slot);
      setGuide({id:d.id,x:spans[slot]?.from ?? length,label:d.revision?"移到这里":"原位置"});
      return;
    }
    const clip=spans.find(c=>c.id===d.id)!;
    const edge = d.kind==="start" ? clip.from : clip.to;
    // Do not clamp the pointer to the edited range while trimming: pulling
    // past either outer edge can restore source frames trimmed earlier.
    const raw = (e.clientX - track.current!.getBoundingClientRect().left)/ratio;
    let target = magnet(edge+raw-d.start,e.altKey);
    if (snap && !e.altKey && Math.abs(target-now)*ratio<=6) target=now;
    d.revision = trimEdge(plan,d.id,d.kind,target-edge,duration);
    const next = d.revision?.plan.clips.find(c=>c.id===d.id) ?? clip;
    const x = edge+(next[d.kind]-clip[d.kind])/plan.speed;
    setGuide({id:d.id,x:clamp(x,0,length),label:((next.end-next.start)/plan.speed).toFixed(2)+"s"});
  }
  function finishDrag(e:PointerEvent<HTMLDivElement>) {
    const d=drag.current;
    if (!d || d.pointer!==e.pointerId) return;
    if (d.revision) apply(()=>d.revision!,d.kind==="move"?d.id:undefined);
    else if (d.kind==="move" && !guide && !disabled) seek(seconds(e.clientX));
    drag.current=null;
    setGuide(null);
  }

  return <section aria-label="剪辑时间轴" className={css.root} onKeyDown={key}>
    <div className={css.toolbar}>
      <strong title="拖动画面重排 · 拉动两端裁剪 · 方向键定位 · 快捷键在时间轴聚焦时生效">时间轴</strong>
      <span className={css.time}>{clock(now,true)} <span>/ {clock(length,true)}</span></span>
      <div className={css.group}>
        <button title="分割 (S)" aria-label="分割" disabled={blocked} onClick={split}><Scissors/></button>
        <button title="删除片段 (Delete)" aria-label="删除片段" disabled={blocked || index<0 || spans.length<2} onClick={remove}><Trash2/></button>
        <button title="左移 (Alt+←)" aria-label="左移片段" disabled={blocked || index<1} onClick={()=>nudge(-1)}><ArrowLeft/></button>
        <button title="右移 (Alt+→)" aria-label="右移片段" disabled={blocked || index<0 || index>=spans.length-1} onClick={()=>nudge(1)}><ArrowRight/></button>
        <button title="切点吸附 (N) · 按住 Alt 临时关闭" aria-label="切点吸附" aria-pressed={snap} onClick={()=>setSnap(!snap)}><Magnet/></button>
      </div>
      <div className={css.zoom}>
        <button title="缩小 (-)" aria-label="缩小" disabled={zoom<=1} onClick={()=>setZoom(Math.max(1,zoom-.5))}><Minus/></button>
        <input aria-label="时间轴缩放" type="range" min={1} max={12} step={.25} value={zoom} onChange={e=>setZoom(+e.target.value)}/>
        <button title="放大 (+)" aria-label="放大" disabled={zoom>=12} onClick={()=>setZoom(Math.min(12,zoom+.5))}><Plus/></button>
        <button title="适应窗口" aria-label="适应窗口" onClick={()=>setZoom(1)}><Scan/></button>
      </div>
    </div>
    <div className={css.tracks}>
      <div className={css.labels}>
        <div/>
        <div><Film/><span>画面</span><button title="锁定时间轴编辑 (L)" aria-label="锁定时间轴" aria-pressed={locked} disabled={disabled} onClick={()=>setLocked(!locked)}>{locked?<Lock/>:<LockOpen/>}</button></div>
        <div><AudioLines/><span>原声</span><button title="静音 (M)" aria-label="静音原声" aria-pressed={plan.mute} disabled={blocked} onClick={mute}>{plan.mute?<VolumeX/>:<Volume2/>}</button></div>
        <div><button className={css.captionButton} title="编辑字幕" aria-label="编辑字幕" onClick={openCaptions} disabled={blocked}><Captions/><span>字幕</span></button></div>
      </div>
      <div className={css.scroll} ref={scroller}>
        <div ref={track} className={css.track} tabIndex={0} style={{width:pixels}} onPointerDown={startDrag}
          onPointerMove={moveDrag} onPointerUp={finishDrag} onLostPointerCapture={()=>{ drag.current=null; setGuide(null); }}>
          <div role="slider" aria-label="成片播放位置" aria-valuemin={0} aria-valuemax={length}
            aria-valuenow={now} aria-valuetext={clock(now,true)} tabIndex={0} className={css.ruler}>
            {ticks.map(n=><span key={n} style={{left:pct(n),width:pct(major)}}>{clock(n,major<1)}</span>)}
          </div>
          <div className={css.video} data-locked={blocked}>
            {spans.map((span,i)=><div key={span.id} role="button" tabIndex={0} aria-label={"第 "+span.id+" 段"}
              aria-current={span.id===active} data-clip={span.id} data-drag={guide?.id===span.id}
              style={{left:pct(span.from),width:pct(span.to-span.from)}}
              title={"第 "+span.id+" 段 · "+(span.to-span.from).toFixed(2)+" 秒 · 拖动重排，两侧裁剪"}
              onKeyDown={e=>{if (!disabled && ["Enter"," "].includes(e.key)) { e.preventDefault(); e.stopPropagation(); seek(span.from); }}}>
              <canvas ref={node=>{if(node) nodes.current.set(span.id,node); else nodes.current.delete(span.id);}}
                aria-hidden="true"/>
              <span>{String(span.id).padStart(2,"0")}{strips[i].source!==file?" · 替换":""}</span>
              {!blocked && (span.to-span.from)*ratio>=23 && <><i data-edge="start"/><i data-edge="end"/></>}
            </div>)}
          </div>
          <div className={css.audio} data-mute={plan.mute}>
            {typeof peaks==="string" ? <span>{peaks}</span> :
              <svg width={pixels} height="28" role="img" aria-label="原声音频波形"><path stroke="currentColor" strokeWidth="1.8" d={wavePath}/></svg>}
          </div>
          <div className={css.captions} onDoubleClick={()=>{if(!blocked)openCaptions()}}>
            {captions.length ? captions.map((c,i)=><span key={i} title={c.text} style={{left:pct(c.from),width:pct(c.to-c.from)}}>{c.text}</span>) :
              <button disabled={blocked} onPointerDown={e=>e.stopPropagation()} onClick={openCaptions}>＋ 添加字幕</button>}
          </div>
          <div className={css.head} style={{left:pct(now)}}/>
          {guide && <div className={css.guide} style={{left:pct(guide.x)}}><span style={guide.x>length*.8?{right:4}:{left:4}}>{guide.label}</span></div>}
        </div>
      </div>
    </div>
  </section>;
}
