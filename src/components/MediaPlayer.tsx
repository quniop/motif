"use client";
import { forwardRef, useRef, useState, useEffect, type ComponentPropsWithoutRef } from "react";
import { Play, Pause, Volume2, VolumeX, Maximize2 } from "lucide-react";
import { timeLabel } from "./EditTimeline";

export const MediaPlayer=forwardRef<HTMLVideoElement, ComponentPropsWithoutRef<"video">>(
  function MediaPlayer(props, forwarded) {
    const ref=useRef<HTMLVideoElement|null>(null);
    const [pos,setPos]=useState(0);
    const [length,setLength]=useState(0);
    const [playing,setPlaying]=useState(false);
    const [silent,setSilent]=useState(!!props.muted);
    const [error,setError]=useState(false);
    useEffect(()=>{
      const video=ref.current;
      setPos(video?.currentTime||0);
      setLength(video && Number.isFinite(video.duration)?video.duration:0);
      setPlaying(!!video&&!video.paused);
      setError(!!video?.error);
    },[props.src]);
    function toggle(){
      const el=ref.current;
      if(!el)return;
      if(el.paused)void el.play().catch(e=>{if(e.name!=="AbortError")setError(true)});
      else el.pause();
    }
    return <div className="mf-media">
      <video {...props} controls={false} ref={el=>{
        ref.current=el;
        if(typeof forwarded==="function")forwarded(el);
        else if(forwarded)forwarded.current=el;
      }} preload={props.preload==="none"?"metadata":props.preload}
        onClick={toggle} onTimeUpdate={e=>setPos(e.currentTarget.currentTime)}
        onPlay={()=>{setPlaying(true);setError(false)}} onPause={()=>setPlaying(false)}
        onLoadedMetadata={e=>setLength(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)}
        onDurationChange={e=>setLength(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)}
        onVolumeChange={e=>setSilent(e.currentTarget.muted)}
        onError={()=>setError(true)}/>
      {error && <p className="absolute inset-x-0 top-1/2 text-center text-xs">视频暂时无法播放</p>}
      <div className="mf-controls">
        <button aria-label={playing?"暂停视频":"播放视频"} onClick={toggle}>{playing?<Pause/>:<Play/>}</button>
        <span>{timeLabel(pos)} / {timeLabel(length)}</span>
        <input aria-label="视频进度" type="range" min={0} max={length||1} value={pos} step={.01}
          onChange={e=>{if(ref.current)ref.current.currentTime=Number(e.target.value)}}/>
        <button aria-label={silent?"开启声音":"静音视频"} onClick={()=>{const v=ref.current;if(v)v.muted=!v.muted}}>{silent?<VolumeX/>:<Volume2/>}</button>
        <button aria-label="全屏视频" onClick={()=>document.fullscreenElement?document.exitFullscreen():ref.current?.parentElement?.requestFullscreen()}><Maximize2/></button>
      </div>
    </div>;
  }
);

export function AudioStrip({file,player}:{file:File;player:{current:HTMLVideoElement|null}}){
  const [peaks,setPeaks]=useState<number[]>([]);
  const cursor=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    let disposed=false;
    setPeaks([]);
    if(file.size>48*1024*1024||!window.AudioContext)return;
    const context=new AudioContext({sampleRate:16000});
    file.arrayBuffer().then(bytes=>context.decodeAudioData(bytes)).then(audio=>{
      if(disposed)return;
      const data=audio.getChannelData(0);
      const step=Math.max(1,Math.floor(data.length/500));
      const values=Array.from({length:500},(_,i)=>{
        let peak=0;
        for(let j=i*step;j<Math.min((i+1)*step,data.length);j++)peak=Math.max(peak,Math.abs(data[j]));
        return peak;
      });
      const max=Math.max(...values);
      if(max>0)setPeaks(values.map(x=>x/max));
    }).catch(()=>{if(!disposed)setPeaks([])}).finally(()=>context.close());
    return ()=>{disposed=true;};
  },[file]);
  useEffect(()=>{
    const video=player.current;
    if(!video||!peaks.length)return;
    function update(){
      if(cursor.current&&video?.duration)cursor.current.style.left=video.currentTime/video.duration*100+"%";
    }
    update();video.addEventListener("timeupdate",update);
    return ()=>video.removeEventListener("timeupdate",update);
  },[peaks,player]);
  if(!peaks.length)return null;
  return <button title="原片音波 · 点击定位" className="mf-wave" onClick={e=>{
    const el=player.current;
    const box=e.currentTarget.getBoundingClientRect();
    if(el?.duration)el.currentTime=(e.clientX-box.left)/box.width*el.duration;
  }}>
    <svg viewBox="0 0 1000 40" preserveAspectRatio="none" aria-label="原片音波">
      <path stroke="currentColor" strokeWidth="1.4" d={peaks.map((n,i)=>"M"+i*2+" "+(20-n*19)+"v"+n*38).join("")}/>
    </svg>
    <div ref={cursor} className="mtl-head"/>
  </button>;
}
