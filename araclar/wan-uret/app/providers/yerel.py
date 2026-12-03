"""Lider betiklerinin aşamalı bellek yaklaşımı. Model indirmez."""
import gc
import json
import math
import os
import time
from pathlib import Path

from app.core import AracHatasi

MODELLER = {
    "FastWan2.2-TI2V-5B": "FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers",
    "Wan2.2-TI2V-5B": "Wan-AI/Wan2.2-TI2V-5B-Diffusers",
}

def kare_sayisi(sure):
    # VAE: 4n+1. Son ortak medya adımı en fazla istenen süreye kırpar.
    return max(5, min(121, math.ceil((sure * 24 - 1) / 4) * 4 + 1))

def uret(istek, ayar, gorsel, gecici, ilerle):
    try:
        import torch
        from diffusers import AutoencoderKLWan, WanPipeline, WanImageToVideoPipeline, UniPCMultistepScheduler
        from diffusers.video_processor import VideoProcessor
        from diffusers.utils import export_to_video
        from huggingface_hub import snapshot_download
        from PIL import Image, ImageOps
    except ImportError:
        raise AracHatasi("YEREL_BAGIMLILIK_YOK", "Yerel mod için isteğe bağlı GPU imajı gerekir.") from None
    if not torch.cuda.is_available():
        raise AracHatasi("GPU_YOK", "CUDA GPU bulunamadı; NVIDIA Container Toolkit ayarlarını kontrol edin.")
    model = ayar["yerel_model"]
    try:
        yol = snapshot_download(MODELLER[model], cache_dir=os.getenv("HF_HUB_CACHE", "/modeller/hub"),
                                local_files_only=True)
    except Exception:
        raise AracHatasi("YEREL_MODEL_YOK", "Model önbellekte hazır değil; lider kurulumunu veya önbellek yolunu kontrol edin.") from None
    pipe = tp = vae = None
    latents = pe = npe = video = None
    metrics = {"model": model}
    t0 = time.monotonic()
    fast = model == "FastWan2.2-TI2V-5B"
    steps, guidance = (4, 0.0) if fast else (30, 5.0)
    try:
        torch.cuda.reset_peak_memory_stats()
        # T5 CPU'da tek başına yüklenir; transformer/VAE henüz RAM'de değildir.
        tp = WanPipeline.from_pretrained(yol, transformer=None, transformer_2=None, vae=None,
            torch_dtype=torch.bfloat16, low_cpu_mem_usage=True, local_files_only=True)
        with torch.inference_mode():
            pe, npe = tp.encode_prompt(prompt=istek["istem_en"], negative_prompt=istek.get("olumsuz_istem_en", ""),
                do_classifier_free_guidance=guidance > 1, device=torch.device("cpu"), dtype=torch.bfloat16)
        tp = None
        gc.collect()
        metrics["t5_cpu_sn"] = round(time.monotonic() - t0, 2)
        ilerle(0.15)
        # T2V'de de VAE nesnesi gerekir: pipeline 5B'nin spatial ölçeğini (16) buradan alır.
        # VAE=None varsayılanı 8'e düşürür ve hatalı/büyük latent üretir.
        vae = AutoencoderKLWan.from_pretrained(yol, subfolder="vae", torch_dtype=torch.bfloat16,
                                               local_files_only=True)
        if gorsel is not None:
            vae.to("cuda")
        vae.enable_tiling(tile_sample_min_height=256, tile_sample_min_width=256,
                          tile_sample_stride_height=192, tile_sample_stride_width=192)
        cls = WanImageToVideoPipeline if gorsel is not None else WanPipeline
        pipe = cls.from_pretrained(yol, text_encoder=None, tokenizer=None, vae=vae,
            torch_dtype=torch.bfloat16, low_cpu_mem_usage=True, local_files_only=True)
        if fast:
            # Doğrulanmış KingNish FastWan uygulamasındaki scheduler/adım seçimi.
            pipe.scheduler = UniPCMultistepScheduler.from_config(pipe.scheduler.config, flow_shift=8.0)
        pipe.transformer.enable_group_offload(onload_device=torch.device("cuda"),
            offload_device=torch.device("cpu"), offload_type="block_level",
            num_blocks_per_group=1, use_stream=False, low_cpu_mem_usage=True)
        generator = torch.Generator(device="cuda")
        generator.manual_seed(istek["tohum"] % (2**64)) if "tohum" in istek else generator.seed()
        params = {"prompt_embeds": pe.to("cuda"), "width": 704, "height": 1280,
            "num_frames": kare_sayisi(istek["sure"]), "num_inference_steps": steps,
            "guidance_scale": guidance, "output_type": "latent", "generator": generator}
        if npe is not None:
            params["negative_prompt_embeds"] = npe.to("cuda")
        if gorsel is not None:
            with Image.open(gorsel) as img:
                if img.width * img.height > 16777216:
                    raise AracHatasi("GORSEL_GECERSIZ", "Başlangıç görseli 16 megapiksel sınırını aşıyor.")
                params["image"] = ImageOps.fit(ImageOps.exif_transpose(img).convert("RGB"), (704, 1280),
                                              method=Image.Resampling.LANCZOS)
        def adim(_pipe, n, _t, kwargs):
            ilerle(0.15 + 0.55 * (n + 1) / steps)
            return kwargs
        params["callback_on_step_end"] = adim
        t = time.monotonic()
        with torch.inference_mode():
            latents = pipe(**params).frames.cpu()
        metrics["uretim_sn"] = round(time.monotonic() - t, 2)
        metrics["uretim_tepe_vram_bayt"] = torch.cuda.max_memory_allocated()
        # Transformer ve I2V kodlama VAE'sini çözmeden önce bırak.
        pipe = vae = None
        pe = npe = params = None
        gc.collect()
        torch.cuda.empty_cache()
        ilerle(0.75)
        torch.cuda.reset_peak_memory_stats()
        t = time.monotonic()
        vae = AutoencoderKLWan.from_pretrained(yol, subfolder="vae", torch_dtype=torch.bfloat16,
                                             local_files_only=True).to("cuda")
        vae.enable_tiling(tile_sample_min_height=256, tile_sample_min_width=256,
                          tile_sample_stride_height=192, tile_sample_stride_width=192)
        lat = latents.to("cuda", torch.bfloat16)
        mean = torch.tensor(vae.config.latents_mean).view(1, vae.config.z_dim, 1, 1, 1).to("cuda", lat.dtype)
        inverse_std = 1.0 / torch.tensor(vae.config.latents_std).view(1, vae.config.z_dim, 1, 1, 1).to("cuda", lat.dtype)
        # AutoencoderKLWan tiled_decode zaman ekseninde tek latent blok + causal cache kullanır.
        # Elle bağımsız zaman parçaları decode edilmez; bu, sürekliliği bozardı.
        with torch.inference_mode():
            video = vae.decode(lat / inverse_std + mean, return_dict=False)[0]
        metrics["cozme_tepe_vram_bayt"] = torch.cuda.max_memory_allocated()
        video = video.cpu().float()  # float32 GPU'da tam video kopyası oluşturulmaz.
        vae = lat = latents = mean = inverse_std = None
        gc.collect()
        torch.cuda.empty_cache()
        frames = VideoProcessor(vae_scale_factor=16).postprocess_video(video, output_type="np")[0]
        hedef = gecici / "yerel.mp4"
        export_to_video(frames, str(hedef), fps=24)
        metrics["cozme_sn"] = round(time.monotonic() - t, 2)
        metrics["toplam_sn"] = round(time.monotonic() - t0, 2)
        print(json.dumps(metrics), flush=True)
        ilerle(0.85)
        return hedef, model
    except (torch.cuda.OutOfMemoryError, MemoryError):
        raise AracHatasi("BELLEK_YETERSIZ", "Wan GPU/RAM sınırını aştı; CPU/float32 çözmeye geçilmedi. Lider bellek yönergesini izleyin.") from None
    except AracHatasi:
        raise
    except Exception:
        raise AracHatasi("YEREL_URETIM_HATASI", "Yerel model yükleme veya üretim başarısız; paket/model uyumunu kontrol edin.") from None
    finally:
        pipe = tp = vae = latents = pe = npe = video = params = lat = mean = inverse_std = frames = generator = None
        gc.collect()
        torch.cuda.empty_cache()
