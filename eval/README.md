# MOTIF 剪辑与生成测试

## 两处改动，效果如何？

我们用相同的 30 条快捷指令和 6 条参考片，在同一台电脑上又测了一次。

| 项目 | 修改前 | 修改后 |
| --- | ---: | ---: |
| 快捷指令按预期处理 | 23/30 | 30/30 |
| 其中的口语表达 | 2/6 | 6/6 |
| 连续生成，首次提交成功 | 3/6 | 6/6 |
| 成功请求用时中位数 | 34.9 秒 | 38.2 秒 |

现在可以说“掐掉开头两秒”“去掉最后一个镜头”“保留中间四秒”。这些都是已知用例上的复测，只看快捷指令，不代表任意说法都能识别。

前一条成片交付后，下一条请求会等渲染器清理完再启动。这次连续生成没有重试，六条成片全部解码核对，每条 6 秒、120 帧。耗时包含请求内的等待时间。这里测的是连续提交，不是多人并发。

[逐条复测记录](results/recheck.json) · [对应代码](https://github.com/quniop/motif/commit/0b63b19)

## 首轮测试

| 想知道什么 | 这次测试的结果 |
| --- | --- |
| 能找到镜头切换吗？ | 直接切换找到了 20/20，渐变找到了 9/20。另有 13 次误报。 |
| 能听懂哪些说法？ | 30 条快捷指令通过了 23 条。“删除第 2 段”能执行，“删除第二段”没有匹配。 |
| 多久能生成？ | 成功生成 6 秒短片的用时中位数为 34.9 秒。 |
| 连续提交顺利吗？ | 3 条首次成功，其余 3 条遇到忙碌提示，重试一次后都完成了。 |

[逐条结果](results/workbench-report.json)

## 六组视频对比

| 案例 | 输入 | 输出 |
| --- | --- | --- |
| 01 | [参考片](../public/videos/motif_001.mp4) | [6 秒成片](results/bench/motif_001.mp4) |
| 02 | [参考片](../public/videos/motif_002.mp4) | [6 秒成片](results/bench/motif_002.mp4) |
| 03 | [参考片](../public/videos/motif_003.mp4) | [6 秒成片](results/bench/motif_003.mp4) |
| 04 | [参考片](../public/videos/motif_004.mp4) | [6 秒成片](results/bench/motif_004.mp4) |
| 05 | [参考片](../public/videos/motif_005.mp4) | [6 秒成片](results/bench/motif_005.mp4) |
| 06 | [参考片](../public/videos/motif_006.mp4) | [6 秒成片](results/bench/motif_006.mp4) |

## 测试方法

**切镜**｜从 [Shot Boundary Detection](https://huggingface.co/datasets/it-just-works/shot-boundary-detection) 的 test-000000 分片，按顺序取直接切换、渐变和无切换各 20 条。每条 61 帧，统一为 15 fps。浏览器实测切点与中心帧相差不超过 0.5 秒算命中，每条最多匹配一次，多出的算误报。本轮 42 个预测中有 29 个匹配 40 个标注，F1 为 0.707。抽样结果只描述这批短片。

**指令**｜用 3 个各 4 秒的镜头测试 30 条中文指令。比较操作后的源片区间，越界请求应被拒绝。只测本地快捷指令，不调用在线模型。

**生成**｜浏览器依次导入内置的 motif_001 至 motif_006，保留默认四帧、运镜和 6 秒时长。首次提交遇到 409 的任务在首轮结束后单独重试一次，每次重试前等待 14 秒。检查渲染记录、视频解码、120 帧及 20 fps。耗时从点击生成到成功接收完整文件，按成功请求统计，不含导入、排队和重试等待。样本只有 6 条，P95 按最近秩取最大值。

**画面**｜每镜取 3 帧，与对应输入图片比较。用 [CLIP ViT-B/32](https://huggingface.co/Xenova/clip-vit-base-patch32) 量化模型计算画面特征余弦，用 256×256 灰度图计算 SSIM。另统计镜头内相邻帧平均灰度差小于 0.25 的帧对。画面相似不代表创意质量，建议直接播放对比。

## 复跑

使用 Node 24、Chrome、FFmpeg、Python 3 和已配置的 Hypit。在仓库根目录启动 `npm run studio`，另开终端执行：

```sh
npm install --no-save --package-lock=false playwright
python -m pip install numpy opencv-python onnxruntime
python eval/samples.py
node eval/workbench.cjs scan
node eval/commands.mjs
node eval/workbench.cjs render
node eval/workbench.cjs retry
python eval/score.py eval/runs/result.json
```

样本和模型保存在 eval/runs/bench。重新评测后，报告与六条成片应成组更新，分别位于 eval/results/workbench-report.json 和 eval/results/bench。
