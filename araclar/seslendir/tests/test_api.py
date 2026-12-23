"""HTTP API: /saglik, POST /isler doğrulaması, GET /isler/{id}, sağlayıcılar ve hata kodları."""
import json
from pathlib import Path

import pytest

from app import sema, seslendirme
from tests.conftest import CAL, is_bitir, ornekler


# ---------- /saglik ----------

@pytest.mark.parametrize("saglayici,mod", [("sahte", "sahte"), ("edge-tts", "yok"), ("azure", "yok"), ("cevrimdisi", "yok")])
def test_saglik_semaya_uyar_ve_modu_yazar(ortam, istemci, saglayici, mod):
    ortam(saglayici)
    yanit = istemci.get("/saglik")
    assert yanit.status_code == 200
    assert sema.dogrula("saglik", yanit.json()) == []
    assert yanit.json()["arac"] == "seslendir"
    assert yanit.json()["mod"] == mod


def test_ayarlar_okunamazsa_sahte_mod(ortam, istemci, monkeypatch, tmp_path):
    monkeypatch.setenv("AYARLAR_DOSYASI", str(tmp_path / "yok.json"))
    assert istemci.get("/saglik").json()["mod"] == "sahte"
    (tmp_path / "bozuk.json").write_text("{bozuk", encoding="utf-8")
    monkeypatch.setenv("AYARLAR_DOSYASI", str(tmp_path / "bozuk.json"))
    assert istemci.get("/saglik").json()["mod"] == "sahte"


# ---------- Şemaya uymayan istek: 422 GECERSIZ_ISTEK, iş oluşmaz ----------

@pytest.mark.parametrize("degisiklik", [
    {"ses": "zeynep"},
    {"hiz": "hızlı"},
    {"metin": ""},
    {"fazla_alan": 1},
])
def test_semaya_uymayan_govde_422(ortam, istemci, ornek_istek, degisiklik):
    from app import isler
    once = len(isler.ISLER)
    yanit = istemci.post("/isler", json={**ornek_istek, **degisiklik})
    assert yanit.status_code == 422
    assert yanit.json()["kod"] == "GECERSIZ_ISTEK" and yanit.json()["mesaj"]
    assert len(isler.ISLER) == once


def test_zorunlu_alan_eksik_422(ortam, istemci, ornek_istek):
    del ornek_istek["metin"]
    yanit = istemci.post("/isler", json=ornek_istek)
    assert yanit.status_code == 422 and yanit.json()["kod"] == "GECERSIZ_ISTEK"


def test_json_olmayan_govde_422(ortam, istemci):
    yanit = istemci.post("/isler", content=b"bu json degil", headers={"content-type": "application/json"})
    assert yanit.status_code == 422 and yanit.json()["kod"] == "GECERSIZ_ISTEK"


def test_bilinmeyen_is_404(istemci):
    yanit = istemci.get("/isler/is-olmayan")
    assert yanit.status_code == 404
    assert yanit.json()["kod"] == "IS_BULUNAMADI"


# ---------- Sahte sağlayıcı ----------

def test_sahte_mod_ornek_dosyalari_kopyalar(ortam, istemci, ornek_istek, tmp_path):
    ortam("sahte")
    durum = is_bitir(istemci, ornek_istek)
    assert durum["durum"] == "tamamlandi" and durum["ilerleme"] == 1
    sonuc = durum["sonuc"]
    assert sema.dogrula("ses-sonucu", sonuc) == []
    assert sonuc["saglayici"] == "sahte" and sonuc["dosya"] == "ses/anlatim.mp3"

    klasor = tmp_path / "veri/calistirmalar/2026-12-04-1/ses"
    assert (klasor / "anlatim.mp3").read_bytes() == (ornekler() / CAL / "ses/anlatim.mp3").read_bytes()
    assert json.loads((klasor / "anlatim.json").read_text(encoding="utf-8")) == sonuc
    assert not list(klasor.glob("*.tmp")) and not list(klasor.glob(".*.tmp"))  # atomik yazma artığı yok


# ---------- edge-tts (taklit) ----------

@pytest.mark.parametrize("ses,hiz", [("emma", "+8%"), ("ava", "+0%"), ("emel", "+0%"), ("ahmet", "+20%")])
def test_edge_tts_kelime_zamanlari_ve_dosyalar(ortam, istemci, ornek_istek, sahte_edge_tts, tmp_path, ses, hiz):
    ortam("edge-tts")
    durum = is_bitir(istemci, {**ornek_istek, "ses": ses, "hiz": hiz})
    assert durum["durum"] == "tamamlandi", durum.get("hata")
    assert sahte_edge_tts["ses"] == ses and sahte_edge_tts["hiz"] == hiz

    sonuc = durum["sonuc"]
    assert sema.dogrula("ses-sonucu", sonuc) == []
    assert sonuc["saglayici"] == "edge-tts" and sonuc["dosya"] == "ses/anlatim.mp3"

    kelimeler = sonuc["kelimeler"]
    assert len(kelimeler) == 35
    assert kelimeler[0]["kelime"] == "Bu" and kelimeler[-1]["kelime"] == "eder"
    yazilan = [k["kelime"] for k in kelimeler]
    for turkce in ("dişliyi", "hassaslıkla", "Sırrı", "güçlü"):
        assert turkce in yazilan
    for onceki, k in zip([None] + kelimeler, kelimeler):
        assert k["bitis"] >= k["baslangic"]
        if onceki:
            assert k["baslangic"] >= onceki["baslangic"]
    assert kelimeler[-1]["bitis"] <= sonuc["sure"]

    mp3 = tmp_path / "veri/calistirmalar/2026-12-04-1/ses/anlatim.mp3"
    assert abs(seslendirme.mp3_suresi(mp3) - sonuc["sure"]) <= 0.1
    assert json.loads(mp3.with_suffix(".json").read_text(encoding="utf-8")) == sonuc


def test_edge_tts_ag_hatasi_anlasilir_kod(ortam, istemci, ornek_istek, monkeypatch):
    ortam("edge-tts")

    async def bozuk(metin, ses, hiz):
        raise ConnectionError("internet yok")
        yield  # pragma: no cover

    monkeypatch.setattr(seslendirme, "edge_tts_akisi", bozuk)
    durum = is_bitir(istemci, ornek_istek)
    assert durum["durum"] == "hata" and durum["hata"]["kod"] == "SESLENDIRME_HATASI"
    assert istemci.get("/saglik").status_code == 200  # servis çökmedi


# ---------- Azure ve çevrimdışı ----------

def test_azure_anahtar_yokken_anlasilir_hata(ortam, istemci, ornek_istek, tmp_path):
    ortam("azure")
    durum = is_bitir(istemci, ornek_istek)
    assert durum["durum"] == "hata" and durum["hata"]["kod"] == "AZURE_ANAHTAR_YOK"
    assert not (tmp_path / "veri/calistirmalar/2026-12-04-1/ses").exists()
    assert istemci.get("/saglik").status_code == 200


def test_azure_anahtar_degeri_yanitta_gecmez(ortam, istemci, ornek_istek, monkeypatch):
    ortam("azure")
    monkeypatch.setenv("AZURE_SPEECH_KEY", "GIZLI-DENEME-ANAHTARI-123")
    monkeypatch.setenv("AZURE_SPEECH_REGION", "westeurope")
    durum = is_bitir(istemci, ornek_istek)
    assert durum["durum"] == "hata" and durum["hata"]["kod"] == "AZURE_UYGULANMADI"
    assert "GIZLI-DENEME-ANAHTARI-123" not in json.dumps(durum)


def test_cevrimdisi_desteklenmiyor(ortam, istemci, ornek_istek):
    ortam("cevrimdisi")
    durum = is_bitir(istemci, ornek_istek)
    assert durum["durum"] == "hata" and durum["hata"]["kod"] == "SAGLAYICI_DESTEKLENMIYOR"


# ---------- Yollar ----------

@pytest.mark.parametrize("degisiklik", [
    {"calistirma_klasoru": "../disari"},
    {"calistirma_klasoru": "/etc"},
    {"cikti_dosyasi": "../../anlatim.mp3"},
    {"cikti_dosyasi": "ses/anlatim.json"},
])
def test_gecersiz_yol(ortam, istemci, ornek_istek, degisiklik):
    durum = is_bitir(istemci, {**ornek_istek, **degisiklik})
    assert durum["durum"] == "hata" and durum["hata"]["kod"] == "GECERSIZ_YOL"


def test_goreli_yol_calisma_dizinine_gore_cozulur(ortam, istemci, ornek_istek, tmp_path):
    durum = is_bitir(istemci, {**ornek_istek, "cikti_dosyasi": "ses/alt/deneme.mp3"})
    assert durum["durum"] == "tamamlandi"
    assert durum["sonuc"]["dosya"] == "ses/alt/deneme.mp3"
    assert Path(tmp_path / "veri/calistirmalar/2026-12-04-1/ses/alt/deneme.json").is_file()


# ---------- Videoya özel ayar ----------

def test_videoya_ozel_ayar_genel_ayarin_yerine_gecer(ortam, istemci, ornek_istek, sahte_edge_tts, tmp_path):
    ortam("sahte")
    ayar = json.loads((tmp_path / "ayarlar.json").read_text(encoding="utf-8"))
    ayar["seslendir"]["saglayici"] = "edge-tts"
    ozel = tmp_path / ornek_istek["calistirma_klasoru"] / "ayarlar.json"
    ozel.write_text(json.dumps(ayar), encoding="utf-8")
    assert is_bitir(istemci, ornek_istek)["sonuc"]["saglayici"] == "edge-tts"
    ozel.unlink()  # başka video: genel ayar geçerli
    assert is_bitir(istemci, ornek_istek)["sonuc"]["saglayici"] == "sahte"
