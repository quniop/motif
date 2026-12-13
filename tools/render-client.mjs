// Outbound only. Never use a destination, command or filename supplied by the queue.
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
const key=readFileSync(join(process.env.LOCALAPPDATA,"MotifStudio","relay.key"),"utf8").trim();
if(!/^[0-9a-f]{64}$/.test(key))throw Error("Missing render credential");
const host=process.argv.includes("--preview")?"render-preview.motif-studio-azt.pages.dev":"motif-studio-azt.pages.dev";
const local="http://127.0.0.1:3017";
function queue(path,headers={},body){
  return fetch("https://"+host+"/api/"+path,{method:"POST",headers:{Authorization:key,...headers},body,
    redirect:"error",signal:AbortSignal.timeout(48000)});
}
let last="";
function log(s){if(s!==last){console.log(new Date().toISOString(),s);last=s}}
while(true){
  try{
    log("Waiting on "+host);
    const r=await queue("claim");
    if(r.status===204){await delay(350);continue}
    if(r.status!==200){log("Queue HTTP "+r.status);await delay(7000);continue}
    const id=r.headers.get("X-Job"),route=r.headers.get("X-Route");
    if(!id||!["local-cut","hypit-remix","story-render","transcribe"].includes(route))throw Error("Rejected job");
    log("Rendering "+route);
    const result={"X-Job":id,"X-Result":"422"};
    let output;
    try{
      const body=await r.arrayBuffer();
      if(!body.byteLength||body.byteLength>16777216)throw Error("Oversize job");
      const h=new Headers({Origin:local});
      for(const k of ["Content-Type","X-Motif-Plan","X-Motif-Seconds"])if(r.headers.has(k))h.set(k,r.headers.get(k));
      const res=await fetch(local+"/api/"+route,{method:"POST",headers:h,body,redirect:"error",signal:AbortSignal.timeout(102000)});
      result["X-Result"]=String(res.status);
      if(res.ok){
        const data=await res.arrayBuffer();
        if(data.byteLength>32*1024*1024)result["X-Result"]="422";
        else output=data;
        if(res.headers.has("X-Hypit-Build"))result["X-Hypit-Build"]=res.headers.get("X-Hypit-Build");
      }else await res.body?.cancel();
    }catch{result["X-Result"]="422";log("Processing interrupted")}
    const ack=await queue("complete",result,output);
    log("Render "+result["X-Result"]+" / receipt "+ack.status);
  }catch(e){log("Retrying: "+(e.cause?.code||e.name));await delay(4500)}
}
