"use client";

import { useEffect, useRef, useState } from "react";

type Cue = {start:number; end:number; text:string};
type Props = {
  file: File;
  captions: Cue[];
  onChange: (captions: Cue[]) => void;
  disabled: boolean;
  onBusy?: (busy:boolean) => void;
  duration?: number;
};

function parseSrt(raw: string): Cue[] {
  const blocks = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim().split(/\n[ \t]*\n+/);
  const time = (t:string) => {
    const m = /^(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(t);
    if (!m) throw new Error("时间格式应为 00:00:01,000");
    return Number(m[1])*3600 + Number(m[2])*60 + Number(m[3]) + Number(m[4])/1000;
  };
  return blocks.map((block,i) => {
    const lines = block.split("\n");
    if (/^\d+$/.test(lines[0].trim())) lines.shift();
    const range = lines.shift()?.trim().split(/\s*-->\s*/);
    if (!range || range.length !== 2) throw new Error("请检查第 " + (i+1) + " 条 SRT 时间码");
    return {start:time(range[0]), end:time(range[1]), text:lines.join("\n").trim()};
  });
}

function validate(cues:Cue[], duration:number) {
  if (cues.length > 1000) throw new Error("最多支持 1000 条字幕");
  let prev = 0;
  return cues.map(({start,end,text}, i) => {
    start = Math.round(start * 1000) / 1000;
    end = Math.round(end * 1000) / 1000;
    if (!(start >= prev && end > start && end <= duration + 0.001)) {
      throw new Error("第 " + (i+1) + " 条时间有误，请按原片时间递增排列，不重叠、不越界。");
    }
    if (!text.trim() || text.length > 1000 || /\n\s*\n/.test(text)) {
      throw new Error("第 " + (i+1) + " 条应有 1–1000 个字符且无空行。");
    }
    prev = end;
    return {start,end,text:text.trim()};
  });
}

function downloadSrt(cues:Cue[]) {
  const stamp = (n:number) => new Date(Math.round(n*1000)).toISOString().slice(11,23).replace(".",",");
  const srt = cues.map((c,i) => [i+1,stamp(c.start)+" --> "+stamp(c.end),c.text].join("\n")).join("\n\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF",srt.replace(/\n/g,"\r\n")], {type:"application/x-subrip;charset=utf-8"}));
  a.download = "MOTIF-source.srt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1000);
}

const button = "rounded-lg border border-white/15 px-3 py-1.5 hover:border-white/50 disabled:opacity-40";
const field = "min-w-0 rounded-lg bg-black/30 px-2 py-1.5 text-sm";
export function CaptionEditor({file,captions,onChange,disabled,onBusy,duration=300}: Props) {
  const [draft,setDraft] = useState<Cue[] | null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const rows = draft ?? captions;
  useEffect(() => () => request.current?.abort(),[file]);
  useEffect(() => {setDraft(null); setMessage(""); setError("");}, [captions,file]);

  function edit(next:Cue[]) {
    setDraft(next);
    setMessage("");
    setError("");
  }
  async function read(srt?: File) {
    if (rows.length && !window.confirm("生成新的字幕草稿？保存后才会替换已应用字幕。")) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    onBusy?.(true);
    setError("");
    setMessage("");
    try {
      let next:Cue[], source:string;
      if (srt) {
        if (srt.size > 2_000_000) throw new Error("请选择 2 MB 以内的 UTF-8 SRT 文件");
        next = parseSrt(new TextDecoder("utf-8",{fatal:true}).decode(await srt.arrayBuffer()));
        source = "已读取 SRT";
      } else {
        const res = await fetch("/api/transcribe",{method:"POST",body:file,signal:controller.signal});
        const body = await res.json().catch(()=>null);
        if (!res.ok || !Array.isArray(body?.captions) || !body.captions.length) {
          throw new Error(body?.error || (res.status === 409 ? "服务繁忙，请稍后再试" : "识别失败，请稍后重试"));
        }
        next = body.captions;
        source = "识别引擎：" + body.engine;
      }
      if (controller.signal.aborted) return;
      edit(validate(next,duration));
      setMessage(source + " · 请校对后保存");
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "字幕读取失败");
    } finally {setBusy(false); onBusy?.(false);}
  }
  function save() {
    try {
      const next = validate(rows,duration);
      if (JSON.stringify(next).length > 450000) throw new Error("字幕过长，请分批剪辑");
      onChange(next);
      setDraft(null);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "保存失败"); }
  }

  return <details open className="border-t border-white/10 p-5 text-sm">
    <summary className="cursor-pointer">字幕 · {captions.length} 条已应用{draft ? " · 草稿未保存" : ""}</summary>
    <fieldset disabled={disabled || busy} className="mt-3 min-w-0 space-y-3">
      <p className="text-xs text-zinc-400">按原片秒数编辑，下载的 SRT 使用原片时间。识别普通话将上传原片，建议逐句校对。</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={()=>void read()}>识别普通话</button>
        <input type="file" hidden ref={picker} accept=".srt" onChange={e=>{
          const f=e.target.files?.[0]; e.target.value=""; if (f) void read(f);
        }}/>
        <button type="button" className={button} onClick={()=>picker.current?.click()}>导入 SRT</button>
        <button type="button" className={button} disabled={!captions.length || draft!==null}
          onClick={()=>downloadSrt(captions)}>下载原片 SRT</button>
      </div>
      {busy && <p role="status">正在识别字幕…</p>}
      {message && <p className="text-xs text-zinc-300">{message}</p>}
      {!!rows.length && <div className="max-h-72 space-y-2 overflow-y-auto">
        {rows.map((row,i) => {
          function update(patch:Partial<Cue>) {edit(rows.map((c,j)=>i===j ? {...c,...patch} : c));}
          return <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2 sm:grid-cols-[6rem_6rem_1fr_auto]">
            {(["start","end"] as const).map(k=><input key={k} type="number" min={0} max={duration} step={0.001}
              aria-label={"第 "+(i+1)+" 条"+(k==="start"?"开始":"结束")+"秒"}
              className={field} value={Number.isFinite(row[k]) ? row[k] : ""}
              onChange={e=>update({[k]:e.target.valueAsNumber})}/>)}
            <textarea className={field+" col-span-3 sm:col-span-1"} rows={1} maxLength={1000}
              aria-label={"第 "+(i+1)+" 条字幕"} placeholder="输入字幕" value={row.text}
              onChange={e=>update({text:e.target.value})}/>
            <button type="button" className={button+" col-start-3 row-start-1 sm:col-start-4"}
              onClick={()=>edit(rows.filter((_,j)=>j!==i))}>删除</button>
          </div>;
        })}
      </div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={()=>{
          const start=rows.at(-1)?.end ?? 0;
          if (!(start<duration)) return setError("请先缩短上一条字幕的结束时间");
          edit([...rows,{start,end:Math.min(start+2,duration),text:""}]);
        }}>添加字幕</button>
        {draft && <>
          <button type="button" className={button+" bg-[#ebe0cc] text-black"} onClick={save}>保存字幕</button>
          <button type="button" className={button} onClick={()=>{setDraft(null);setError("");setMessage("");}}>放弃草稿</button>
        </>}
      </div>
      {error && <p role="alert" className="text-red-300">{error}</p>}
    </fieldset>
  </details>;
}
