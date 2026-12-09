import shutil
import urllib.request
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART_DIR = ROOT / "pipeline" / "art"
ART_DIR.mkdir(parents=True, exist_ok=True)
BRAIN_DIR = Path(r"C:\Users\Lenovo\.gemini\antigravity\brain\0d6b83e4-71cd-4136-b19c-151ceeefdbf2")

# 1. Copy our 3 already-generated real editorial studio photos
GENERATED_MAP = {
    "motif_006.jpg": "motif_006_1796813591126.jpg",
    "motif_009.jpg": "motif_009_1796813574837.jpg",
    "motif_013.jpg": "motif_013_1796813572680.jpg",
}
for dst_name, src_name in GENERATED_MAP.items():
    src = BRAIN_DIR / src_name
    if src.exists():
        shutil.copyfile(src, ART_DIR / dst_name)
        print(f"[GEN-COPY] {dst_name}")

# 2. Curated minimalist studio / workspace / architecture / cinema Unsplash photo IDs
# High-taste editorial photography matching Cosmos.so & Kinfolk aesthetic
UNSPLASH_MAP = {
    "motif_001.jpg": "https://images.unsplash.com/photo-1499951360447-b19be8fe80f5?w=720&q=85&fit=crop",
    "motif_002.jpg": "https://images.unsplash.com/photo-1456324504439-367cee3b3c32?w=720&q=85&fit=crop",
    "motif_003.jpg": "https://images.unsplash.com/photo-1497215842964-222b430dc094?w=720&q=85&fit=crop",
    "motif_004.jpg": "https://images.unsplash.com/photo-1497366216548-37526070297c?w=720&q=85&fit=crop",
    "motif_005.jpg": "https://images.unsplash.com/photo-1519389950473-47ba0277781c?w=720&q=85&fit=crop",
    "motif_007.jpg": "https://images.unsplash.com/photo-1484480974693-6ca0a78fb36b?w=720&q=85&fit=crop",
    "motif_008.jpg": "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=720&q=85&fit=crop",
    "motif_010.jpg": "https://images.unsplash.com/photo-1507842217343-583bb7270b66?w=720&q=85&fit=crop",
    "motif_011.jpg": "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=720&q=85&fit=crop",
    "motif_012.jpg": "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=720&q=85&fit=crop",
    "motif_014.jpg": "https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?w=720&q=85&fit=crop",
    "motif_015.jpg": "https://images.unsplash.com/photo-1455390582262-044cdead277a?w=720&q=85&fit=crop",
    "pair_01.jpg": "https://images.unsplash.com/photo-1504384308090-c894fdcc538d?w=720&q=85&fit=crop",
    "pair_02.jpg": "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=720&q=85&fit=crop",
    "pair_03.jpg": "https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=720&q=85&fit=crop",
}

headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
for name, url in UNSPLASH_MAP.items():
    out = ART_DIR / name
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = resp.read()
        out.write_bytes(data)
        # Validate via PIL
        with Image.open(out) as im:
            im.verify()
        print(f"[OK] {name} ({len(data)//1024} KB)")
    except Exception as exc:
        print(f"[FAIL] {name}: {exc}")
