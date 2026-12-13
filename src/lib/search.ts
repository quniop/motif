import type {
  CreativeDNA,
  IntentFilter,
  PerformanceTier,
  SearchMatch,
  SearchResponse,
} from "./types";

const OUT_OF_DOMAIN_PATTERNS: Array<{ re: RegExp; domain: string }> = [
  { re: /美妆|口红|粉底|护肤|防晒|眼影|卸妆|精华/, domain: "美妆护肤" },
  { re: /猫粮|狗粮|宠物|猫砂|撸猫|柯基|布偶/, domain: "宠物用品" },
  { re: /母婴|奶粉|纸尿裤|辅食|育儿|婴儿车/, domain: "母婴育儿" },
  { re: /美食|探店|奶茶|火锅|烘焙|菜谱|家常菜|减脂餐/, domain: "美食餐饮" },
  { re: /穿搭|连衣裙|球鞋|显瘦|微胖|ootd|大衣/i, domain: "时尚穿搭" },
  { re: /旅游|攻略|机票|民宿|三亚|京都|露营|自驾/, domain: "旅行出行" },
  { re: /新能源|试驾|电动车|suv|百公里加速|汽车测评/i, domain: "汽车测评" },
  { re: /健身|增肌|瑜伽|帕梅拉|减肥操|马甲线/, domain: "运动健身" },
  { re: /理财|炒股|基金|黄金|房产|买房|保险/, domain: "金融房产" },
];

const SYNONYM_GROUPS: string[][] = [
  ["钩子", "开头", "首帧", "前3秒", "前三秒", "抓人", "hook", "反差", "对比"],
  ["表格", "excel", "周报", "日报", "数据", "汇总", "清洗", "报错", "skill"],
  ["论文", "pdf", "科研", "文献", "英文", "研报", "速读", "研究生"],
  ["笔记", "知识库", "notion", "obsidian", "双链", "归档", "收藏夹", "吃灰"],
  ["会议", "纪要", "待办", "todo", "日程", "日历", "行动项", "owner", "ddl"],
  ["设计", "figma", "网页", "前端", "代码", "响应式", "作品集", "demo", "ui"],
  ["邮件", "英文", "润色", "提示词", "prompt", "外企", "模板"],
  ["快节奏", "快切", "高表现", "爆款", "高收藏", "高互动", "短平快"],
  ["低表现", "反面", "避坑", "慢节奏", "说教", "翻车", "对照组"],
  ["学生", "大学生", "校招", "实习生", "职场", "打工人", "产品经理", "pm", "运营"],
  ["宣传片", "产品", "软件", "效率", "工具", "ai", "app", "应用", "演示", "无真人"],
];

export function parseCreativeIntents(query: string): IntentFilter[] {
  const q = query.trim();
  if (!q) return [];
  const lower = q.toLowerCase();
  const intents: IntentFilter[] = [];

  if (/软件|工具|app|笔记|表格|论文|会议|设计|ai|效率|宣传/i.test(lower)) {
    intents.push({ id: "software", label: "软件与效率产品", category: "domain", active: true });
  }
  if (/15|18|20|24|25|短平快|秒/.test(lower)) {
    intents.push({ id: "duration_short", label: "18–25 秒节奏", category: "duration", active: true });
  }
  if (/无真人|不出镜|屏幕|界面|录屏|纯动效/.test(lower)) {
    intents.push({ id: "no_actor", label: "无真人 / 界面演示", category: "format", active: true });
  }
  if (/对比|反差|痛点|钩子|前3秒|首帧/.test(lower)) {
    intents.push({ id: "contrast_hook", label: "痛点反差钩子", category: "pacing", active: true });
  }
  if (/高级|极简|质感|电影|编辑|审美/.test(lower)) {
    intents.push({ id: "editorial_visual", label: "克制高级质感", category: "visual", active: true });
  }
  if (/低表现|对照|反面|慢节奏|说教/.test(lower)) {
    intents.push({ id: "control_study", label: "对照反思样本", category: "pacing", active: true });
  }

  if (intents.length === 0) {
    intents.push({ id: "general_dna", label: "创意结构语义匹配", category: "domain", active: true });
  }
  return intents;
}

function expandTokens(query: string): string[] {
  const lower = query.toLowerCase().trim();
  const baseTerms = new Set<string>();

  const asciiWords = lower.match(/[a-z0-9]+/g) || [];
  for (const w of asciiWords) {
    if (w.length >= 2) baseTerms.add(w);
  }

  const cjkChunks = lower.match(/[\u4e00-\u9fa5]+/g) || [];
  for (const chunk of cjkChunks) {
    if (chunk.length >= 2) baseTerms.add(chunk);
    for (let i = 0; i < chunk.length - 1; i++) {
      baseTerms.add(chunk.slice(i, i + 2));
    }
    for (let i = 0; i < chunk.length - 2; i++) {
      baseTerms.add(chunk.slice(i, i + 3));
    }
  }

  const expanded = new Set<string>(baseTerms);
  for (const group of SYNONYM_GROUPS) {
    if (group.some((kw) => lower.includes(kw))) {
      for (const kw of group) expanded.add(kw);
    }
  }

  return Array.from(expanded);
}

export function searchCorpus(
  corpus: CreativeDNA[],
  opts: {
    query?: string;
    tier?: PerformanceTier | "all";
    /** 只返回「结构可直接套用」的条目 */
    templateOnly?: boolean;
    disabledIntentIds?: string[];
  }
): SearchResponse {
  const rawQuery = (opts.query || "").trim();
  const tier = opts.tier || "all";
  const templateOnly = Boolean(opts.templateOnly);
  const disabled = new Set(opts.disabledIntentIds || []);

  const parsedIntents = parseCreativeIntents(rawQuery).map((it) => ({
    ...it,
    active: !disabled.has(it.id),
  }));

  const pool = corpus.filter((item) => {
    if (tier !== "all" && item.meta.performance_tier !== tier) return false;
    if (templateOnly && !item.reusability.template_ready) return false;
    return true;
  });

  if (!rawQuery) {
    return {
      query: "",
      refused: false,
      parsed_intents: [],
      results: pool.map((item) => ({
        item,
        score: 1.0,
        reasons: [`${item.inferences.hook_mechanism.type} · ${item.observations.avg_shot_duration_sec}s/镜`],
        matched_conditions: [],
        adjust_notes: [],
      })),
    };
  }

  // Explicit Out-of-Domain Guard
  for (const ood of OUT_OF_DOMAIN_PATTERNS) {
    if (ood.re.test(rawQuery)) {
      return {
        query: rawQuery,
        refused: true,
        parsed_intents: parsedIntents,
        refusal_reason: `当前参考库聚焦「软件与效率产品」垂类，暂未收录「${ood.domain}」类视频结构。为避免跨品类误导推荐，系统不强行返回无关素材。`,
        suggested_queries: [
          "给 AI 笔记软件做一条 20 秒宣传片，不要真人出镜",
          "前3秒痛点对比的效率工具宣传结构",
          "适合研究生与职场人的文档/论文速读演示",
        ],
        results: [],
      };
    }
  }

  const lowerQ = rawQuery.toLowerCase();
  const tokens = expandTokens(rawQuery);
  const activeIds = new Set(parsedIntents.filter((i) => i.active).map((i) => i.id));
  const wantsFast = activeIds.has("contrast_hook") || /快切|快节奏|20秒|短平快|高表现/.test(lowerQ);
  const wantsLow = activeIds.has("control_study") || /低表现|反面|慢节奏|避坑|说教/.test(lowerQ);

  const scored: SearchMatch[] = [];

  for (const item of pool) {
    const titleText = item.meta.title.toLowerCase();
    const hookText = `${item.inferences.hook_mechanism.type} ${item.inferences.hook_mechanism.explanation}`.toLowerCase();
    const obsText = `${item.observations.first_3s_visual} ${item.observations.visual_style.join(" ")} ${item.observations.caption_style}`.toLowerCase();
    const audienceText = item.inferences.target_audience.join(" ").toLowerCase();
    const transcriptText = item.narrative_segments
      .map((s) => `${s.visual_summary} ${s.transcript} ${s.structural_role}`)
      .join(" ")
      .toLowerCase();

    let rawHits = 0;
    const matchedConditions: string[] = [];
    const adjustNotes: string[] = [];

    for (const tk of tokens) {
      if (tk.length < 2) continue;
      if (titleText.includes(tk)) rawHits += 2.4;
      else if (hookText.includes(tk)) rawHits += 2.0;
      else if (audienceText.includes(tk)) rawHits += 1.6;
      else if (obsText.includes(tk)) rawHits += 1.3;
      else if (transcriptText.includes(tk)) rawHits += 0.9;
    }

    if (activeIds.has("software")) {
      rawHits += 1.2;
      matchedConditions.push("软件演示场景");
    }
    if (activeIds.has("duration_short") && item.meta.duration_sec <= 25) {
      rawHits += 1.4;
      matchedConditions.push(`时长 ${item.meta.duration_sec}s 符合目标`);
    }
    if (activeIds.has("no_actor") && item.reusability.can_render_without_paid_video_model) {
      rawHits += 1.6;
      matchedConditions.push("支持无真人/纯界面动效");
    }
    if (wantsFast && item.observations.avg_shot_duration_sec <= 2.6) {
      rawHits += 2.8;
      matchedConditions.push(`紧凑切镜 (${item.observations.avg_shot_duration_sec}s/镜)`);
    }
    if (wantsLow && item.meta.performance_tier === "low") {
      rawHits += 3.8;
      matchedConditions.push("对照反思样本");
    }
    if (activeIds.has("editorial_visual")) {
      adjustNotes.push("可在 Creative Composer 中替换为更克制的视觉基因");
    }
    if (!item.reusability.template_ready) {
      adjustNotes.push("建议仅抽取局部钩子或用于对照避坑");
    } else {
      adjustNotes.push("可直接进入 Studio 替换产品与口播台词");
    }

    const normScore = Math.min(
      0.99,
      Math.round((rawHits / Math.max(6, Math.min(tokens.length * 0.85, 13))) * 100) / 100
    );

    if (normScore >= 0.24) {
      const summaryReason =
        matchedConditions.length > 0
          ? `匹配：${matchedConditions.slice(0, 3).join("、")}`
          : `结构贴合：${item.inferences.hook_mechanism.type}`;
      scored.push({
        item,
        score: normScore,
        reasons: [summaryReason],
        matched_conditions: matchedConditions,
        adjust_notes: adjustNotes.slice(0, 1),
      });
    }
  }

  // 同分时不再按点赞/收藏数排序：合成样本没有互动数据，按序号稳定排序即可
  scored.sort((a, b) => b.score - a.score || a.item.video_id.localeCompare(b.item.video_id));

  if (scored.length === 0) {
    return {
      query: rawQuery,
      refused: true,
      parsed_intents: parsedIntents,
      refusal_reason: `未在当前参考库中找到与「${rawQuery}」高置信度匹配的结构。你可以调整上方意图条件，或直接导入自己的参考视频进入 Studio 解剖。`,
      suggested_queries: [
        "给 AI 笔记软件做一条 20 秒宣传片，不要真人出镜",
        "前3秒双屏强对比的效率工具结构",
        "英文论文与研报速读演示",
      ],
      results: [],
    };
  }

  const partialNotice =
    parsedIntents.length >= 2
      ? "部分条件（如具体视觉色调与产品界面）可在 Studio 的 Creative Composer 中跨素材组合替换。"
      : undefined;

  return {
    query: rawQuery,
    refused: false,
    parsed_intents: parsedIntents,
    partial_match_notice: partialNotice,
    results: scored,
  };
}
