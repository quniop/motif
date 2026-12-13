"""Score delivered media, not response flags. Run after workbench.cjs and commands.mjs."""
import json,math,sys,subprocess
from pathlib import Path
from datetime import datetime,timezone
import cv2,numpy as np,onnxruntime as ort
D=Path("eval/runs/bench")
def load(name):return json.loads((D/(name+".json")).read_text("utf8"))
def mean(v):return round(float(np.mean(v)),4) if v else None
def ratio(a,b):return round(a/b,4) if b else 0
def detection():
    cases=load("cases")
    rows=[]
    for name,meta in cases.items():
        row=load(name)
        if "error" in row:raise ValueError(row)
        cuts=row["cuts"]
        assert abs(row["seconds"]-61/15)<.02
        expected=meta["label"]!="E"
        delta=min((abs(t-2) for t in cuts),default=10)
        hit=expected and delta<=.500001
        rows.append(dict(name=name,label=meta["label"],origin=meta["origin"],cuts=cuts,hit=hit,
            errorSec=round(delta,2) if hit else None))
    tp=sum(r["hit"] for r in rows)
    pred=sum(len(r["cuts"]) for r in rows)
    ref=sum(r["label"]!="E" for r in rows)
    return dict(tp=tp,predicted=pred,expected=ref,precision=ratio(tp,pred),recall=ratio(tp,ref),
        f1=ratio(2*tp,pred+ref),mae=mean([r["errorSec"] for r in rows if r["hit"]]),rows=rows)
def gray(im):return cv2.cvtColor(cv2.resize(im,(256,256),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY).astype("float32")
def ssim(a,b):
    x,y=gray(a),gray(b)
    blur=lambda m:cv2.GaussianBlur(m,(11,11),1.5)
    u,v=blur(x),blur(y)
    score=((2*u*v+6.5025)*(2*(blur(x*y)-u*v)+58.5225))/((u*u+v*v+6.5025)*(blur(x*x)+blur(y*y)-u*u-v*v+58.5225))
    return float(score[5:-5,5:-5].mean())
def features(img):
    h,w=img.shape[:2];scale=224/min(h,w)
    z=cv2.resize(img,(round(w*scale),round(h*scale)),interpolation=cv2.INTER_CUBIC)
    y,x=(z.shape[0]-224)//2,(z.shape[1]-224)//2
    rgb=z[y:y+224,x:x+224,::-1]/255.
    t=(rgb-[.48145466,.4578275,.40821073])/[.26862954,.26130258,.27577711]
    emb=model.run(["image_embeds"],{"pixel_values":t.transpose(2,0,1)[None].astype(np.float32)})[0][0]
    return emb/np.linalg.norm(emb)
def quality(row):
    name=row["name"]
    cap=cv2.VideoCapture(str(D/(name+".mp4")))
    frames=[]
    while True:
        ok,img=cap.read()
        if not ok:break
        frames.append(img)
    fps=cap.get(cv2.CAP_PROP_FPS);cap.release()
    if len(frames)!=120 or fps!=20 or sum(row["frames"])!=120:return {"ok":False}
    start=0;struct=[];clip=[];changes=[]
    for i,n in enumerate(row["frames"]):
        src=cv2.imread(str(D/f"{name}-{i}.jpg"))
        vec=features(src)
        for q in [.25,.5,.75]:
            frame=frames[start+int(n*q)]
            struct.append(ssim(src,frame))
            clip.append(float(vec@features(frame)))
        g=[gray(x) for x in frames[start:start+n]]
        changes.extend(float(np.abs(a-b).mean()) for a,b in zip(g,g[1:]))
        start+=n
    return dict(ok=True,ssim=mean(struct),clip=mean(clip),pairs=len(changes),still=sum(d<.25 for d in changes))
def generate():
    rows=[]
    for i in range(1,7):
        name=f"motif_{i:03}"
        first=load(name)
        final=load(name+".retry") if first.get("http")==409 else first
        r=dict(name=name,first=first.get("http",0),status=final.get("http",0),
               ms=final.get("ms",0),id=final.get("id",""),ok=False)
        if r["status"]==200:r.update(quality(final))
        rows.append(r)
    success=[r for r in rows if r["ok"]]
    times=sorted(r["ms"] for r in success)
    def pct(q):return times[math.ceil(len(times)*q)-1] if times else None
    return dict(rows=rows,first=sum(r["first"]==200 and r["ok"] for r in rows),delivered=len(times),
        p50=int(np.median(times)) if times else None,p95=pct(.95),ssim=mean([r["ssim"] for r in success]),clip=mean([r["clip"] for r in success]),
        still=sum(r["still"] for r in success),pairs=sum(r["pairs"] for r in success))
opts=ort.SessionOptions();opts.intra_op_num_threads=3
model=ort.InferenceSession(str(D/"clip.onnx"),opts,providers=["CPUExecutionProvider"])
report=dict(date=datetime.now(timezone.utc).isoformat(),revision=load("motif_001")["revision"],
            detection=detection(),commands=load("commands"),render=generate())
dest=Path(sys.argv[1] if len(sys.argv)>1 else "eval/runs/result.json")
dest.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
print({k:v for k,v in report["detection"].items() if k!="rows"},report["render"])
