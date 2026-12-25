"""Görsel üretiminde (Z-Image-Turbo) bellek boşaltma yöntemlerini karşılaştırır: süre, ekran kartı ve RAM tepe değeri, çıktının aynılığı.

gorsel-uret konteynerinde, üretim yokken, her yöntem ayrı süreçte çalıştırılır:
    docker compose exec -T gorsel-uret python - sirali < docs/olcum/gorsel_deneme.py
    docker compose exec -T gorsel-uret python - grup < docs/olcum/gorsel_deneme.py
Yöntemler: sirali (bugünkü), grup, grup_akis, yaprak_akis. Çıktı: tek satır JSON; görsel /tmp/gorsel-deneme/<yöntem>.png.
Aynılık, ilk çalıştırılan "sirali" görseline göre ölçülür (aynı istem, aynı tohum, aynı boyut).
"""
import gc
import hashlib
import json
import math
import os
import resource
import sys
import time
from pathlib import Path

import numpy as np
import torch
from diffusers import ZImagePipeline
from PIL import Image

mod = sys.argv[1] if len(sys.argv) > 1 else "sirali"
klasor = Path("/tmp/gorsel-deneme")
klasor.mkdir(exist_ok=True)
model = os.getenv("YEREL_MODEL_YOLU", "/modeller/Z-Image-Turbo")
ISTEM = ("A young woman in a lab coat holds a glass prism near a window; a beam of sunlight splits into a rainbow "
         "on the white wall behind her, cinematic lighting, photorealistic, edge-to-edge composition filling the entire vertical frame")

# Üretimdeki ayarların aynısı (araclar/gorsel-uret/app/providers/yerel.py).
torch.use_deterministic_algorithms(True)
torch.backends.cudnn.benchmark = False
torch.backends.cuda.matmul.allow_tf32 = False
torch.cuda.reset_peak_memory_stats()
cuda, cpu = torch.device("cuda"), torch.device("cpu")

t0 = time.monotonic()
pipe = ZImagePipeline.from_pretrained(model, torch_dtype=torch.bfloat16, local_files_only=True, low_cpu_mem_usage=True)
if mod == "sirali":
    pipe.enable_sequential_cpu_offload()
elif mod == "grup":
    pipe.enable_group_offload(onload_device=cuda, offload_device=cpu, offload_type="block_level", num_blocks_per_group=1)
elif mod == "grup_akis":
    pipe.enable_group_offload(onload_device=cuda, offload_device=cpu, offload_type="block_level", num_blocks_per_group=1,
                              use_stream=True, low_cpu_mem_usage=True)
elif mod == "yaprak_akis":
    pipe.enable_group_offload(onload_device=cuda, offload_device=cpu, offload_type="leaf_level",
                              use_stream=True, low_cpu_mem_usage=True)
else:
    raise SystemExit(f"bilinmeyen yöntem: {mod}")
pipe.vae.enable_tiling()
pipe.vae.enable_slicing()
yukleme = time.monotonic() - t0

# 1080x1920 istekte üretimin seçtiği boyut: 576x1024.
gen, yuk = 1080, 1920
olcek = min(1, 1024 / max(gen, yuk), math.sqrt(589824 / (gen * yuk)))
w, h = max(16, int(gen * olcek) // 16 * 16), max(16, int(yuk * olcek) // 16 * 16)
generator = torch.Generator(device="cpu").manual_seed(42)
t1 = time.monotonic()
with torch.inference_mode():
    gorsel = pipe(prompt=ISTEM, width=w, height=h, num_inference_steps=9, guidance_scale=0.0, generator=generator).images[0]
torch.cuda.synchronize()
uretim = time.monotonic() - t1
gorsel.save(klasor / f"{mod}.png")
dizi = np.asarray(gorsel.convert("RGB"))
sonuc = {
    "yontem": mod, "boyut": f"{w}x{h}", "yukleme_sn": round(yukleme, 1), "uretim_sn": round(uretim, 1),
    "toplam_sn": round(time.monotonic() - t0, 1),
    "tepe_vram_gb": round(torch.cuda.max_memory_allocated() / 2**30, 2),
    "tepe_ram_gb": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20, 1),
    "piksel_ozeti": hashlib.sha256(dizi.tobytes()).hexdigest()[:16],
}
ref = klasor / "sirali.png"
if mod != "sirali" and ref.exists():
    r = np.asarray(Image.open(ref).convert("RGB")).astype(np.float64)
    fark = np.abs(r - dizi.astype(np.float64))
    mse = float((fark ** 2).mean())
    sonuc["sirali_ile_ayni"] = bool(mse == 0)
    sonuc["psnr_db"] = None if mse == 0 else round(10 * math.log10(255 ** 2 / mse), 2)
    sonuc["en_buyuk_fark"] = int(fark.max())
print(json.dumps(sonuc, ensure_ascii=False), flush=True)
del pipe
gc.collect()
torch.cuda.empty_cache()
