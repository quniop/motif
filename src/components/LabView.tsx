"use client";

import { useEffect, useRef, useState } from "react";
import { runComplianceGate } from "@/lib/compliance";
import { searchCorpus } from "@/lib/search";
import { clearCalls, loadCalls, summarizeCalls, type CallSummary } from "@/lib/call-log";
import type { CreativeDNA, EvalReport, ShowcasePair } from "@/lib/types";
import { Pause, Play, RotateCcw } from "lucide-react";

interface LabViewProps {
  corpus: CreativeDNA[];
  pairs: ShowcasePair[];
  evalReport: EvalReport;
}

function LabDualPlayer({ pair }: { pair: ShowcasePair }) {
  const leftRef = useRef<HTMLVideoElement | null>(null);
  const rightRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [showSvml, setShowSvml] = useState(false);

  const toggleSync = () => {
    const l = leftRef.current;
    const r = rightRef.current;
    if (!l || !r) return;
    if (playing) {
      l.pause();
      r.pause();
      setPlaying(false);
    } else {
      const t = Math.min(l.currentTime, r.currentTime);
      l.currentTime = t;
      r.currentTime = t;
      Promise.all([l.play(), r.play()])
        .then(() => setPlaying(true))
        .catch(() => {});
    }
  };

  const restart = () => {
    const l = leftRef.current;
    const r = rightRef.current;
    if (!l || !r) return;
    l.currentTime = 0;
    r.currentTime = 0;
    Promise.all([l.play(), r.play()])
      .then(() => setPlaying(true))
      .catch(() => {});
  };

  return (
    <article className="studio-surface rounded-2xl p-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/8 pb-4">
        <div>
          <span className="font-mono-tech text-[10.5px] uppercase tracking-wider text-[#ebe0cc]">
            {pair.pair_id} · 程序化渲染（SVML）· 未调用视频模型
          </span>
          <h3 className="mt-1 text-[16px] font-semibold text-[#f5f4f0]">{pair.title}</h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleSync}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#ebe0cc] px-3.5 text-[12px] font-semibold text-[#111113]"
          >
            {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5 fill-current" />}
            {playing ? "同步暂停" : "同步对比播放"}
          </button>
          <button
            type="button"
            onClick={restart}
            aria-label="重播"
            className="inline-flex size-8 items-center justify-center rounded-lg border border-white/12 text-[#a1a1a8] hover:text-[#f5f4f0]"
          >
            <RotateCcw className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-4 grid items-start gap-6 md:grid-cols-[1.05fr_1fr]">
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#0b0b0d] p-3">
          <div className="space-y-1.5">
            <div className="flex justify-between font-mono-tech text-[10px] text-[#8a8a93]">
              <span>ORIGINAL</span>
              <span>{pair.source_shot_count} 个镜头</span>
            </div>
            <div className="overflow-hidden rounded-lg bg-black" style={{ aspectRatio: "9 / 16" }}>
              <video
                ref={leftRef}
                src={pair.source_video_url}
                poster={pair.source_poster_url}
                muted
                playsInline
                preload="none"
                onEnded={() => setPlaying(false)}
                className="h-full w-full object-cover"
              />
            </div>
            <p className="truncate text-[11.5px] text-[#a1a1a8]">{pair.source_title}</p>
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between font-mono-tech text-[10px] text-[#ebe0cc]">
              <span>改编版本</span>
              <span>{pair.variant_shot_count} 个镜头</span>
            </div>
            <div className="overflow-hidden rounded-lg bg-black ring-1 ring-[#ebe0cc]/30" style={{ aspectRatio: "9 / 16" }}>
              <video
                ref={rightRef}
                src={pair.variant_video_url}
                poster={pair.variant_poster_url}
                muted
                playsInline
                preload="none"
                onEnded={() => setPlaying(false)}
                className="h-full w-full object-cover"
              />
            </div>
            <p className="truncate text-[11.5px] font-medium text-[#f5f4f0]">{pair.variant_title}</p>
          </div>
        </div>

        <div className="flex flex-col justify-between space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-[#0b0b0d] p-3">
              <div className="text-[10.5px] text-[#6e6e76]">渲染耗时（实测）</div>
              <div className="font-mono-tech mt-1 text-[18px] font-semibold text-[#f5f4f0]">
                {pair.render_telemetry.render_elapsed_sec}s
              </div>
            </div>
            <div className="rounded-xl bg-[#0b0b0d] p-3">
              <div className="text-[10.5px] text-[#6e6e76]">模型成本</div>
              <div className="font-mono-tech mt-1 text-[15px] font-semibold text-[#a1a1a8]">
                未产生
              </div>
            </div>
          </div>

          <div className="rounded-xl border-l-2 border-[#eab308] bg-[#0b0b0d] px-3 py-2.5 text-[11.5px] leading-relaxed text-[#a1a1a8]">
            该成片由 SVML 程序化渲染（Canvas 逐帧绘制 + 编码）生成，<strong className="text-[#f5f4f0]">不是视频生成模型的输出</strong>。
            镜头数相同来自同一份编排表，因此不构成「切镜对齐率」证据——该项指标已从台账移除。
          </div>

          <dl className="divide-y divide-white/8 text-[12px]">
            <div className="py-2.5">
              <dt className="text-[10.5px] uppercase text-[#6e6e76]">保留维度</dt>
              <dd className="mt-1 text-[#f5f4f0]">{pair.kept_dimensions.join(" · ")}</dd>
            </div>
            <div className="py-2.5">
              <dt className="text-[10.5px] uppercase text-[#6e6e76]">重构维度</dt>
              <dd className="mt-1 text-[#a1a1a8]">{pair.reconstructed_dimensions.join(" · ")}</dd>
            </div>
            <div className="py-2.5">
              <dt className="text-[10.5px] uppercase text-[#6e6e76]">版权边界</dt>
              <dd className="mt-1 leading-relaxed text-[#a1a1a8]">{pair.copyright_boundary}</dd>
            </div>
          </dl>

          <div className="flex items-center justify-between pt-1 text-[11.5px]">
            <span className="font-mono-tech text-[#8a8a93]">画面编排脚本</span>
            <button
              type="button"
              onClick={() => setShowSvml((s) => !s)}
              className="text-[#ebe0cc] underline underline-offset-4"
            >
              {showSvml ? "收起脚本" : "查看脚本"}
            </button>
          </div>
        </div>
      </div>

      {showSvml && (
        <pre className="motif-scroll-pane font-mono-tech mt-4 max-h-[220px] rounded-xl bg-[#0b0b0d] p-4 text-[10.5px] text-[#a1a1a8]">
          {pair.svml_source}
        </pre>
      )}
    </article>
  );
}

function StatusPill({ status }: { status: "measured" | "not_measured" }) {
  return (
    <span
      className={`font-mono-tech rounded px-1.5 py-0.5 text-[10px] ${
        status === "measured"
          ? "bg-[#34d399]/12 text-[#34d399]"
          : "bg-white/8 text-[#8a8a93]"
      }`}
    >
      {status === "measured" ? "已测量" : "未评测"}
    </span>
  );
}

export function LabView({ corpus, pairs, evalReport }: LabViewProps) {
  const [sandboxQuery, setSandboxQuery] = useState("显白美妆口红种草视频怎么拍");
  const [sandboxScript, setSandboxScript] = useState(
    "全网第一效率神器，100%有效帮你永久免费包过秋招！"
  );
  const [calls, setCalls] = useState<CallSummary | null>(null);

  useEffect(() => {
    setCalls(summarizeCalls(loadCalls()));
  }, []);

  const oodTestRes = searchCorpus(corpus, { query: sandboxQuery });
  const complianceTestRes = runComplianceGate(
    [
      {
        stage: "Hook",
        label_zh: "开头抓人",
        start_sec: 0,
        end_sec: 3,
        visual_direction: "测试画面",
        new_transcript: sandboxScript,
        kept_skeleton: "测试骨架",
        changed_elements: ["测试"],
      },
    ],
    ""
  );

  const measured = evalReport.metrics.filter((x) => x.status === "measured");
  const notMeasured = evalReport.metrics.filter((x) => x.status === "not_measured");

  return (
    <div className="mt-10 space-y-9">
      <header className="border-b border-white/8 pb-6">
        <p className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#ebe0cc]">
          MOTIF LAB
        </p>
        <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.025em] text-[#f5f4f0] md:text-[34px]">
          评测结果与案例
        </h1>
        <p className="mt-2 max-w-3xl text-[13.5px] leading-relaxed text-[#a1a1a8]">
          查看哪些功能已经测过、用了多少样本，也可以输入自己的文案试一试。
        </p>
        <details className="mt-3 text-xs text-zinc-400">
          <summary className="cursor-pointer">评测版本 · {evalReport.generated_at}</summary>
          <p className="mt-2 break-all">运行编号：{evalReport.run_id} · 代码版本：{evalReport.git_sha}</p>
        </details>
      </header>

      {/* 01 样本库 */}
      <section aria-label="样本库构成" className="studio-surface rounded-2xl p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/8 pb-3.5">
          <h2 className="text-[16px] font-semibold text-[#f5f4f0]">01 · 评测样本</h2>
          <span className="font-mono-tech text-[11px] text-[#ebe0cc]">共 {evalReport.corpus.total} 条</span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { label: "真实采集", value: evalReport.corpus.real_collected, hint: "本阶段未采集" },
            { label: "授权 / 自制", value: evalReport.corpus.licensed, hint: "本阶段未采集" },
            { label: "合成控制组", value: evalReport.corpus.synthetic_control, hint: "仅验证流程" },
            { label: "合计", value: evalReport.corpus.total, hint: "" },
          ].map((it) => (
            <div key={it.label} className="rounded-xl bg-[#0b0b0d] p-4">
              <div className="text-[11.5px] text-[#8a8a93]">{it.label}</div>
              <div className="font-mono-tech mt-1.5 text-[26px] font-semibold text-[#f5f4f0]">
                {it.value}
              </div>
              {it.hint && <div className="mt-1 text-[10.5px] text-[#6e6e76]">{it.hint}</div>}
            </div>
          ))}
        </div>

        <p className="mt-4 text-xs leading-relaxed text-zinc-400">
          其中 {evalReport.corpus.synthetic_control} 条为自制对照短片。镜头切点来自画面检测，未采集真实观众的互动数据，不用于预测广告效果。
        </p>
      </section>

      {/* 02 评测指标 */}
      <section aria-label="评测指标" className="space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[18px] font-semibold text-[#f5f4f0]">02 · 评测指标</h2>
          <span className="font-mono-tech text-[11px] text-[#6e6e76]">
            已测量 {measured.length} 项 · 未评测 {notMeasured.length} 项
          </span>
        </div>

        {evalReport.metrics.length > 0 && <div aria-label="已测量指标占比" className="h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-[#ebe0cc]" style={{width:100*measured.length/evalReport.metrics.length+"%"}}/>
        </div>}
        <div className="studio-surface overflow-x-auto rounded-2xl">
          <table className="w-full min-w-[720px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-white/12 text-[11px] text-[#8a8a93]">
                <th className="px-5 py-3">指标</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3">值</th>
                <th className="px-4 py-3">样本量</th>
                <th className="px-5 py-3">计算方式 / 缺失原因</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {evalReport.metrics.map((m) => (
                <tr key={m.id} className="align-top">
                  <td className="px-5 py-3.5 text-[#f5f4f0]">{m.label}</td>
                  <td className="px-4 py-3.5">
                    <StatusPill status={m.status} />
                  </td>
                  <td className="font-mono-tech px-4 py-3.5 text-[#f5f4f0]">
                    {m.status === "measured" && m.value !== null
                      ? `${m.value}${m.unit || ""}`
                      : "—"}
                  </td>
                  <td className="font-mono-tech px-4 py-3.5 text-[#a1a1a8]">
                    {m.n === null ? "—" : m.n}
                  </td>
                  <td className="px-5 py-3.5 text-[11.5px] leading-relaxed text-[#8a8a93]">
                    {m.method}
                    {m.status === "not_measured" && m.reason && (
                      <span className="mt-1 block text-[#eab308]">缺：{m.reason}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="studio-surface rounded-2xl p-5">
          <h3 className="text-[13.5px] font-semibold text-[#f5f4f0]">待补充的评测</h3>
          <ul className="mt-3 space-y-2 text-[12px] text-[#a1a1a8]">
            {evalReport.pending.map((p) => (
              <li key={p.id} className="flex flex-col gap-0.5 border-l-2 border-white/10 pl-3">
                <span className="text-[#f5f4f0]">{p.label}</span>
                <span className="text-[11.5px] text-[#6e6e76]">依赖：{p.blocked_by}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11.5px] leading-relaxed text-[#6e6e76]">
            {evalReport.notes.join(" ")}
          </p>
        </div>
      </section>

      {/* 03 调用凭证 */}
      <section aria-label="本地调用凭证" className="studio-surface rounded-2xl p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/8 pb-3.5">
          <h2 className="text-[16px] font-semibold text-[#f5f4f0]">03 · 本机运行记录</h2>
          <button
            type="button"
            onClick={() => {
              clearCalls();
              window.dispatchEvent(new Event("motif:metrics-cleared"));
              setCalls(summarizeCalls([]));
            }}
            className="text-[11.5px] text-[#6e6e76] hover:text-[#f5f4f0]"
          >
            清空记录
          </button>
        </div>

        <p className="mt-3 text-[12px] leading-relaxed text-[#8a8a93]">
          这里包含模板和规则处理记录，因此总数可能高于模型请求数。记录只保存在当前浏览器，不含视频、密钥或提示词正文。
        </p>

        {calls && calls.total > 0 ? (
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              { label: "总记录", value: String(calls.total) },
              { label: "成功", value: String(calls.ok) },
              { label: "失败", value: String(calls.failed) },
              { label: "模板处理", value: String(calls.template) },
              { label: "中位耗时", value: calls.medianLatencyMs !== null ? `${calls.medianLatencyMs}ms` : "—" },
            ].map((it) => (
              <div key={it.label} className="rounded-xl bg-[#0b0b0d] p-3.5">
                <div className="text-[10.5px] text-[#6e6e76]">{it.label}</div>
                <div className="font-mono-tech mt-1 text-[20px] font-semibold text-[#f5f4f0]">
                  {it.value}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-white/8 bg-[#0b0b0d] px-4 py-6 text-center text-[12px] text-[#6e6e76]">
            本机还没有调用记录。上传一条视频或生成一次方案后，这里会出现真实的调用凭证。
          </div>
        )}
      </section>

      {/* 04 沙盒 */}
      <section aria-label="搜索与文案测试" className="space-y-4">
        <h2 className="text-[18px] font-semibold text-[#f5f4f0]">04 · 搜索与文案测试</h2>
        <p className="max-w-3xl text-[12.5px] leading-relaxed text-[#8a8a93]">
          修改下方文字，实时查看搜索匹配和风险提示。这里的试用不会计入评测结果。
        </p>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="studio-surface space-y-3 rounded-2xl p-5 text-[12.5px]">
            <div className="font-semibold text-[#f5f4f0]">灵感库搜索范围</div>
            <input
              type="text"
              aria-label="试搜关键词"
              value={sandboxQuery}
              onChange={(e) => setSandboxQuery(e.target.value)}
              className="h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[#f5f4f0]"
            />
            <div className="flex flex-wrap gap-2 text-[11px]">
              {["显白美妆口红种草视频怎么拍", "柯基幼犬猫粮测评", "新能源汽车百公里加速"].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setSandboxQuery(q)}
                  className="rounded-md border border-white/10 px-2.5 py-1 text-[#a1a1a8] hover:text-[#f5f4f0]"
                >
                  {q}
                </button>
              ))}
            </div>
            <div
              className={`rounded-xl border-l-2 bg-[#0b0b0d] p-3 text-[12px] ${
                oodTestRes.refused ? "border-[#34d399]" : "border-[#ebe0cc]"
              }`}
            >
              {oodTestRes.refused ? (
                <span className="text-[#34d399]">暂无匹配：{oodTestRes.refusal_reason}</span>
              ) : (
                <span className="text-[#ebe0cc]">找到 {oodTestRes.results.length} 条参考</span>
              )}
            </div>
          </div>

          <div className="studio-surface space-y-3 rounded-2xl p-5 text-[12.5px]">
            <div className="font-semibold text-[#f5f4f0]">广告文案用词检查</div>
            <textarea
              rows={2}
              aria-label="测试口播台词合规性"
              value={sandboxScript}
              onChange={(e) => setSandboxScript(e.target.value)}
              className="w-full rounded-lg border border-white/14 bg-[#0b0b0d] p-2.5 text-[#f5f4f0]"
            />
            <div
              className={`rounded-xl border-l-2 bg-[#0b0b0d] p-3 text-[12px] ${
                complianceTestRes.passed ? "border-[#34d399]" : "border-[#f87171]"
              }`}
            >
              {complianceTestRes.passed ? (
                <span className="text-[#34d399]">未发现词库内的高风险用语</span>
              ) : (
                <div className="space-y-1 text-[#f87171]">
                  <div>建议检查以下用语（共 {complianceTestRes.issues.length} 项）：</div>
                  {complianceTestRes.issues.map((i, idx) => (
                    <div key={idx} className="text-[11px] text-[#a1a1a8]">
                      · {i.term} → 建议：{i.suggestion}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 05 渲染演示 */}
      <section aria-label="原片与改编对照" className="space-y-5">
        <h2 className="text-[18px] font-semibold text-[#f5f4f0]">05 · 原片与改编对照</h2>
        <p className="max-w-3xl text-[12.5px] leading-relaxed text-[#8a8a93]">
          同步播放下方 {pairs.length} 组片子，对比改写分镜后的节奏变化。成片使用脚本绘制，不是模型生成的视频。
        </p>
        <div className="space-y-6">
          {pairs.map((p) => (
            <LabDualPlayer key={p.pair_id} pair={p} />
          ))}
        </div>
      </section>
    </div>
  );
}
