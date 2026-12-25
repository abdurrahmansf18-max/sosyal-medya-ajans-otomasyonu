"""Wan videosunun çözme (VAE decode) adımını farklı parça (tile) boyutlarıyla karşılaştırır: süre, ekran kartı tepe değeri, çıktı farkı.

wan-uret konteynerinde, üretim yokken, her adım ayrı süreçte çalıştırılır:
    docker compose exec -T wan-uret python - latent < docs/olcum/wan_cozme_deneme.py        # bir kez: 5 sn'lik gizli video
    docker compose exec -T wan-uret python - coz 256 192 0 < docs/olcum/wan_cozme_deneme.py  # bugünkü ayar (referans)
    docker compose exec -T wan-uret python - coz 384 320 1 < docs/olcum/wan_cozme_deneme.py  # parça, adım, cudnn.benchmark
"coz 0 0 1" parçasız çözmedir. Çıktı: tek satır JSON. Fark, ilk "coz 256 192 0" çalıştırmasına göre ölçülür.
"""
import gc
import json
import math
import os
import sys
import time
from pathlib import Path

import numpy as np
import torch

klasor = Path("/tmp/wan-deneme")
klasor.mkdir(exist_ok=True)
MODEL = "FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers"
ISTEM = ("A small two-wheeled self-balancing robot rolls across a wooden workbench in a bright robotics lab, "
         "slight wobble as it corrects its balance, shallow depth of field, cinematic, photorealistic")


def model_yolu():
    from huggingface_hub import snapshot_download
    return snapshot_download(MODEL, cache_dir=os.getenv("HF_HUB_CACHE", "/modeller/hub"), local_files_only=True)


def latent_uret():
    # araclar/wan-uret/app/providers/yerel.py → _uret_wan ile aynı yol (T2V, 4 adım, 704x1280, 121 kare).
    from diffusers import AutoencoderKLWan, UniPCMultistepScheduler, WanPipeline
    yol = model_yolu()
    t0 = time.monotonic()
    tp = WanPipeline.from_pretrained(yol, transformer=None, transformer_2=None, vae=None,
                                     torch_dtype=torch.bfloat16, low_cpu_mem_usage=True, local_files_only=True)
    with torch.inference_mode():
        pe, _ = tp.encode_prompt(prompt=ISTEM, negative_prompt="", do_classifier_free_guidance=False,
                                 device=torch.device("cpu"), dtype=torch.bfloat16)
    tp = None
    gc.collect()
    vae = AutoencoderKLWan.from_pretrained(yol, subfolder="vae", torch_dtype=torch.bfloat16, local_files_only=True)
    pipe = WanPipeline.from_pretrained(yol, text_encoder=None, tokenizer=None, vae=vae,
                                       torch_dtype=torch.bfloat16, low_cpu_mem_usage=True, local_files_only=True)
    pipe.scheduler = UniPCMultistepScheduler.from_config(pipe.scheduler.config, flow_shift=8.0)
    pipe.transformer.enable_group_offload(onload_device=torch.device("cuda"), offload_device=torch.device("cpu"),
                                          offload_type="block_level", num_blocks_per_group=1, use_stream=False,
                                          low_cpu_mem_usage=True)
    g = torch.Generator(device="cuda").manual_seed(42)
    t1 = time.monotonic()
    with torch.inference_mode():
        lat = pipe(prompt_embeds=pe.to("cuda"), width=704, height=1280, num_frames=121, num_inference_steps=4,
                   guidance_scale=0.0, output_type="latent", generator=g).frames.cpu()
    torch.save(lat, klasor / "latent.pt")
    print(json.dumps({"adim": "latent", "sekil": list(lat.shape), "uretim_sn": round(time.monotonic() - t1, 1),
                      "toplam_sn": round(time.monotonic() - t0, 1)}), flush=True)


def coz(parca, adim, benchmark):
    from diffusers import AutoencoderKLWan
    from diffusers.video_processor import VideoProcessor
    torch.backends.cudnn.benchmark = bool(benchmark)
    yol = model_yolu()
    latents = torch.load(klasor / "latent.pt")
    torch.cuda.reset_peak_memory_stats()
    vae = AutoencoderKLWan.from_pretrained(yol, subfolder="vae", torch_dtype=torch.bfloat16, local_files_only=True).to("cuda")
    if parca:
        vae.enable_tiling(tile_sample_min_height=parca, tile_sample_min_width=parca,
                          tile_sample_stride_height=adim, tile_sample_stride_width=adim)
    lat = latents.to("cuda", torch.bfloat16)
    mean = torch.tensor(vae.config.latents_mean).view(1, vae.config.z_dim, 1, 1, 1).to("cuda", lat.dtype)
    inv = 1.0 / torch.tensor(vae.config.latents_std).view(1, vae.config.z_dim, 1, 1, 1).to("cuda", lat.dtype)
    sonuc = {"adim": "coz", "parca": parca, "parca_adimi": adim, "cudnn_benchmark": bool(benchmark)}
    try:
        torch.cuda.synchronize()
        t = time.monotonic()
        with torch.inference_mode():
            video = vae.decode(lat / inv + mean, return_dict=False)[0]
        torch.cuda.synchronize()
        sonuc["cozme_sn"] = round(time.monotonic() - t, 1)
    except torch.cuda.OutOfMemoryError:
        sonuc["hata"] = "BELLEK_YETERSIZ"
        sonuc["tepe_vram_gb"] = round(torch.cuda.max_memory_allocated() / 2**30, 2)
        print(json.dumps(sonuc), flush=True)
        return
    sonuc["tepe_vram_gb"] = round(torch.cuda.max_memory_allocated() / 2**30, 2)
    video = video.cpu().float()
    kareler = VideoProcessor(vae_scale_factor=16).postprocess_video(video, output_type="np")[0]
    kareler = (np.clip(kareler, 0, 1) * 255).round().astype(np.uint8)  # [kare, y, x, 3]
    sonuc["kare"] = int(kareler.shape[0])
    ref = klasor / "ref.npy"
    if parca == 256 and adim == 192 and not benchmark and not ref.exists():
        np.save(ref, kareler)
        sonuc["referans"] = True
    elif ref.exists():
        r = np.load(ref, mmap_mode="r")
        psnr = []
        enbuyuk = 0
        for i in range(kareler.shape[0]):
            f = np.abs(r[i].astype(np.int16) - kareler[i].astype(np.int16))
            enbuyuk = max(enbuyuk, int(f.max()))
            mse = float((f.astype(np.float64) ** 2).mean())
            psnr.append(99.0 if mse == 0 else 10 * math.log10(255 ** 2 / mse))
        sonuc.update({"psnr_ortalama_db": round(float(np.mean(psnr)), 2), "psnr_en_dusuk_db": round(float(np.min(psnr)), 2),
                      "en_buyuk_fark": enbuyuk})
    from PIL import Image
    Image.fromarray(kareler[60]).save(klasor / f"kare60-{parca}-{adim}-{int(bool(benchmark))}.png")
    print(json.dumps(sonuc), flush=True)


if __name__ == "__main__":
    if sys.argv[1] == "latent":
        latent_uret()
    else:
        coz(int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]))
