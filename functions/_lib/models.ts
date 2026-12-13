/**
 * 模型策略的单一来源在 src/lib/model-policy.ts。
 * 前端与边缘函数共用同一份常量，避免白名单在多处漂移。
 */
export * from "../../src/lib/model-policy";
