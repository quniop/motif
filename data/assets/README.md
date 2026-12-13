# 真实素材库 · 采集与授权规范

> 本目录只存**清单与结构化产物**，不存第三方完整视频。
> 完整视频留在本地 `data/assets/raw/`（已 gitignore），仓库不提交。

## 0. 一条先说清的边界

**互动数据拿不到可信值。** 平台不开放数据接口，抓来的点赞收藏无法证明采集时点与口径。
因此：

- `tier_label` 只能填 `user_judged` / `none`，不能声称是平台口径。
- `tier_basis` **必填**：写清这条为什么被评为高/低（例如"同账号同时段 10 条中互动最高"）。
- 任何"高表现组 vs 低表现组"的对比，必须做成**配对**（同创作者、相近发布时段、同赛道），否则结论不成立。
- 写不出依据的，`tier_label` 填 `none`，UI 显示"未分级"，不得进入表现相关统计。

## 1. 来源分类与公网展示边界

| asset_nature | 含义 | 公网可否展示完整视频 | 必备凭证 |
|---|---|---|---|
| `real_collected` | 平台公开视频，仅作结构研究引用 | **否**：只展示关键帧缩略图 + 元数据 | `source_url` 可打开、`snapshot_path` 页面快照 |
| `licensed_asset` | 创作者或品牌书面授权 | 可以（范围以授权书为准） | `license_ref` 指向授权文件 |
| `stock_licensed` | 商用素材库（Pexels / Coverr 等） | 可以（遵守该库许可） | `license_ref` 写库名 + 许可类型 |
| `synthetic_control_sample` | 自制结构对照样本（现有 15 条） | 可以 | 无需外部授权 |
| `user_upload` | 用户本地上传 | 不上传服务器 | 用户自行负责 |

**禁止**：把第三方完整视频传到公开仓库或 CDN；用 AI 生成图冒充真实广告截图；编造 `source_url` 或授权说明。

## 2. 字段说明（与 `manifest.template.csv` 对齐）

| 字段 | 必填 | 说明 |
|---|---|---|
| `asset_id` | 是 | 稳定 ID，建议 `adv_0001`；入库后不得改名 |
| `asset_nature` | 是 | 见上表，五选一 |
| `source_url` | 是 | 必须真的能打开；拿不到就说明来源不可追溯，不予入库 |
| `platform` | 是 | 小红书 / 抖音 / 品牌官网 / Pexels … |
| `collected_at` | 是 | ISO 日期（`2026-12-12`） |
| `collector` | 是 | 采集人 |
| `creator_tier` | 是 | 粉丝量级，未知填 `unknown` |
| `published_at` | 否 | 发布日期，未知留空并写进 `notes` |
| `duration_sec` / `resolution` / `fps` | 是 | 入库脚本会复核，填错会被覆盖并告警 |
| `pair_id` | 否 | 配对编号，配对比较时必填 |
| `tier_label` | 是 | `user_judged` / `none` |
| `tier_basis` | 条件必填 | `tier_label=user_judged` 时必须写依据 |
| `license_ref` | 条件必填 | `licensed_asset` / `stock_licensed` 必填 |
| `snapshot_path` | 建议 | 页面截图或快照文件相对路径 |
| `video_path` | 是 | 本地视频路径（`data/assets/raw/xxx.mp4`），不入库 |
| `keyframes_dir` | 否 | 脚本自动生成 |
| `status` | 是 | `pending` → `needs_annotation` → `reviewed` |
| `notes` | 否 | 为什么选它、有什么坑 |

## 3. 入库流程

```bash
# 1. 复制模板，填好清单
cp data/assets/manifest.template.csv data/assets/manifest.csv

# 2. 把视频放本地（不入库）
mkdir -p data/assets/raw && cp <你的视频> data/assets/raw/

# 3. 跑切镜 + 抽帧，产出 DNA 骨架（不调用任何模型）
py -3 pipeline/ingest_batch.py --manifest data/assets/manifest.csv --limit 5

# 4. 人工标注（浏览器打开工具）
#    tools/annotate/index.html → 载入 data/assets/dna/*.json → 导出 JSONL
#    产物另存为 eval/labels/annotation_set_v1.jsonl
```

脚本只做确定性测量（PySceneDetect 切镜、ffmpeg 抽帧、时长/分辨率探测），
`observations.detected_cuts_sec` 来自真实视频，`inferences` 字段一律留空等人工标注或模型分析，
不会用固定比例编造四段边界。

## 4. 首批目标

| 类别 | 数量 | 说明 |
|---|---|---|
| 真实广告创意案例（`real_collected`） | 20 | 重点：产品宣传片、品牌 TVC、效果类短视频 |
| 授权 / 自制商业素材（`licensed_asset`） | 10 | 品牌授权、自制拍摄、商用库 |
| 合计 | 30 | 后续扩至 80–120 |

**不要用风景空镜、无产品的氛围片凑数**：这类素材没有创意结构可拆，会让评测失去意义。

## 5. 与现有合成样本的关系

现有 15 条 `synthetic_control_sample` **独立保留**，只用于验证流程与回归，不参与任何"真实广告表现规律"的推断。
评测报告必须分组呈现：真实组 / 合成对照组，不得合并成一个数字。
