# tools/ · 本地工具

## annotate/index.html — 标注台

单文件 HTML，零依赖。用浏览器直接打开（`file://` 即可），关键帧路径按仓库根目录相对解析。

流程：

1. 先用 `pipeline/ingest_batch.py` 产出 `data/assets/dna/*.json`
2. 打开 `tools/annotate/index.html`
3. 「载入 DNA JSON」多选 `data/assets/dna/*.json`
4. 逐条标注：创意风格（必选）、画面骨架、钩子类型、开场 3 秒客观观察、推断（可空）、分级与依据
5. 四段切点默认给建议值，**必须对着关键帧确认**后保存
6. 「导出 JSONL」→ 存为 `eval/labels/annotation_set_v1.jsonl`

设计约束：

- 只允许单选创意风格，避免多标签导致 F1 无法定义
- `tier_label=user_judged` 时强制填写 `tier_basis`，否则无法保存
- 记录 `annotator: single_primary`，**不伪造双人标注**
- 数据存 localStorage，刷新不丢；导出为 JSONL 便于版本管理

## test-api-contract.mjs — 接口契约测试

验证 6 件事：无密钥 → 503、上游失败 → 502、上游成功 → 200 带 trace、模板路径显式声明、未知素材 ID → 400、BYOK 非 https → 400。

跑之前需要先把接口编译成 CJS（Node 不能直接跑 Cloudflare 的 TS）：

```bash
npx tsc functions/api/analyze.ts functions/api/recreate.ts functions/api/regenerate-shot.ts \
        functions/api/generate-frame.ts functions/api/generate-video.ts \
        --outDir tools/.tmp/build --rootDir . --module commonjs --target ES2022 \
        --moduleResolution node --esModuleInterop --resolveJsonModule --skipLibCheck \
        --strict --lib es2022,dom
cp src/data/corpus.json tools/.tmp/build/src/data/
node tools/test-api-contract.mjs
```

测试会起一个本地 mock 上游（127.0.0.1 随机端口），**不联网、不产生任何费用**。
产物写入 `eval/runs/contract-<时间戳>.json`。
