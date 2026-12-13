# MOTIF

**把参考片的创意结构，用到自己的下一条短片里。**

MOTIF 是面向短视频创作者的 **AI 创意逆向工程工具**。导入一条参考视频，拆解它的开场、镜头组织和剪辑节奏，再把值得借鉴的部分带到新的创作中。参考片不再只是收藏夹里的一条链接，而是一个看得懂、改得动、可以用自己的素材继续做下去的起点。

[打开工作台](https://motif-studio-azt.pages.dev/) · [观看演示](https://motif-studio-azt.pages.dev/?demo=iphone) · [本地运行](#本地运行)

![MOTIF 创作工作台：视频预览、剪辑助手和多轨时间轴](media/iphone-studio.jpg)

## 从看懂一条片，到做出自己的版本

一条视频值得参考，往往不只是因为它好看。开头的信息给得早，观众才知道接下来在看什么；特写出现得恰到好处，一个细节才值得停留；快慢之间有变化，片子才有呼吸。MOTIF 要解决的是：**怎么把这些观看时的感觉，变成下一条片里能做的决定。**

### 拆解：看清镜头在做什么

沿着时间轴看参考片：开场如何交代主题，镜头之间怎么衔接，节奏在什么时候改变。AI 提供对画面和叙事的解读，创作者可以回到原片核对，再决定哪些观察对自己的项目有用。

### 重构：选要借用的手法，换成自己的表达

你可以借用「先交代整体，再看细节」的顺序，却换掉所有画面；也可以保留参考片由快转慢的节奏，把更多时间给自己的关键内容。「复刻」工作流支持替换图像素材、逐镜调整运镜，并把结果带回时间轴继续剪辑。素材变了，结构也可以跟着改。

### 精修：从一句话开始，回到时间轴完成

用自然语言提出剪辑意图，先看建议，再决定是否应用。需要更细的控制时，可以直接调整片段、画面和字幕；尝试不同剪法时，可以对比版本，随时回到之前的方案。AI 负责提出可执行的改动，最终怎么讲这个故事，仍由创作者决定。

## 在线体验

[试试工作台](https://motif-studio-azt.pages.dev/)：导入自己的视频，也可以直接打开[演示项目](https://motif-studio-azt.pages.dev/?demo=iphone)，从一条已有短片开始，体验剪辑预览和版本对比。想先看看输出是什么样，可以[观看示例成片](https://motif-studio-azt.pages.dev/videos/iphone-cut.mp4)。

在线工作台支持视频分析与试剪；使用自己的图片渲染新片，需要配置渲染服务。

## 实际剪得怎么样？

我们用 60 条公开视频片段测了镜头识别，用 30 种中文说法测试快捷剪辑，再把 6 条参考片做成短片，看看画面保留得怎么样、生成一次要等多久。

[查看测试结果和六组视频对比](eval/README.md)

## 本地运行

<details>
<summary>环境要求、启动命令与代码入口</summary>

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
