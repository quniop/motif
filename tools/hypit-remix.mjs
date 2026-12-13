import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {join,resolve} from "node:path";
import {existsSync,readdirSync} from "node:fs";
import {readFile,writeFile,copyFile,mkdir,readdir} from "node:fs/promises";
import {setTimeout as sleep} from "node:timers/promises";

const run=promisify(execFile);
const kit=resolve(process.env.MOTIF_HYPIT_HOME||"../MOTIF-lab/hypit");
function cliPath(){
  if(process.env.MOTIF_HYPIT_CLI)return resolve(process.env.MOTIF_HYPIT_CLI);
  const cache=join(process.env.LOCALAPPDATA||"","npm-cache/_npx");
  const installed=existsSync(cache)?readdirSync(cache).filter(name=>/^[a-f0-9]+$/.test(name)).map(name=>join(cache,name,"node_modules")):[];
  return [resolve("node_modules"),join(kit,"node_modules"),...installed]
    .map(d=>join(d,"@hypit/hypit/bin/hypit.mjs")).find(existsSync);
}
const invalid=msg=>{throw new Error(msg,{cause:"input"})};
const motions={
  push:["1+0.19*p","0.5"],pull:["1.26-0.23*p","0.5"],
  left:["1.20","p"],right:["1.20","(1-p)"]
};
export async function remix(req,res,dir){
  const cli=cliPath();
  if(!cli||!existsSync(cli)||!existsSync(join(kit,"split_v2.svml")))invalid("未找到本机 Hypit 引擎或四段模板");
  if(!(Number(req.headers["content-length"])>0&&Number(req.headers["content-length"])<9e6))invalid("图片总大小超出限制");
  const parts=[];
  for await(const chunk of req) parts.push(chunk);
  const {shots,vertical}=JSON.parse(Buffer.concat(parts).toString());
  if(!Array.isArray(shots)||shots.length!==4||shots.some(s=>!Number.isInteger(s.frames)||s.frames<8||s.frames>240||
    !Object.hasOwn(motions,s.motion)||typeof s.image!=="string"||!/^data:image\/jpeg;base64,[\w+/=]+$/.test(s.image)))invalid("请检查四个镜头的图片和时长");
  const frames=shots.reduce((n,s)=>n+s.frames,0);
  if(frames>300)invalid("总时长请控制在 15 秒以内");
  const [w,h]=vertical?[432,768]:[768,432];
  const opts={cwd:dir,timeout:90000,windowsHide:true,env:{...process.env,TMP:dir,TEMP:dir,TMPDIR:dir}};
  const hypit=(...args)=>run(process.execPath,[cli,...args],opts);
  await mkdir(join(dir,"assets"));
  await mkdir(join(dir,".hypit"));
  for(const f of ["recipes.svs","package.json","hypit.runtime.json","build.svrun",".hypit/runtime"])
    await copyFile(join(kit,f),join(dir,f));
  let xml=(await readFile(join(kit,"split_v2.svml"),"utf8")).replace('width="432" height="768"','width="'+w+'" height="'+h+'"')
    .replace('end="18.5s"','end="'+frames/20+'s"');
  let at=0;
  for(const [i,s] of shots.entries()){
    const id=i+1,src="assets/in"+id+".jpg";
    const bytes=Buffer.from(s.image.split(",")[1],"base64");
    if(bytes.readUInt16BE(0)!==0xffd8)invalid("图片格式不正确");
    await writeFile(join(dir,src),bytes);
    const t="(0.5-0.5*cos(PI*on/"+(s.frames-1)+"))";
    const [z,x]=motions[s.motion].map(v=>v.replace("p",t));
    const vf="scale="+w*3+":"+h*3+",zoompan=z='"+z+"':x='(iw-iw/zoom)*"+x+"':y='(ih-ih/zoom)/2':d="+s.frames+":s="+w+"x"+h+":fps=20"+
      (i===0?",fade=in:d=0.18":"")+(i===3?",fade=out:st="+(s.frames/20-.28)+":d=0.28":"");
    await run("ffmpeg",["-nostdin","-v","error","-max_pixels","4000000","-f","image2","-c:v","mjpeg","-i",src,
      "-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-vf",vf,"-t",String(s.frames/20),"-pix_fmt","yuv420p",
      "-c:v","libx264","-crf","15","-c:a","aac","assets/seg"+id+".mp4"],opts);
    xml=xml.replace(new RegExp('<time:Window id="w'+id+'"[^>]+/>'),'<time:Window id="w'+id+'" from="'+at+'f" until="'+(at+s.frames)+'f"/>');
    at+=s.frames;
  }
  await writeFile(join(dir,"build.svml"),xml);
  try{
    await hypit("runtime","up");
    const {stdout}=await hypit("build","build.svrun");
    const id=stdout.match(/bld_[A-Za-z0-9_]+/)?.[0];
    if(!id)throw Error("Missing Hypit build ID");
    console.log("[Hypit]",id,frames,"frames");
    const base=join(dir,".hypit","results");
    for(let n=0;n<180;n++){
      await sleep(1000);
      if(!existsSync(base))continue;
      for(const day of await readdir(base)){
        const root=join(base,day,id),file=join(root,"result.json");
        if(!existsSync(file))continue;
        let result;
        try{result=JSON.parse(await readFile(file,"utf8"))}
        catch(e){if(e instanceof SyntaxError && n<179)continue;throw e}
        if(!result.outcome)continue;
        const path=result.outputs?.["final.video"]?.value?.path;
        if(result.outcome!=="complete"||!/^files\/file-\d+\.mp4$/.test(path))throw Error("Hypit build failed: "+id);
        const output=join(root,path);
        const check=await run("ffprobe",["-v","error","-select_streams","v:0","-show_entries","stream=width,height,duration","-of","json",output],opts);
        const video=JSON.parse(check.stdout).streams[0];
        if(video?.width!==w||video.height!==h||!(Math.abs(+video.duration-frames/20)<.1))throw Error("Unexpected Hypit timeline");
        res.writeHead(200,{"Content-Type":"video/mp4","Cache-Control":"no-store","X-Hypit-Build":id});
        res.end(await readFile(output));return;
      }
    }
    invalid("渲染超时，请缩短时长后重试");
  } finally {
    await hypit("runtime","down");
  }
}
