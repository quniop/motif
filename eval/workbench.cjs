// Run against a local studio, using an isolated Chromium profile per case.
const fs=require("node:fs"), {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");
const dir="eval/runs/bench";fs.mkdirSync(dir,{recursive:true});
const root="http://127.0.0.1:3017/";
async function run(){
 const b=await chromium.launch({channel:"chrome"});
 const mode=process.argv[2]||"render";
 const files=mode!=="scan"?["motif_001","motif_002","motif_003","motif_004","motif_005","motif_006"].map(id=>"public/videos/"+id+".mp4"):fs.readdirSync(dir).filter(n=>/^shot.*mp4$/.test(n)).sort().map(n=>dir+"/"+n);
 if(!files.length)throw Error("No cases");
 try{
 for(const file of files){
 const name=file.split("/").pop().split(".")[0];
 if(mode==="retry"){
   if(JSON.parse(fs.readFileSync(dir+"/"+name+".json")).http!==409)continue;
   await new Promise(r=>setTimeout(r,14000));
 }
 const p=await b.newPage({viewport:{width:1440,height:900}});
 const btn=name=>p.getByRole("button",{name,exact:true});
 const row={name,revision:require("node:child_process").execFileSync("git",["rev-parse","--short","HEAD"],{encoding:"utf8"}).trim()};p.setDefaultTimeout(45000);
 try{
  await p.goto(root,{waitUntil:"networkidle"});
  const picker=p.waitForEvent("filechooser");await btn("导入参考视频").click();await (await picker).setFiles(file);
  await p.getByText("已保存",{exact:true}).waitFor();
  const scan=await p.evaluate(async()=>{
   for(const db of await indexedDB.databases()){
    const conn=await new Promise(r=>{const a=indexedDB.open(db.name);a.onsuccess=()=>r(a.result)});
    for(const store of conn.objectStoreNames){
     const data=await new Promise(r=>{const a=conn.transaction(store).objectStore(store).getAll();a.onsuccess=()=>r(a.result)});
     const s=data.find(x=>x.scan)?.scan;if(s)return {cuts:s.cutsSec.slice(1),seconds:s.durationSec,samples:s.windows.map(w=>w.sample)};
    }
   }
  });
  if(!scan)throw Error("No project scan");Object.assign(row,scan);
  if(mode!=="scan"){
   await btn("复刻").click();await btn("6 秒").click();
   const pending=p.waitForResponse(r=>r.url().endsWith("/api/hypit-remix"),{timeout:360000});
   const t=performance.now();await btn("生成同款视频").click();
   const res=await pending;row.http=res.status();row.id=res.headers()["x-hypit-build"];
   const body=await res.body();row.ms=Math.round(performance.now()-t);
   if(!res.ok()||!row.id)throw Error("render "+res.status());
   const shots=res.request().postDataJSON().shots;
   row.frames=shots.map(s=>s.frames);
   shots.forEach((s,i)=>fs.writeFileSync(dir+"/"+name+"-"+i+".jpg",Buffer.from(s.image.split(",")[1],"base64")));
   fs.writeFileSync(dir+"/"+name+".mp4",body);
  }
 }catch(e){row.error=e.message.slice(0,120);console.log((await p.locator("body").innerText()).slice(0,140))}
 console.log(name,row.ms,row.error||"ok");
 fs.writeFileSync(dir+"/"+name+(mode==="retry"?".retry":"")+".json",JSON.stringify(row));
 await p.close();
 }
 }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
