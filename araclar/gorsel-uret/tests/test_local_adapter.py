"""Model indirmeden adaptör davranışı; gerçek GPU kabul testinin yerine geçmez."""
import contextlib
import sys
from types import SimpleNamespace

import pytest
from PIL import Image

from app.core import AracHatasi
from app.providers.yerel import istemi_hazirla, uret


@pytest.fixture
def gpu_sahtesi(monkeypatch, tmp_path):
    kayit = {"bosaltma": 0, "temizlik": 0, "cagrilar": []}
    model = tmp_path / "model"
    model.mkdir()
    (model / "model_index.json").write_text("{}")
    monkeypatch.setenv("YEREL_MODEL_YOLU", str(model))

    class OOM(Exception):
        pass

    class Generator:
        def __init__(self, device):
            assert device == "cpu"
        def manual_seed(self, seed):
            self.seed_degeri = seed
        def seed(self):
            self.seed_degeri = 123

    class Pipe:
        vae = SimpleNamespace(enable_tiling=lambda: kayit.update(tiling=True),
                              enable_slicing=lambda: kayit.update(slicing=True))
        @classmethod
        def from_pretrained(cls, path, **kw):
            assert path == str(model)
            assert kw == {"torch_dtype": "bf16", "local_files_only": True, "low_cpu_mem_usage": True}
            return cls()
        def enable_group_offload(self, **kw):
            kayit["offload"] = kw
        def remove_all_hooks(self):
            kayit["temizlik"] += 1
        def __call__(self, **kw):
            if kayit.get("oom"):
                raise OOM()
            kayit["cagrilar"].append(kw)
            for n in range(9):
                kw["callback_on_step_end"](self, n, None, {})
            return SimpleNamespace(images=[Image.new("RGB", (kw["width"], kw["height"]), "white")])

    def bosalt():
        kayit["bosaltma"] += 1
    cuda = SimpleNamespace(is_available=lambda: True, reset_peak_memory_stats=lambda: None,
                           empty_cache=bosalt, max_memory_allocated=lambda: 0, OutOfMemoryError=OOM)
    torch = SimpleNamespace(cuda=cuda, bfloat16="bf16", Generator=Generator, device=lambda ad: f"aygit:{ad}",
        use_deterministic_algorithms=lambda x: kayit.update(deterministik=x),
        backends=SimpleNamespace(cudnn=SimpleNamespace(benchmark=True),
                                 cuda=SimpleNamespace(matmul=SimpleNamespace(allow_tf32=True))),
        inference_mode=contextlib.nullcontext)
    monkeypatch.setitem(sys.modules, "torch", torch)
    monkeypatch.setitem(sys.modules, "diffusers", SimpleNamespace(ZImagePipeline=Pipe))
    return kayit


def test_yerel_parametreler_tohum_ve_temizlik(istek, gpu_sahtesi):
    ilerleme = []
    a = uret(istek, ilerleme.append)
    b = uret(istek, ilerleme.append)
    assert a == b  # yalnızca bu taklit sağlayıcının sonucu
    cagrilar = gpu_sahtesi["cagrilar"]
    assert [c["generator"].seed_degeri for c in cagrilar] == [7, 7]
    assert all((c["width"], c["height"]) == (576, 1024) for c in cagrilar)
    assert all(c["num_inference_steps"] == 9 and c["guidance_scale"] == 0 for c in cagrilar)
    # Ölçümde sıralı offload ile birebir aynı pikseli veren ve en hızlı olan ayar (docs/olcum/README.md).
    assert gpu_sahtesi["offload"] == {"onload_device": "aygit:cuda", "offload_device": "aygit:cpu",
                                      "offload_type": "block_level", "num_blocks_per_group": 1,
                                      "use_stream": True, "low_cpu_mem_usage": True}
    assert gpu_sahtesi["tiling"] and gpu_sahtesi["slicing"]
    assert gpu_sahtesi["deterministik"] and gpu_sahtesi["temizlik"] == 2 and gpu_sahtesi["bosaltma"] == 2
    assert len(ilerleme) == 18


def test_oom_kodu_ve_temizlik(istek, gpu_sahtesi):
    gpu_sahtesi["oom"] = True
    with pytest.raises(AracHatasi) as e:
        uret(istek, lambda x: None)
    assert e.value.kod == "BELLEK_YETERSIZ"
    assert gpu_sahtesi["temizlik"] == gpu_sahtesi["bosaltma"] == 1


@pytest.mark.parametrize("istem, beklenen", [
    ("dark lab, vertical 9:16, no white background, no text", "dark lab, vertical 9:16"),
    ("No text. A woman, dark lab, and no white border, rich contrast", "A woman, dark lab, rich contrast"),
    ("a nose, notebook on a desk, nobody around", "a nose, notebook on a desk, nobody around"),
    ("no text", "no text"),
])
def test_olumsuz_ifadeler_modele_gitmez(istem, beklenen):
    assert istemi_hazirla(istem) == beklenen + ", edge-to-edge composition filling the entire vertical frame"


def test_yerel_istem_temizlenir(istek, gpu_sahtesi):
    uret({**istek, "istem_en": "dark lab, no white background"}, lambda x: None)
    assert "no " not in gpu_sahtesi["cagrilar"][0]["prompt"]
