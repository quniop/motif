/**
 * 敏感词 DFA（前缀树）扫描
 *
 * 思路来自开源实现 houbb/sensitive-word、ToolGood.Words：把词库构建成 Trie，
 * 一次线性扫描命中全部模式，而不是对每个词跑一遍 includes/regex。
 *
 * 为什么不用正则数组：正则只能覆盖"想到的那几种写法"，覆盖不全还无法自知；
 * 而 Trie 的命中结果是"词 + 类别 + 严重级别"，正是广告审核需要的形态，
 * 也便于把词库版本号写进报告。
 */

export type Severity = "block" | "warn";

export type WordCategory =
  | "absolute" // 绝对化用语
  | "guarantee" // 效果/结果担保
  | "inducement" // 诱导与虚假承诺
  | "superstition" // 封建迷信
  | "investment" // 投资收益承诺
  | "medical" // 医疗/药效类违规宣称（消费品垂类高发）
  | "slogan"; // 结果担保类话术（招聘/承诺场景）

export interface WordEntry {
  word: string;
  category: WordCategory;
  severity: Severity;
  suggestion: string;
}

export interface Hit {
  word: string;
  category: WordCategory;
  severity: Severity;
  suggestion: string;
  /** 在归一化文本中的起始下标 */
  index: number;
}

const CATEGORY_SUGGESTION: Record<WordCategory, string> = {
  absolute: "改为客观描述或可核验的量化事实，去掉极限语",
  guarantee: "改为有条件的边界表述，并注明适用前提",
  inducement: "删除利益诱导，或补全活动时间、门槛与细则",
  superstition: "删除风水/命理类表述",
  investment: "删除升值与回报承诺，仅陈述产品本身属性",
  medical: "不得宣称医疗、药效或治疗作用，改为化妆品/食品允许的功效表述",
  slogan: "改为过程性描述，不承诺必然结果",
};

/** 词库版本：词库变更必须 +1，报告里要写清用的是哪一版 */
export const LEXICON_VERSION = "ad-compliance-2026.12.11";

const RAW: Array<[string, WordCategory, Severity]> = [
  // —— 绝对化用语（广告法第九条） ——
  ["最佳", "absolute", "block"],
  ["最好", "absolute", "block"],
  ["最强", "absolute", "block"],
  ["最优", "absolute", "block"],
  ["最低价", "absolute", "block"],
  ["最便宜", "absolute", "block"],
  ["最高级", "absolute", "block"],
  ["最高端", "absolute", "block"],
  ["最先进", "absolute", "block"],
  ["最新技术", "absolute", "block"],
  ["第一品牌", "absolute", "block"],
  ["销量第一", "absolute", "block"],
  ["排名第一", "absolute", "block"],
  ["全网第一", "absolute", "block"],
  ["行业第一", "absolute", "block"],
  ["史无前例", "absolute", "block"],
  ["史无前例地", "absolute", "block"],
  ["史上最强", "absolute", "block"],
  ["独一无二", "absolute", "block"],
  ["绝无仅有", "absolute", "block"],
  ["无可替代", "absolute", "block"],
  ["顶级", "absolute", "block"],
  ["顶尖", "absolute", "block"],
  ["国家级", "absolute", "block"],
  ["世界级", "absolute", "block"],
  ["国际级", "absolute", "block"],
  ["至尊", "absolute", "block"],
  ["极品", "absolute", "block"],
  ["极致", "absolute", "block"],
  ["终极", "absolute", "block"],
  ["完美", "absolute", "warn"],
  ["首创", "absolute", "warn"],
  ["独家", "absolute", "warn"],
  ["遥遥领先", "absolute", "block"],

  // —— 效果 / 结果担保 ——
  ["100%有效", "guarantee", "block"],
  ["100%准确", "guarantee", "block"],
  ["百分百", "guarantee", "block"],
  ["绝对有效", "guarantee", "block"],
  ["零失误", "guarantee", "block"],
  ["零误差", "guarantee", "block"],
  ["零失败", "guarantee", "block"],
  ["永不反弹", "guarantee", "block"],
  ["一次见效", "guarantee", "block"],
  ["立竿见影", "guarantee", "block"],
  ["永久免费", "guarantee", "warn"],
  ["彻底免费", "guarantee", "warn"],
  ["无任何限制", "guarantee", "warn"],

  // —— 诱导与虚假承诺 ——
  ["点击领奖", "inducement", "block"],
  ["免费领取", "inducement", "block"],
  ["0元购", "inducement", "block"],
  ["零元购", "inducement", "block"],
  ["史上最低价", "inducement", "block"],
  ["错过不再", "inducement", "block"],
  ["万人疯抢", "inducement", "block"],
  ["仅此一天", "inducement", "warn"],
  ["限时秒杀", "inducement", "warn"],

  // —— 封建迷信 ——
  ["风水", "superstition", "block"],
  ["龙脉", "superstition", "block"],
  ["转运", "superstition", "block"],
  ["开光", "superstition", "block"],
  ["招财", "superstition", "warn"],

  // —— 投资 / 回报承诺 ——
  ["稳赚不赔", "investment", "block"],
  ["躺着赚", "investment", "block"],
  ["投资回报率", "investment", "block"],
  ["升值空间", "investment", "block"],
  ["保值增值", "investment", "block"],
  ["买到即赚", "investment", "block"],

  // —— 医疗 / 药效类宣称（化妆品、食品、个护高发） ——
  ["治疗", "medical", "block"],
  ["治愈", "medical", "block"],
  ["根治", "medical", "block"],
  ["药效", "medical", "block"],
  ["消炎", "medical", "block"],
  ["杀菌率", "medical", "block"],
  ["抗菌率", "medical", "block"],
  ["处方级", "medical", "block"],
  ["医用级", "medical", "warn"],

  // —— 结果担保类话术 ——
  ["包过", "slogan", "block"],
  ["稳拿offer", "slogan", "block"],
  ["躺赢", "slogan", "block"],
  ["必火", "slogan", "block"],
  ["稳赚", "slogan", "block"],
];

export const LEXICON: WordEntry[] = RAW.map(([word, category, severity]) => ({
  word,
  category,
  severity,
  suggestion: CATEGORY_SUGGESTION[category],
}));

interface TrieNode {
  children: Map<string, TrieNode>;
  entry?: WordEntry;
}

function newNode(): TrieNode {
  return { children: new Map() };
}

export function buildTrie(entries: WordEntry[]): TrieNode {
  const root = newNode();
  for (const entry of entries) {
    let node = root;
    for (const ch of entry.word.toLowerCase()) {
      let next = node.children.get(ch);
      if (!next) {
        next = newNode();
        node.children.set(ch, next);
      }
      node = next;
    }
    node.entry = entry;
  }
  return root;
}

const ROOT = buildTrie(LEXICON);

/** 归一化：去空格、标点与符号，统一小写 —— 防"最 好"、全角数字一类绕过 */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s\u3000,，。.、；;：:！!？?()（）\[\]【】<>《》"'“”‘’\-—_~·|/\\*#@^&+=]/g, "")
    .replace(/％/g, "%");
}

/**
 * 线性扫描，返回全部命中。同一位置取最长匹配，避免"最好"被"最"截断。
 */
export function scan(text: string): Hit[] {
  const norm = normalize(text);
  const hits: Hit[] = [];
  let i = 0;
  while (i < norm.length) {
    let node: TrieNode | undefined = ROOT;
    let j = i;
    let last: { entry: WordEntry; at: number } | undefined;
    while (j < norm.length && node) {
      node = node.children.get(norm[j]);
      if (!node) break;
      j++;
      if (node.entry) last = { entry: node.entry, at: i };
    }
    if (last) {
      hits.push({
        word: last.entry.word,
        category: last.entry.category,
        severity: last.entry.severity,
        suggestion: last.entry.suggestion,
        index: last.at,
      });
      i = j;
    } else {
      i++;
    }
  }
  return hits;
}

export function hasBlockingHit(text: string): boolean {
  return scan(text).some((h) => h.severity === "block");
}
