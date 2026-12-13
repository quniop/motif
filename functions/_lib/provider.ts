import {
  ARK_BASE,
  ARK_TEXT_SET,
  DEFAULT_ARK_TEXT_MODEL,
  DEFAULT_TEXT_MODEL,
  isVerifiedModel,
} from "./models";
import { isAcceptableByokBase, type CallProvider } from "./http";

export interface ProviderEnv {
  ARK_API_KEY?: string;
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
}

export interface ResolvedProvider {
  provider: CallProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  modelVerified: boolean;
}

export type ProviderResolution =
  | { ok: true; value: ResolvedProvider }
  | { ok: false; code: "NO_MODEL_CONFIGURED" | "BYOK_INVALID"; message: string };

/**
 * 统一解析「用哪个 key、打哪个 baseUrl、配哪个 model」。
 *
 * 这里修掉了旧实现的一个致命问题：只配置 ARK key 时，baseUrl 指向方舟，
 * 但 model 却回落到 deepseek-chat —— 请求必然 404，然后被静默当成模板。
 * 现在 baseUrl 与 model 必须来自同一 provider，不允许交叉。
 */
export function resolveProvider(
  env: ProviderEnv,
  opts: { requestedModel?: string; byok?: { apiKey?: string; baseUrl?: string; model?: string } }
): ProviderResolution {
  const byokKey = opts.byok?.apiKey?.trim();
  if (byokKey) {
    const base = opts.byok?.baseUrl?.trim() || "https://api.deepseek.com/v1";
    if (!isAcceptableByokBase(base)) {
      return {
        ok: false,
        code: "BYOK_INVALID",
        message: "自定义接口地址必须是 https:// 且属于受支持的模型供应商域名",
      };
    }
    return {
      ok: true,
      value: {
        provider: "byok",
        apiKey: byokKey,
        baseUrl: base.replace(/\/$/, ""),
        model: opts.byok?.model?.trim() || DEFAULT_TEXT_MODEL,
        modelVerified: false,
      },
    };
  }

  const arkKey = env.ARK_API_KEY?.trim();
  const llmKey = env.LLM_API_KEY?.trim();
  const requested = opts.requestedModel?.trim() || "";

  if (arkKey && requested && ARK_TEXT_SET.has(requested)) {
    return {
      ok: true,
      value: {
        provider: "ark",
        apiKey: arkKey,
        baseUrl: ARK_BASE,
        model: requested,
        modelVerified: isVerifiedModel(requested),
      },
    };
  }

  if (llmKey) {
    return {
      ok: true,
      value: {
        provider: "deepseek",
        apiKey: llmKey,
        baseUrl: (env.LLM_BASE_URL?.trim() || "https://api.deepseek.com/v1").replace(/\/$/, ""),
        model: env.LLM_MODEL?.trim() || DEFAULT_TEXT_MODEL,
        modelVerified: false,
      },
    };
  }

  if (arkKey) {
    // 只有方舟 key 时，用方舟自己的文本模型，绝不混用 DeepSeek 的模型名
    return {
      ok: true,
      value: {
        provider: "ark",
        apiKey: arkKey,
        baseUrl: ARK_BASE,
        model: DEFAULT_ARK_TEXT_MODEL,
        modelVerified: true,
      },
    };
  }

  return {
    ok: false,
    code: "NO_MODEL_CONFIGURED",
    message: "服务端未配置 ARK_API_KEY / LLM_API_KEY，无法调用模型",
  };
}
