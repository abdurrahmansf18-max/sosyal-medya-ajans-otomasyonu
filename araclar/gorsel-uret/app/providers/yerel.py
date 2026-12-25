"""Yalnızca liderin isteğe bağlı GPU imajında, önceden indirilmiş modelle çalışır."""
import gc
import io
import math
import os
import re
from pathlib import Path

from app.core import AracHatasi

# Model guidance_scale=0 ile çalışır; olumsuz istem yoktur. "no white background" gibi ifadeler
# ters etki yapıp kenarlara beyaz şerit koydurur; bu yüzden istemden çıkarılır.
_OLUMSUZ = re.compile(r"(?:^|[,;.])\s*(?:and\s+)?no\s+[^,;.]*", re.IGNORECASE)
_TAM_KARE = ", edge-to-edge composition filling the entire vertical frame"


def istemi_hazirla(istem):
    temiz = _OLUMSUZ.sub("", istem).strip(" ,;.")
    return (temiz or istem.strip()) + _TAM_KARE


def uret(istek, ilerle):
    try:
        import torch
        from diffusers import ZImagePipeline
    except ImportError:
        raise AracHatasi("YEREL_BAGIMLILIK_YOK", "Yerel mod için isteğe bağlı GPU imajını kullanın.") from None
    if not torch.cuda.is_available():
        raise AracHatasi("GPU_YOK", "Yerel mod için NVIDIA GPU ve Container Toolkit gerekir.")
    model = Path(os.getenv("YEREL_MODEL_YOLU", "/modeller/Z-Image-Turbo"))
    if not (model / "model_index.json").is_file():
        raise AracHatasi("YEREL_MODEL_YOK", "Model Docker biriminde hazır değil; README'deki lider kurulumunu izleyin.")
    pipe = None
    try:
        # Tüm 6B transformer GPU'ya taşınmaz. BF16 + blok blok offload: sıradaki blok ayrı CUDA akışında
        # önceden yüklenir. RTX 4060 ölçümü (docs/olcum): sıralı alt modül offload'a göre üretim 45 → 29 sn,
        # pikseller birebir aynı, tepe VRAM ~1,4 GB.
        torch.use_deterministic_algorithms(True)
        torch.backends.cudnn.benchmark = False
        torch.backends.cuda.matmul.allow_tf32 = False
        torch.cuda.reset_peak_memory_stats()
        pipe = ZImagePipeline.from_pretrained(str(model), torch_dtype=torch.bfloat16,
                                            local_files_only=True, low_cpu_mem_usage=True)
        pipe.enable_group_offload(onload_device=torch.device("cuda"), offload_device=torch.device("cpu"),
                                  offload_type="block_level", num_blocks_per_group=1,
                                  use_stream=True, low_cpu_mem_usage=True)
        pipe.vae.enable_tiling()
        pipe.vae.enable_slicing()
        # Aktivasyonları sınırla; kesin çıktı boyutu ortak PNG işleminde sağlanır.
        scale = min(1, 1024 / max(istek["genislik"], istek["yukseklik"]),
                    math.sqrt(589824 / (istek["genislik"] * istek["yukseklik"])))
        w = max(16, int(istek["genislik"] * scale) // 16 * 16)
        h = max(16, int(istek["yukseklik"] * scale) // 16 * 16)
        generator = torch.Generator(device="cpu")
        generator.manual_seed(istek["tohum"] % (2**64)) if "tohum" in istek else generator.seed()

        def adim(_pipe, n, _t, kwargs):
            ilerle(0.15 + 0.6 * (n + 1) / 9)
            return kwargs

        with torch.inference_mode():
            image = pipe(prompt=istemi_hazirla(istek["istem_en"]),
                         width=w, height=h, num_inference_steps=9, guidance_scale=0.0,
                         generator=generator, callback_on_step_end=adim).images[0]
        buf = io.BytesIO()
        image.save(buf, format="PNG")
        print(f"yerel: tepe_vram_bayt={torch.cuda.max_memory_allocated()}", flush=True)
        return buf.getvalue(), "Z-Image-Turbo / Tongyi-MAI/Z-Image-Turbo"
    except (torch.cuda.OutOfMemoryError, MemoryError):
        raise AracHatasi("BELLEK_YETERSIZ", "GPU/RAM yetersiz. Wan işini durdurun, diğer GPU uygulamalarını kapatın; README'yi izleyin.") from None
    except AracHatasi:
        raise
    except Exception:
        raise AracHatasi("YEREL_URETIM_HATASI", "Yerel model yüklenemedi veya üretim başarısız; model sürümü ve GPU ortamını kontrol edin.") from None
    finally:
        if pipe is not None:
            try:
                pipe.remove_all_hooks()
            except Exception:
                pass
            del pipe
        gc.collect()
        torch.cuda.empty_cache()
