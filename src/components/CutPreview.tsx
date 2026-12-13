"use client";
import { useCallback,useEffect,useLayoutEffect,useRef,useState } from "react";
import { Play, Pause, Maximize2, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import { lengthOf, mediaOf, type Plan } from "@/lib/cut-project";
import { timeLabel } from "./EditTimeline";

export function atTime(plan:Plan,time:number){
  let offset=0;
  for(const [i,clip] of plan.clips.entries()){
    const span=clip.end-clip.start;
    if(time*plan.speed < offset+span-1e-6 || i===plan.clips.length-1){
      return {clip, index:i, offset:offset/plan.speed, source:Math.min(clip.end-0.001,clip.start+Math.max(0,time*plan.speed-offset))};
    }
    offset+=span;
  }
  throw new Error("工程缺少可播放的镜头");
}

export function CutPreview({plan,url,time,setTime,playing,setPlaying,original,toggleOriginal,report}:{
  plan:Plan;url:string;time:number;setTime:(t:number)=>void;playing:boolean;setPlaying:(p:boolean)=>void;
  original:boolean;toggleOriginal:()=>void;report:(e:string)=>void;
}){
  const video=useRef<HTMLVideoElement>(null);
  const overlay=useRef<HTMLVideoElement>(null);
  const frame=useRef<HTMLDivElement>(null);
  const total=lengthOf(plan);
  const {clip,source,index,offset}=atTime(plan,time);
  const replacement=mediaOf(plan).find(m=>m.id===clip.id);
  const [silent,setSilent]=useState(false);
  const [error,setError]=useState(false);
  const caption=plan.captions.find(c=>c.start<=source && source<c.end);
  const sync=useCallback((force:boolean)=>{
    const v=video.current, r=overlay.current;
    if(!v||!r||!replacement||!r.readyState||!Number.isFinite(r.duration))return;
    const t=Math.max(0,replacement.offset + v.currentTime-clip.start);
    const target=Math.min(t,Math.max(0,r.duration-.035));
    if(force||Math.abs(r.currentTime-target)>.14)r.currentTime=target;
    r.playbackRate=plan.speed;
    if(v.paused||t>=r.duration-.035)r.pause();
    else if(r.paused)void r.play().catch(e=>{if(e.name!=="AbortError")setError(true)});
  },[clip,replacement,plan.speed]);
  useLayoutEffect(()=>{
    const r=overlay.current;
    setError(false);
    if(!replacement||!r)return;
    const src=URL.createObjectURL(replacement.file);
    r.src=src;
    return ()=>{r.pause();r.removeAttribute("src");URL.revokeObjectURL(src)};
  },[replacement?.file]);
  useLayoutEffect(()=>{
    const v=video.current;
    if(!v)return;
    v.playbackRate=plan.speed;
    if(!playing||v.currentTime<clip.start-.003||v.currentTime>=clip.end) {
      if(Math.abs(v.currentTime-source)>.001)v.currentTime=source;
      sync(true);
    }
  },[plan,clip,time,playing,source,sync]);
  useEffect(()=>{
    const v=video.current;
    if(!v)return;
    if(!playing){v.pause();overlay.current?.pause();return;}
    let canceled=false;
    let id=0;
    const play=()=>{void v.play().catch(e=>{
      if(!canceled && e.name!=="AbortError"){setPlaying(false);report("播放失败，请重新导入视频");}
    })};
    const tick=()=>{
      if(canceled)return;
      if(!v.seeking && v.readyState>=2){
        if(v.currentTime>=clip.end-.006 || v.ended){
          const next=plan.clips[index+1];
          if(!next){setTime(total);setPlaying(false);return;}
          v.currentTime=next.start;
          setTime(offset+(clip.end-clip.start)/plan.speed);
          if(v.paused)play();
          return;
        }
        sync(false);
        setTime(offset+Math.max(0,v.currentTime-clip.start)/plan.speed);
      }
      id=requestAnimationFrame(tick);
    };
    play();
    id=requestAnimationFrame(tick);
    return ()=>{canceled=true;cancelAnimationFrame(id)};
  },[playing,plan,clip,index,offset,total,setPlaying,setTime,report,sync]);

  function go(t:number){setPlaying(false);setTime(Math.min(total,Math.max(0,t)))}
  function toggle(){if(!playing&&time>=total-.005)setTime(0);setPlaying(!playing)}
  return <div className="ws-preview" ref={frame}>
    <div className="ws-picture" onClick={toggle} style={{filter:plan.tone==="mono"?"grayscale(1)":plan.tone==="warm"?"sepia(.2)":"none"}}>
      <video ref={video} playsInline muted={plan.mute||silent} src={url} style={{visibility:replacement&&!error?"hidden":"visible"}}/>
      {replacement&&<video ref={overlay} playsInline muted onLoadedData={()=>sync(true)} onError={()=>setError(true)}/>}
      {caption&&<div className="ws-caption">{caption.text}</div>}
    </div>
    {error&&<span role="alert">替换素材预览失败，当前显示原片</span>}
    <div className="ws-player">
      <div><button aria-pressed={original} onClick={toggleOriginal}>{original?"返回剪辑":"对比原片"}</button><span>{timeLabel(time)}<small> / {timeLabel(total)}</small></span></div>
      <div>
        <button title="上个镜头" onClick={()=>go(offset-(index?(plan.clips[index-1].end-plan.clips[index-1].start)/plan.speed:0))}><SkipBack/></button>
        <button aria-label={playing?"暂停":"播放"} onClick={toggle}>{playing?<Pause/>:<Play/>}</button>
        <button title="下个镜头" onClick={()=>go(offset+(clip.end-clip.start)/plan.speed)}><SkipForward/></button>
      </div>
      <div>
        <button title={plan.mute?"成片已静音":silent?"开启预览声音":"预览静音"} disabled={plan.mute} onClick={()=>setSilent(!silent)}>{plan.mute||silent?<VolumeX/>:<Volume2/>}</button>
        <button title="全屏" onClick={()=>document.fullscreenElement?document.exitFullscreen():frame.current?.requestFullscreen()}><Maximize2/></button>
      </div>
    </div>
  </div>
}
