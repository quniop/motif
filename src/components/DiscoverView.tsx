"use client";

import { useMemo, useRef, useState } from "react";
import { searchCorpus } from "@/lib/search";
import type { CreativeDNA } from "@/lib/types";
import { ArrowDown, ArrowUpRight, Play, Plus, Search, Upload, Volume2, VolumeX, X } from "lucide-react";

interface DiscoverViewProps {
  corpus: CreativeDNA[];
  uploadScanningPct: number | null;
  onInspectInStudio: (item: CreativeDNA) => void;
  onAddToComposer: (item: CreativeDNA) => void;
  onCreateProject: (prefillGoal?: string) => void;
  onOpenFlagshipDemo: () => void;
  onImportLocalVideo: (file: File) => void;
}

const STYLE_FILTERS = [
  { key: "all", label: "全部风格" },
  { key: "product_reveal", label: "产品揭幕" },
  { key: "software_motion", label: "软件动效" },
  { key: "kinetic_type", label: "动态排版" },
  { key: "scenario_story", label: "情境叙事" },
  { key: "brand_visual", label: "品牌视觉" },
  { key: "abstract_concept", label: "抽象创意" },
] as const;

const CREATOR_PROMPTS = [
  "我想给一个 AI 笔记软件做一条 20 秒宣传片，不要真人出镜",
  "前3秒痛点对比的效率工具宣传结构",
  "适合研究生的英文论文或文档速读演示",
];

function GalleryCard({
  item,
  matchedConditions,
  adjustNotes,
  showMatchMeta,
  onInspect,
  onAddToProject,
}: {
  item: CreativeDNA;
  matchedConditions: string[];
  adjustNotes: string[];
  showMatchMeta: boolean;
  onInspect: () => void;
  onAddToProject: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hovered, setHovered] = useState(false);

  const handleEnter = () => {
    setHovered(true);
    const v = videoRef.current;
    if (v) {
      v.currentTime = 0;
      v.play().catch(() => {});
    }
  };

  const handleLeave = () => {
    setHovered(false);
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.currentTime = 0;
    }
  };

  return (
    <article
      className="group flex flex-col"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      <div
        className="relative w-full cursor-pointer overflow-hidden rounded-[14px] bg-[#141418]"
        style={{ aspectRatio: "9 / 12.2" }}
        onClick={onInspect}
      >
        <video
          ref={videoRef}
          src={item.media.video_url}
          poster={item.media.poster_url}
          muted
          loop
          playsInline
          preload="none"
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
        />

        <div className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-[#ebe0cc] backdrop-blur-md">
          {item.creative_style?.label || "软件动效"}
        </div>

        <div className="pointer-events-none absolute right-2.5 top-2.5 rounded-full bg-black/60 px-2 py-0.5 font-mono-tech text-[10px] text-[#f5f4f0]/90 backdrop-blur-md">
          {item.meta.duration_sec.toFixed(0)}s
        </div>

        <div
          className={`absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3.5 transition-opacity duration-200 ${
            hovered ? "opacity-100" : "opacity-0"
          }`}
        >
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#f5f4f0]">
            <Play className="size-3 fill-current" aria-hidden="true" />
            解剖结构
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddToProject();
            }}
            className="inline-flex items-center gap-0.5 rounded-full bg-[#ebe0cc] px-2.5 py-1 text-[11px] font-semibold text-[#111113] hover:bg-[#f5ecdc]"
          >
            组合创作
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-2.5 space-y-1 px-0.5">
        <button
          type="button"
          onClick={onInspect}
          className="clamp-2 text-left text-[13.5px] font-medium leading-snug text-[#f5f4f0] transition-colors hover:text-[#ebe0cc]"
        >
          {item.meta.title}
        </button>

        <div className="flex items-center gap-1.5 text-[11.5px] text-[#8a8a93]">
          <span>{item.creative_style?.visual_signature || item.inferences.hook_mechanism.type}</span>
          <span aria-hidden="true">·</span>
          <span>{item.asset_role === "creative_template" ? "创意模板" : "实验对照"}</span>
        </div>

        {showMatchMeta && (matchedConditions.length > 0 || adjustNotes.length > 0) && (
          <div className="mt-1.5 space-y-0.5 border-l border-white/15 pl-2.5 text-[11px] leading-relaxed">
            {matchedConditions.length > 0 && (
              <p className="text-[#d6d6dc]">匹配：{matchedConditions.slice(0, 3).join(" · ")}</p>
            )}
            {adjustNotes[0] && <p className="text-[#7e7e86]">{adjustNotes[0]}</p>}
          </div>
        )}
      </div>
    </article>
  );
}

export function DiscoverView({
  corpus,
  uploadScanningPct,
  onInspectInStudio,
  onAddToComposer,
  onCreateProject,
  onOpenFlagshipDemo,
  onImportLocalVideo,
}: DiscoverViewProps) {
  const [queryInput, setQueryInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [disabledIntents, setDisabledIntents] = useState<string[]>([]);
  const [styleFilter, setStyleFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<"all" | "creative_template" | "experiment_sample">("all");
  const [flagshipMuted, setFlagshipMuted] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const flagshipVideoRef = useRef<HTMLVideoElement | null>(null);

  const searchRes = useMemo(
    () =>
      searchCorpus(corpus, {
        query: activeQuery,
        disabledIntentIds: disabledIntents,
      }),
    [corpus, activeQuery, disabledIntents]
  );

  const visibleMatches = useMemo(() => {
    return searchRes.results.filter(({ item }) => {
      if (styleFilter !== "all" && item.creative_style?.key !== styleFilter) return false;
      if (roleFilter !== "all" && item.asset_role !== roleFilter) return false;
      return true;
    });
  }, [searchRes.results, styleFilter, roleFilter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDisabledIntents([]);
    setActiveQuery(queryInput.trim());
  };

  const applyPrompt = (q: string) => {
    setQueryInput(q);
    setDisabledIntents([]);
    setActiveQuery(q);
  };

  const toggleIntent = (id: string) => {
    setDisabledIntents((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportLocalVideo(file);
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-14">
      {/* Creator Hero */}
      <section className="max-w-[820px] space-y-6 pt-2 md:pt-5">
        <div className="space-y-3">
          <p className="font-mono-tech text-[11px] uppercase tracking-[0.2em] text-[#ebe0cc]/80">
            CREATIVE INTELLIGENCE STUDIO
          </p>
          <h1 className="text-[32px] font-semibold leading-[1.15] tracking-[-0.03em] text-[#f5f4f0] md:text-[46px]">
            从灵感，到下一部作品。
          </h1>
          <p className="max-w-[580px] text-[15px] leading-relaxed text-[#a1a1a8]">
            抽取不同参考视频的叙事结构、视觉语言与剪辑节奏，重新组合成你的原创产品宣传短片。
          </p>
        </div>

        {/* Intent-Parsing Search */}
        <search className="space-y-4">
          <form
            onSubmit={handleSubmit}
            className="flex items-center rounded-xl border border-white/12 bg-[#121216] px-4 py-1.5 transition-colors focus-within:border-[#ebe0cc]/60"
          >
            <Search className="size-4 shrink-0 text-[#6e6e76]" aria-hidden="true" />
            <label htmlFor="motif-creator-search" className="sr-only">
              描述你想创作的视频需求
            </label>
            <input
              id="motif-creator-search"
              name="q"
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
              }}
              placeholder="你想创作什么样的视频？例如：给 AI 笔记软件做一条 20 秒宣传片，不要真人出镜..."
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              className="min-h-[44px] w-full bg-transparent px-3 text-[14px] text-[#f5f4f0] placeholder:text-[#6e6e76] focus:outline-none"
            />
            {queryInput && (
              <button
                type="button"
                onClick={() => {
                  setQueryInput("");
                  setActiveQuery("");
                  setDisabledIntents([]);
                }}
                aria-label="清空输入"
                className="mr-1.5 flex size-7 shrink-0 items-center justify-center rounded-full text-[#a1a1a8] hover:bg-white/10"
              >
                <X className="size-3.5" />
              </button>
            )}
            <button
              type="submit"
              aria-label="解析意图并推荐参考"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-[#ebe0cc] hover:bg-white/10"
            >
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </button>
          </form>

          {/* Primary Actions: Clearly separates New Project vs Explore Demo vs Local Real Video Upload */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onCreateProject(queryInput.trim() || undefined)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#ebe0cc] px-4 text-[13px] font-semibold text-[#111113] transition-colors hover:bg-[#f5ecdc]"
            >
              <Plus className="size-4" aria-hidden="true" />
              新建我的项目
            </button>

            <button
              type="button"
              onClick={onOpenFlagshipDemo}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#ebe0cc]/30 bg-[#ebe0cc]/10 px-4 text-[13px] font-medium text-[#ebe0cc] transition-colors hover:bg-[#ebe0cc]/18"
            >
              体验 24s 完整示范项目
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="上传本地参考视频"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/14 bg-[#121216] px-4 text-[13px] font-medium text-[#f5f4f0] transition-colors hover:border-white/30"
            >
              <Upload className="size-3.5" aria-hidden="true" />
              导入我的真实视频
            </button>
          </div>

          {uploadScanningPct !== null && (
            <div className="max-w-[520px] rounded-xl border border-[#ebe0cc]/30 bg-[#121216] p-3 text-[12px] text-[#ebe0cc]">
              正在浏览器内执行真实帧差切镜与关键帧提取（{uploadScanningPct}%）...
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#6e6e76]">
            <span>创作者常见需求：</span>
            {CREATOR_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => applyPrompt(p)}
                className="text-left text-[#a1a1a8] underline decoration-white/15 underline-offset-4 hover:text-[#f5f4f0]"
              >
                {p.slice(0, 15)}…
              </button>
            ))}
          </div>
        </search>
      </section>

      {/* ====================================================================
          10-SECOND SIGNATURE DEMO: Ref A × Ref B × Ref C -> 24s REAL LAUNCH FILM
         ==================================================================== */}
      {!activeQuery && (
        <section
          aria-label="MOTIF 核心能力动态示范"
          className="studio-surface overflow-hidden rounded-2xl p-5 md:p-7"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono-tech text-[10.5px] uppercase tracking-[0.18em] text-[#ebe0cc]">
                HOW MOTIF WORKS · 10 秒看懂创意基因重构
              </p>
              <h2 className="mt-1 text-[18px] font-semibold text-[#f5f4f0] md:text-[20px]">
                参考 A（叙事）× 参考 B（视觉）× 参考 C（节奏）→ 原创 24 秒产品宣传片
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenFlagshipDemo}
              className="text-[12.5px] text-[#ebe0cc] underline underline-offset-4 hover:text-[#f5ecdc]"
            >
              进入工作台亲手微调这个案例 →
            </button>
          </div>

          {/* 3 Source Reference Mini Cards */}
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {[
              {
                tag: "参考 A · 叙事结构",
                title: "痛点反差 → 三步演示 → 收口",
                img: "/posters/motif_001.jpg",
              },
              {
                tag: "参考 B · 视觉语言",
                title: "暗调光晕揭幕 + 浮窗界面动效",
                img: "/posters/motif_006.jpg",
              },
              {
                tag: "参考 C · 剪辑节奏",
                title: "2.0s–2.4s 紧凑快切 + 动态排版",
                img: "/posters/motif_004.jpg",
              },
            ].map((refCard) => (
              <div
                key={refCard.tag}
                className="flex items-center gap-3 rounded-xl border border-white/8 bg-[#0b0b0d] p-2.5"
              >
                <img
                  src={refCard.img}
                  alt={refCard.tag}
                  className="h-14 w-12 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0">
                  <div className="font-mono-tech text-[10.5px] text-[#ebe0cc]">{refCard.tag}</div>
                  <div className="mt-0.5 truncate text-[12.5px] font-medium text-[#f5f4f0]">
                    {refCard.title}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="my-3 flex items-center justify-center gap-2 font-mono-tech text-[11px] text-[#8a8a93]">
            <ArrowDown className="size-3.5 text-[#ebe0cc]" aria-hidden="true" />
            <span>MOTIF CREATIVE RECONSTRUCTION（保留抽象结构，100% 原创产品与配音）</span>
            <ArrowDown className="size-3.5 text-[#ebe0cc]" aria-hidden="true" />
          </div>

          {/* Real Playable 16:9 Flagship 24s Product Launch Film with ElevenLabs Voiceover */}
          <div className="relative overflow-hidden rounded-xl border border-white/12 bg-black">
            <div className="w-full" style={{ aspectRatio: "16 / 9" }}>
              <video
                ref={flagshipVideoRef}
                src="/videos/flagship_24s.mp4"
                poster="/posters/flagship_24s.jpg"
                controls
                muted={flagshipMuted}
                playsInline
                preload="metadata"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-[#0b0b0d] px-4 py-2.5 text-[12px]">
              <span className="text-[#d4d4d8]">
                <strong className="text-[#f5f4f0]">OrbitNote 24s 宣传成片</strong> · 融合光晕揭幕、动态排版快切与暗色浮窗 UI 演示（带 AI 旁白与音轨）
              </span>
              <button
                type="button"
                onClick={() => {
                  const v = flagshipVideoRef.current;
                  if (v) {
                    v.muted = !v.muted;
                    setFlagshipMuted(v.muted);
                    if (v.paused) v.play().catch(() => {});
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-white/14 px-2.5 py-1 text-[11px] text-[#ebe0cc] hover:border-[#ebe0cc]"
              >
                {flagshipMuted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}
                {flagshipMuted ? "开启成片配音播放" : "静音"}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Intent Decomposition Panel (when searching) */}
      {activeQuery && searchRes.parsed_intents.length > 0 && (
        <section aria-label="创作意图拆解" className="studio-surface rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono-tech text-[10.5px] uppercase tracking-[0.16em] text-[#ebe0cc]">
                INTENT PARSER · 已拆解创作条件（点击可开关微调）
              </p>
              <h2 className="mt-1 text-[15px] font-medium text-[#f5f4f0]">“{activeQuery}”</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setQueryInput("");
                setActiveQuery("");
                setDisabledIntents([]);
              }}
              className="text-[12px] text-[#a1a1a8] hover:text-[#f5f4f0]"
            >
              清除搜索
            </button>
          </div>
          <div className="motif-pill-row mt-3">
            {searchRes.parsed_intents.map((intent) => (
              <button
                key={intent.id}
                type="button"
                aria-pressed={intent.active}
                onClick={() => toggleIntent(intent.id)}
                className={`rounded-full border px-3 py-1 text-[12px] transition-colors ${
                  intent.active
                    ? "border-[#ebe0cc]/45 bg-[#ebe0cc]/12 text-[#ebe0cc]"
                    : "border-white/10 text-[#6e6e76] line-through"
                }`}
              >
                {intent.label}
              </button>
            ))}
          </div>
          {searchRes.partial_match_notice && !searchRes.refused && (
            <p className="mt-3 border-t border-white/8 pt-3 text-[12px] text-[#a1a1a8]">
              {searchRes.partial_match_notice}
            </p>
          )}
        </section>
      )}

      {/* 6 Diverse Tech Creative Styles + 3-Class Asset Taxonomy Rail */}
      <section aria-label="灵感结构库" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-3.5">
          <div className="motif-pill-row items-center text-[12.5px]">
            {STYLE_FILTERS.map((sf) => {
              const active = styleFilter === sf.key;
              return (
                <button
                  key={sf.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStyleFilter(sf.key)}
                  className={`rounded-full border px-3 py-1 transition-colors ${
                    active
                      ? "border-[#ebe0cc] bg-[#ebe0cc] font-semibold text-[#111113]"
                      : "border-white/10 text-[#a1a1a8] hover:border-white/25 hover:text-[#f5f4f0]"
                  }`}
                >
                  {sf.label}
                </button>
              );
            })}
          </div>

          {/* Explicit 3-Class Asset Role Filter (Creative Templates vs Experiment Samples) */}
          <div className="flex items-center gap-3 text-[12px]">
            {(
              [
                { id: "all", label: "全部素材" },
                { id: "creative_template", label: "创意模板" },
                { id: "experiment_sample", label: "实验对照样本" },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={roleFilter === r.id}
                onClick={() => setRoleFilter(r.id)}
                className={`transition-colors ${
                  roleFilter === r.id
                    ? "font-semibold text-[#ebe0cc] underline underline-offset-4"
                    : "text-[#6e6e76] hover:text-[#a1a1a8]"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {searchRes.refused ? (
          <div className="max-w-[660px] rounded-2xl border border-white/10 bg-[#121216] p-6">
            <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[#ebe0cc]">
              NO EXACT MATCH IN CURRENT ARCHIVE
            </p>
            <h3 className="mt-1.5 text-[17px] font-semibold text-[#f5f4f0]">
              当前参考库暂未覆盖「{searchRes.query}」
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[#a1a1a8]">
              {searchRes.refusal_reason}
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {searchRes.suggested_queries?.map((sq) => (
                <button
                  key={sq}
                  type="button"
                  onClick={() => applyPrompt(sq)}
                  className="rounded-lg border border-white/12 px-3 py-1.5 text-[12px] text-[#f5f4f0] hover:border-white/30"
                >
                  {sq}
                </button>
              ))}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg bg-[#ebe0cc] px-3.5 py-1.5 text-[12px] font-semibold text-[#111113]"
              >
                导入我的真实视频
              </button>
            </div>
          </div>
        ) : (
          <div className="motif-gallery-grid">
            {visibleMatches.map(({ item, matched_conditions, adjust_notes }) => (
              <GalleryCard
                key={item.video_id}
                item={item}
                matchedConditions={matched_conditions}
                adjustNotes={adjust_notes}
                showMatchMeta={Boolean(activeQuery)}
                onInspect={() => onInspectInStudio(item)}
                onAddToProject={() => onAddToComposer(item)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
