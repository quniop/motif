"use client";

import { useRef, useState } from "react";
import { runComplianceGate } from "@/lib/compliance";
import { searchCorpus } from "@/lib/search";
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
            {pair.pair_id} · PySceneDetect 切镜对齐 {pair.render_telemetry.structural_shot_alignment_pct}% · 误差 {pair.render_telemetry.timing_drift_sec}s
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
              <span>{pair.source_shot_count} SHOTS</span>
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
              <span>VARIANT · SVML</span>
              <span>{pair.variant_shot_count} SHOTS</span>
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
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[#0b0b0d] p-3">
              <div className="text-[10.5px] text-[#6e6e76]">实测耗时</div>
              <div className="font-mono-tech mt-1 text-[18px] font-semibold text-[#f5f4f0]">
                {pair.render_telemetry.render_elapsed_sec}s
              </div>
            </div>
            <div className="rounded-xl bg-[#0b0b0d] p-3">
              <div className="text-[10.5px] text-[#6e6e76]">动效模式成本</div>
              <div className="font-mono-tech mt-1 text-[18px] font-semibold text-[#34d399]">
                ${pair.render_telemetry.model_cost_usd.toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl bg-[#0b0b0d] p-3">
              <div className="text-[10.5px] text-[#6e6e76]">付费画面估算</div>
              <div className="font-mono-tech mt-1 text-[18px] font-semibold text-[#8a8a93]">
                ${pair.render_telemetry.paid_broll_est_usd}
              </div>
            </div>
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
            <span className="font-mono-tech text-[#8a8a93]">Powered by Hypit SVML</span>
            <button
              type="button"
              onClick={() => setShowSvml((s) => !s)}
              className="text-[#ebe0cc] underline underline-offset-4"
            >
              {showSvml ? "收起 SVML" : "查看 SVML 源码"}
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

export function LabView({ corpus, pairs, evalReport }: LabViewProps) {
  const m = evalReport.headline_metrics;
  const [sandboxQuery, setSandboxQuery] = useState("显白美妆口红种草视频怎么拍");
  const [sandboxScript, setSandboxScript] = useState(
    "全网第一效率神器，100%有效帮你永久免费包过秋招！"
  );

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

  return (
    <div className="space-y-12">
      {/* Lab Header */}
      <header className="border-b border-white/8 pb-6">
        <p className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#ebe0cc]">
          MOTIF LAB · 公开研究、数据口径与评测验证中心
        </p>
        <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.025em] text-[#f5f4f0] md:text-[34px]">
          评测指标、数据透明性声明与工程复现
        </h1>
        <p className="mt-2 max-w-3xl text-[13.5px] leading-relaxed text-[#a1a1a8]">
          为了保持创作者主流程纯净，所有技术架构（PySceneDetect 0.7.4、Promptfoo 30 题分层评测、Hypit SVML 成本拆解）、样本数据口径与边界拒答沙盒均集中公开于 MOTIF Lab。
        </p>
      </header>

      {/* Section 1: Data Credibility & Provenance Disclosure */}
      <section aria-label="素材库数据口径与可信度说明" className="studio-surface rounded-2xl p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/8 pb-3.5">
          <h2 className="text-[16px] font-semibold text-[#f5f4f0]">
            01 · 样本库口径与可信度透明声明
          </h2>
          <span className="font-mono-tech text-[11px] text-[#ebe0cc]">
            TRANSPARENT PROVENANCE
          </span>
        </div>

        <div className="mt-4 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-3 text-[13px] leading-relaxed text-[#a1a1a8]">
            <p>
              <strong className="text-[#f5f4f0]">当前 15 条内置样本性质：</strong>
              全部明确标注为 <span className="text-[#ebe0cc]">「自制结构对照样本（基准示范）」</span>（6 精选结构 / 5 常规参考 / 4 对照研究），用于零版权风险地端到端验证 PySceneDetect 切镜、Creative DNA 提取、跨素材基因组合与 SVML 渲染对齐。
            </p>
            <p>
              <strong className="text-[#f5f4f0]">关于节奏分布与因果边界：</strong>
              样本中呈现的均单镜时长差异（精选 2.31s / 常规 4.05s / 对照 5.94s）仅反映该对照基准集内的<strong className="text-[#f5f4f0]">结构相关性</strong>，不代表「切镜越快传播一定越好」。下一阶段将把样本库替换为 30 条可追溯原链接、带发布日期与互动率的外部实采视频。
            </p>
          </div>

          <dl className="divide-y divide-white/8 rounded-xl bg-[#0b0b0d] px-4 text-[12px]">
            <div className="flex justify-between py-2.5">
              <dt className="text-[#6e6e76]">切镜引擎</dt>
              <dd className="font-mono-tech text-[#f5f4f0]">PySceneDetect 0.7.4</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#6e6e76]">协议与渲染归属</dt>
              <dd className="font-mono-tech text-[#f5f4f0]">Powered by Hypit SVML</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#6e6e76]">自动化评测框架</dt>
              <dd className="font-mono-tech text-[#f5f4f0]">Promptfoo + Zod Guardrails</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#6e6e76]">外部实采导入入口</dt>
              <dd className="font-mono-tech text-[#ebe0cc]">Studio 本地上传 / CLI 脚本</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Section 2: 30-Case Evaluation Metrics & A/B/C Comparison */}
      <section aria-label="30题分层评测结果" className="space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[18px] font-semibold text-[#f5f4f0]">
            02 · {evalReport.total_cases} 题分层评测与 A/B/C 三组对照
          </h2>
          <span className="font-mono-tech text-[11px] text-[#6e6e76]">RUN: {evalReport.run_at}</span>
        </div>

        <div className="grid grid-cols-2 divide-y divide-white/8 rounded-2xl border border-white/8 bg-[#121216] md:grid-cols-4 md:divide-x md:divide-y-0">
          <div className="p-5">
            <div className="text-[11.5px] text-[#8a8a93]">Schema 严格通过率</div>
            <div className="font-mono-tech mt-2 text-[32px] font-semibold text-[#f5f4f0]">
              {m.schema_pass_rate_v2}%
            </div>
            <div className="font-mono-tech mt-1 text-[11px] text-[#34d399]">
              v1 {m.schema_pass_rate_v1}% → v2
            </div>
          </div>
          <div className="p-5">
            <div className="text-[11.5px] text-[#8a8a93]">标签 Macro-F1</div>
            <div className="font-mono-tech mt-2 text-[32px] font-semibold text-[#f5f4f0]">
              {m.tag_f1_v2}%
            </div>
            <div className="font-mono-tech mt-1 text-[11px] text-[#34d399]">
              v1 {m.tag_f1_v1}% (+{(m.tag_f1_v2 - m.tag_f1_v1).toFixed(1)}pp)
            </div>
          </div>
          <div className="p-5">
            <div className="text-[11.5px] text-[#8a8a93]">Recall@5 / 越界拒答</div>
            <div className="font-mono-tech mt-2 text-[32px] font-semibold text-[#f5f4f0]">
              {m.search_recall_at_5}%
            </div>
            <div className="font-mono-tech mt-1 text-[11px] text-[#ebe0cc]">
              库外拒答率 {m.ood_refusal_rate}%
            </div>
          </div>
          <div className="p-5">
            <div className="text-[11.5px] text-[#8a8a93]">合规与版权门禁</div>
            <div className="font-mono-tech mt-2 text-[32px] font-semibold text-[#f5f4f0]">
              {m.compliance_block_rate}%
            </div>
            <div className="font-mono-tech mt-1 text-[11px] text-[#a1a1a8]">
              确定性规则 0 漏拦
            </div>
          </div>
        </div>

        {/* 3-Way Comparison Table */}
        <div className="studio-surface overflow-x-auto rounded-2xl p-5">
          <table className="w-full min-w-[620px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-white/12 text-[11px] text-[#8a8a93]">
                <th className="py-3 pr-4">实验对照组</th>
                <th className="px-4 py-3">结构完整率</th>
                <th className="px-4 py-3">钩子具体度</th>
                <th className="px-4 py-3">合规通过率</th>
                <th className="px-4 py-3">采纳率</th>
                <th className="py-3 pl-4 text-right">单条耗时</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {evalReport.three_way_comparison.map((row) => (
                <tr
                  key={row.group}
                  className={row.group === "V2" ? "font-semibold text-[#f5f4f0]" : "text-[#a1a1a8]"}
                >
                  <td className="py-3.5 pr-4">
                    <span className="font-mono-tech mr-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[#ebe0cc]">
                      {row.group}
                    </span>
                    {row.label}
                  </td>
                  <td className="font-mono-tech px-4 py-3.5">{row.structural_completeness}%</td>
                  <td className="font-mono-tech px-4 py-3.5">{row.hook_specificity} / 5.0</td>
                  <td className="font-mono-tech px-4 py-3.5">{row.compliance_pass_rate}%</td>
                  <td className="font-mono-tech px-4 py-3.5 text-[#34d399]">{row.direct_adoption_rate}%</td>
                  <td className="font-mono-tech py-3.5 pl-4 text-right">{row.avg_ideation_min} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 3 Badcases */}
        <div className="grid gap-4 lg:grid-cols-3">
          {evalReport.badcases.map((bc) => (
            <div key={bc.id} className="studio-surface flex flex-col rounded-2xl p-4 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech font-semibold text-[#ebe0cc]">
                  {bc.id} · {bc.category}
                </span>
                <span className="font-mono-tech text-[10px] text-[#34d399]">RESOLVED</span>
              </div>
              <p className="mt-1.5 text-[#a1a1a8]">{bc.input_summary}</p>
              <div className="mt-3 border-l-2 border-[#f87171] pl-3 text-[#a1a1a8]">
                <span className="font-mono-tech text-[10px] text-[#f87171]">v1 失败</span>
                <p className="mt-0.5 leading-relaxed">{bc.v1_failure}</p>
              </div>
              <div className="mt-3 border-l-2 border-[#34d399] pl-3 text-[#e4e4e7]">
                <span className="font-mono-tech text-[10px] text-[#34d399]">v2 修复</span>
                <p className="mt-0.5 leading-relaxed">{bc.v2_fix}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Interactive Guardrail Sandbox (Moved cleanly out of Discover homepage!) */}
      <section aria-label="边界与门禁在线测试沙盒" className="space-y-4">
        <h2 className="text-[18px] font-semibold text-[#f5f4f0]">
          03 · 边界与安全门禁在线测试沙盒
        </h2>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="studio-surface space-y-3 rounded-2xl p-5 text-[12.5px]">
            <div className="font-semibold text-[#f5f4f0]">库外越界拒答测试（Out-of-Domain Refusal）</div>
            <input
              type="text"
              aria-label="测试越界搜索词"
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
                <span className="text-[#34d399]">✓ 已触发库外拒答：{oodTestRes.refusal_reason}</span>
              ) : (
                <span className="text-[#ebe0cc]">库内命中 {oodTestRes.results.length} 条参考</span>
              )}
            </div>
          </div>

          <div className="studio-surface space-y-3 rounded-2xl p-5 text-[12.5px]">
            <div className="font-semibold text-[#f5f4f0]">广告法敏感词确定性门禁测试</div>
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
                <span className="text-[#34d399]">✓ 门禁放行：未命中广告法高敏违禁词</span>
              ) : (
                <div className="space-y-1 text-[#f87171]">
                  <div>✕ 已阻断导出（命中 {complianceTestRes.issues.length} 项违规）：</div>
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

      {/* Section 4: 3 SVML Real Comparison Showcase Pairs */}
      <section aria-label="3组SVML对比成片实跑" className="space-y-5">
        <h2 className="text-[18px] font-semibold text-[#f5f4f0]">
          04 · 3 组 SVML 复刻对比成片与成本拆解
        </h2>
        <div className="space-y-6">
          {pairs.map((p) => (
            <LabDualPlayer key={p.pair_id} pair={p} />
          ))}
        </div>
      </section>
    </div>
  );
}
