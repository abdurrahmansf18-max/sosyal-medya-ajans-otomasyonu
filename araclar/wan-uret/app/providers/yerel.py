"""Yerel GPU video üretimi (LTX-2.5-Fast ve FastWan2.2/Wan2.2). Model indirmez."""
import gc
import json
import math
import os
import time
from pathlib import Path

from app.core import AracHatasi

MODELLER = {
    "LTX-2.5-Fast": "Lightricks/LTX-2.5-Diffusers",
    "FastWan2.2-TI2V-5B": "FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers",
    "Wan2.2-TI2V-5B": "Wan-AI/Wan2.2-TI2V-5B-Diffusers",
}

# Wan çözme (VAE decode) parça boyutu ve adımı, piksel. Önce büyük parça denenir: daha az parça ve ek yeri,
# RTX 4060 Laptop ölçümünde (docs/olcum, üretimin tam yolu) 241 → 181 sn, küçük parçaya göre fark gözle görülmez
# (PSNR ~48,6 dB, 16'dan büyük farklı piksel oranı %0,012); tepe 7,1 GB (nvidia-smi 7,8/8 GB).
# Ekran kartı yetmezse bugünkü küçük parçaya düşülür; o da yetmezse BELLEK_YETERSIZ.
COZME_PARCALARI = ((384, 320), (256, 192))

# diffusers DISTILLED_SIGMA_VALUES ile aynı: 8 değer = 8 adım. Sondaki 0'ı zamanlayıcı kendisi ekler.
LTX_VARSAYILAN_SIGMALAR = [1.0, 0.99375, 0.9875, 0.98125, 0.975, 0.909375, 0.725, 0.421875]


def kare_sayisi(sure):
    # Wan VAE: 4n+1. Son ortak medya adımı en fazla istenen süreye kırpar.
    return max(5, min(121, math.ceil((sure * 24 - 1) / 4) * 4 + 1))


def kare_sayisi_ltx(sure):
    # LTX-2.5 VAE zaman ekseni: 8n+1 (ör. 5 sn @ 24 fps -> 121 kare).
    return max(9, min(121, math.ceil((sure * 24 - 1) / 8) * 8 + 1))


def _gorsel_hazirla(gorsel, Image, ImageOps):
    with Image.open(gorsel) as img:
        if img.width * img.height > 16777216:
            raise AracHatasi("GORSEL_GECERSIZ", "Başlangıç görseli 16 megapiksel sınırını aşıyor.")
        return ImageOps.fit(
            ImageOps.exif_transpose(img).convert("RGB"),
            (704, 1280),
            method=Image.Resampling.LANCZOS,
        )


def _uret_ltx25(istek, model, yol, gorsel, gecici, ilerle, torch, export_to_video, Image, ImageOps):
    try:
        from diffusers import LTX2ImageToVideoPipeline, LTX2Pipeline
        from diffusers.quantizers import PipelineQuantizationConfig
    except ImportError:
        raise AracHatasi(
            "YEREL_BAGIMLILIK_YOK",
            "LTX-2.5-Fast için güncel GPU imajı (diffusers>=0.43, transformers>=5.15, bitsandbytes) gerekir.",
        ) from None
    try:
        from diffusers.pipelines.ltx2.utils import DISTILLED_SIGMA_VALUES
        sigmas = list(DISTILLED_SIGMA_VALUES)
    except ImportError:
        sigmas = list(LTX_VARSAYILAN_SIGMALAR)

    quant_modu = os.getenv("LTX_QUANT", "4bit").strip().lower()
    if quant_modu not in ("4bit", "8bit", "none"):
        raise AracHatasi("AYARLAR_GECERSIZ", "LTX_QUANT değeri 4bit, 8bit veya none olmalıdır.")

    load_kwargs = {
        "torch_dtype": torch.bfloat16,
        "low_cpu_mem_usage": True,
        "local_files_only": True,
        # İstem zenginleştirme kullanılmaz: bu iki isteğe bağlı parça ne indirilir (model_hazirla.py)
        # ne de belleğe yüklenir. None verilmezse model_index.json'daki kayıt yüzünden yükleme durur.
        "processor": None,
        "prompt_enhancer": None,
    }
    if quant_modu == "4bit":
        load_kwargs["quantization_config"] = PipelineQuantizationConfig(
            quant_backend="bitsandbytes_4bit",
            quant_kwargs={
                "load_in_4bit": True,
                "bnb_4bit_quant_type": "nf4",
                "bnb_4bit_use_double_quant": True,
                "bnb_4bit_compute_dtype": torch.bfloat16,
            },
            components_to_quantize=["text_encoder", "transformer"],
        )
    elif quant_modu == "8bit":
        load_kwargs["quantization_config"] = PipelineQuantizationConfig(
            quant_backend="bitsandbytes_8bit",
            quant_kwargs={"load_in_8bit": True},
            components_to_quantize=["text_encoder", "transformer"],
        )

    pipe = sonuc = frames = generator = params = None
    metrics = {"model": model, "quant": quant_modu}
    t0 = time.monotonic()
    steps = len(sigmas)
    try:
        torch.cuda.reset_peak_memory_stats()
        cls = LTX2ImageToVideoPipeline if gorsel is not None else LTX2Pipeline
        pipe = cls.from_pretrained(yol, **load_kwargs)
        pipe.enable_model_cpu_offload()
        if getattr(pipe, "vae", None) is not None and hasattr(pipe.vae, "enable_tiling"):
            pipe.vae.enable_tiling()
        ilerle(0.15)

        generator = torch.Generator(device="cuda")
        generator.manual_seed(istek["tohum"] % (2**64)) if "tohum" in istek else generator.seed()

        def adim(_pipe, n, _t, kwargs):
            ilerle(0.15 + 0.65 * (n + 1) / steps)
            return kwargs

        params = {
            "prompt": istek["istem_en"],
            "width": 704,
            "height": 1280,
            "num_frames": kare_sayisi_ltx(istek["sure"]),
            "frame_rate": 24.0,
            # Damıtılmış model: adım sayısını sigmas belirler, bütün yönlendirmeler kapalıdır.
            # Verilmezse diffusers tam modelin değerlerini (stg 1.0, modality 3.0) kullanır ve
            # her adımda transformer'ı iki kez fazladan çalıştırır.
            "sigmas": sigmas,
            "guidance_scale": 1.0,
            "stg_scale": 0.0,
            "modality_scale": 1.0,
            "audio_guidance_scale": 1.0,
            "audio_stg_scale": 0.0,
            "audio_modality_scale": 1.0,
            "generator": generator,
            "output_type": "np",
            "return_dict": False,
            "callback_on_step_end": adim,
        }
        if gorsel is not None:
            params["image"] = _gorsel_hazirla(gorsel, Image, ImageOps)

        t = time.monotonic()
        with torch.inference_mode():
            sonuc = pipe(**params)
        metrics["uretim_sn"] = round(time.monotonic() - t, 2)
        metrics["uretim_tepe_vram_bayt"] = torch.cuda.max_memory_allocated()

        video = sonuc[0] if isinstance(sonuc, tuple) else getattr(sonuc, "frames", sonuc)
        frames = video[0]
        hedef = gecici / "yerel.mp4"
        export_to_video(frames, str(hedef), fps=24)
        metrics["toplam_sn"] = round(time.monotonic() - t0, 2)
        print(json.dumps(metrics), flush=True)
        ilerle(0.85)
        return hedef, model
    except (torch.cuda.OutOfMemoryError, MemoryError):
        raise AracHatasi(
            "BELLEK_YETERSIZ",
            "LTX-2.5-Fast GPU/RAM sınırını aştı; RTX 3090 (24 GB VRAM) için LTX_QUANT=4bit ve yeterli sistem RAM gerekir.",
        ) from None
    except AracHatasi:
        raise
    except Exception:
        raise AracHatasi(
            "YEREL_URETIM_HATASI",
            "LTX-2.5-Fast yükleme veya üretim başarısız; GPU imajı ve model önbelleğini kontrol edin.",
        ) from None
    finally:
        pipe = sonuc = frames = generator = params = None
        gc.collect()
        torch.cuda.empty_cache()


def _uret_wan(istek, model, yol, gorsel, gecici, ilerle, torch, export_to_video, Image, ImageOps):
    try:
        from diffusers import AutoencoderKLWan, UniPCMultistepScheduler, WanImageToVideoPipeline, WanPipeline
        from diffusers.video_processor import VideoProcessor
    except ImportError:
        raise AracHatasi("YEREL_BAGIMLILIK_YOK", "Yerel mod için isteğe bağlı GPU imajı gerekir.") from None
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
        # Sıradaki blok ayrı CUDA akışında önceden yüklenir. RTX 4060 Laptop ölçümü (docs/olcum): üretim 110 → 93 sn,
        # gizli video birebir aynı, süreç RAM tepesi artmadı.
        pipe.transformer.enable_group_offload(onload_device=torch.device("cuda"),
            offload_device=torch.device("cpu"), offload_type="block_level",
            num_blocks_per_group=1, use_stream=True, low_cpu_mem_usage=True)
        generator = torch.Generator(device="cuda")
        generator.manual_seed(istek["tohum"] % (2**64)) if "tohum" in istek else generator.seed()
        params = {"prompt_embeds": pe.to("cuda"), "width": 704, "height": 1280,
            "num_frames": kare_sayisi(istek["sure"]), "num_inference_steps": steps,
            "guidance_scale": guidance, "output_type": "latent", "generator": generator}
        if npe is not None:
            params["negative_prompt_embeds"] = npe.to("cuda")
        if gorsel is not None:
            params["image"] = _gorsel_hazirla(gorsel, Image, ImageOps)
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
        lat = latents.to("cuda", torch.bfloat16)
        mean = torch.tensor(vae.config.latents_mean).view(1, vae.config.z_dim, 1, 1, 1).to("cuda", lat.dtype)
        inverse_std = 1.0 / torch.tensor(vae.config.latents_std).view(1, vae.config.z_dim, 1, 1, 1).to("cuda", lat.dtype)
        # AutoencoderKLWan tiled_decode zaman ekseninde tek latent blok + causal cache kullanır.
        # Elle bağımsız zaman parçaları decode edilmez; bu, sürekliliği bozardı.
        for i, (parca, adim) in enumerate(COZME_PARCALARI):
            vae.enable_tiling(tile_sample_min_height=parca, tile_sample_min_width=parca,
                              tile_sample_stride_height=adim, tile_sample_stride_width=adim)
            try:
                with torch.inference_mode():
                    video = vae.decode(lat / inverse_std + mean, return_dict=False)[0]
                metrics["cozme_parca"] = parca
                break
            except torch.cuda.OutOfMemoryError:
                if i == len(COZME_PARCALARI) - 1:
                    raise
                metrics["cozme_bellek_yetmedi"] = parca
            # Hata izi bırakıldıktan sonra yarım kalan ara tensörler serbest kalır; küçük parçayla yeniden.
            video = None
            gc.collect()
            torch.cuda.empty_cache()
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


def uret(istek, ayar, gorsel, gecici, ilerle):
    try:
        import torch
        from diffusers.utils import export_to_video
        from huggingface_hub import snapshot_download
        from PIL import Image, ImageOps
    except ImportError:
        raise AracHatasi("YEREL_BAGIMLILIK_YOK", "Yerel mod için isteğe bağlı GPU imajı gerekir.") from None
    if not torch.cuda.is_available():
        raise AracHatasi("GPU_YOK", "CUDA GPU bulunamadı; NVIDIA Container Toolkit ayarlarını kontrol edin.")
    model = ayar["yerel_model"]
    if model not in MODELLER:
        raise AracHatasi("AYARLAR_GECERSIZ", f"Desteklenmeyen yerel model: {model}")
    try:
        yol = snapshot_download(
            MODELLER[model],
            cache_dir=os.getenv("HF_HUB_CACHE", "/modeller/hub"),
            local_files_only=True,
        )
    except Exception:
        raise AracHatasi(
            "YEREL_MODEL_YOK",
            f"Model önbellekte hazır değil ({model}); kurulum betiğini veya model_hazirla.py komutunu çalıştırın.",
        ) from None
    if model == "LTX-2.5-Fast":
        return _uret_ltx25(istek, model, yol, gorsel, gecici, ilerle, torch, export_to_video, Image, ImageOps)
    return _uret_wan(istek, model, yol, gorsel, gecici, ilerle, torch, export_to_video, Image, ImageOps)
