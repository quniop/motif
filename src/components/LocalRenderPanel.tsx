"use client";
import { MediaPlayer } from "./MediaPlayer";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Loader2,
  Play,
  Download,
  ServerOff,
  CheckCircle2,
  AlertTriangle,
  Upload,
  Columns2,
  RotateCcw,
} from "lucide-react";

/**
 * 本地执行端面板
 *
 * 为什么需要它：Hypit 需要 Chromium / ffmpeg / 本地进程，Cloudflare 边缘函数跑不了，
 * 真实出片必须落在用户机器上的执行端（默认 http://127.0.0.1:7788）。
 *
 * 这里做四件事：
 *  1. 探测执行端是否在线
 *  2. 上传参考视频 → 执行端按视频参数重写工程 → 渲染编码
 *  3. 把自然语言需求里的时长转成参数（"只保留前 12 秒"）
 *  4. 刷新页面后恢复未完成/已完成的任务，并支持原片与成片对比
 */

const EXECUTOR_BASE =
  (typeof window !== "undefined" && window.localStorage.getItem("motif_executor_base")) ||
  "http://127.0.0.1:7788";

const LAST_TASK_KEY = "motif_last_task";

type Health = { ok: boolean; hypit?: string; detail?: string } | null;

type Spec = { width: number; height: number; fps: number; duration: number };

type Task = {
  taskId: string;
  state: "queued" | "running" | "done" | "failed";
  phase: string;
  frames: number;
  totalFrames: number | null;
  progress: number | null;
  bytes: number;
  error: string | null;
  elapsedMs: number;
  videoUrl: string | null;
  log: string[];
  spec?: Spec | null;
};

/** 从自然语言里取时长："只保留前 12 秒" → 12；"半分钟" → 30 */
function parseDuration(text: string): number | null {
  if (!text) return null;
  const t = text.trim();
  const min = /(\d+(?:\.\d+)?)\s*(分钟|分钟版|min)/i.exec(t);
  if (min) return Math.round(Number(min[1]) * 60);
  if (/半分钟|30\s*秒/.test(t) && !/\d+\s*秒/.test(t.replace(/半分钟/g, ""))) {
    if (/半分钟/.test(t)) return 30;
  }
  const sec = /(\d+(?:\.\d+)?)\s*(秒|s\b)/i.exec(t);
  if (sec) return Number(sec[1]);
  return null;
}

/** 把毫秒说成人话："约 1 分 20 秒" */
function humanEta(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `约 ${s} 秒`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest === 0 ? `约 ${m} 分钟` : `约 ${m} 分 ${rest} 秒`;
}

/** 阶段的人话版本 */
function humanPhase(phase: string): string {
  const map: Record<string, string> = {
    queued: "排队中",
    prepare: "正在读取视频并生成工程",
    reset: "准备渲染环境",
    running: "正在渲染画面",
    encoding: "正在编码成片",
    done: "已完成",
    failed: "失败",
  };
  return map[phase] || phase;
}

export function LocalRenderPanel() {
  const [health, setHealth] = useState<Health>(null);
  const [checking, setChecking] = useState(false);
  const [task, setTask] = useState<Task | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [compare, setCompare] = useState(false);
  const [restored, setRestored] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const stopPolling = useCallback(() => {
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
  }, []);

  const checkHealth = useCallback(async () => {
    setChecking(true);
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(`${EXECUTOR_BASE}/health`, { signal: ctrl.signal });
      clearTimeout(t);
      const data = await res.json();
      setHealth({ ok: Boolean(data.ok), hypit: data.hypit, detail: data.service });
    } catch {
      setHealth({ ok: false, detail: "未连接" });
    } finally {
      setChecking(false);
    }
  }, []);

  const pollStatus = useCallback(
    async (taskId: string) => {
      try {
        const res = await fetch(`${EXECUTOR_BASE}/status/${taskId}`);
        if (!res.ok) throw new Error(`状态查询失败 HTTP ${res.status}`);
        const data: Task = await res.json();
        setTask(data);
        if (data.state === "done" || data.state === "failed") {
          stopPolling();
          if (data.state === "failed") localStorage.removeItem(LAST_TASK_KEY);
        } else {
          localStorage.setItem(LAST_TASK_KEY, JSON.stringify({ taskId }));
        }
      } catch (e) {
        stopPolling();
        setNotice(e instanceof Error ? e.message : "状态查询失败");
      }
    },
    [stopPolling]
  );

  const beginPolling = useCallback(
    (taskId: string) => {
      stopPolling();
      timer.current = setInterval(() => void pollStatus(taskId), 3000);
    },
    [pollStatus, stopPolling]
  );

  // 刷新后恢复上次任务：还在跑就继续轮询，已完成就直接展示
  useEffect(() => {
    void checkHealth();
    const saved = typeof window !== "undefined" ? localStorage.getItem(LAST_TASK_KEY) : null;
    if (saved) {
      try {
        const { taskId } = JSON.parse(saved);
        if (taskId) {
          setRestored(true);
          void pollStatus(taskId).then(() => beginPolling(taskId));
        }
      } catch {
        localStorage.removeItem(LAST_TASK_KEY);
      }
    }
    return () => stopPolling();
  }, [checkHealth, pollStatus, beginPolling, stopPolling]);

  const uploadAndRender = useCallback(
    async (file: File) => {
      setNotice(null);
      setTask(null);
      setUploading(true);
      setRestored(false);
      try {
        const seconds = parseDuration(instruction);
        const qs = seconds ? `?duration=${seconds}` : "";
        const res = await fetch(`${EXECUTOR_BASE}/upload${qs}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: file,
        });
        if (!res.ok) {
          const detail = await res.json().catch(() => ({}));
          throw new Error(detail.error || `上传失败 HTTP ${res.status}`);
        }
        const data = await res.json();
        localStorage.setItem(LAST_TASK_KEY, JSON.stringify({ taskId: data.taskId }));
        setTask({
          taskId: data.taskId,
          state: "queued",
          phase: "prepare",
          frames: 0,
          totalFrames: null,
          progress: null,
          bytes: 0,
          error: null,
          elapsedMs: 0,
          videoUrl: null,
          log: [],
        });
        beginPolling(data.taskId);
      } catch (e) {
        setNotice(
          e instanceof Error
            ? `${e.message}。请检查渲染引擎连接`
            : "上传失败"
        );
      } finally {
        setUploading(false);
      }
    },
    [beginPolling, instruction]
  );

  const startRender = useCallback(async () => {
    setNotice(null);
    setTask(null);
    setRestored(false);
    try {
      const res = await fetch(`${EXECUTOR_BASE}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error(`提交失败 HTTP ${res.status}`);
      const data = await res.json();
      localStorage.setItem(LAST_TASK_KEY, JSON.stringify({ taskId: data.taskId }));
      setTask({
        taskId: data.taskId,
        state: "queued",
        phase: "queued",
        frames: 0,
        totalFrames: null,
        progress: null,
        bytes: 0,
        error: null,
        elapsedMs: 0,
        videoUrl: null,
        log: [],
      });
      beginPolling(data.taskId);
    } catch (e) {
      setNotice(
        e instanceof Error
          ? `${e.message}。请检查渲染引擎连接`
          : "提交失败"
      );
    }
  }, [beginPolling]);

  const clearTask = useCallback(() => {
    stopPolling();
    localStorage.removeItem(LAST_TASK_KEY);
    setTask(null);
    setRestored(false);
    setCompare(false);
  }, [stopPolling]);

  const online = health?.ok === true;
  const running = task?.state === "queued" || task?.state === "running";
  const pct = task?.progress != null ? Math.round(task.progress * 100) : null;
  const wantedSeconds = parseDuration(instruction);

  return (
    <section aria-label="真实出片（本地执行端）" className="studio-surface rounded-2xl p-4">
      <div className="mb-3 flex items-center justify-between gap-3 text-[11px]">
        <span className="font-mono-tech uppercase tracking-wider text-[#a1a1a8]">
          本地渲染
        </span>
        <span className="flex items-center gap-1.5">
          {checking ? (
            <span className="text-[#8a8a93]">检测中…</span>
          ) : online ? (
            <>
              <CheckCircle2 className="size-3.5 text-[#7fb069]" aria-hidden="true" />
              <span className="text-[#7fb069]">已连接 127.0.0.1:7788</span>
            </>
          ) : (
            <>
              <ServerOff className="size-3.5 text-[#c97575]" aria-hidden="true" />
              <span className="text-[#c97575]">未连接</span>
            </>
          )}
        </span>
      </div>

      {!online && (
        <div className="rounded-xl border-l-2 border-[#eab308] bg-[#0b0b0d] px-3 py-2.5 text-[11.5px] leading-relaxed text-[#a1a1a8]">
          请连接本地渲染引擎。
          <details><summary>配置指南</summary>在渲染目录运行 <code>node executor.mjs</code> 后重新连接。</details>
          <button
            type="button"
            onClick={() => void checkHealth()}
            className="mx-1 underline underline-offset-4 text-[#ebe0cc]"
          >
            重试连接
          </button>
        </div>
      )}

      {online && (
        <div className="space-y-3">
          {/* 需求输入 */}
          <div className="space-y-1.5">
            <label
              htmlFor="motif-instruction"
              className="block text-[11px] text-[#8a8a93]"
            >
              想怎么改（可选）：说出时长，例如「只保留前 12 秒」
            </label>
            <div className="flex gap-2">
              <input
                id="motif-instruction"
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="只保留前 12 秒 / 做成 30 秒版本"
                className="min-w-0 flex-1 rounded-lg border border-white/12 bg-[#0b0b0d] px-3 py-1.5 text-[12px] text-[#f5f4f0] placeholder:text-[#5a5a62] focus:border-[#ebe0cc]/50 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void startRender()}
                disabled={running}
                className="shrink-0 rounded-lg border border-white/20 px-3 py-1.5 text-[12px] text-[#f5f4f0] hover:border-[#ebe0cc]/50 disabled:opacity-50"
              >
                用现有工程出片
              </button>
            </div>
            {instruction.trim() && (
              <p className="text-[10.5px] text-[#7fb069]">
                {wantedSeconds
                  ? `已解析：成片时长 ${wantedSeconds} 秒（上传时生效）`
                  : "没识别出时长，将按视频原长处理"}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadAndRender(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={running || uploading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#ebe0cc] px-3 py-1.5 text-[12px] font-medium text-[#0b0b0d] transition-opacity disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="size-3.5" aria-hidden="true" />
              )}
              {uploading ? "上传中…" : "上传参考视频并出片"}
            </button>

            {task?.state === "done" && task.videoUrl && (
              <>
                <button
                  type="button"
                  onClick={() => setCompare((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-[12px] text-[#f5f4f0] hover:border-[#ebe0cc]/50"
                >
                  <Columns2 className="size-3.5" aria-hidden="true" />
                  {compare ? "收起对比" : "原片 / 成片对比"}
                </button>
                <a
                  href={`${EXECUTOR_BASE}${task.videoUrl}`}
                  download={`motif-${task.taskId}.mp4`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-[12px] text-[#f5f4f0] hover:border-[#ebe0cc]/50"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  下载 mp4
                </a>
              </>
            )}

            {task && (
              <button
                type="button"
                onClick={clearTask}
                className="inline-flex items-center gap-1 text-[11px] text-[#6e6e76] hover:text-[#a1a1a8]"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                清空
              </button>
            )}
          </div>

          {restored && task && (
            <p className="text-[10.5px] text-[#8a8a93]">
              已恢复上次任务（刷新不会丢）
            </p>
          )}

          {task && (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-[11.5px] text-[#f5f4f0]">
                  {humanPhase(task.phase)}
                  {pct != null && task.state !== "done" ? ` · ${pct}%` : ""}
                  {task.phase === "running" && pct != null && pct > 5 && task.elapsedMs > 0 ? (
                    <span className="text-[#8a8a93]">
                      {" · 还要"}
                      {humanEta((task.elapsedMs / pct) * (100 - pct))}
                    </span>
                  ) : null}
                  {task.phase === "encoding" ? (
                    <span className="text-[#8a8a93]"> · 这一步约 20 秒</span>
                  ) : null}
                </span>
                {task.spec && (
                  <span className="font-mono-tech text-[10.5px] text-[#7fb069]">
                    {task.spec.width}×{task.spec.height} · {task.spec.duration}s · {task.spec.fps}fps
                  </span>
                )}
                <span className="font-mono-tech text-[10.5px] text-[#5a5a62]">
                  已渲染 {task.frames}
                  {task.totalFrames ? `/${task.totalFrames}` : ""} 帧 · 用时{" "}
                  {Math.round(task.elapsedMs / 1000)}s
                </span>
              </div>
            </div>
          )}

          {task && task.state !== "failed" && (
            <div className="h-1 overflow-hidden rounded-full bg-[#0b0b0d]">
              <div
                className="h-full bg-[#ebe0cc] transition-[width] duration-300"
                style={{ width: `${pct ?? (task.frames ? 4 : 2)}%` }}
              />
            </div>
          )}

          {task?.state === "failed" && (
            <div className="flex items-start gap-2 rounded-xl border-l-2 border-[#c97575] bg-[#0b0b0d] px-3 py-2.5 text-[11.5px] text-[#c97575]">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>{task.error || "渲染失败"}</span>
            </div>
          )}

          {notice && <p className="text-[11.5px] text-[#c97575]">{notice}</p>}

          {task?.state === "done" && task.videoUrl && !compare && (
            <div className="overflow-hidden rounded-xl bg-black ring-1 ring-white/10">
              {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
              <MediaPlayer
                key={task.videoUrl}
                src={`${EXECUTOR_BASE}${task.videoUrl}`}

                playsInline
                className="max-h-[420px] w-full"
              />
            </div>
          )}

          {task?.state === "done" && task.videoUrl && compare && (
            <div className="grid gap-2 sm:grid-cols-2">
              <figure className="overflow-hidden rounded-xl bg-black ring-1 ring-white/10">
                <figcaption className="border-b border-white/10 px-2 py-1 text-[10.5px] text-[#8a8a93]">
                  原片（上传的参考视频）
                </figcaption>
                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                <MediaPlayer
                  key={`src-${task.taskId}`}
                  src={`${EXECUTOR_BASE}/source?v=${task.taskId}`}

                  playsInline
                  className="max-h-[380px] w-full"
                />
              </figure>
              <figure className="overflow-hidden rounded-xl bg-black ring-1 ring-[#ebe0cc]/30">
                <figcaption className="border-b border-white/10 px-2 py-1 text-[10.5px] text-[#ebe0cc]">
                  导出成片
                </figcaption>
                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                <MediaPlayer
                  key={`out-${task.taskId}`}
                  src={`${EXECUTOR_BASE}${task.videoUrl}`}

                  playsInline
                  className="max-h-[380px] w-full"
                />
              </figure>
            </div>
          )}

          <p className="text-[10.5px] leading-relaxed text-[#6e6e76]">
            原片与成片可能存在少量时间偏差。
          </p>
        </div>
      )}
    </section>
  );
}
