"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { loadCalls } from "@/lib/call-log";
import {
  anonymousMetrics, modelMetrics, parseRate, type PriceList, type TokenRate,
} from "@/lib/model-metrics";

const priceKey = "motif_token_rates_v1";
const tab = "rounded-lg border border-white/10 px-3 py-2 hover:border-white/30 aria-pressed:bg-[#ebe0cc] aria-pressed:text-black disabled:opacity-40";

function subscribe(refresh: () => void) {
  window.addEventListener("motif:metrics-cleared", refresh);
  window.addEventListener("storage", refresh);
  window.addEventListener("focus", refresh);
  return () => {
    window.removeEventListener("motif:metrics-cleared", refresh);
    window.removeEventListener("storage", refresh);
    window.removeEventListener("focus", refresh);
  };
}

// Reading on render also catches Lab's same-tab clear action, which emits no storage event.
const snapshot = () => JSON.stringify(loadCalls());
const empty = () => "[]";

function yuan(n: number | null) {
  if (n === null) return "未计";
  if (n > 0 && n < 0.000001) return "< ¥0.000001";
  return "¥" + n.toLocaleString("zh-CN", {maximumFractionDigits: 6});
}
const percent = (r: number | null) => r === null ? "—" : (100 * r).toFixed(1) + "%";
const ms = (n: number | null) => n === null ? "—" : n + " ms";

export function ModelMetrics() {
  const serialized = useSyncExternalStore(subscribe, snapshot, empty);
  const [prices, setPrices] = useState<PriceList>({});
  const [warning, setWarning] = useState("");
  const [group, setGroup] = useState<"models" | "engines">("models");
  const report = useMemo(() => modelMetrics(JSON.parse(serialized), prices), [serialized, prices]);
  const {overall: all} = report;

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(priceKey) ?? "{}");
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) throw new Error();
      const valid: PriceList = {};
      for (const [key, row] of Object.entries(saved as PriceList)) {
        if (typeof row?.input === "string" && typeof row?.output === "string") {
          valid[key] = {input: row.input, output: row.output};
        }
      }
      setPrices(valid);
    } catch { setWarning("读取本地费率失败，请重新填写。"); }
  }, []);

  function changeRate(key: string, field: keyof TokenRate, value: string) {
    const row = prices[key] ?? {input:"", output:""};
    const next = {...prices, [key]: {...row, [field]:value}};
    setPrices(next);
    try {
      localStorage.setItem(priceKey, JSON.stringify(next));
      setWarning("");
    } catch { setWarning("浏览器未保存本次费率，当前页面仍可估算。"); }
  }

  function download() {
    const data = JSON.stringify(anonymousMetrics(report), null, 2);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], {type:"application/json"}));
    a.download = "MOTIF-model-metrics.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return <section aria-label="模型调用与成本" className="studio-surface space-y-4 rounded-2xl p-5 text-xs text-zinc-300">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight text-[#f5f4f0]">模型用量与成本</h1>
      <button type="button" disabled={!all.calls} className={tab} onClick={download}>导出匿名报告</button>
    </div>
    <p className="leading-relaxed text-zinc-400">统计本机最近 300 条记录中的模型请求，未计入模板、规则及无效记录 {report.excluded} 条。请求成功率不代表内容准确率。</p>
    {!all.calls ? <p className="rounded-xl bg-black/30 p-4">尚无模型请求。尝试分析一条原片，再回到这里查看。</p> : <>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          ["请求成功率",percent(all.successRate),all.succeeded+" 成功 / "+all.failed+" 失败"],
          ["中位耗时",ms(all.medianMs),"P95 "+ms(all.p95Ms)+" · "+all.latencySamples+" 条有耗时"],
          ["已知 Token",all.totalTokens?.toLocaleString("zh-CN") ?? "未返回",all.knownTotals+" / "+all.calls+" 条有总量"],
          ["费用估算",yuan(all.estimatedCny),all.priced+" / "+all.calls+" 条已计"],
        ].map(([title,value,detail])=><div key={title} className="min-w-0 rounded-xl bg-black/30 p-3">
          <span className="text-zinc-400">{title}</span>
          <strong className="my-1 block break-all font-mono text-lg text-[#ebe0cc]">{value}</strong>
          <span className="text-zinc-400">{detail}</span>
        </div>)}
      </div>
      <div className="flex gap-2">
        <button type="button" className={tab} aria-pressed={group==="models"} onClick={()=>setGroup("models")}>按模型</button>
        <button type="button" className={tab} aria-pressed={group==="engines"} onClick={()=>setGroup("engines")}>按引擎</button>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.15fr]">
        <figure className="min-w-0 space-y-4 rounded-xl border border-white/10 p-4">
          <figcaption className="flex items-center justify-between gap-2">
            <strong className="text-sm text-white">请求分布</strong>
            <span className="flex gap-3 text-zinc-400"><span>成功 <span className="text-[#ebe0cc]">●</span></span><span>失败 <span className="text-red-300">●</span></span></span>
          </figcaption>
          {report[group].map(({key,label,stats:s})=><div key={key} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate" title={label}>{label}</span>
              <span className="shrink-0 tabular-nums text-zinc-400">{s.calls} 次 · 占 {percent(s.calls/all.calls)}</span>
            </div>
            <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full bg-white/[.06]">
              <div className="bg-[#ebe0cc]" style={{width:100*s.succeeded/all.calls+"%"}}/>
              <div className="bg-red-300" style={{width:100*s.failed/all.calls+"%"}}/>
            </div>
          </div>)}
        </figure>
        <figure className="min-w-0 rounded-xl border border-white/10 p-4">
          <figcaption className="text-sm font-semibold text-white">费用估算覆盖率</figcaption>
          <div className="mt-4 flex flex-wrap items-center gap-6">
            <div className="grid size-28 place-items-center rounded-full" style={{background:
              "conic-gradient(#ebe0cc 0 "+100*all.priced/all.calls+"%, #9aabbd 0 "+100*(all.priced+all.missingPrices)/all.calls+"%, #45454c 0)"}}>
              <div className="grid size-[86px] place-items-center rounded-full bg-[#151519] font-mono text-base text-[#ebe0cc]">{percent(all.priced/all.calls)}</div>
            </div>
            <div className="min-w-32 flex-1 space-y-3">
              {[["已估算",all.priced,"#ebe0cc"],["缺少费率",all.missingPrices,"#9aabbd"],["缺少用量",all.missingUsage,"#45454c"]].map(([label,count,color])=>
                <div key={label} className="flex items-center gap-2">
                  <span className="size-2 rounded-full" style={{background:String(color)}}/>{label}
                  <span className="ml-auto tabular-nums">{count} 次</span>
                </div>)}
            </div>
          </div>
        </figure>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left tabular-nums">
          <thead className="text-zinc-400"><tr>
            {[group==="models" ? "服务商 / 模型" : "引擎","成功 / 总数","成功率","中位耗时","P95","已知 Token","已计条数","估算"].map(h=><th scope="col" key={h} className="py-2 pr-3 font-normal">{h}</th>)}
          </tr></thead>
          <tbody>{report[group].map(({key,label,stats:s})=><tr className="border-t border-white/10" key={key}>
            <th scope="row" className="max-w-52 break-all py-3 pr-3 font-medium">{label}</th>
            <td>{s.succeeded} / {s.calls}</td><td>{percent(s.successRate)}</td>
            <td>{ms(s.medianMs)}</td><td>{ms(s.p95Ms)}</td>
            <td>{s.totalTokens?.toLocaleString("zh-CN") ?? "—"}</td>
            <td>{s.priced} / {s.calls}</td><td>{yuan(s.estimatedCny)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="leading-relaxed text-zinc-400">未计费的请求中，{all.missingUsage} 条缺输入或输出用量，{all.missingPrices} 条费率不全。历史请求按当前费率估算，未考虑按张、时长或缓存等计费差异，请以账单为准。</p>
      <details className="rounded-xl border border-white/10 px-4 py-3">
        <summary className="cursor-pointer text-[#ebe0cc]">设置模型费率 · 人民币 / 百万 Token</summary>
        <p className="my-3 text-zinc-400">输入与输出均需填写非负数字。留空表示未知，0 表示免费。费率仅保存在当前浏览器，独立于调用记录。</p>
        {report.models.map(({key,label})=><div key={key} className="grid grid-cols-2 items-center gap-3 border-t border-white/10 py-3 sm:grid-cols-[2fr_1fr_1fr]">
          <span className="col-span-2 break-all sm:col-span-1">{label}</span>
          {(["input","output"] as const).map(field=>{
            const value = prices[key]?.[field] ?? "";
            const invalid = value !== "" && parseRate(value) === null;
            const name = field==="input" ? "输入" : "输出";
            return <label key={field} className="flex min-w-0 items-center gap-2">
              <span className="shrink-0">{name}</span>
              <input aria-label={label+" "+name+"费率"} aria-invalid={invalid} inputMode="decimal"
                value={value} onChange={e=>changeRate(key,field,e.target.value)}
                maxLength={24} placeholder="未设置" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-2 py-2 aria-invalid:border-red-400"/>
              {invalid && <span className="shrink-0 text-red-300">无效</span>}
            </label>;
          })}
        </div>)}
      </details>
      {warning && <p role="alert" className="text-red-300">{warning}</p>}
    </>}
  </section>;
}
