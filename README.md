# MOTIF · AI 视频创作工作台

**把参考片剪成你的版本。** MOTIF 帮产品营销人员和短视频创作者拆解参考片的节奏，用自然语言调整剪辑，再用自己的产品图重新编排镜头。

[打开工作台](https://motif-studio-azt.pages.dev/)　·　[观看 26 秒演示](https://motif-studio-azt.pages.dev/?demo=iphone)　·　[播放 10 秒成片](https://motif-studio-azt.pages.dev/videos/iphone-cut.mp4)

[![观看 MOTIF 的 iPhone 产品短片创作演示](public/posters/iphone-demo.jpg)](https://motif-studio-azt.pages.dev/?demo=iphone)

## 一条 iPhone 短片是怎么做出来的？

参考视频前半段展示产品，后半段记录制作过程。想把它剪成一支 10 秒产品短片，第一步是选出值得保留的画面。

| 演示时间 | 创作决策 | 工作台操作 |
| --- | --- | --- |
| 00:00 | 先看轮廓，再看细节 | 导入 38.3 秒参考片，预览产品出场方式 |
| 00:03 | 找到节奏变化 | 自动检测出 9 个片段，在时间轴上逐段核对 |
| 00:08 | 留下四个视觉重点 | 选取机身、镜头模组、亮屏和双机组合，分别设置推近、左移、拉远、右移 |
| 00:11 | 让静帧动起来 | 选择 10 秒，由 Hypit 合成四段动效 |
| 00:14 | 看完整成片 | 在演示版中按原声节拍调整镜头时长，配回参考片的音乐与音效 |

**自己试一遍：** [打开演示](https://motif-studio-azt.pages.dev/?demo=iphone)，点击「试剪 10 秒成片」，输入「保留前 6 秒」。确认方案后，对比原片与新版本，或从「版本」回到上一次剪辑。

![MOTIF 剪辑工作台：画面预览、AI 助手与多轨时间轴](media/iphone-studio.jpg)

## 创作者决定改什么，AI 负责把意图变成操作

- **拆解参考片。** 浏览器检测画面变化并定位切点。开启视觉分析后，模型结合四张关键帧和时间窗，解释开场、画面风格与叙事推进。
- **先看方案，再改时间轴。** 输入「先调到 1.5 倍速，再改成暖色」，查看变速、色调和时长变化。确认后生成新版本，支持撤销和回看。
- **精修到镜头。** 在缩略图和原声波形上定位，拖动片段调整顺序，分割、裁剪、替换画面或修改字幕。
- **用自己的产品重新创作。** 在「复刻」里替换四张图片，逐镜调整运镜，生成 6、10 或 15 秒的动效短片，再作为新项目继续剪辑。

## 技术实现

| 模块 | 实现 |
| --- | --- |
| [时间轴](src/components/CutTimeline.tsx) | React、TypeScript、Web Audio；成片时间与原素材时间分离，支持跨镜头重排 |
| [视觉分析](functions/api/analyze.ts) · [剪辑规划](functions/api/edit-plan.ts) | 多模态分析、自然语言指令与结构化动作校验 |
| [项目与版本](src/lib/cut-project.ts) | IndexedDB 保存当前浏览器中的素材、剪辑方案与版本记录 |
| [动效合成](tools/hypit-remix.mjs) · [视频导出](tools/cut-engine.mjs) | SVML 时间窗、Hypit 合成、FFmpeg 编码 |
| [任务调度](tools/render-queue/worker.js) | Cloudflare Pages Functions 与 Durable Objects，渲染端主动领取任务 |

## 本地运行

使用 Node.js 24、npm、FFmpeg 和 ffprobe。在项目根目录执行：

```bash
npm ci
npm run studio
```

打开 [localhost 工作台](http://127.0.0.1:3017/)。在启动前可按 [.env.example](.env.example) 配置本地 `.env.local`，接入文本与视觉模型。动效渲染使用 Hypit 0.3.8、Chrome 和四镜头 SVML 工程，分别通过 `MOTIF_HYPIT_CLI` 和 `MOTIF_HYPIT_HOME` 指定 CLI 文件与工程目录。

```bash
npm run test:studio     # 项目、剪辑指令与导出测试
npm run test:contract   # 模型接口契约测试
npm run build           # Web 生产构建
```

---

iPhone 案例参考画面与原声来自抖音创作者 **Dengmin369**。本项目为独立创作工具演示，与 Apple 无隶属或合作关系。
