type Env={RENDER:{idFromName(n:string):unknown;get(id:unknown):{fetch(r:Request):Promise<Response>}}};
export async function onRequestPost({request,env}:{request:Request;env:Env}){
  const url=new URL(request.url);
  const path=url.pathname.slice(5);
  const machine=path==="claim"||path==="complete";
  const fail=(status:number)=>{
    const error=status===413?"请上传 16 MB 以内的素材":status===422?"处理失败，请检查素材格式后重试":status===409||status===429?"正在处理其他任务，请稍后再试":"服务暂时繁忙，请稍后重试";
    return new Response(machine?null:path==="transcribe"?JSON.stringify({error}):error,{status,headers:{"Content-Type":"text/plain;charset=utf-8","Cache-Control":"no-store"}});
  };
  const h=new Headers();
  if(machine){
    for(const key of ["Authorization","X-Job","X-Result","X-Hypit-Build"])if(request.headers.has(key))h.set(key,request.headers.get(key)!);
    if(!h.has("Authorization"))return fail(403);
  }else{
    if(request.headers.get("Origin")!==url.origin)return fail(403);
    const n=Number(request.headers.get("Content-Length"));
    if(!(n>0&&n<=16777216))return fail(413);
    h.set("X-Visitor",request.headers.get("CF-Connecting-IP")||"guest");
    for(const key of ["Content-Type","X-Motif-Plan","X-Motif-Seconds"])if(request.headers.has(key))h.set(key,request.headers.get(key)!);
  }
  try{
    const q=env.RENDER.get(env.RENDER.idFromName("studio"));
    const r=await q.fetch(new Request("https://queue/"+path,{method:"POST",headers:h,body:request.body}));
    return r.ok?r:fail(r.status);
  }catch{return fail(503)}
}
