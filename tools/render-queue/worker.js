export default {fetch(){return new Response(null,{status:404})}};
const deny=status=>new Response(null,{status});
const paths=["local-cut","story-render","transcribe","hypit-remix"];
export class RenderQueue {
  constructor(ctx,env){this.env=env;this.usage=new Map()}
  async fetch(req){
    const path=new URL(req.url).pathname.slice(1);
    if(req.method!=="POST")return deny(405);
    if(path==="claim"||path==="complete"){
      const bytes=new TextEncoder().encode(req.headers.get("Authorization")||"");
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
      if(hash!==this.env.KEY_DIGEST)return deny(403);
      if(path==="complete"){
        const job=this.job;
        if(!job||req.headers.get("X-Job")!==job.id)return deny(410);
        const code=Number(req.headers.get("X-Result"));
        const h=new Headers({"Cache-Control":"no-store","Content-Type":job.path==="transcribe"?"application/json":"video/mp4"});
        const build=req.headers.get("X-Hypit-Build");
        if(build&&/^bld_[a-zA-Z0-9_]+$/.test(build))h.set("X-Hypit-Build",build);
        const body=code===200?await req.arrayBuffer():null;
        job.resolve(code===200?new Response(body,{headers:h}):deny(code===409?409:422));
        return deny(204);
      }
      if(this.waiter||this.job)return deny(409);
      return new Promise(resolve=>{
        const timer=setTimeout(()=>{this.waiter=null;resolve(deny(204))},25000);
        this.waiter=r=>{clearTimeout(timer);this.waiter=null;resolve(r)};
      });
    }
    if(!paths.includes(path))return deny(404);
    const now=Date.now(),ip=req.headers.get("X-Visitor");
    for(const [k,v] of this.usage)if(v.until<=now)this.usage.delete(k);
    const used=this.usage.get(ip)||{n:0,until:now+300000};
    if(used.n>=6)return deny(429);
    // A long poll may end just before a request arrives. Bridge the reconnect gap.
    if(this.job||this.pending)return deny(409);
    if(!this.waiter){
      this.pending=true;
      try{
        for(let n=0;n<24&&!this.waiter;n++)await new Promise(r=>setTimeout(r,250));
      }finally{this.pending=false}
      if(!this.waiter)return deny(503);
    }
    const h=new Headers({"X-Route":path,"X-Job":crypto.randomUUID()});
    for(const key of ["content-type","x-motif-plan","x-motif-seconds"])if(req.headers.has(key))h.set(key,req.headers.get(key));
    const input=await req.arrayBuffer();
    if(!input.byteLength||input.byteLength>16777216)return deny(413);
    if(!this.waiter||this.job)return deny(409);
    used.n++;this.usage.set(ip,used);
    return new Promise(resolve=>{
      const timer=setTimeout(()=>{this.job=null;resolve(deny(504))},110000);
      this.job={id:h.get("X-Job"),path,resolve:r=>{clearTimeout(timer);this.job=null;resolve(r)}};
      this.waiter(new Response(input,{headers:h}));
    });
  }
}
