"""Fetch a fixed prefix of the published test shard. Never extract untrusted paths."""
import hashlib,json,subprocess,tarfile
from pathlib import Path
root=Path("eval/runs/bench")
root.mkdir(exist_ok=True,parents=True)
def fetch(name,url,digest,*args):
    file=root/name
    if not file.exists():
        subprocess.run(["curl","-fLsS","--retry","1",*args,url,"-o",str(file)],check=True)
    if hashlib.sha256(file.read_bytes()).hexdigest()!=digest:
        raise ValueError("Input checksum changed: "+name)
    return file
shard=fetch("dataset.tar","https://huggingface.co/datasets/it-just-works/shot-boundary-detection/resolve/72866df9fdd8aca03db197ee2265db5077d6c73d/test/test-000000.tar",
    "c6b69772f19aee55c41b323aa499cb994e37d3d247d39ca325e5fe905ba41711","--range","0-16777215","--max-filesize","16777216")
fetch("clip.onnx","https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/vision_model_quantized.onnx",
    "583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299")
count=dict.fromkeys("CTE",0)
cases={}
with tarfile.open(shard) as tar:
    for item in tar:
        if item.offset_data+item.size>shard.stat().st_size:break
        if item.name.endswith(".mp4"):media=item;continue
        if not item.name.endswith(".json"):continue
        meta=json.load(tar.extractfile(item))
        label=meta["label"]
        if count[label]>=20:continue
        key=item.name.split(".")[0]
        assert key.isdigit()
        name="shot"+key
        assert media.name==key+".mp4"
        data=tar.extractfile(media).read()
        # Retain all 61 frames. A common frame clock puts the annotated center at 2s.
        src=root/"original.mp4"
        src.write_bytes(data)
        subprocess.run(["ffmpeg","-loglevel","error","-y","-protocol_whitelist","file","-f","mov","-i",str(src),
            "-an","-vf","setpts=N/(15*TB)","-r","15","-c:v","libx264","-crf","15","-pix_fmt","yuv420p",str(root/(name+".mp4"))],check=True)
        cases[name]={"label":label,"origin":meta["origin"],"video":meta["video_id"]}
        count[label]+=1
        if min(count.values())==20:break
assert len(cases)==60
(root/"cases.json").write_text(json.dumps(cases))
print(count)
