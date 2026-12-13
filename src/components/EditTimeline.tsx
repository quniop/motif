"use client";
import { useEffect, useRef, useState } from "react";
import { Film, Captions, ZoomIn, ZoomOut, Scan, Lock, LockOpen } from "lucide-react";
import type { GeneratedSegment } from "@/lib/types";

export function timeLabel(t:number) {
  const n=Math.floor(Math.max(0,t));
  return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
}

export function EditTimeline({segments,time,duration,seek,images,playing,disabled}:{
  segments:GeneratedSegment[];time:number;duration:number;seek:(t:number)=>void;
  images:string[];playing:boolean;disabled:boolean;
}) {
  const [zoom,setZoom]=useState(1);
  const [locked,setLocked]=useState(false);
  const [width,setWidth]=useState(800);
  const scroll=useRef<HTMLDivElement>(null);
  const track=useRef<HTMLDivElement>(null);
  const drag=useRef(false);
  useEffect(()=>{
    const el=scroll.current;
    if(!el)return;
    const observer=new ResizeObserver(()=>setWidth(el.clientWidth));
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const el=scroll.current;
    if(!el || !playing)return;
    const x=time/duration*el.scrollWidth;
    if(x<el.scrollLeft || x>el.scrollLeft+el.clientWidth-4)
      el.scrollLeft=Math.max(0,x-el.clientWidth*.15);
  },[time,duration,playing,zoom]);
  const interval=[.25,.5,1,2,5,10,15,30,60,120].find(t=>t*width*zoom/duration>58)??120;
  const ticks=Array.from({length:Math.ceil(duration/interval)},(_,i)=>i*interval);
  function point(x:number){
    const rect=track.current?.getBoundingClientRect();
    if(!rect || locked || disabled)return;
    seek(Math.min(duration,Math.max(0,(x-rect.left)/rect.width*duration)));
  }
  const current=segments.reduce((last,s,i)=>s.start_sec<=time+.00001?i:last,0);
  return <section className="mtl" aria-label="分镜时间轴">
    <header><strong>时间轴</strong><span>{segments.length} 个镜头</span>
      <button aria-pressed={locked} title={locked?"解锁定位":"锁定定位"} onClick={()=>setLocked(!locked)}>{locked?<Lock/>:<LockOpen/>}</button>
      <div className="mtl-zoom">
        <button title="缩小" onClick={()=>setZoom(Math.max(1,zoom-.5))}><ZoomOut/></button>
        <input type="range" min="1" max="6" step=".25" value={zoom} aria-label="时间轴缩放" onChange={e=>setZoom(+e.target.value)}/>
        <button title="放大" onClick={()=>setZoom(Math.min(6,zoom+.5))}><ZoomIn/></button>
        <button title="适应窗口" onClick={()=>setZoom(1)}><Scan/></button>
      </div>
    </header>
    <div className="mtl-body">
      <div className="mtl-labels"><span/><span><Film/>画面</span><span><Captions/>字幕</span></div>
      <div className="mtl-scroll" ref={scroll}>
        <div className="mtl-track" ref={track} style={{width:zoom*100+"%",cursor:locked?"not-allowed":"crosshair"}}
          onPointerDown={e=>{
            if(e.button!==0||locked||disabled)return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current=true;point(e.clientX);
          }}
          onPointerMove={e=>{if(drag.current)point(e.clientX)}}
          onLostPointerCapture={()=>{drag.current=false}}>
          <div className="mtl-ruler" role="slider" aria-label="播放位置" aria-valuenow={Number(time.toFixed(2))}
            aria-valuemin={0} aria-valuemax={duration} aria-disabled={locked||disabled} tabIndex={0}
            onKeyDown={e=>{
              if(locked||disabled)return;
              if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){
                e.preventDefault();
                seek(e.key==="Home"?0:e.key==="End"?duration:Math.max(0,Math.min(duration,time+(e.key==="ArrowLeft"?-1:1)*(e.shiftKey?1:1/24))));
              }
            }}>
            {ticks.map(t=><span key={t} style={{left:t/duration*100+"%",width:interval/duration*100+"%"}}>
              {timeLabel(t)}{t%1?"."+String(Math.round(t%1*100)).padStart(2,"0"):""}</span>)}
          </div>
          {["picture","caption"].map(kind=><div key={kind} className={"mtl-row "+kind}>
            {segments.map((s,i)=><button key={i} aria-current={current===i} disabled={locked||disabled}
              title={s.new_transcript} aria-label={(kind==="picture"?"镜头":"字幕")+" "+(i+1)}
              style={{left:s.start_sec/duration*100+"%",width:(s.end_sec-s.start_sec)/duration*100+"%"}}
              onClick={e=>{if(e.detail===0)seek(s.start_sec)}}>
              {kind==="picture"?<><i style={{backgroundImage:images[i]?'url("'+images[i]+'")':undefined}}/>
                <b>{String(i+1).padStart(2,"0")} · {s.label_zh}</b></>:s.new_transcript}
            </button>)}
          </div>)}
          <div className="mtl-head" style={{left:Math.min(99.95,time/duration*100)+"%"}}/>
        </div>
      </div>
    </div>
  </section>;
}
