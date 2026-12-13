"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GeneratedSegment } from "@/lib/types";
import { Download, Loader2, Pause, Play, RotateCcw } from "lucide-react";
import { formatTimecode } from "./Badges";

export type VisualStyleKey =
  | "product_reveal"
  | "software_motion"
  | "kinetic_type"
  | "brand_visual"
  | "scenario_story"
  | "abstract_concept";

import { createPortal } from "react-dom";
import { SkipBack, SkipForward, Maximize2 } from "lucide-react";
import { EditTimeline, timeLabel } from "./EditTimeline";

interface CanvasPreviewPlayerProps {
  onConvert:(file:File)=>void;
  exportHost: HTMLDivElement | null;
  canExport: boolean;
  segments: GeneratedSegment[];
  productName: string;
  visualStyleKey: VisualStyleKey;
  visualStyleLabel: string;
  avgShotSec: number;
  referenceLabel: string;
  currentTime: number;
  isPlaying: boolean;
  shotImages?: Record<number, string>;
  onTimeChange: (t: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onSelectSegmentIdx?: (idx: number) => void;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const ch of text) {
    const test = cur + ch;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = ch;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawSceneOnCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  totalDur: number,
  segments: GeneratedSegment[],
  productName: string,
  styleKey: VisualStyleKey,
  styleLabel: string,
  avgShotSec: number,
  referenceLabel: string,
  loadedImages: Record<number, HTMLImageElement>
) {
  const segIdx=segments.findIndex(s=>t>=s.start_sec && t<s.end_sec);
  const activeIdx = segIdx === -1 ? segments.length - 1 : segIdx;
  const seg = segments[activeIdx] || segments[0];
  const segDur = Math.max(0.5, seg.end_sec - seg.start_sec);
  const localT = Math.max(0, t - seg.start_sec);
  const ease = 1 - Math.pow(1 - Math.min(1, localT / 0.35), 3);

  // Compute sub-cut beat index driven genuinely by Reference C's avgShotSec!
  const beatIdx = Math.floor(t / Math.max(1.2, avgShotSec));
  const beatLocal = (t % Math.max(1.2, avgShotSec)) / Math.max(1.2, avgShotSec);

  ctx.clearRect(0, 0, w, h);

  // If this shot has a Seedream AI-generated cinema frame, render it full-bleed with smooth Ken Burns zoom!
  const aiImg = loadedImages[activeIdx];
  if (aiImg && aiImg.complete && aiImg.naturalWidth > 0) {
    const prog = Math.min(1, localT / segDur);
    const scale = 1.0 + prog * 0.065;
    const imgRatio = aiImg.naturalWidth / aiImg.naturalHeight;
    const canvasRatio = w / h;
    let drawW = w * scale;
    let drawH = h * scale;
    if (imgRatio > canvasRatio) {
      drawW = drawH * imgRatio;
    } else {
      drawH = drawW / imgRatio;
    }
    const dx = (w - drawW) / 2;
    const dy = (h - drawH) / 2;

    ctx.fillStyle = "#08080a";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(aiImg, dx, dy, drawW, drawH);

    // Subtle cinema gradient scrim for razor-sharp subtitle legibility
    const scrim = ctx.createLinearGradient(0, h * 0.42, 0, h);
    scrim.addColorStop(0, "rgba(8,8,10,0)");
    scrim.addColorStop(0.55, "rgba(8,8,10,0.58)");
    scrim.addColorStop(1, "rgba(8,8,10,0.92)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    // Editorial bottom caption
    ctx.textAlign = "center";
    ctx.fillStyle = "#f8f7f3";
    ctx.font = "700 22px 'Noto Sans SC', sans-serif";
    const lines = wrapCanvasText(ctx, seg.new_transcript, w * 0.82).slice(0, 2);
    lines.forEach((ln, i) => {
      ctx.fillText(ln, w / 2, h - 84 + i * 30 + (1 - ease) * 10);
    });
    ctx.textAlign = "left";

    return;
  }

  // =========================================================================
  // 6 GENUINELY DISTINCT VISUAL DESIGN ENGINES (switching Ref B visibly transforms canvas!)
  // =========================================================================
  if (styleKey === "product_reveal") {
    // Apple / Humane volumetric radial halo on deep obsidian
    ctx.fillStyle = "#08080a";
    ctx.fillRect(0, 0, w, h);
    const pulse = 0.85 + 0.12 * Math.sin(t * 1.4);
    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.48,
      20,
      w * 0.5,
      h * 0.48,
      w * 0.42 * pulse
    );
    const colors = [
      ["rgba(235,200,130,0.52)", "rgba(130,85,195,0.28)", "rgba(8,8,10,0)"],
      ["rgba(245,158,11,0.45)", "rgba(235,224,204,0.22)", "rgba(8,8,10,0)"],
      ["rgba(52,211,153,0.42)", "rgba(56,189,248,0.20)", "rgba(8,8,10,0)"],
      ["rgba(235,224,204,0.55)", "rgba(180,145,100,0.22)", "rgba(8,8,10,0)"],
    ][activeIdx % 4];
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(0.55, colors[1]);
    grad.addColorStop(1, colors[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w/2,h/2);
    for(let ring=0;ring<16;ring++){
      ctx.beginPath();
      ctx.ellipse(0,0,248+ring*5,126+ring*3,Math.sin(t*.32+ring*.05)*.32,0,Math.PI*2);
      ctx.strokeStyle="rgba(255,222,185,"+(.06+ring*.004)+")";
      ctx.lineWidth=.85;
      ctx.stroke();
    }
    ctx.restore();
    ctx.textAlign="center";
    ctx.fillStyle="#e9d9bf";
    ctx.font="600 14px sans-serif";
    ctx.fillText(productName.slice(0,32),w/2,111);
    ctx.fillStyle="#faf8f6";
    let size=34;
    ctx.font="700 "+size+"px sans-serif";
    let lines=wrapCanvasText(ctx,seg.new_transcript,w*.76);
    while(lines.length>2 && size>29){
      size-=2; ctx.font="700 "+size+"px sans-serif";
      lines=wrapCanvasText(ctx,seg.new_transcript,w*.76);
    }
    const pageCount=Math.max(1,Math.ceil(lines.length/2));
    const page=Math.min(pageCount-1,Math.floor(localT/segDur*pageCount));
    const visible=lines.slice(page*2,page*2+2);
    visible.forEach((ln,i)=>ctx.fillText(ln,w/2,h*.52+(i-(visible.length-1)/2)*size*1.35+(1-ease)*10));
    ctx.textAlign="left";
  } else if (styleKey === "kinetic_type") {
    // Swiss Brutalist High-Contrast Kinetic Typography (alternating obsidian & ivory cuts!)
    const isLightBeat = beatIdx % 2 === 1;
    ctx.fillStyle = isLightBeat ? "#f2efe8" : "#0b0b0d";
    ctx.fillRect(0, 0, w, h);

    // Kinetic architectural vertical rules
    ctx.strokeStyle = isLightBeat ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    for (let x = 80; x < w; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    const ink = isLightBeat ? "#0e0e10" : "#f5f4f0";
    const muted = isLightBeat ? "#5c5c58" : "#9c9ca4";
    const accent = isLightBeat ? "#c4452b" : "#ebe0cc";

    ctx.fillStyle = accent;
    ctx.font = "700 13px monospace";
    ctx.fillText(productName,48,86);

    ctx.fillStyle = ink;
    ctx.font = "800 38px 'Noto Sans SC', sans-serif";
    const lines = wrapCanvasText(ctx, seg.new_transcript, w - 96).slice(0, 3);
    lines.forEach((ln, i) => {
      ctx.fillText(ln, 48, 165 + i * 52 + (1 - ease) * 18);
    });

    // Dynamic accent kinetic rule bar
    ctx.fillStyle = accent;
    ctx.fillRect(48, h - 132, (w - 96) * Math.min(1, beatLocal * 1.3 + 0.15), 4);

    ctx.fillStyle = muted;
    ctx.font = "400 14px 'Noto Sans SC', sans-serif";

  } else if (styleKey === "software_motion") {
    // Floating Dark-Glass SaaS UI Showcase Window
    ctx.fillStyle = "#0a0c10";
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w * 0.8, h * 0.2, 20, w * 0.8, h * 0.2, 340);
    g.addColorStop(0, "rgba(52,211,153,0.18)");
    g.addColorStop(1, "rgba(10,12,16,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Floating application frame
    ctx.fillStyle = "#14171f";
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(54, 64, w - 108, h - 144, 16);
    ctx.fill();
    ctx.stroke();

    // Window chrome
    ["#ef4444", "#f59e0b", "#10b981"].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(80 + i * 18, 86, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = "#8a8f9e";
    ctx.font = "500 11px monospace";
    ctx.fillText(`${productName.slice(0, 26)}  —  ${seg.stage.toUpperCase()}`, 144, 90);

    // Active highlight bar inside UI
    ctx.fillStyle = "rgba(235,224,204,0.12)";
    ctx.strokeStyle = "rgba(235,224,204,0.42)";
    ctx.beginPath();
    ctx.roundRect(78, 122, w - 156, 134, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ebe0cc";
    ctx.font = "600 11px monospace";
    ctx.fillText(`0${activeIdx + 1} · ${seg.label_zh} · ${productName.slice(0, 28)}`, 98, 148);

    ctx.fillStyle = "#f5f4f0";
    ctx.font = "700 22px 'Noto Sans SC', sans-serif";
    wrapCanvasText(ctx, seg.new_transcript, w - 200)
      .slice(0, 2)
      .forEach((ln, i) => ctx.fillText(ln, 98, 188 + i * 32));

    // Bottom simulated UI status meter
    const prog = Math.min(1, localT / segDur);
    ctx.fillStyle = "#222633";
    ctx.beginPath();
    ctx.roundRect(78, 286, w - 156, 10, 5);
    ctx.fill();
    ctx.fillStyle = "#34d399";
    ctx.beginPath();
    ctx.roundRect(78, 286, (w - 156) * Math.max(0.12, prog), 10, 5);
    ctx.fill();

    ctx.fillStyle = "#9aa0b0";
    ctx.font = "400 13px 'Noto Sans SC', sans-serif";
    wrapCanvasText(ctx, productName, w - 160)
      .slice(0, 2)
      .forEach((ln, i) => ctx.fillText(ln, 78, 326 + i * 22));
  } else if (styleKey === "brand_visual") {
    // Warm Ivory Aesop / Braun Editorial Brand Film
    ctx.fillStyle = "#f4f1ea";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "#d8d3c6";
    ctx.lineWidth = 1;
    ctx.strokeRect(36, 48, w - 72, h - 104);

    ctx.fillStyle = "#7a766c";
    ctx.font = "600 11px monospace";
    ctx.fillText(`BRAND EDITORIAL · ${productName}`, 60, 82);

    ctx.fillStyle = "#141413";
    ctx.font = "600 30px 'Noto Sans SC', sans-serif";
    wrapCanvasText(ctx, seg.new_transcript, w - 120)
      .slice(0, 3)
      .forEach((ln, i) => ctx.fillText(ln, 60, 178 + i * 44 + (1 - ease) * 10));

    ctx.fillStyle = "#5c5952";
    ctx.font = "400 14px 'Noto Sans SC', sans-serif";
    wrapCanvasText(ctx, productName, w - 120)
      .slice(0, 2)
      .forEach((ln, i) => ctx.fillText(ln, 60, h - 124 + i * 22));
  } else if (styleKey === "scenario_story") {
    // Moody Cinema 2.39:1 Letterbox Story Film
    ctx.fillStyle = "#151210";
    ctx.fillRect(0, 0, w, h);
    const warm = ctx.createLinearGradient(0, 0, w, h);
    warm.addColorStop(0, "rgba(180,115,65,0.22)");
    warm.addColorStop(1, "rgba(15,18,24,0.5)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, w, h);

    // Cinema letterbox bars
    ctx.fillStyle = "#050506";
    ctx.fillRect(0, 0, w, 58);
    ctx.fillRect(0, h - 68, w, 68);

    ctx.fillStyle = "#ebe0cc";
    ctx.font = "500 12px monospace";
    ctx.fillText(`SCENE 0${activeIdx + 1} · ${seg.label_zh}`, 48, 102);

    ctx.fillStyle = "#f5f4f0";
    ctx.font = "500 23px 'Noto Sans SC', sans-serif";
    wrapCanvasText(ctx, seg.new_transcript, w - 96)
      .slice(0, 3)
      .forEach((ln, i) => ctx.fillText(ln, 48, 168 + i * 36));

    // Criterion bottom subtitles inside letterbox
    ctx.textAlign = "center";
    ctx.fillStyle = "#faf6e8";
    ctx.font = "500 16px 'Noto Sans SC', sans-serif";
    ctx.fillText(`“${seg.new_transcript.slice(0, 36)}”`, w / 2, h - 28);
    ctx.textAlign = "left";
  } else {
    // abstract_concept: Procedural Geometric Wave & Prism Lines
    ctx.fillStyle = "#090a0f";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      ctx.strokeStyle = `rgba(235,224,204,${0.08 + (i % 3) * 0.06})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 24) {
        const y = h * 0.5 + Math.sin(x * 0.012 + t * 1.6 + i * 0.65) * (36 + i * 10);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    ctx.fillStyle = "#ebe0cc";
    ctx.font = "600 11px monospace";
    ctx.fillText(`ABSTRACT CONCEPT · ${seg.stage.toUpperCase()}`, 52, 92);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 28px 'Noto Sans SC', sans-serif";
    wrapCanvasText(ctx, seg.new_transcript, w - 104)
      .slice(0, 3)
      .forEach((ln, i) => ctx.fillText(ln, 52, 185 + i * 42));

    ctx.fillStyle = "#a1a1aa";
    ctx.font = "400 14px 'Noto Sans SC', sans-serif";
    wrapCanvasText(ctx, productName, w - 104)
      .slice(0, 2)
      .forEach((ln, i) => ctx.fillText(ln, 52, h - 106 + i * 22));
  }


}

export function CanvasPreviewPlayer({
  onConvert,exportHost,canExport,
  segments,
  productName,
  visualStyleKey,
  visualStyleLabel,
  avgShotSec,
  referenceLabel,
  currentTime,
  isPlaying,
  shotImages,
  onTimeChange,
  onPlayingChange,
  onSelectSegmentIdx,
}: CanvasPreviewPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImagesRef = useRef<Record<number, HTMLImageElement>>({});
  const [imageTick, setImageTick] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [exportNote, setExportNote] = useState("");
  const totalDur = segments[segments.length - 1]?.end_sec || 24;

  // Preload any Seedream AI frames into HTMLImageElement cache so RAF loop stays 60fps
  useEffect(() => {
    if (!shotImages) {
      loadedImagesRef.current = {};
      setImageTick((v) => v + 1);
      return;
    }
    let cancelled = false;
    const nextCache: Record<number, HTMLImageElement> = {};
    Object.entries(shotImages).forEach(([k, src]) => {
      const idx = Number(k);
      if (!src) return;
      const existing = loadedImagesRef.current[idx];
      if (existing && existing.src === src) {
        nextCache[idx] = existing;
        return;
      }
      const img = new Image();
      if (!src.startsWith("data:")) img.crossOrigin = "anonymous";
      img.onload = () => {
        if (!cancelled) {
          loadedImagesRef.current[idx] = img;
          setImageTick((v) => v + 1);
        }
      };
      img.src = src;
      nextCache[idx] = img;
    });
    loadedImagesRef.current = nextCache;
    setImageTick((v) => v + 1);
    return () => {
      cancelled = true;
    };
  }, [shotImages]);

  const paint = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      drawSceneOnCanvas(
        ctx,
        canvas.width,
        canvas.height,
        t,
        totalDur,
        segments,
        productName,
        visualStyleKey,
        visualStyleLabel,
        avgShotSec,
        referenceLabel,
        loadedImagesRef.current
      );
    },
    [segments, productName, visualStyleKey, visualStyleLabel, avgShotSec, referenceLabel, totalDur]
  );

  // Paint immediately whenever time, style, reference, script edits, or AI frames change!
  useEffect(() => {
    paint(currentTime);
  }, [paint, currentTime, imageTick]);

  // Smooth RAF playback loop
  useEffect(() => {
    if (!isPlaying || isExporting) return;
    let rafId = 0;
    let lastTs = performance.now();
    let localTime = currentTime >= totalDur - 0.05 ? 0 : currentTime;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      localTime += dt;
      if (localTime >= totalDur) {
        onTimeChange(totalDur);
        onPlayingChange(false);
        return;
      }
      onTimeChange(localTime);
      const idx = segments.findIndex((s) => localTime >= s.start_sec && localTime < s.end_sec);
      if (idx >= 0) onSelectSegmentIdx?.(idx);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isExporting, totalDur, segments, onTimeChange, onPlayingChange, onSelectSegmentIdx]);

  // Zero-Server Browser Video Export (HTML5 Canvas + MediaRecorder -> real .webm video download!)
  const [images,setImages]=useState<string[]>([]);
  const [confirmExport,setConfirmExport]=useState(false);
  useEffect(()=>{
    if(!exportNote || isExporting)return;
    const timer=setTimeout(()=>setExportNote(""),4500);
    return ()=>clearTimeout(timer);
  },[exportNote,isExporting]);
  const frame=useRef<HTMLDivElement>(null);
  const seek=(t:number)=>{
    if (isExporting) return;
    onPlayingChange(false);
    onTimeChange(t);
    const idx=segments.findIndex(s=>t>=s.start_sec && t<s.end_sec);
    onSelectSegmentIdx?.(idx<0 ? segments.length-1 : idx);
  };
  useEffect(()=>{
    const timer=setTimeout(()=>{
      const off=document.createElement("canvas");
      off.width=192; off.height=108;
      const ctx=off.getContext("2d");
      if(!ctx)return;
      ctx.scale(.24,.24);
      setImages(segments.map(s=>{
        ctx.save();
        drawSceneOnCanvas(ctx,800,450,s.start_sec+Math.min(.55,(s.end_sec-s.start_sec)/2),totalDur,
          segments,productName,visualStyleKey,visualStyleLabel,avgShotSec,referenceLabel,loadedImagesRef.current);
        ctx.restore();
        return off.toDataURL("image/jpeg",.82);
      }));
    },100);
    return ()=>clearTimeout(timer);
  },[paint,imageTick]);
  useEffect(()=>{
    function keyboard(e:KeyboardEvent) {
      if(e.target instanceof HTMLElement && e.target.closest("input,textarea,select,button,summary,[contenteditable],[role=slider]"))return;
      if(e.code==="Space" && !isExporting && !confirmExport) { e.preventDefault();onPlayingChange(!isPlaying); }
    }
    window.addEventListener("keydown",keyboard);
    return ()=>window.removeEventListener("keydown",keyboard);
  },[isPlaying,isExporting,confirmExport,onPlayingChange]);

  const exportBrowserVideo = async (mode:"cut"|"mp4"|"webm") => {
    setConfirmExport(false);
    if(!canExport || isExporting)return;
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === "undefined") {
      setExportNote("当前浏览器不支持 MediaRecorder，请使用最新版 Chrome / Edge。");
      return;
    }
    setIsExporting(true);
    onPlayingChange(false);
    setExportNote("正在导出视频，请保持页面可见");

    try {
      const stream = canvas.captureStream(24);
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
      });

      paint(0);
      recorder.start();
      const speed = 1;
      const startPerf = performance.now();
      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const simT = ((now - startPerf) / 1000) * speed;
          if (simT >= totalDur) {
            paint(totalDur - 0.05);
            resolve();
            return;
          }
          paint(simT);
          onTimeChange(simT);
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      recorder.stop();
      const blob = await donePromise;
      stream.getTracks().forEach(t=>t.stop());
      if(!blob.size) throw new Error("空视频");
      let final=blob;
      if(mode!=="webm"){
        const res=await fetch("/api/story-render",{method:"POST",headers:{"X-Motif-Seconds":String(totalDur)},body:blob});
        if(!res.ok||!res.headers.get("content-type")?.includes("video/mp4"))throw new Error("合成失败");
        final=await res.blob();
        if(!final.size)throw new Error("合成失败");
        if(mode==="cut"){onConvert(new File([final],productName+" · 分镜.mp4",{type:"video/mp4"}));return;}
      }
      const url = URL.createObjectURL(final);
      const a = document.createElement("a");
      a.href = url;
      a.download = `motif_${visualStyleKey}_${Date.now().toString(36)}.${mode}`;
      a.click();
      URL.revokeObjectURL(url);
      setExportNote(`导出成功（${Math.round(final.size / 1024)} KB），已下载到本地！`);
    } catch {
      setExportNote("视频导出中断，请重试。");
    } finally {
      setIsExporting(false);
      onTimeChange(0);onSelectSegmentIdx?.(0);
    }
  };
  const index=segments.findIndex(s=>currentTime<s.end_sec);
  return <>
    <section className="mf-preview" aria-label="画布预览">
      <div className="mf-screen" ref={frame}>
        <canvas ref={canvasRef} width={800} height={450} onClick={()=>!isExporting&&onPlayingChange(!isPlaying)} />
      </div>
      <div className="mf-transport">
        <span>{timeLabel(currentTime)}<small> / {timeLabel(totalDur)}</small></span>
        <div>
          <button title="上个镜头" disabled={isExporting} onClick={()=>seek(segments[Math.max(0,(index<0?segments.length:index)-1)].start_sec)}><SkipBack/></button>
          <button aria-label={isPlaying?"暂停":"播放"} disabled={isExporting} onClick={()=>onPlayingChange(!isPlaying)}>{isPlaying?<Pause/>:<Play/>}</button>
          <button title="下个镜头" disabled={isExporting} onClick={()=>seek(index<0?totalDur:segments[index+1]?.start_sec??totalDur)}><SkipForward/></button>
        </div>
        <div><button title="从头播放" disabled={isExporting} onClick={()=>{seek(0);onPlayingChange(true)}}><RotateCcw/></button>
          <button title="全屏预览" onClick={()=>frame.current?.requestFullscreen()}><Maximize2/></button></div>
      </div>
      {exportNote && <button className="mf-notice" onClick={()=>setExportNote("")}>{exportNote}</button>}
    </section>
    <EditTimeline segments={segments} duration={totalDur} time={currentTime} playing={isPlaying} disabled={isExporting} seek={seek} images={images}/>
    {exportHost && createPortal(<>
      <button className="mf-primary" disabled={!canExport||isExporting} onClick={()=>setConfirmExport(!confirmExport)}>
        {isExporting?<Loader2 className="animate-spin"/>:<Download/>}{isExporting?"导出中":"导出视频"}
      </button>
      {confirmExport && <div className="mf-export" role="dialog" aria-label="导出设置">
        <strong>导出分镜视频</strong>
        <p>800 × 450 · {totalDur} 秒</p>
        <p>包含画布画面与字幕，不含声音。导出期间请保持页面可见。</p>
        <button onClick={()=>setConfirmExport(false)}>取消</button>
        <button onClick={()=>exportBrowserVideo("webm")}>下载 WebM</button>
        <button onClick={()=>exportBrowserVideo("cut")}>转入剪辑</button>
        <button className="mf-primary" onClick={()=>exportBrowserVideo("mp4")}>导出 MP4</button>
      </div>}
    </>,exportHost)}
  </>;
}
