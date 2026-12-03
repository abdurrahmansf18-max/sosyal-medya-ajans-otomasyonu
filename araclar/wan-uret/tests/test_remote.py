"""Gerçek GPU çağrısı yapılmaz; doğrulanmış SDK imzaları ve gerçek FFmpeg sınanır."""
import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from gradio_client.exceptions import AppError

from app import media
from app.core import AracHatasi
from app.providers import zerogpu as hf
from conftest import bitir

@pytest.fixture(scope="session")
def yatay_video(tmp_path_factory):
    hedef = tmp_path_factory.mktemp("media") / "kaynak.mp4"
    media.komut(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=12",
                 "-t", "2.5", "-c:v", "mpeg4", "-y", str(hedef)])
    return hedef

def info(names):
    return {"named_endpoints": {"/generate_video": {"parameters": [{"parameter_name": n} for n in names]}}}

@pytest.fixture
def sdk(monkeypatch, yatay_video):
    state = {"names": hf.KING, "cagrilar": [], "kapatildi":False}
    monkeypatch.setenv("HF_TOKEN", "hf-deneme-token")
    monkeypatch.setattr(hf, "uret", hf.uret_impl)
    class Job:
        def result(self, timeout):
            if "error" in state:
                raise state["error"]
            return ({"video": {"url": "https://example.hf.space/gradio_api/file=/tmp/video.mp4"}}, 42)
        def cancel(self):
            state["iptal"] = True
    class Client:
        src = "https://example.hf.space/"
        executor = SimpleNamespace(shutdown=lambda **kw: state.update(shutdown=True))
        def __init__(self, space, **kw):
            state.update(space=space, options=kw)
            if "init_error" in state:
                raise state["init_error"]
        def view_api(self, **kw):
            return info(state["names"])
        def submit(self, **kw):
            state["cagrilar"].append(kw)
            return Job()
        def close(self):
            state["kapatildi"] = True
    monkeypatch.setattr(hf, "Client", Client)
    def indir(url, target, token):
        assert token == "hf-deneme-token"
        target.write_bytes(yatay_video.read_bytes())
        return target
    monkeypatch.setattr(hf, "indir", indir)
    return state

def test_uzak_normalizasyon_h264_oran_sure(client, istek, sdk):
    kayit = bitir(client, dict(istek, mod="uzak", sure=2))
    assert kayit["durum"] == "tamamlandi", kayit
    sonuc = kayit["sonuc"]
    assert sonuc["uretici"] == "hf-zerogpu"
    p = Path(istek["calistirma_klasoru"]) / istek["cikti_dosyasi"]
    meta = media.olc(p)
    assert meta["codec"] == "h264" and "mp4" in meta["format"]
    assert 0.54 <= meta["genislik"] / meta["yukseklik"] <= 0.58
    assert 2 <= meta["sure"] <= 2.2
    assert sdk["kapatildi"] and sdk["shutdown"] and sdk["iptal"]
    assert sdk["options"]["hf_token"] == "hf-deneme-token"
    assert sdk["options"]["download_files"] is False
    assert sdk["options"]["max_workers"] >= 4
    call = sdk["cagrilar"][0]
    assert call["height"] == 1024 and call["width"] == 576
    assert call["randomize_seed"] is False and call["seed"] == 42
    assert call["input_image"] is None

def test_space_secimi_kod_degismeden(client, istek, sdk, monkeypatch):
    monkeypatch.setenv("HF_SPACE", "baska/dogrulanmis")
    bitir(client, dict(istek, mod="uzak", sure=2))
    assert sdk["space"] == "baska/dogrulanmis"

def test_i2v_destegi_ve_snapshot(client, istek, sdk):
    klasor = Path(istek["calistirma_klasoru"])
    klasor.mkdir(parents=True)
    from PIL import Image
    Image.new("RGB", (100, 100), "white").save(klasor / "g.png")
    sdk["names"] = hf.AOTI
    sonuc = bitir(client, dict(istek, mod="uzak", sure=2, baslangic_gorseli="g.png"))
    assert sonuc["durum"] == "tamamlandi", sonuc
    call = sdk["cagrilar"][0]
    assert call["input_image"]["path"] != str(klasor / "g.png")
    assert "height" not in call and call["guidance_scale_2"] == 1

def test_aoti_t2v_reddedilir(client, istek, sdk):
    sdk["names"] = hf.AOTI
    assert bitir(client, dict(istek, mod="uzak"))["hata"]["kod"] == "HF_BASLANGIC_GORSELI_GEREKLI"
    assert not sdk["cagrilar"]

def test_i2v_sessizce_yok_sayilmaz(istek, tmp_path):
    with pytest.raises(AracHatasi) as e:
        hf.parametreler(info(("prompt",)), istek, tmp_path / "g.png")
    assert e.value.kod == "HF_I2V_DESTEKLENMIYOR"

def test_bozulan_imza_gpu_cagirmadan_reddedilir(client, istek, sdk):
    sdk["names"] = ("prompt", "invented_parameter")
    assert bitir(client, dict(istek, mod="uzak"))["hata"]["kod"] == "HF_API_UYUMSUZ"
    assert not sdk["cagrilar"]

@pytest.mark.parametrize("exc,kod", [
    (AppError("No GPU was available after 60s. Subscribe to Hugging Face PRO"), "HF_GPU_MESGUL"),
    (AppError("GPU quota exceeded hf-deneme-token"), "HF_KOTA"),
    (AppError("Invalid token hf-deneme-token"), "HF_YETKI"),
    (AppError("Space unavailable hf-deneme-token"), "HF_SPACE_KAPALI"),
    (ValueError("model failed hf-deneme-token"), "HF_URETIM_HATASI"),
    (httpx.ReadTimeout("hf-deneme-token"), "HF_ZAMAN_ASIMI"),
])
def test_sdk_hatalari(client, istek, sdk, exc, kod):
    sdk["error"] = exc
    kayit = bitir(client, dict(istek, mod="uzak"))
    assert kayit["hata"]["kod"] == kod
    assert "hf-deneme-token" not in str(kayit)
    assert len(sdk["cagrilar"]) == 1

@pytest.mark.parametrize("status,kod", [(401,"HF_YETKI"),(403,"HF_YETKI"),(429,"HF_KOTA"),(503,"HF_SPACE_KAPALI")])
def test_http_hata_siniflandirmasi(status,kod):
    req = httpx.Request("GET", "https://example.hf.space")
    exc = httpx.HTTPStatusError("secret", request=req, response=httpx.Response(status,request=req))
    assert hf.hata_cevir(exc).kod == kod

def test_space_baglanti_hatasi(client, istek, sdk):
    sdk["init_error"] = httpx.ConnectError("Space unavailable")
    assert bitir(client, dict(istek, mod="uzak"))["hata"]["kod"] == "HF_BAGLANTI"

def test_job_timeout_iptali(client, istek, sdk, monkeypatch):
    sdk["error"] = hf.JobTimeout()
    monkeypatch.setattr(hf, "IS_ZAMAN_SINIRI", 0.01)
    assert bitir(client, dict(istek, mod="uzak"))["hata"]["kod"] == "HF_ZAMAN_ASIMI"
    assert sdk["iptal"]

def test_space_gecersiz(client, istek, sdk, monkeypatch):
    monkeypatch.setenv("HF_SPACE", "http://127.0.0.1")
    assert bitir(client, dict(istek, mod="uzak"))["hata"]["kod"] == "HF_SPACE_GECERSIZ"

def test_uzak_kisa_istek_gpu_cagirmadan(client, istek, sdk):
    assert bitir(client, dict(istek, mod="uzak", sure=1))["hata"]["kod"] == "UZAK_SURE_DESTEKLENMIYOR"
    assert not sdk["cagrilar"]

@pytest.mark.parametrize("result", [None, ("http://example.hf.space/a.mp4",42),
    ({"video":{"url":"https://evil.test/a.mp4"}},42), ("/etc/passwd",42)])
def test_video_url_guvenligi(result):
    # /etc/passwd Gradio sunucu yoluna dönüşse de yerel dosya olarak açılmaz.
    if result == ("/etc/passwd",42):
        assert hf.video_url(result,"https://example.hf.space").startswith("https://example.hf.space/")
    else:
        with pytest.raises(AracHatasi):
            hf.video_url(result,"https://example.hf.space")

def test_gradio_dosya_yolu_url_olur():
    url = hf.video_url(({"video":{"path":"/tmp/a.mp4"}},42), "https://example.hf.space/")
    assert url == "https://example.hf.space/gradio_api/file=/tmp/a.mp4"

def test_indirme_siniri_ve_auth(tmp_path, monkeypatch):
    gercek = httpx.Client
    def handle(req):
        assert req.headers["x-hf-authorization"] == "Bearer fake"
        return httpx.Response(200, content=b"x"*20)
    monkeypatch.setattr(hf, "MAX_VIDEO", 8)
    monkeypatch.setattr(hf.httpx, "Client", lambda **kw: gercek(transport=httpx.MockTransport(handle), **kw))
    with pytest.raises(AracHatasi) as e:
        hf.indir("https://example.hf.space/a.mp4", tmp_path/"out.mp4","fake")
    assert e.value.kod == "HF_YANIT_GECERSIZ"

def test_mutlak_sure_siniri(istek, tmp_path, monkeypatch):
    monkeypatch.setenv("HF_TOKEN", "secret")
    def timeout(*args, **kw):
        assert kw["timeout"] == 360 and "secret" not in str(args)
        raise subprocess.TimeoutExpired("child",360)
    monkeypatch.setattr(subprocess,"run",timeout)
    with pytest.raises(AracHatasi) as e:
        hf.uret(istek, {}, None, tmp_path, lambda p: None)
    assert e.value.kod == "HF_ZAMAN_ASIMI"

def test_alt_surec_sonuc(istek, tmp_path, monkeypatch):
    monkeypatch.setenv("HF_TOKEN","secret")
    def run(*args,**kw):
        (tmp_path/"hf-sonuc.json").write_text(json.dumps({"dosya":str(tmp_path/"uzak.mp4")}))
        return SimpleNamespace(returncode=0)
    monkeypatch.setattr(subprocess,"run",run)
    assert hf.uret(istek,{},None,tmp_path,lambda p:None) == (tmp_path/"uzak.mp4","hf-zerogpu")

def test_alt_surec_hatasi(istek, tmp_path, monkeypatch):
    monkeypatch.setenv("HF_TOKEN","secret")
    monkeypatch.setattr(subprocess,"run",lambda *a,**kw: SimpleNamespace(returncode=1))
    with pytest.raises(AracHatasi) as e:
        hf.uret(istek,{},None,tmp_path,lambda p:None)
    assert e.value.kod == "HF_YANIT_GECERSIZ"

def test_cok_kisa_video_reddedilir(yatay_video,tmp_path,monkeypatch):
    monkeypatch.setattr(media,"olc",lambda p:{"sure":1})
    with pytest.raises(AracHatasi) as e:
        media.normallestir(yatay_video,tmp_path/"out.mp4",5)
    assert e.value.kod == "VIDEO_COK_KISA"

def test_medya_timeout(monkeypatch,tmp_path):
    monkeypatch.setattr(subprocess,"run",lambda *a,**kw: (_ for _ in ()).throw(subprocess.TimeoutExpired("ff",20)))
    with pytest.raises(AracHatasi) as e:
        media.olc(tmp_path/"yok.mp4")
    assert e.value.kod == "MEDYA_ZAMAN_ASIMI"
