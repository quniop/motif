# MOTIF

**面向短视频创作者的 AI 创意逆向工程工具。**

有一条参考片，喜欢它的开场、镜头顺序或剪辑节奏，想用自己的素材做一版？MOTIF 把这些创意决定拆成看得懂、改得动、能复用的结构。你可以在时间轴上确认每个切点，决定哪些手法值得借用，再换上自己的素材做成新作品。

[看 26 秒演示](https://motif-studio-azt.pages.dev/?demo=iphone) · [打开工作台](https://motif-studio-azt.pages.dev/)

[![MOTIF 演示：从参考视频到一支新的产品短片](public/posters/iphone-demo.jpg)](https://motif-studio-azt.pages.dev/?demo=iphone)

## 从参考片到成片：iPhone 案例

| 步骤 | 演示里做了什么 |
| --- | --- |
| 拆解参考片 | 从约 38 秒的原片中检测出 9 个片段，在时间轴上核对切点和画面。 |
| 选出要复用的结构 | 保留机身、镜头、亮屏、双机四个视觉重点，为每一镜安排运镜和时长。 |
| 重新编排 | 用 Hypit 合成四段动效，再对齐原声节拍，得到 [10 秒成片](https://motif-studio-azt.pages.dev/videos/iphone-cut.mp4)。 |

iPhone 是一个演示案例。「复刻」可以换上自己的四张图并逐镜调整运镜，需要配置渲染服务。

## 在线试一遍

打开[演示](https://motif-studio-azt.pages.dev/?demo=iphone)，点 **试剪 10 秒成片**。输入「保留前 6 秒」，先看建议的改动，再确认、对比或回退版本。也可以拖入自己的 MP4、MOV 或 WebM（最长 5 分钟，最大 300 MB），在时间轴上检查切点、拖动镜头、改字幕。开启叙事分析时，模型会参考四张截图和切点解释视频结构。

![MOTIF 工作台：视频预览、剪辑助手和带原声波形的多轨时间轴](media/iphone-studio.jpg)

<details>
<summary>本地运行与代码入口</summary>

需要 Node.js 24、npm、FFmpeg 和 ffprobe。

```bash
npm ci
npm run studio
```

打开 http://127.0.0.1:3017/。按 [`.env.example`](.env.example) 配置 `.env.local` 可接入文本与视觉模型。运行「复刻」还需要 Hypit 0.3.8、Chrome 和四镜头 SVML 工程，通过 `MOTIF_HYPIT_CLI` 和 `MOTIF_HYPIT_HOME` 指定 CLI 与工程目录。

| 想看什么 | 从哪里读 |
| --- | --- |
| 自然语言怎样变成剪辑动作 | [剪辑规划 API](functions/api/edit-plan.ts) |
| 时间轴怎样保存项目和版本 | [时间轴组件](src/components/CutTimeline.tsx) · [项目数据模型](src/lib/cut-project.ts) |
| 镜头怎样合成并导出 | [Hypit 合成](tools/hypit-remix.mjs) · [FFmpeg 导出](tools/cut-engine.mjs) · [渲染队列](tools/render-queue/worker.js) |

```bash
npm run test:studio
npm run test:contract
npm run build
```

</details>

iPhone 演示的参考画面和原声来自抖音创作者 **Dengmin369**。MOTIF 是独立项目，与 Apple 无隶属或合作关系。
