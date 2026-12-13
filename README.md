# MOTIF

**面向短视频创作者的 AI 创意逆向工程工具。**

一条短片的吸引力，往往来自画面出现的顺序：开场让观众先看见什么，什么时候值得靠近一点，结尾该把注意力留在哪里。看完一条好片，人很容易记住它的风格，却很难把这些选择带回自己的项目。

MOTIF 把参考视频拆成可读、可编辑、可复用的创意结构：**镜头在表达什么、叙事怎样推进、节奏在哪里变化。** 创作者可以沿着时间轴核对这些判断，选出适合新主题的手法，再把它们用到自己的素材里。最后留下的是一条可以继续修改的新作品，以及一套下次还能用的剪法。

[看 26 秒演示](https://motif-studio-azt.pages.dev/?demo=iphone) · [打开工作台](https://motif-studio-azt.pages.dev/)

[![MOTIF 演示：从参考视频到一支新的产品短片](public/posters/iphone-demo.jpg)](https://motif-studio-azt.pages.dev/?demo=iphone)

## 创作案例｜如何让观众记住一个产品？

这支 iPhone 短片从一个具体的创作问题开始：如果篇幅很短，镜头应该怎样安排，才能让观众先认出产品，再注意到值得看的细节？参考片提供了可借用的观察顺序，成片则把这条顺序压缩成更紧凑的叙事。

**先建立轮廓，再把注意力交给细节。** 开场从机身入手，让观众先看清产品的形态；接着把视线引向镜头模组和亮屏，用视角变化把整体印象落到具体特征上。最后回到双机同框，让画面重新看见整体，也给短片一个清楚的收尾。

**复用的是镜头的职责。** 把这个思路用在别的主题上，机身、镜头模组和屏幕都可以换掉。重要的是想清楚：哪张图适合交代主体，哪张图能支撑一次特写，哪里需要停留，最后该留给观众什么印象。换上自己的素材后，可以按新素材的构图和信息量重新安排运镜与停留时间，再回到时间轴上调整整条片子的节奏。

[观看成片 ↗](https://motif-studio-azt.pages.dev/videos/iphone-cut.mp4)

## 在线试一遍

打开[演示](https://motif-studio-azt.pages.dev/?demo=iphone)，点 **试剪 10 秒成片**。输入「保留前 6 秒」，先看建议的改动，再确认、对比或回退版本。也可以拖入自己的 MP4、MOV 或 WebM（最长 5 分钟，最大 300 MB），在时间轴上检查切点、拖动镜头、改字幕。开启叙事分析后，可以把镜头切点和模型对叙事的解读放在一起看。在线演示可体验编辑与版本对比；换上自己的图片并生成新片，需要配置渲染服务。

![MOTIF 工作台：视频预览、剪辑助手和带原声波形的多轨时间轴](media/iphone-studio.jpg)

<details>
<summary>本地运行与代码入口</summary>

需要 Node.js 24、npm、FFmpeg 和 ffprobe。

```bash
npm ci
npm run studio
```

打开 http://127.0.0.1:3017/。按 [`.env.example`](.env.example) 配置 `.env.local` 可接入文本与视觉模型。如需从自己的图像素材渲染新片，另需配置 [本地动效渲染环境](tools/hypit-remix.mjs)。

| 想看什么 | 从哪里读 |
| --- | --- |
| 自然语言怎样变成剪辑动作 | [剪辑规划 API](functions/api/edit-plan.ts) |
| 时间轴怎样保存项目和版本 | [时间轴组件](src/components/CutTimeline.tsx) · [项目数据模型](src/lib/cut-project.ts) |
| 镜头怎样合成并导出 | [动效合成](tools/hypit-remix.mjs) · [FFmpeg 导出](tools/cut-engine.mjs) · [渲染队列](tools/render-queue/worker.js) |

```bash
npm run test:studio
npm run test:contract
npm run build
```

</details>

iPhone 演示的参考画面和原声来自抖音创作者 **Dengmin369**。MOTIF 是独立项目，与 Apple 无隶属或合作关系。
