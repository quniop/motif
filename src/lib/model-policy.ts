/**
 * MOTIF 模型 ID 单一来源（Single Source of Truth）
 *
 * verified —— 已在火山方舟官方模型列表核对存在（核对日期见 MODELS_VERIFIED_AT）。
 * unverified —— 未能在官方列表确认，仅保留以兼容历史配置；禁止作为默认值使用。
 *
 * 说明：本文件不保存任何密钥，只描述「允许出现哪些模型名」。
 */

export const ARK_BASE = "https://ark.cn-beijing.volces.com/api/v3";
export const DEEPSEEK_BASE = "https://api.deepseek.com/v1";

export const MODELS_VERIFIED_AT = "2026-12-11";

export const VERIFIED_MODELS = {
  vision: ["doubao-seed-2-1-pro-260915", "doubao-seed-2-1-lite-260915"],
  text: ["doubao-seed-2-1-pro-260915", "doubao-seed-2-1-lite-260915"],
  image: ["doubao-seedream-5-5-261028"],
  video: ["doubao-seedance-2-5-260628"],
} as const;

export const UNVERIFIED_MODELS = [
  "doubao-seedream-5-0-flash-260915",
  "doubao-seedream-5-0-pro-260628",
  "doubao-seedream-4-0-20260415",
  "doubao-seedance-2-5-flash-261115",
  "doubao-seedance-2-0-mini-260615",
  "doubao-seedance-2-0-fast-260128",
  "deepseek-v4-1-flash-261017",
  "kimi-k3-1-pro-261024",
  "glm-5-4-261123",
];

/** 走方舟文本接口的模型白名单（verified 在前，unverified 置后可被显式指定） */
export const ARK_TEXT_MODELS: string[] = [
  ...VERIFIED_MODELS.text,
  "deepseek-v4-1-flash-261017",
  "kimi-k3-1-pro-261024",
  "glm-5-4-261123",
];

export const ARK_TEXT_SET: Set<string> = new Set(ARK_TEXT_MODELS);

export const ARK_IMAGE_SET: Set<string> = new Set([
  ...VERIFIED_MODELS.image,
  "doubao-seedream-5-0-flash-260915",
  "doubao-seedream-5-0-pro-260628",
  "doubao-seedream-4-0-20260415",
]);

export const ARK_VIDEO_SET: Set<string> = new Set([
  ...VERIFIED_MODELS.video,
  "doubao-seedance-2-5-flash-261115",
  "doubao-seedance-2-0-mini-260615",
  "doubao-seedance-2-0-fast-260128",
]);

/**
 * deepseek-chat 已于 2026-07-24 下线，官方现行模型名为 deepseek-flash。
 * 默认值必须用现行名，否则请求会 404 并被误判为「模型故障」。
 */
export const DEFAULT_TEXT_MODEL = "deepseek-flash";
export const DEFAULT_ARK_TEXT_MODEL = VERIFIED_MODELS.text[0];
export const DEFAULT_IMAGE_MODEL = VERIFIED_MODELS.image[0];
export const DEFAULT_VIDEO_MODEL = VERIFIED_MODELS.video[0];

export function isVerifiedModel(id: string): boolean {
  return (
    (VERIFIED_MODELS.vision as readonly string[]).includes(id) ||
    (VERIFIED_MODELS.image as readonly string[]).includes(id) ||
    (VERIFIED_MODELS.video as readonly string[]).includes(id)
  );
}
