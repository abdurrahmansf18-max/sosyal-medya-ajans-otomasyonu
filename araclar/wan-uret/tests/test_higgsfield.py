"""Higgsfield sağlayıcısı: sahte HTTP taşıyıcısı ve gerçek FFmpeg ile istek biçimi, durum sorgusu, yerel modele dönüş.

Gerçek Higgsfield hesabı kullanılmaz; yanıt biçimleri resmî API belgesindendir (2026-12-22).
"""
import json
from pathlib import Path

import httpx
import pytest
from PIL import Image

from app import media, providers
from app.core import AracHatasi, dogrula
from app.providers import higgsfield as hg
from conftest import bitir

KIMLIK_ANAHTAR, GIZLI = "kimlik-0123456789abcdef", "gizli-0123456789abcdef"
IS = "7c1f3f0e-1111-4222-8333-123456789abc"
API, CDN, DEPO = "api.higgsfield.ai", "cdn.ornek.test", "depo.ornek.test"


@pytest.fixture(scope="session")
def video(tmp_path_factory):
    hedef = tmp_path_factory.mktemp("hg") / "kaynak.mp4"
    media.komut(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=720x1280:rate=24", "-t", "5",
                 "-c:v", "mpeg4", "-y", str(hedef)])
    return hedef.read_bytes()


@pytest.fixture
def servis(ortam, tmp_path, monkeypatch, video):
    ortam("higgsfield")
    (tmp_path / "gizli").mkdir()
    gizli = tmp_path / "gizli/.env"
    gizli.write_text(f"HIGGSFIELD_API_KEY_ID={KIMLIK_ANAHTAR}\nHIGGSFIELD_API_KEY_SECRET={GIZLI}\n", "utf-8")
    monkeypatch.setenv("GIZLI_DOSYASI", str(gizli))

    class Servis:
        gizli_yolu = gizli
        durumlar = ["queued", "in_progress", "completed"]
        gonderim = httpx.Response(200, json={"status": "queued", "request_id": IS, "status_url": "https://kotu.test/x"})
        ozel = {}
        istekler = []
        yerel_cagrilar = []

        def ayarla(self, model):
            a = json.loads((tmp_path / "ayarlar.json").read_text("utf-8"))
            a["wan_uret"]["higgsfield"] = {"model": model}
            dogrula("ayarlar", a)
            (tmp_path / "ayarlar.json").write_text(json.dumps(a), "utf-8")

        def govdeler(self, parca):
            return [json.loads(i.content) for i in self.istekler if parca in i.url.path]

    s = Servis()
    s.durumlar, s.istekler, s.ozel, s.yerel_cagrilar = list(s.durumlar), [], {}, []

    def isle(istek):
        s.istekler.append(istek)
        anahtarli = istek.headers.get("authorization")
        assert (anahtarli == f"Key {KIMLIK_ANAHTAR}:{GIZLI}") if istek.url.host == API else anahtarli is None
        yol = istek.url.path
        for parca, y in s.ozel.items():
            if parca in yol:
                y = y.pop(0) if isinstance(y, list) else y
                if isinstance(y, Exception):
                    raise y
                if y is not None:
                    return y
        if istek.url.host == CDN:
            return httpx.Response(200, content=video)
        if istek.url.host == DEPO:
            assert istek.headers["x-amz-tagging"] == "retention=temporary" and istek.content[:2] == b"\xff\xd8"
            return httpx.Response(200)
        if yol == "/files/generate-upload-url":
            return httpx.Response(200, json={"public_url": f"https://{CDN}/kare.jpg", "upload_url": f"https://{DEPO}/kare",
                                             "upload_headers": {"Content-Type": "image/jpeg", "x-amz-tagging": "retention=temporary"}})
        if yol == f"/requests/{IS}/status":
            durum = s.durumlar.pop(0) if len(s.durumlar) > 1 else s.durumlar[0]
            return httpx.Response(200, json={"status": durum, "request_id": IS,
                                             **({"video": {"url": f"https://{CDN}/video.mp4"}} if durum == "completed" else {})})
        if yol.endswith("-to-video") and not yol.startswith("/estimate/"):
            return s.gonderim
        return httpx.Response(404, json={"detail": "ham servis metni"})

    monkeypatch.setattr(hg, "istemci", lambda anahtar=None: httpx.Client(
        base_url=hg.TABAN if anahtar else "", headers={"Authorization": "Key " + anahtar} if anahtar else {},
        transport=httpx.MockTransport(isle)))
    monkeypatch.setattr(hg, "bekle", lambda sn: None)

    gercek_sec = providers.sec

    def yerel(istek, ayar, gorsel, gecici, ilerle):
        s.yerel_cagrilar.append(ayar)
        (gecici / "yerel.mp4").write_bytes(video)
        return gecici / "yerel.mp4", ayar["yerel_model"]
    monkeypatch.setattr(providers, "sec", lambda mod: yerel if mod == "yerel" else gercek_sec(mod))
    return s


# ---------- Üretim ----------

@pytest.mark.parametrize("model,yol,beklenen", [
    ("happy-wan", "/alibaba/happy-wan/text-to-video", {"duration": 3, "resolution": "720p", "aspect_ratio": "9:16", "generate_audio": False}),
    ("kling-4.5-preview", "/kling-video/v4.5-preview/text-to-video", {"duration": 3, "resolution": "1080p", "aspect_ratio": "9:16"}),
    ("seedance-2.5", "/bytedance/seedance-2.5/text-to-video", {"duration": 4, "resolution": "720p", "aspect_ratio": "9:16", "generate_audio": False}),
])
def test_metinden_video(client, istek, servis, model, yol, beklenen):
    servis.ayarla(model)
    kayit = bitir(client, dict(istek, sure=2.5))
    assert kayit["durum"] == "tamamlandi", kayit
    sonuc = kayit["sonuc"]
    assert sonuc["uretici"] == "higgsfield/" + model and "yedek" not in sonuc and not servis.yerel_cagrilar
    assert (sonuc["genislik"], sonuc["yukseklik"], sonuc["fps"]) == (704, 1280, 24) and 2.4 <= sonuc["sure"] <= 2.7
    assert servis.govdeler("text-to-video") == [{"prompt": istek["istem_en"], **beklenen}]
    gonderim = next(i for i in servis.istekler if i.url.path == yol)
    assert len(gonderim.headers["idempotency-key"]) == 36
    assert {i.url.host for i in servis.istekler} == {API, CDN}  # yanıttaki status_url'e anahtar gönderilmez
    diskte = json.loads(Path(istek["calistirma_klasoru"], istek["cikti_dosyasi"] + ".json").read_text("utf-8"))
    assert diskte == sonuc


def test_gorselden_video_yukleme(client, istek, servis):
    klasor = Path(istek["calistirma_klasoru"])
    klasor.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (800, 600), "navy").save(klasor / "kare.png")
    kayit = bitir(client, dict(istek, baslangic_gorseli="kare.png"))
    assert kayit["durum"] == "tamamlandi" and kayit["sonuc"]["uretici"] == "higgsfield/happy-wan", kayit
    [govde] = servis.govdeler("image-to-video")
    assert govde["image_url"] == f"https://{CDN}/kare.jpg" and govde["duration"] == 5


def test_yeniden_gonderim_ayni_tekrar_anahtariyla(client, istek, servis):
    servis.ozel["text-to-video"] = [httpx.ReadTimeout("x"), httpx.Response(503), None]
    assert bitir(client, istek)["sonuc"]["uretici"] == "higgsfield/happy-wan"
    anahtarlar = [i.headers["idempotency-key"] for i in servis.istekler if "text-to-video" in i.url.path]
    assert len(anahtarlar) == 3 and len(set(anahtarlar)) == 1


def test_durum_sorgusu_ve_indirme_kisa_kesintide_surer(client, istek, servis):
    servis.ozel["/status"] = [httpx.ConnectError("x"), httpx.Response(502), None, None, None, None]
    servis.ozel["/video.mp4"] = [httpx.Response(500), httpx.Response(302, headers={"location": f"https://{CDN}/video.mp4"}), None]
    assert bitir(client, istek)["sonuc"]["uretici"] == "higgsfield/happy-wan"
    assert len(servis.govdeler("text-to-video")) == 1


# ---------- Yerel modele dönüş ----------

@pytest.mark.parametrize("ozel,kod", [
    ({"text-to-video": httpx.Response(401)}, "HIGGSFIELD_ANAHTAR_GECERSIZ"),
    ({"text-to-video": httpx.Response(403)}, "HIGGSFIELD_BAKIYE_YETERSIZ"),
    ({"text-to-video": httpx.Response(423)}, "HIGGSFIELD_MODEL_KAPALI"),
    ({"text-to-video": httpx.Response(422, json={"detail": "ham servis metni"})}, "HIGGSFIELD_ISTEK_GECERSIZ"),
    ({"text-to-video": httpx.Response(429, headers={"retry-after": "30"})}, "HIGGSFIELD_SINIR"),
    ({"text-to-video": httpx.Response(500)}, "HIGGSFIELD_SERVIS_HATASI"),
    ({"text-to-video": httpx.ConnectError("ham ag metni")}, "HIGGSFIELD_BAGLANTI"),
    ({"text-to-video": httpx.Response(200, json={"request_id": "../../x"})}, "HIGGSFIELD_YANIT_GECERSIZ"),
    ({"/status": httpx.Response(200, json={"status": "nsfw"})}, "HIGGSFIELD_ICERIK_REDDI"),
    ({"/status": httpx.Response(200, json={"status": "failed"})}, "HIGGSFIELD_URETIM_HATASI"),
    ({"/status": httpx.Response(200, json={"status": "completed", "video": {"url": "http://cdn.ornek.test/v.mp4"}})}, "HIGGSFIELD_YANIT_GECERSIZ"),
    ({"/video.mp4": httpx.Response(404)}, "HIGGSFIELD_INDIRME_HATASI"),
    ({"/video.mp4": httpx.Response(200, content=b"video degil")}, "MEDYA_HATASI"),
])
def test_hata_yerel_modele_doner(client, istek, servis, ozel, kod):
    servis.ozel.update(ozel)
    kayit = bitir(client, istek)
    assert kayit["durum"] == "tamamlandi", kayit
    sonuc = kayit["sonuc"]
    assert sonuc["uretici"] == "FastWan2.2-TI2V-5B" and sonuc["yedek"]["istenen"] == "higgsfield" and sonuc["yedek"]["kod"] == kod
    metin = json.dumps(kayit, ensure_ascii=False)
    assert "ham" not in metin and GIZLI not in metin and KIMLIK_ANAHTAR not in metin


def test_hesap_yoksa_istek_atilmadan_yerel(client, istek, servis):
    servis.gizli_yolu.unlink()
    sonuc = bitir(client, istek)["sonuc"]
    assert sonuc["yedek"]["kod"] == "HIGGSFIELD_ANAHTAR_YOK" and servis.istekler == []


def test_zaman_asiminda_iptal_istenir(client, istek, servis, monkeypatch):
    monkeypatch.setattr(hg, "_zaman_siniri", lambda: 0.05)
    servis.durumlar = ["queued"]
    sonuc = bitir(client, istek)["sonuc"]
    assert sonuc["yedek"]["kod"] == "HIGGSFIELD_ZAMAN_ASIMI"
    assert servis.istekler[-1].url.path == f"/requests/{IS}/cancel"


def test_yerel_de_yoksa_iki_neden_yazilir(client, istek, servis, monkeypatch):
    def yok(*a):
        raise AracHatasi("GPU_YOK", "CUDA GPU bulunamadı.")
    gercek = providers.sec
    monkeypatch.setattr(providers, "sec", lambda mod: yok if mod == "yerel" else gercek(mod))
    servis.gizli_yolu.unlink()
    kayit = bitir(client, istek)
    assert kayit["durum"] == "hata" and kayit["hata"]["kod"] == "GPU_YOK"
    assert "Higgsfield API hesabı bağlı değil" in kayit["hata"]["mesaj"]


# ---------- Bağlantı ----------

def test_baglanti_durumu(client, servis):
    y = client.get("/baglanti").json()
    dogrula("baglanti", y)
    assert y == {"saglayici": "higgsfield", "bagli": True, "kaynak": "panel", "ipucu": "…cdef"}
    servis.gizli_yolu.write_text(f"HIGGSFIELD_API_KEY_ID={KIMLIK_ANAHTAR}\n", "utf-8")  # yarım kayıt bağlı sayılmaz
    assert client.get("/baglanti").json()["bagli"] is False
    assert client.get("/saglik").json()["mod"] == "higgsfield"


def test_baglanti_testi_uretim_baslatmaz(client, servis):
    servis.ozel["/estimate/"] = httpx.Response(200, json={"usd": "0.50"})
    y = client.post("/baglanti/test").json()
    dogrula("baglanti-testi", y)
    assert y["basarili"] and y["tahmini_ucret_usd"] == "0.50"
    assert [i.url.path.split("/")[1] for i in servis.istekler] == ["requests", "estimate"]


@pytest.mark.parametrize("yanit,kod", [(httpx.Response(401), "HIGGSFIELD_ANAHTAR_GECERSIZ"), (httpx.Response(403), "HIGGSFIELD_BAKIYE_YETERSIZ"),
                                       (httpx.ConnectError("x"), "HIGGSFIELD_BAGLANTI")])
def test_baglanti_testi_basarisiz(client, servis, yanit, kod):
    servis.ozel["/requests/"] = yanit
    y = client.post("/baglanti/test").json()
    dogrula("baglanti-testi", y)
    assert not y["basarili"] and y["kod"] == kod


def test_tahmin_alinamazsa_baglanti_yine_gecerli(client, servis):
    y = client.post("/baglanti/test").json()
    assert y["basarili"] and "tahmini_ucret_usd" not in y
