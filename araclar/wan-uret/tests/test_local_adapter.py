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
            assert kw["tile_sample_min_height"] == 256
            assert kw["tile_sample_stride_height"] == 192
        def decode(self, lat, **kw):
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
    assert local_sdk["group"]["onload_device"] == "cuda" and local_sdk["group"]["offload_device"] == "cpu"
    assert local_sdk["decode"] and local_sdk["seed"] == 42 and local_sdk["cache_clears"] >= 3
    assert ilerleme[-1] == 0.85 and all(0 <= a <= b <= 1 for a,b in zip(ilerleme,ilerleme[1:]))
    assert len(local_sdk["vae_loads"]) == 2
    assert loads[1][1]["vae"] is not None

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
