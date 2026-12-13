import {parseLocal,revise} from "../src/lib/cut-project.ts";
import {writeFileSync} from "node:fs";
const groups=[
 ["区间裁剪",[
 ["保留前 6 秒","0:6"],["截取后4秒","8:12"],["删掉前2秒","2:12"],["删除结尾3秒","0:9"],
 ["只保留开头5秒","0:5"],["去掉后1.5秒","0:10.5"],["前2s","0:2"],["截取开头2秒","0:2"],
 ["保留后2秒","8:12",2],["删除前1秒","1.5:12",1.5],["只保留前8秒","0:4",.5],["删除最后3秒","0:9"]]],
 ["镜头选择",[
 ["保留第1段","0:4"],["删掉第 2 段","0:4,8:12"],["去掉第3个镜头","0:8"],["只保留第2镜头","4:8"],
 ["删除第1个镜头","4:12"],["保留第3段","8:12"],["删除第二段","0:4,8:12"],["去掉最后一个镜头","0:8"]]],
 ["口语表达",[
 ["开头3秒","0:3"],["结尾 2 秒","10:12"],["只留前5秒","0:5"],["掐掉开头两秒","2:12"],["把最后4秒剪掉","0:8"],["保留中间4秒","4:8"]]],
 ["越界保护",[
 ["删除第8段","拒绝"],["保留前15秒","拒绝"],["去掉前0秒","拒绝"],["只保留第0段","拒绝"]]]
];
const rows=[];
for(const [category,cases] of groups)for(const [command,expected,speed=1] of cases){
 const base={speed,tone:"original",mute:false,captions:[],clips:[0,4,8].map((start,i)=>({id:i+1,start,end:start+4}))};
 const action=parseLocal(command,speed);
 let actual="未命中";
 if(action)try{
  const intervals=[];
  for(const c of revise(base,action).plan.clips){
   const prev=intervals.at(-1);
   if(prev?.end===c.start)prev.end=c.end;
   else intervals.push({...c});
  }
  actual=intervals.map(c=>c.start+":"+c.end).join(",");
 }catch(e){if(!/时长|编号/.test(e.message))throw e;actual="拒绝"}
 rows.push({category,command,speed,expected,actual,ok:expected===actual});
}
writeFileSync("eval/runs/bench/commands.json",JSON.stringify(rows));
console.log(rows.filter(r=>r.ok).length,rows.length);
