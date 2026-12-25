"""Ağır model yüklenmez; yalnızca lider adaptörünün çağrı/aşama sözleşmesi sınanır."""
import contextlib
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from app.core import AracHatasi
from app.providers import yerel

class Tensor:
    dtype = "bf16"
    def to(self, *args, **kwargs): return self
    def cpu(self): return self
    def float(self): return self
    def view(self, *args): return self
    def __rtruediv__(self, other): return self
    def __truediv__(self, other): return self
    def __add__(self, other): return self

@pytest.fixture
def local_sdk(monkeypatch):
    state = {"loads": [], "vae_loads": [], "cache_clears":0}
    class OOM(Exception): pass
    class Generator:
        def __init__(self, device):
            assert device == "cuda"
        def manual_seed(self, seed):
            state["seed"] = seed
        def seed(self): pass
    class VAE:
        config = SimpleNamespace(latents_mean=[0]*48, latents_std=[1]*48, z_dim=48)
        @classmethod
        def from_pretrained(cls, path, **kw):
            assert kw["torch_dtype"] == "bf16" and kw["local_files_only"]
            state["vae_loads"].append(kw)
            return cls()
        def to(self, device):
            assert device == "cuda"
            return self
        def enable_tiling(self, **kw):
            assert kw["tile_sample_min_height"] == kw["tile_sample_min_width"]
            assert kw["tile_sample_stride_height"] == kw["tile_sample_stride_width"]
            self.parca = (kw["tile_sample_min_height"], kw["tile_sample_stride_height"])
            state.setdefault("tiling", []).append(self.parca)
        def decode(self, lat, **kw):
            state.setdefault("decode_parcalari", []).append(self.parca)
            if self.parca in state.get("decode_oom", ()):
                raise OOM()
            state["decode"] = True
            return (Tensor(),)
    class Pipe:
        scheduler = SimpleNamespace(config={})
        transformer = SimpleNamespace(enable_group_offload=lambda **kw:state.update(group=kw))
        @classmethod
        def from_pretrained(cls,path,**kw):
            assert kw["local_files_only"] and kw["torch_dtype"] == "bf16"
            state["loads"].append((cls.__name__,kw))
            return cls()
        def encode_prompt(self, **kw):
            state["encode"] = kw
            assert kw["device"] == "cpu" and kw["dtype"] == "bf16"
            return Tensor(), Tensor() if kw["do_classifier_free_guidance"] else None
        def __call__(self, **kw):
            if state.get("oom"):
                raise OOM()
            state["generation"] = kw
            for n in range(kw["num_inference_steps"]):
                kw["callback_on_step_end"](self,n,None,{})
            return SimpleNamespace(frames=Tensor())
    class I2VPipe(Pipe): pass
    def clear():
        state["cache_clears"] += 1
    cuda = SimpleNamespace(is_available=lambda:True,reset_peak_memory_stats=lambda:None,
        empty_cache=clear,max_memory_allocated=lambda:0,OutOfMemoryError=OOM)
    torch = SimpleNamespace(cuda=cuda,device=lambda s:s,Generator=Generator,bfloat16="bf16",
        tensor=lambda x:Tensor(),inference_mode=contextlib.nullcontext)
    def snapshot(repo, **kw):
        state["repo"] = repo
        assert kw["local_files_only"] is True
        return "/fake-cache/model"
    def export(frames,path,**kw):
        assert kw["fps"] == 24
        Path(path).write_bytes(b"not-a-real-video-unit-test-only")
    scheduler = SimpleNamespace(from_config=lambda cfg,**kw:state.update(scheduler=kw) or SimpleNamespace(config=cfg))
    monkeypatch.setitem(sys.modules,"torch",torch)
    monkeypatch.setitem(sys.modules,"diffusers",SimpleNamespace(AutoencoderKLWan=VAE,WanPipeline=Pipe,
        WanImageToVideoPipeline=I2VPipe,UniPCMultistepScheduler=scheduler))
    monkeypatch.setitem(sys.modules,"diffusers.video_processor",SimpleNamespace(
        VideoProcessor=lambda **kw:SimpleNamespace(postprocess_video=lambda v,**k:[[0]])))
    monkeypatch.setitem(sys.modules,"diffusers.utils",SimpleNamespace(export_to_video=export))
    import huggingface_hub
    monkeypatch.setattr(huggingface_hub,"snapshot_download",snapshot)
    return state

@pytest.mark.parametrize("model,steps,guidance", [
    ("FastWan2.2-TI2V-5B",4,0),("Wan2.2-TI2V-5B",30,5)])
@pytest.mark.parametrize("image", [False,True])
def test_cpu_group_bf16_decode_t2v_i2v(istek,tmp_path,local_sdk,model,steps,guidance,image):
    from PIL import Image
    gorsel = tmp_path/"g.png" if image else None
    if gorsel:
        Image.new("RGB",(100,100)).save(gorsel)
    ilerleme = []
    kaynak, uretici = yerel.uret(istek,{"yerel_model":model},gorsel,tmp_path,ilerleme.append)
    assert kaynak.is_file() and uretici == model
    assert local_sdk["repo"] == yerel.MODELLER[model]
    loads = local_sdk["loads"]
    assert loads[0][1]["transformer"] is None and loads[0][1]["vae"] is None
    assert loads[1][1]["text_encoder"] is None and loads[1][1]["tokenizer"] is None
    gen = local_sdk["generation"]
    assert (gen["width"], gen["height"],gen["num_frames"]) == (704,1280,121)
    assert (gen["num_inference_steps"],gen["guidance_scale"]) == (steps,guidance)
    assert ("image" in gen) is image
    if image:
        assert gen["image"].size == (704,1280)
    assert local_sdk["group"]["num_blocks_per_group"] == 1
    assert local_sdk["group"]["use_stream"] is True and local_sdk["group"]["low_cpu_mem_usage"] is True
    assert local_sdk["group"]["onload_device"] == "cuda" and local_sdk["group"]["offload_device"] == "cpu"
    assert local_sdk["decode"] and local_sdk["seed"] == 42 and local_sdk["cache_clears"] >= 3
    assert ilerleme[-1] == 0.85 and all(0 <= a <= b <= 1 for a,b in zip(ilerleme,ilerleme[1:]))
    assert len(local_sdk["vae_loads"]) == 2
    assert loads[1][1]["vae"] is not None
    # Pipeline'ın VAE'si (I2V görsel kodlama) bugünkü küçük parçada kalır; çözme önce büyük parçayla yapılır.
    assert local_sdk["tiling"] == [(256, 192), (384, 320)]
    assert local_sdk["decode_parcalari"] == [(384, 320)]

def test_cozmede_bellek_yetmezse_kucuk_parcaya_duser(istek,tmp_path,local_sdk,capsys):
    local_sdk["decode_oom"] = {(384, 320)}
    kaynak, _ = yerel.uret(istek,{"yerel_model":"FastWan2.2-TI2V-5B"},None,tmp_path,lambda n:None)
    assert kaynak.is_file()
    assert local_sdk["decode_parcalari"] == [(384, 320), (256, 192)]
    metrikler = [l for l in capsys.readouterr().out.splitlines() if '"cozme_parca"' in l]
    assert '"cozme_parca": 256' in metrikler[0] and '"cozme_bellek_yetmedi": 384' in metrikler[0]

def test_cozmede_iki_parca_da_yetmezse_bellek_yetersiz(istek,tmp_path,local_sdk):
    local_sdk["decode_oom"] = {(384, 320), (256, 192)}
    with pytest.raises(AracHatasi) as e:
        yerel.uret(istek,{"yerel_model":"FastWan2.2-TI2V-5B"},None,tmp_path,lambda n:None)
    assert e.value.kod == "BELLEK_YETERSIZ"
    assert local_sdk["decode_parcalari"] == [(384, 320), (256, 192)]

def test_oom_cpu_fallback_yok(istek,tmp_path,local_sdk):
    local_sdk["oom"] = True
    with pytest.raises(AracHatasi) as e:
        yerel.uret(istek,{"yerel_model":"Wan2.2-TI2V-5B"},None,tmp_path,lambda n:None)
    assert e.value.kod == "BELLEK_YETERSIZ"
    assert not local_sdk.get("decode") and local_sdk["cache_clears"] >= 1

@pytest.mark.parametrize("sure", [0.1,1,2,3.5,5])
def test_4n1_kare(sure):
    n = yerel.kare_sayisi(sure)
    assert 5 <= n <= 121 and n % 4 == 1
    assert n / 24 <= sure + 0.2

@pytest.mark.parametrize("sure", [0.1,1,2,3.5,5])
def test_ltx_8n1_kare(sure):
    n = yerel.kare_sayisi_ltx(sure)
    assert 9 <= n <= 121 and n % 8 == 1
    assert n / 24 <= sure + 0.4

@pytest.fixture
def ltx_sdk(monkeypatch):
    state = {"loads": [], "offload": False, "tiling": False, "cache_clears": 0}
    class OOM(Exception): pass
    class Generator:
        def __init__(self, device):
            assert device == "cuda"
        def manual_seed(self, seed):
            state["seed"] = seed
        def seed(self): pass
    class QuantCfg:
        def __init__(self, **kw):
            self.kw = kw
            state["quant_cfg"] = kw
    class LtxPipe:
        vae = SimpleNamespace(enable_tiling=lambda: state.update(tiling=True))
        @classmethod
        def from_pretrained(cls, path, **kw):
            assert kw["local_files_only"] and kw["torch_dtype"] == "bf16"
            state["loads"].append((cls.__name__, kw))
            return cls()
        def enable_model_cpu_offload(self):
            state["offload"] = True
        def __call__(self, **kw):
            if state.get("oom"):
                raise OOM()
            state["generation"] = kw
            # Gerçek pipeline'da sigmas verilince adım sayısı sigmas uzunluğudur.
            for n in range(len(kw["sigmas"])):
                kw["callback_on_step_end"](self, n, None, {})
            return ([[0]], [[0]])
    class LtxI2VPipe(LtxPipe): pass
    def clear():
        state["cache_clears"] += 1
    cuda = SimpleNamespace(is_available=lambda: True, reset_peak_memory_stats=lambda: None,
        empty_cache=clear, max_memory_allocated=lambda: 0, OutOfMemoryError=OOM)
    torch = SimpleNamespace(cuda=cuda, device=lambda s: s, Generator=Generator, bfloat16="bf16",
        inference_mode=contextlib.nullcontext)
    def snapshot(repo, **kw):
        state["repo"] = repo
        assert kw["local_files_only"] is True
        return "/fake-cache/ltx25"
    def export(frames, path, **kw):
        assert kw["fps"] == 24
        Path(path).write_bytes(b"not-a-real-video-unit-test-only")
    monkeypatch.setitem(sys.modules, "torch", torch)
    monkeypatch.setitem(sys.modules, "diffusers", SimpleNamespace(
        LTX2Pipeline=LtxPipe, LTX2ImageToVideoPipeline=LtxI2VPipe))
    monkeypatch.setitem(sys.modules, "diffusers.quantizers", SimpleNamespace(
        PipelineQuantizationConfig=QuantCfg))
    monkeypatch.setitem(sys.modules, "diffusers.pipelines.ltx2.utils", SimpleNamespace(
        DISTILLED_SIGMA_VALUES=[1.0, 0.99375, 0.9875, 0.98125, 0.975, 0.909375, 0.725, 0.421875]))
    monkeypatch.setitem(sys.modules, "diffusers.utils", SimpleNamespace(export_to_video=export))
    import huggingface_hub
    monkeypatch.setattr(huggingface_hub, "snapshot_download", snapshot)
    return state

@pytest.mark.parametrize("image", [False, True])
@pytest.mark.parametrize("quant", ["4bit", "8bit", "none"])
def test_ltx25_fast_t2v_i2v_ve_niceleme(istek, tmp_path, ltx_sdk, monkeypatch, image, quant):
    from PIL import Image
    monkeypatch.setenv("LTX_QUANT", quant)
    gorsel = tmp_path / "g.png" if image else None
    if gorsel:
        Image.new("RGB", (100, 100)).save(gorsel)
    ilerleme = []
    kaynak, uretici = yerel.uret(istek, {"yerel_model": "LTX-2.5-Fast"}, gorsel, tmp_path, ilerleme.append)
    assert kaynak.is_file() and uretici == "LTX-2.5-Fast"
    assert ltx_sdk["repo"] == "Lightricks/LTX-2.5-Diffusers"
    assert ltx_sdk["loads"][0][0] == ("LtxI2VPipe" if image else "LtxPipe")
    # İndirilmeyen isteğe bağlı parçalar yüklenmeye çalışılmaz.
    yukleme = ltx_sdk["loads"][0][1]
    assert yukleme["processor"] is None and yukleme["prompt_enhancer"] is None
    if quant == "none":
        assert "quantization_config" not in ltx_sdk["loads"][0][1]
    else:
        assert ltx_sdk["quant_cfg"]["quant_backend"] == f"bitsandbytes_{quant}"
        assert ltx_sdk["quant_cfg"]["components_to_quantize"] == ["text_encoder", "transformer"]
    assert ltx_sdk["offload"] and ltx_sdk["tiling"] and ltx_sdk["cache_clears"] >= 1
    gen = ltx_sdk["generation"]
    assert (gen["width"], gen["height"], gen["num_frames"], gen["frame_rate"]) == (704, 1280, 121, 24.0)
    assert len(gen["sigmas"]) == 8 and gen["sigmas"][-1] > 0 and "num_inference_steps" not in gen
    # Damıtılmış modelde CFG, STG ve modality yönlendirmeleri (görüntü ve ses) kapalıdır.
    assert (gen["guidance_scale"], gen["stg_scale"], gen["modality_scale"]) == (1.0, 0.0, 1.0)
    assert (gen["audio_guidance_scale"], gen["audio_stg_scale"], gen["audio_modality_scale"]) == (1.0, 0.0, 1.0)
    assert ("image" in gen) is image
    if image:
        assert gen["image"].size == (704, 1280)
    assert ilerleme[-1] == 0.85 and all(0 <= a <= b <= 1 for a, b in zip(ilerleme, ilerleme[1:]))

def test_ltx25_yedek_sigmalar_diffusers_ile_ayni(istek, tmp_path, ltx_sdk, monkeypatch):
    monkeypatch.setitem(sys.modules, "diffusers.pipelines.ltx2.utils", SimpleNamespace())
    ilerleme = []
    yerel.uret(istek, {"yerel_model": "LTX-2.5-Fast"}, None, tmp_path, ilerleme.append)
    assert ltx_sdk["generation"]["sigmas"] == [1.0, 0.99375, 0.9875, 0.98125, 0.975, 0.909375, 0.725, 0.421875]
    assert ilerleme == sorted(ilerleme)

def test_ltx25_oom_ve_gecersiz_quant(istek, tmp_path, ltx_sdk, monkeypatch):
    monkeypatch.setenv("LTX_QUANT", "bozuk")
    with pytest.raises(AracHatasi) as e:
        yerel.uret(istek, {"yerel_model": "LTX-2.5-Fast"}, None, tmp_path, lambda n: None)
    assert e.value.kod == "AYARLAR_GECERSIZ"
    monkeypatch.setenv("LTX_QUANT", "4bit")
    ltx_sdk["oom"] = True
    with pytest.raises(AracHatasi) as e:
        yerel.uret(istek, {"yerel_model": "LTX-2.5-Fast"}, None, tmp_path, lambda n: None)
    assert e.value.kod == "BELLEK_YETERSIZ"
    assert ltx_sdk["cache_clears"] >= 1
