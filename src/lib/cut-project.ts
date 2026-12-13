import type { BrowserSceneScanResult } from "./browser-scene-detect";
import type { Analysis } from "./video-analysis";

export type Clip = { id: number; start: number; end: number };
export type Caption = { start: number; end: number; text: string };
export type Edit =
  | { type: "trim"; seconds: number; side: "head" | "tail"; mode: "keep" | "remove" }
  | { type: "shot"; id: number; mode: "keep" | "remove" }
  | { type: "speed"; value: 0.5 | 1 | 1.5 | 2 }
  | { type: "tone"; value: "original" | "warm" | "mono" }
  | { type: "mute"; value: boolean };

export type Replacement = {
  id:number; file:File; offset:number; reason?:string;
};
export type Plan = {
  clips: Clip[];
  speed: 0.5 | 1 | 1.5 | 2;
  tone: "original" | "warm" | "mono";
  mute: boolean;
  captions: Caption[];
  replacement?: { id: number; file: File }; // v1 IndexedDB records
  replacements?: Replacement[];
};
export function mediaOf(p: Plan):Replacement[] {
  return p.replacements ?? (p.replacement ? [{...p.replacement,offset:0}] : []);
}

export function replaceMedia(p:Plan, changes:Replacement[], originalSize:number):Plan {
  const combined = [...mediaOf(p).filter(prev=>!changes.some(c=>c.id===prev.id)),...changes];
  if (combined.length>8) throw new Error("一次最多替换 8 个镜头，请先还原部分镜头");
  if (combined.reduce((sum,c)=>sum+c.file.size,originalSize)>300*1024*1024)
    throw new Error("原片与全部替换素材合计不能超过 300 MB");
  return {...p,replacement:undefined,replacements:combined};
}

export type Revision = { label: string; plan: Plan; prompt?: string; model?: string };
export type Project = {
  id: string;
  saved: number;
  file: File;
  scan: BrowserSceneScanResult;
  revisions: Revision[];
  index: number;
  analysis?: Analysis;
};
export type Summary = Pick<Project,"id"|"saved"> & { name: string };

export const total = (clips: Clip[]) => clips.reduce((n,c) => n + (c.end - c.start), 0);
export const lengthOf = (p: Plan) => total(p.clips) / p.speed;
export const toneNames = { original: "原色", warm: "暖色", mono: "黑白" };

export function initialClips(scan: BrowserSceneScanResult) {
  const cuts = scan.cutsSec.filter(t => t < scan.durationSec - 0.04);
  return cuts.map((start,i) => ({ id: i+1, start, end: cuts[i+1] ?? scan.durationSec }));
}

export function parseLocal(text: string, speed: number): Edit | null {
  const cmd = text.replace(/\s/g, "").replace("半分钟","30秒");
  const shot = /^(删除|删掉|去掉|只保留|保留)第(\d+)(段|个镜头|镜头)$/.exec(cmd);
  if (shot) return {type:"shot",id:Number(shot[2]),mode:shot[1].includes("保留")?"keep":"remove"};
  const m = /^(只保留|保留|截取|删除|去掉|删掉)?(前|后|开头|结尾)(\d+(?:\.\d+)?)(秒|s)$/.exec(cmd);
  if (!m) return null;
  return {type:"trim",seconds:Number(m[3])*speed,side:["前","开头"].includes(m[2])?"head":"tail",
    mode:["删除","去掉","删掉"].includes(m[1])?"remove":"keep"};
}

export function revise(p: Plan, action: Edit): Revision {
  const plan = {...p};
  let label: string;
  switch(action.type) {
    case "speed":
      if (![0.5,1,1.5,2].includes(action.value)) throw new Error("不支持这个速度");
      plan.speed = action.value;
      label = action.value + " 倍速";
      break;
    case "tone":
      plan.tone = action.value;
      label = toneNames[action.value];
      break;
    case "mute":
      plan.mute = action.value;
      label = action.value ? "静音" : "恢复声音";
      break;
    case "shot": {
      const keep = action.mode === "keep";
      if (!p.clips.some(c=>c.id===action.id)) throw new Error("当前方案里没有这个编号的镜头");
      plan.clips = p.clips.filter(c=>(c.id===action.id)===keep);
      label = (keep?"保留":"删除")+"第 "+action.id+" 段";
      break;
    }
    case "trim": {
      const n = action.seconds;
      const length = total(p.clips);
      if (!Number.isFinite(n) || n < 0.04 || n > length+0.001)
        throw new Error("请输入有效时长，当前成片为 "+lengthOf(p).toFixed(2)+" 秒");
      const keep = action.mode==="keep", front = action.side==="head";
      const retained = keep ? n : length-n;
      const left = front===keep ? 0 : length-retained;
      const right = front===keep ? retained : length;
      let offset = 0;
      plan.clips = p.clips.map(c=>{
        const start = Math.max(c.start,c.start + (left-offset));
        const end = Math.min(c.end,c.start + (right-offset));
        offset += c.end-c.start;
        return {...c,start,end};
      }).filter(c=>c.end-c.start>=0.04);
      label = (keep?"保留":"删除")+(front?"前":"后")+Number((n/p.speed).toFixed(3))+" 秒";
      break;
    }
    default: throw new Error("未识别的操作");
  }
  if (!plan.clips.length) throw new Error("至少要保留一个镜头");
  if (plan.clips !== p.clips && mediaOf(p).length) {
    plan.replacements = mediaOf(p).flatMap(media=>{
      const prev=p.clips.find(c=>c.id===media.id);
      const next=plan.clips.find(c=>c.id===media.id);
      return prev && next ? [{...media,offset:media.offset+Math.max(0,next.start-prev.start)}] : [];
    });
    delete plan.replacement;
  }
  return {plan,label};
}

// Store media and history atomically. A failed save never replaces the prior snapshot.
async function run<T>(mode: IDBTransactionMode, fn: (tx: IDBTransaction)=>IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve,reject)=>{
    const req = indexedDB.open("motif-quick-cut",1);
    req.onupgradeneeded = () => {
      for (const name of ["projects","titles"]) req.result.createObjectStore(name,{keyPath:"id"});
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<T>((resolve,reject)=>{
      const tx = db.transaction(["projects","titles"],mode);
      tx.onabort = () => reject(tx.error || new Error("存储事务中断"));
      try {
        const result = fn(tx);
        tx.oncomplete = () => resolve(result.result);
      } catch(e) { tx.abort(); reject(e); }
    });
  } finally { db.close(); }
}
export const saveCut = (project: Project) => run("readwrite",tx=>{
  tx.objectStore("titles").put({id:project.id,saved:project.saved,name:project.file.name});
  return tx.objectStore("projects").put(project);
});
export const readCut = (id:string) => run<Project|undefined>("readonly",tx=>tx.objectStore("projects").get(id));
export const listCuts = async () => (await run<Summary[]>("readonly",tx=>tx.objectStore("titles").getAll()))
  .sort((a,b)=>b.saved-a.saved);
export const deleteCut = (id:string) => run("readwrite",tx=>{
  tx.objectStore("titles").delete(id);
  return tx.objectStore("projects").delete(id);
});
