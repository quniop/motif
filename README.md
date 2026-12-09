# MOTIF — Creative Intelligence Studio

> **从灵感，到下一部作品。**  
> 将不可复用的短视频成品，转化为 **可理解、可编辑、可跨素材组合** 的创意结构（Creative DNA）。

🌐 **在线体验（Cloudflare Pages + DeepSeek & 火山方舟 Seedream 5.5 实时驱动）**：https://motif-studio-azt.pages.dev

---

## 核心能力与产品闭环

1. **发现（Discover）· 意图拆解检索与 10 秒核心示范**
   - 首页直观呈现「**参考 A（叙事）× 参考 B（视觉）× 参考 C（节奏）→ 24 秒产品宣传成片（含 ElevenLabs 旁白）**」完整示范；
   - 自然语言创作需求自动拆解为**可开关微调的条件胶囊**，并解释部分匹配与可在 Studio 调整项；
   - 区分 **6 类科技产品创意风格**（产品揭幕 / 软件动效 / 动态排版 / 情境叙事 / 品牌视觉 / 抽象创意）与 **创意模板 / 实验对照样本** 职责边界。

2. **创作工作室（Studio）· AI-Native 双模式工作台（L3–L5）**
   - **AI 创作工作台（Creative Composer × 实时预览 × 单镜头重生成）**：
     - 跨视频自由混搭 `素材 A 叙事基因 × 素材 B 视觉基因 × 素材 C 节奏基因`，中央 16:9 实时 Canvas 画布随参考切换立即变化；
     - 接入 Cloudflare Edge Functions + **DeepSeek / 火山方舟多模型路由** 实现全片分镜合成与**单镜头精修重生成（保留 `v1 / v2 / v3` 版本对比）**；
     - 接入 **火山方舟 Seedream 5.5** 一键生成单镜电影级分镜图（直入 Canvas 画布并支持 Ken Burns 动态预览与 `.webm` 导出），以及 **Seedance 2.5** 异步图生/文生 5s 有声视频管线；
     - 底部四轨联动时间轴（`画面 / 旁白 / 音乐 / 结构`）+ 广告法敏感词与原台词重合度门禁；
     - **浏览器零服务器导出成片（`.webm`）** + 导出 Hypit 兼容 `.svml` 源码。
   - **参考视频解剖台（3 栏 + 4 轨）**：
     - 支持内置基准素材与**本地上传任意 `.mp4/.mov/.webm` 视频**（纯浏览器端逐帧像素差真实切镜 & 关键帧抽取 + DeepSeek 结构诊断）；
     - 强制隔离「客观事实与溯源口径」与「AI 推断（附可点击证据时间戳）」，一键提取钩子至当前项目。

3. **我的项目（Projects）· 项目级持久化**
   - 区分首次访问与示范体验，支持新建、切换、保存与恢复多个独立创作项目。

4. **MOTIF Lab · 数据透明性声明与 30 题分层评测**
   - 透明披露内置 15 条基准样本性质与相关性边界；
   - 收录 **30 题分层评测结果**（JSON Schema 通过率 `80% → 100%`、标签 Macro-F1 `74.6% → 93.4%`、库内 Recall@5 `100%`、越界拒答率 `100%`、合规门禁 `100%`）、A/B/C 三组对照、3 项真实 Badcase 修复记录、在线边界测试沙盒与 3 组 SVML 双屏对比成片。

---

## 技术栈与开源架构

- **前端 & 边缘计算**：Next.js 15 (Static Export) · React 19 · Tailwind CSS v4 · Cloudflare Pages & Functions (`functions/api/{recreate,regenerate-shot,analyze,generate-frame,generate-video}.ts`)
- **多模态与推理引擎**：DeepSeek (`deepseek-chat`) · 火山方舟 Ark（`doubao-seedream-5-5-261028` 实景生图、`doubao-seed-2-1-pro` 多模态视觉读帧、`doubao-seedance-2-5` 异步视频生成、`deepseek-v4-1-flash` / `kimi-k3-1-pro` / `glm-5-4` 路由）
- **切镜与视频管线**：[PySceneDetect](https://github.com/Breakthrough/PySceneDetect) (`0.7.4`) · FFmpeg · Browser Canvas Pixel-Delta Scene Detector · HTML5 Canvas + `MediaRecorder` 零服务器出片 · **Powered by Hypit SVML**
- **语音合成（示范片）**：ElevenLabs `eleven_v4`
- **自动化评测**：[Promptfoo](https://github.com/promptfoo/promptfoo) + Zod 确定性门禁（`eval/`）

---

## 本地运行与复现

```bash
# 1. 安装依赖并启动开发服务器
npm install
npm run dev

# 2. 运行 30 题确定性分层评测（输出 src/data/eval_report.json）
npm run eval:local

# 3. 运行 Promptfoo 在线大模型评测（需配置 DEEPSEEK / OPENAI Key）
npm run eval:promptfoo

# 4. 构建静态产物并部署至 Cloudflare Pages
npm run build
npx wrangler pages deploy out --project-name motif-studio
```

### Cloudflare Pages 环境变量配置
在 Cloudflare Pages → Settings → Environment variables 中配置（所有密钥仅存于 Cloudflare 加密 Secrets，仓库零硬编码）：
- `LLM_API_KEY`（Secret，例如 DeepSeek API Key）
- `LLM_BASE_URL`（例如 `https://api.deepseek.com/v1`）
- `LLM_MODEL`（例如 `deepseek-chat`）
- `ARK_API_KEY`（Secret，火山方舟 API Key，用于 Seedream 5.5 实时分镜生图、Doubao Seed 2.1 Pro 视觉读帧与 Seedance 2.5 视频生成）
