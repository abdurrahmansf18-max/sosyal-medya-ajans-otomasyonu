"""ElevenLabs sağlayıcısı: sahte HTTP taşıyıcısıyla istek biçimi, kelime zamanı, bağlantı testi ve ücretsiz sese dönüş.

Gerçek ElevenLabs hesabı kullanılmaz; yanıt biçimleri resmî API belgesindendir (2026-12-22).
"""
import base64
import json

import httpx
import pytest

from app import elevenlabs, sema
from tests.conftest import CAL, is_bitir, ornekler

ANAHTAR = "sk_deneme_anahtari_0123456789abcd"
EMEL, AHMET = "KadinSesKimligi00001", "ErkekSesKimligi00002"


def hizalama(metin: str) -> dict:
    n = len(metin)
    return {"characters": list(metin), "character_start_times_seconds": [i * 0.04 for i in range(n)],
            "character_end_times_seconds": [(i + 1) * 0.04 for i in range(n)]}


@pytest.fixture
def servis(ortam, monkeypatch, tmp_path):
    """Sağlayıcı elevenlabs, anahtar gizli/.env içinde. yanitlar[(yöntem, yol)] = Response | Exception | fonksiyon."""
    ortam("elevenlabs")
    dosya = tmp_path / "ayarlar.json"
    a = json.loads(dosya.read_text("utf-8"))
    a["seslendir"]["elevenlabs"] = {"model": "eleven_multilingual_v2", "emel_ses_id": EMEL, "ahmet_ses_id": AHMET}
    assert sema.dogrula("ayarlar", a) == []
    dosya.write_text(json.dumps(a), "utf-8")
    (tmp_path / "gizli").mkdir()
    gizli = tmp_path / "gizli/.env"
    gizli.write_text(f"# not\nELEVENLABS_API_KEY={ANAHTAR}\n", "utf-8")

    mp3 = base64.b64encode((ornekler() / CAL / "ses/anlatim.mp3").read_bytes()).decode()

    def konus(istek: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"audio_base64": mp3, "alignment": hizalama(json.loads(istek.content)["text"]),
                                         "normalized_alignment": None})

    class Servis:
        istekler: list[httpx.Request] = []
        yanitlar = {("POST", f"/v1/text-to-speech/{s}/with-timestamps"): konus for s in (EMEL, AHMET)}
        gizli_yolu = gizli
        ayar_yolu = dosya

        def ayarla(self, **alanlar):
            a["seslendir"]["elevenlabs"].update(alanlar)
            dosya.write_text(json.dumps(a), "utf-8")

    s = Servis()
    s.istekler = []

    def isle(istek):
        s.istekler.append(istek)
        y = s.yanitlar[(istek.method, istek.url.path)]
        if isinstance(y, Exception):
            raise y
        return y(istek) if callable(y) else y

    monkeypatch.setattr(elevenlabs, "istemci", lambda anahtar: httpx.AsyncClient(
        base_url=elevenlabs.TABAN, headers={"xi-api-key": anahtar}, transport=httpx.MockTransport(isle)))

    async def bekleme(_):
        return None
    monkeypatch.setattr(elevenlabs.asyncio, "sleep", bekleme)
    return s


def hata(http: int, kod: str = "", alan: str = "code") -> httpx.Response:
    return httpx.Response(http, json={"detail": {alan: kod, "message": "ham servis metni"}} if kod else {"detail": "ham servis metni"})


# ---------- Üretim ----------

@pytest.mark.parametrize("ses,kimlik,hiz,carpan", [("emel", EMEL, "+8%", 1.08), ("emma", EMEL, "+8%", 1.08), ("ava", EMEL, "+8%", 1.08), ("ahmet", AHMET, "+50%", 1.2), ("emel", EMEL, "-40%", 0.7)])
def test_uretim_istek_bicimi_ve_kelime_zamanlari(servis, istemci, ornek_istek, tmp_path, ses, kimlik, hiz, carpan):
    durum = is_bitir(istemci, {**ornek_istek, "ses": ses, "hiz": hiz})
    assert durum["durum"] == "tamamlandi", durum.get("hata")
    sonuc = durum["sonuc"]
    assert sema.dogrula("ses-sonucu", sonuc) == []
    assert sonuc["saglayici"] == "elevenlabs" and "yedek" not in sonuc
    assert len(sonuc["kelimeler"]) == 35 and sonuc["kelimeler"][0] == {"kelime": "Bu", "baslangic": 0, "bitis": 0.08}
    assert json.loads((tmp_path / "veri/calistirmalar/2026-12-04-1/ses/anlatim.json").read_text("utf-8")) == sonuc

    [istek] = servis.istekler
    assert istek.url.host == "api.elevenlabs.io" and istek.url.path.split("/")[3] == kimlik
    assert istek.url.params["output_format"] == "mp3_44100_128" and istek.headers["xi-api-key"] == ANAHTAR
    assert json.loads(istek.content) == {"text": ornek_istek["metin"], "model_id": "eleven_multilingual_v2",
                                         "voice_settings": {"speed": carpan}}


@pytest.mark.parametrize("model", ["eleven_v4", "eleven_v3"])
def test_v3_ve_v4_modelinde_hiz_gonderilmez_dil_gonderilir(servis, istemci, ornek_istek, model):
    servis.ayarla(model=model)
    assert is_bitir(istemci, ornek_istek)["sonuc"]["saglayici"] == "elevenlabs"
    assert json.loads(servis.istekler[0].content) == {"text": ornek_istek["metin"], "model_id": model, "language_code": "tr"}


def test_429_bir_kez_yeniden_denenir(servis, istemci, ornek_istek):
    yol = ("POST", f"/v1/text-to-speech/{EMEL}/with-timestamps")
    gercek, sira = servis.yanitlar[yol], [hata(429, "concurrent_limit_exceeded")]
    servis.yanitlar[yol] = lambda i: sira.pop() if sira else gercek(i)
    assert is_bitir(istemci, ornek_istek)["sonuc"]["saglayici"] == "elevenlabs"
    assert len(servis.istekler) == 2


# ---------- Ücretsiz sese dönüş ----------

@pytest.mark.parametrize("yanit,kod", [
    (hata(401, "invalid_api_key"), "ELEVENLABS_ANAHTAR_GECERSIZ"),
    (hata(401, "missing_permissions", "status"), "ELEVENLABS_IZIN_YOK"),
    (hata(401, "quota_exceeded", "status"), "ELEVENLABS_KREDI_YETERSIZ"),
    (hata(402, "insufficient_credits"), "ELEVENLABS_KREDI_YETERSIZ"),
    (hata(402, "paid_plan_required"), "ELEVENLABS_PLAN_YETERSIZ"),
    (hata(403, "subscription_required"), "ELEVENLABS_PLAN_YETERSIZ"),
    (hata(404, "voice_not_found"), "ELEVENLABS_SES_BULUNAMADI"),
    (hata(400, "unsupported_model"), "ELEVENLABS_MODEL_GECERSIZ"),
    (hata(429, "rate_limit_exceeded"), "ELEVENLABS_SINIR"),
    (hata(500), "ELEVENLABS_SERVIS_HATASI"),
    (hata(422), "ELEVENLABS_HATASI"),
    (httpx.ConnectError("ham ag metni"), "ELEVENLABS_BAGLANTI"),
    (httpx.ReadTimeout("ham ag metni"), "ELEVENLABS_ZAMAN_ASIMI"),
    (httpx.Response(200, json={"audio_base64": "SUQz", "alignment": None}), "ELEVENLABS_YANIT_GECERSIZ"),
    (httpx.Response(200, json={"audio_base64": "SUQz", "alignment": hizalama("başka metin")}), "KELIME_ESLESMEDI"),
])
def test_servis_hatasinda_edge_tts_ile_uretilir(servis, istemci, ornek_istek, sahte_edge_tts, yanit, kod):
    servis.yanitlar[("POST", f"/v1/text-to-speech/{EMEL}/with-timestamps")] = yanit
    durum = is_bitir(istemci, ornek_istek)
    assert durum["durum"] == "tamamlandi", durum.get("hata")
    assert durum["sonuc"]["saglayici"] == "edge-tts" and sahte_edge_tts["ses"] == "emel"
    assert durum["sonuc"]["yedek"]["kod"] == kod and "ücretsiz ses" in durum["sonuc"]["yedek"]["mesaj"]
    metin = json.dumps(durum, ensure_ascii=False)
    assert "ham" not in metin and ANAHTAR not in metin


def test_hesap_bagli_degilse_istek_atilmadan_edge_tts(servis, istemci, ornek_istek, sahte_edge_tts):
    servis.gizli_yolu.unlink()
    durum = is_bitir(istemci, ornek_istek)
    assert durum["sonuc"]["saglayici"] == "edge-tts" and durum["sonuc"]["yedek"]["kod"] == "ELEVENLABS_ANAHTAR_YOK"
    assert servis.istekler == []


def test_ses_secilmediyse_edge_tts(servis, istemci, ornek_istek, sahte_edge_tts):
    a = json.loads(servis.ayar_yolu.read_text("utf-8"))
    del a["seslendir"]["elevenlabs"]
    servis.ayar_yolu.write_text(json.dumps(a), "utf-8")
    assert is_bitir(istemci, ornek_istek)["sonuc"]["yedek"]["kod"] == "ELEVENLABS_SES_SECILMEDI"


def test_ucretsiz_ses_de_calismazsa_iki_neden_yazilir(servis, istemci, ornek_istek, monkeypatch):
    from app import seslendirme

    async def bozuk(metin, ses, hiz):
        raise ConnectionError("internet yok")
        yield  # pragma: no cover
    monkeypatch.setattr(seslendirme, "edge_tts_akisi", bozuk)
    servis.gizli_yolu.unlink()
    durum = is_bitir(istemci, ornek_istek)
    assert durum["durum"] == "hata" and durum["hata"]["kod"] == "SESLENDIRME_HATASI"
    assert "ElevenLabs hesabı bağlı değil" in durum["hata"]["mesaj"]


# ---------- Bağlantı ----------

def test_baglanti_durumu_anahtari_gostermez(servis, istemci, monkeypatch):
    y = istemci.get("/baglanti").json()
    assert sema.dogrula("baglanti", y) == []
    assert y == {"saglayici": "elevenlabs", "bagli": True, "kaynak": "panel", "ipucu": "…abcd"}
    servis.gizli_yolu.unlink()
    assert istemci.get("/baglanti").json() == {"saglayici": "elevenlabs", "bagli": False, "kaynak": None, "ipucu": None}
    monkeypatch.setenv("ELEVENLABS_API_KEY", ANAHTAR)
    assert istemci.get("/baglanti").json()["kaynak"] == "env"


def test_baglanti_testi_ses_ve_model_listesi(servis, istemci):
    servis.yanitlar |= {
        ("GET", "/v1/user/subscription"): httpx.Response(200, json={"character_count": 25800, "character_limit": 100000}),
        ("GET", "/v2/voices"): lambda i: httpx.Response(200, json={
            "voices": [{"voice_id": AHMET, "name": "Zed", "labels": {"gender": "male"}}], "has_more": True, "next_page_token": "s2",
        } if "next_page_token" not in i.url.params else {
            "voices": [{"voice_id": EMEL, "name": "Ada", "labels": {}, "sharing": {"labels": {"gender": "female"}},
                        "verified_languages": [{"language": "tr"}]}], "has_more": False, "next_page_token": None}),
        ("GET", "/v1/models"): httpx.Response(200, json=[
            {"model_id": "eleven_v4", "name": "Eleven v4", "can_do_text_to_speech": True, "languages": [{"language_id": "tr"}]},
            {"model_id": "eleven_flash_v2", "name": "Flash", "can_do_text_to_speech": True, "languages": [{"language_id": "en"}]},
            {"model_id": "scribe", "name": "Scribe", "can_do_text_to_speech": False, "languages": [{"language_id": "tr"}]}]),
    }
    y = istemci.post("/baglanti/test").json()
    assert sema.dogrula("baglanti-testi", y) == []
    assert y["basarili"] and y["kalan_karakter"] == 74200 and "74.200" in y["mesaj"]
    assert y["sesler"] == [{"id": EMEL, "ad": "Ada", "cinsiyet": "kadin", "turkce": True},
                           {"id": AHMET, "ad": "Zed", "cinsiyet": "erkek", "turkce": False}]
    assert y["modeller"] == [{"id": "eleven_v4", "ad": "Eleven v4"}]
    assert all(i.method == "GET" for i in servis.istekler)  # üretim yapılmaz, kredi harcanmaz


def test_baglanti_testi_kisitli_anahtar(servis, istemci):
    servis.yanitlar |= {("GET", "/v1/user/subscription"): hata(401, "missing_permissions", "status"),
                        ("GET", "/v2/voices"): httpx.Response(200, json={"voices": [], "has_more": False}),
                        ("GET", "/v1/models"): hata(500)}
    y = istemci.post("/baglanti/test").json()
    assert sema.dogrula("baglanti-testi", y) == []
    assert y["basarili"] and "kalan_karakter" not in y and "modeller" not in y


@pytest.mark.parametrize("yanit,kod", [(hata(401, "invalid_api_key"), "ELEVENLABS_ANAHTAR_GECERSIZ"),
                                       (httpx.Response(200, json=[]), "ELEVENLABS_YANIT_GECERSIZ")])
def test_baglanti_testi_basarisiz(servis, istemci, yanit, kod):
    servis.yanitlar[("GET", "/v1/user/subscription")] = yanit
    y = istemci.post("/baglanti/test").json()
    assert sema.dogrula("baglanti-testi", y) == [] and not y["basarili"] and y["kod"] == kod


def test_bicimsiz_anahtar_http_kitapligina_verilmez(servis, istemci):
    servis.gizli_yolu.write_text("ELEVENLABS_API_KEY=gizli anahtar ğ\n", "utf-8")
    y = istemci.post("/baglanti/test").json()
    assert y["kod"] == "ELEVENLABS_ANAHTAR_GECERSIZ" and "gizli anahtar" not in json.dumps(y, ensure_ascii=False)
    assert istemci.get("/baglanti").json()["ipucu"] is None and servis.istekler == []
