#!/usr/bin/env node
/**
 * 契约测试的前置编译：把 边缘接口编译成 CJS，并复制语料。
 *
 * 存在的原因：Node 不能直接跑 Cloudflare Pages 的 TypeScript 接口，
 * 以前这一步散落在 README 的手工命令里，新克隆仓库直接跑测试会 MODULE_NOT_FOUND。
 * 现在由 npm run test:contract 一步串起来。
 */

import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(__dirname, ".tmp", "build");

const ENTRIES = [
  "functions/api/analyze.ts",
  "functions/api/edit-plan.ts",
  "functions/api/match-clips.ts",
  "functions/api/recreate.ts",
  "functions/api/regenerate-shot.ts",
  "functions/api/generate-frame.ts",
  "functions/api/generate-video.ts",
];

fs.mkdirSync(path.join(OUT, "src", "data"), { recursive: true });

const cmd = [
  "npx tsc",
  ...ENTRIES,
  `--outDir "${OUT}"`,
  "--rootDir .",
  "--module commonjs",
  "--target ES2022",
  "--moduleResolution node",
  "--esModuleInterop",
  "--resolveJsonModule",
  "--skipLibCheck",
  "--strict",
  "--lib es2022,dom",
].join(" ");

console.log("[contract] compiling edge functions...");
execSync(cmd, { cwd: ROOT, stdio: "inherit", shell: true });

fs.copyFileSync(
  path.join(ROOT, "src", "data", "corpus.json"),
  path.join(OUT, "src", "data", "corpus.json")
);

console.log(`[contract] build ready -> ${path.relative(ROOT, OUT)}`);
