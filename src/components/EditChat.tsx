"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, ArrowUpRight, Check, LoaderCircle, RotateCcw, Sparkles, Undo2 } from "lucide-react";
import { recordCall } from "@/lib/call-log";
import type { Analysis } from "@/lib/video-analysis";
import type { BrowserSceneScanResult } from "@/lib/browser-scene-detect";
import {
  lengthOf, parseLocal, revise, toneNames, total,
  type Edit, type Plan, type Revision,
} from "@/lib/cut-project";
import css from "./EditChat.module.css";

type Props = {
  plan: Plan;
  history: Revision[];
  index: number;
  analysis?: Analysis;
  scan: BrowserSceneScanResult;
  disabled: boolean;
  commit: (revision: Revision) => void;
  undo: () => void;
  onBusy: (message: string) => void;
  initialPrompt?: string;
};

type Turn =
  | { state: "loading"; prompt: string }
  | { state: "error"; prompt: string; message: string }
  | { state: "review"; prompt: string; revision: Revision; steps: string[] };

const seconds = (plan: Plan) => Number(lengthOf(plan).toFixed(2)) + " 秒";

function changes(before: Plan, after: Plan) {
  return [
    ["时长", seconds(before), seconds(after)],
    ["镜头", before.clips.length + " 个", after.clips.length + " 个"],
    ["倍速", before.speed + "×", after.speed + "×"],
    ["色调", toneNames[before.tone], toneNames[after.tone]],
    ["音频", before.mute ? "静音" : "原声", after.mute ? "静音" : "原声"],
  ].filter(([,a,b]) => a !== b);
}

function suggestions(plan: Plan) {
  const options: string[] = [];
  const duration = lengthOf(plan);
  if (duration > 10) options.push("保留前 10 秒");
  else if (duration > 1.2) options.push("去掉后 1 秒");
  if (plan.clips.length > 1) options.push("删除第 " + plan.clips[1].id + " 段");
  if (total(plan.clips) >= 22.5 && plan.speed !== 1.5) {
    options.push("先调成 1.5 倍速，再保留前 15 秒");
  } else {
    options.push(plan.tone === "warm" ? "恢复原色" : "改成暖色");
  }
  options.push(plan.mute ? "恢复声音" : "全片静音");
  return options;
}

export function EditChat({
  plan, history, index, analysis, scan, disabled, commit, undo, onBusy, initialPrompt,
}: Props) {
  const [text, setText] = useState(initialPrompt ?? "");
  const [turn, setTurn] = useState<Turn>();
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const applied = history.slice(0, index + 1);
  const previous = history[index - 1]?.plan;
  const busy = turn?.state === "loading";
  const pending = turn?.state === "review";

  // Pending plans must never cross a project switch, manual edit or history jump.
  useEffect(() => {
    setTurn(undefined);
    return () => {
      request.current?.abort();
    };
  }, [plan, index, scan]);
  useEffect(() => setText(initialPrompt ?? ""), [scan, initialPrompt]);
  useEffect(() => {
    const box = thread.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [index, turn, scan]);

  function cancel() {
    request.current?.abort();
    setText(turn?.prompt ?? "");
    setTurn(undefined);
    requestAnimationFrame(() => input.current?.focus());
  }

  async function submit(value: string) {
    const prompt = value.trim();
    if (disabled || request.current || !prompt || pending) return;
    const local = parseLocal(prompt, plan.speed);
    const controller = new AbortController();
    setText("");
    try {
      let actions: Edit[];
      let model: string | undefined;
      if (local) {
        actions = [local];
      } else {
        request.current = controller;
        setTurn({ state: "loading", prompt });
        onBusy("正在生成剪辑方案…");
        const response = await fetch("/api/edit-plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            multi: true, instruction: prompt, clips: plan.clips, speed: plan.speed,
            tone: plan.tone, mute: plan.mute,
            history: applied.slice(-8).map(r => r.prompt ? r.prompt + " → " + r.label : r.label),
            analysis: analysis ? { ...analysis, windows: scan.windows } : undefined,
          }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(32000)]),
        });
        const data = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (data?.trace) recordCall(data.trace);
        if (!response.ok || !Array.isArray(data?.actions) || !data.actions.length || data.actions.length > 8) {
          throw new Error(typeof data?.error === "string" ? data.error : "剪辑服务暂时不可用");
        }
        model = data.model_used;
        actions = data.actions;
      }
      const steps: string[] = [];
      let next = plan;
      for (const action of actions) {
        const revision = revise(next, action);
        next = revision.plan;
        steps.push(revision.label);
      }
      if (!changes(plan, next).length) throw new Error("当前版本已经是这个效果");
      setTurn({ state: "review", prompt, steps,
        revision: { prompt, plan: next, label: steps.join(" → "), model },
      });
    } catch (e) {
      if (controller.signal.aborted) return;
      const message = e instanceof TypeError ? "暂时连不上剪辑服务" :
        e instanceof Error && e.name === "TimeoutError" ? "生成方案超时" :
        e instanceof Error ? e.message : "没有生成可用的剪辑方案";
      setTurn({ state: "error", prompt, message });
    } finally {
      if (request.current === controller) {
        request.current = null;
        onBusy("");
      }
    }
  }

  return <section className={css.chat} aria-label="对话剪辑">
    <header className={css.header}>
      <Sparkles size={15} aria-hidden />
      <strong>剪辑助手</strong>
      <button type="button" disabled={!previous || disabled || !!turn} onClick={undo}>
        <Undo2 size={13} aria-hidden /> 撤销
      </button>
    </header>

    <div ref={thread} className={css.thread} role="log" aria-label="剪辑对话" aria-live="polite">
      {index === 0 && !turn && <div className={css.intro}>
        <strong>想怎么剪这条视频？</strong>
        <p>当前有 {plan.clips.length} 个镜头，共 {seconds(plan)}。说说你想改哪里，我会先列出方案，等你确认后再应用。</p>
      </div>}
      {applied.slice(1).map((revision, i) => (
        <div key={i} className={css.exchange}>
          {revision.prompt && <p className={css.user}>{revision.prompt}</p>}
          <div className={css.saved} title={revision.model}>
            <div><Check size={12} /> 已应用 · 版本 {i + 2} · {seconds(revision.plan)}</div>
            <p>{revision.label}</p>
          </div>
        </div>
      ))}
      {turn && <p className={css.user}>{turn.prompt}</p>}
      {busy && <div className={css.row}>
        <LoaderCircle className={css.spinner} size={14} /> 正在规划步骤…
        <button type="button" onClick={cancel}>停止生成</button>
      </div>}
      {turn?.state === "error" && <div className={css.error}>
        <p role="alert">{turn.message}</p>
        <p>未改动当前版本。指定秒数裁剪或按编号删镜头可在本地完成。</p>
        <div className={css.row}>
          <button type="button" disabled={disabled} onClick={() => void submit(turn.prompt)}><RotateCcw size={12} /> 重试</button>
          <button type="button" onClick={cancel}>修改指令</button>
        </div>
      </div>}
      {turn?.state === "review" && <div className={css.review}>
        <div className={css.row}>
          <strong>待确认 · {turn.steps.length} 步</strong>
          <span title={turn.revision.model}>{turn.revision.model ? "模型方案" : "本地指令"}</span>
        </div>
        <ol>
          {turn.steps.map((step, i) => <li key={i}>{step}</li>)}
        </ol>
        <div className={css.diff} aria-label="修改前后对比">
          {changes(plan, turn.revision.plan).map(([key, before, after]) =>
            <div key={key}><span>{key}</span><span>{before}</span>→<strong>{after}</strong></div>
          )}
        </div>
        {index < history.length - 1 && <p className={css.warning}>确认将替换当前版本之后的修改。</p>}
        <div className={css.row}>
          <button type="button" className={css.primary} disabled={disabled}
            onClick={() => { commit(turn.revision); setTurn(undefined); }}>确认应用</button>
          <button type="button" onClick={cancel}>取消</button>
        </div>
      </div>}
      {!pending && !busy && <div className={css.suggestions}>
        {suggestions(plan).map(s => <button type="button" key={s} disabled={disabled} onClick={() => void submit(s)}>
          {s}<ArrowUpRight size={11} aria-hidden />
        </button>)}
      </div>}
    </div>

    <form className={css.composer} onSubmit={e => { e.preventDefault(); void submit(text); }}>
      <textarea ref={input} aria-label="剪辑指令" rows={2} maxLength={800}
        value={text} disabled={disabled || busy || pending}
        onChange={e => setText(e.target.value)}
        placeholder={pending ? "请确认或取消上方方案" : "说说你想改哪里…"}
        onKeyDown={e => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            void submit(text);
          }
        }} />
      <div className={css.row}>
        <span>回车发送 · Shift + 回车换行</span>
        <button type="submit" aria-label="发送指令" className={css.primary}
          disabled={disabled || busy || pending || !text.trim()}><ArrowUp size={15} /></button>
      </div>
    </form>
  </section>;
}
