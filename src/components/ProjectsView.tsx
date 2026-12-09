"use client";

import { useState } from "react";
import { DEFAULT_DIMENSIONS } from "@/lib/recreate-engine";
import type { CreativeDNA, CreativeProject } from "@/lib/types";
import { ArrowRight, FolderOpen, Plus, Trash2 } from "lucide-react";

interface ProjectsViewProps {
  corpus: CreativeDNA[];
  projects: CreativeProject[];
  activeProjectId: string;
  prefillGoal?: string;
  onSelectProject: (id: string, openStudio?: boolean) => void;
  onCreateProject: (proj: CreativeProject) => void;
  onDeleteProject: (id: string) => void;
}

const STATUS_LABEL: Record<CreativeProject["status"], string> = {
  draft: "草稿",
  anatomized: "结构已拆解",
  composed: "基因已组合",
  storyboard_ready: "分镜已就绪",
};

export function ProjectsView({
  corpus,
  projects,
  activeProjectId,
  prefillGoal,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
}: ProjectsViewProps) {
  const [showCreate, setShowCreate] = useState(Boolean(prefillGoal));
  const [name, setName] = useState(prefillGoal ? `${prefillGoal.slice(0, 16)}` : "");
  const [goal, setGoal] = useState(prefillGoal || "");
  const [productName, setProductName] = useState("");
  const [audience, setAudience] = useState("互联网职场人与高校学生");
  const [pain, setPain] = useState("");
  const [benefit, setBenefit] = useState("");
  const [duration, setDuration] = useState(20);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const created: CreativeProject = {
      id: `proj_${Date.now().toString(36)}`,
      name: name.trim() || `${productName.trim() || "新创意"} ${duration}s 短片`,
      goal: goal.trim() || "基于优秀创意结构产出一条高转化短视频",
      product_name: productName.trim() || name.trim() || "新产品",
      target_audience: audience.trim() || "目标用户",
      core_pain: pain.trim() || "现有方案耗时繁琐、缺乏清晰结果反馈",
      core_benefit: benefit.trim() || "10 秒结构化产出并可直接复用",
      visual_tone: "克制暗调编辑风 + 清晰动态字幕",
      target_duration_sec: duration,
      status: "draft",
      reference_video_id: corpus[0].video_id,
      composer: {
        narrative_source_id: corpus[0].video_id,
        visual_source_id: corpus[5]?.video_id || corpus[0].video_id,
        pacing_source_id: corpus[3]?.video_id || corpus[0].video_id,
      },
      extracted_elements: [],
      dimensions: DEFAULT_DIMENSIONS,
      updated_at: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
    };
    onCreateProject(created);
    setShowCreate(false);
    setName("");
    setGoal("");
    setProductName("");
    setPain("");
    setBenefit("");
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 md:flex-row md:items-end">
        <div>
          <p className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#ebe0cc]">
            PROJECTS · 创作项目空间
          </p>
          <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.025em] text-[#f5f4f0] md:text-[34px]">
            我的创意项目
          </h1>
          <p className="mt-1.5 text-[13.5px] text-[#a1a1a8]">
            所有拆解提取的钩子、跨视频基因配方与分镜改稿均按项目持久化保存，随时回到任意步骤继续迭代。
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((s) => !s)}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[#ebe0cc] px-4 text-[13px] font-semibold text-[#111113] hover:bg-[#f5ecdc]"
        >
          <Plus className="size-4" aria-hidden="true" />
          {showCreate ? "收起新建表单" : "新建创意项目"}
        </button>
      </header>

      {showCreate && (
        <form
          onSubmit={handleSubmit}
          aria-label="新建创意项目表单"
          className="studio-surface max-w-[760px] space-y-4 rounded-2xl p-6"
        >
          <h2 className="text-[15px] font-semibold text-[#f5f4f0]">新建创意项目</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="np-name" className="block text-[11.5px] text-[#a1a1a8]">
                项目名称 <span aria-hidden="true">*</span>
              </label>
              <input
                id="np-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：AI 笔记 App 上线 20s 宣传片"
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
            <div>
              <label htmlFor="np-prod" className="block text-[11.5px] text-[#a1a1a8]">
                宣传产品 / 主题 <span aria-hidden="true">*</span>
              </label>
              <input
                id="np-prod"
                type="text"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="例如：MemoCard AI 笔记"
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="np-aud" className="block text-[11.5px] text-[#a1a1a8]">
                目标受众
              </label>
              <input
                id="np-aud"
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
            <div>
              <label htmlFor="np-dur" className="block text-[11.5px] text-[#a1a1a8]">
                目标时长（秒）
              </label>
              <input
                id="np-dur"
                type="number"
                min={10}
                max={60}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value) || 20)}
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="np-goal" className="block text-[11.5px] text-[#a1a1a8]">
              创作目标与场景说明
            </label>
            <input
              id="np-goal"
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="例如：无需真人出镜，突出前 3 秒效率反差与 3 步操作演示"
              className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="np-pain" className="block text-[11.5px] text-[#a1a1a8]">
                核心痛点
              </label>
              <input
                id="np-pain"
                type="text"
                value={pain}
                onChange={(e) => setPain(e.target.value)}
                placeholder="例如：收藏 800 篇干货从不回看"
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
            <div>
              <label htmlFor="np-ben" className="block text-[11.5px] text-[#a1a1a8]">
                核心收益
              </label>
              <input
                id="np-ben"
                type="text"
                value={benefit}
                onChange={(e) => setBenefit(e.target.value)}
                placeholder="例如：丢入链接 10 秒自动拆卡归档"
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="h-10 rounded-lg bg-[#ebe0cc] px-5 text-[13px] font-semibold text-[#111113] hover:bg-[#f5ecdc]"
            >
              创建并进入 Studio
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="h-10 rounded-lg border border-white/12 px-4 text-[13px] text-[#a1a1a8] hover:text-[#f5f4f0]"
            >
              取消
            </button>
          </div>
        </form>
      )}

      {/* Saved Projects List */}
      <div className="grid gap-5 md:grid-cols-2">
        {projects.map((proj) => {
          const isCurrent = proj.id === activeProjectId;
          const nar = corpus.find((c) => c.video_id === proj.composer.narrative_source_id);
          const vis = corpus.find((c) => c.video_id === proj.composer.visual_source_id);
          const pac = corpus.find((c) => c.video_id === proj.composer.pacing_source_id);

          return (
            <article
              key={proj.id}
              className={`studio-surface flex flex-col justify-between rounded-2xl p-5 transition-colors ${
                isCurrent ? "border-[#ebe0cc]/45" : "hover:border-white/20"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="size-4 text-[#ebe0cc]" aria-hidden="true" />
                    <span className="font-mono-tech text-[11px] text-[#ebe0cc]">
                      {STATUS_LABEL[proj.status]}
                    </span>
                    {isCurrent && (
                      <span className="rounded-full bg-[#ebe0cc]/15 px-2 py-0.5 text-[10px] text-[#ebe0cc]">
                        当前工作项目
                      </span>
                    )}
                  </div>
                  <span className="font-mono-tech text-[11px] text-[#6e6e76]">
                    {proj.target_duration_sec}s · 更新 {proj.updated_at}
                  </span>
                </div>

                <div>
                  <h2 className="text-[17px] font-semibold text-[#f5f4f0]">{proj.name}</h2>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[#a1a1a8]">{proj.goal}</p>
                </div>

                <div className="rounded-xl bg-[#0b0b0d] p-3 text-[11.5px] text-[#a1a1a8]">
                  <div className="font-mono-tech text-[10px] uppercase tracking-wider text-[#6e6e76]">
                    CREATIVE DNA RECIPE
                  </div>
                  <div className="mt-1 text-[#e4e4e7]">
                    叙事：{nar?.inferences.hook_mechanism.type || "待选"} × 视觉：
                    {vis?.observations.visual_style[0] || "待选"} × 节奏：
                    {pac?.observations.avg_shot_duration_sec || 2.2}s/镜
                  </div>
                  <div className="mt-1 text-[11px] text-[#6e6e76]">
                    已提取结构片段：{proj.extracted_elements.length} 条 · 目标受众：{proj.target_audience}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-white/8 pt-4">
                <button
                  type="button"
                  onClick={() => onSelectProject(proj.id, true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#ebe0cc] px-4 text-[12.5px] font-semibold text-[#111113] hover:bg-[#f5ecdc]"
                >
                  在 Studio 中继续
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </button>

                {projects.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteProject(proj.id)}
                    aria-label={`删除项目 ${proj.name}`}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-[#6e6e76] hover:bg-white/5 hover:text-[#f87171]"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
