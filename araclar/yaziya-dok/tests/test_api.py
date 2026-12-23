import json
import os
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator

from app import main
from app.model import Model

from .conftest import cozumle, sessizlik, wav

SEMALAR = Path(os.environ.get("SOZLESME_KLASORU", "/app/sozlesme")) / "semalar"
SES = wav(sessizlik(3))


def semaya_uygun(ad: str, veri) -> None:
    Draft202012Validator(json.loads((SEMALAR / f"{ad}.schema.json").read_text(encoding="utf-8"))).validate(veri)


def test_saglik(ortam):
    y = ortam.istemci.get("/saglik").json()
    semaya_uygun("saglik", y)
    assert (y["arac"], y["mod"]) == ("yaziya-dok", "yok")


def test_kesin_cozum_turkce_ve_dikkatli_ayarla_yapilir(ortam):
    y = cozumle(ortam.istemci, SES, onceki="Merhaba şef.")
    assert y.status_code == 200
    semaya_uygun("yazi-sonucu", y.json())
    assert y.json() == {"asama": "kesin", "metin": "Bu hafta robotik ağırlıklı olsun.", "sure_sn": 3.0}
    ayar = ortam.whisper.cagrilar[0]
    assert (ayar["language"], ayar["beam_size"], ayar["temperature"], ayar["max_new_tokens"]) == ("tr", 5, (0.0, 0.2, 0.4), None)
    assert ayar["initial_prompt"].endswith("Merhaba şef.")


def test_ekran_karti_istenmez(ortam):
    cozumle(ortam.istemci, SES)
    assert ortam.kurulan[0]["device"] == "cpu"


def test_taslak_hizli_ayarla_yapilir_ve_kesme_yeri_onerir(ortam):
    ortam.aralik[:] = [(0, 8), (9, 13), (14, 16)]
    y = cozumle(ortam.istemci, wav(sessizlik(16)), "taslak").json()
    semaya_uygun("yazi-sonucu", y)
    assert y["kesme_sn"] == 13.5
    taslak = ortam.whisper.cagrilar[0]
    assert (taslak["beam_size"], taslak["temperature"], taslak["max_new_tokens"]) == (1, 0.0, 16 + 16 * 12)
    assert ortam.whisper.pencere == (16 + 3) * 100, "30 saniyelik pencerenin yalnızca dolu kısmı ve payı"
    cozumle(ortam.istemci, wav(sessizlik(29)), "kesin")
    assert ortam.whisper.pencere == 3000, "uzun seste pencerenin tamamı"


def test_konusma_yoksa_model_calismaz(ortam):
    ortam.aralik.clear()
    assert cozumle(ortam.istemci, SES).json()["metin"] == ""
    assert ortam.whisper.cagrilar == []


def test_ilk_kelimeler_tamamlanmadan_taslak_yazilmaz_kesin_yazilir(ortam):
    ortam.aralik[:] = [(1.0, 2.5)]
    assert cozumle(ortam.istemci, SES, "taslak").json()["metin"] == ""
    assert ortam.whisper.cagrilar == []
    assert cozumle(ortam.istemci, SES, "kesin").json()["metin"] != ""


def test_modelin_uydurdugu_altyazi_kaliplari_atilir_soylenen_kalir(ortam):
    ortam.whisper.metinler = [(" Yeni video üret.", 0.01), (" Altyazı M.K.", 0.1), (" Bu videoyu izlediğiniz için teşekkür ederim.", 0.8)]
    assert cozumle(ortam.istemci, SES).json()["metin"] == "Yeni video üret."
    ortam.whisper.guven = -1.4
    ortam.whisper.metinler = [(" İzlediğiniz için teşekkürler!", 0.02)]
    assert cozumle(ortam.istemci, SES).json()["metin"] == ""
    ortam.whisper.guven = -0.2
    assert cozumle(ortam.istemci, SES).json()["metin"] == "İzlediğiniz için teşekkürler!", "emin olunan söz kesin yazıda kalır"
    assert cozumle(ortam.istemci, SES, "taslak").json()["metin"] == "", "taslakta gösterilmez"


def test_kesin_cozum_gelince_suren_taslak_birakilir_yeni_taslak_beklemez(ortam):
    ortam.whisper.devam.clear()
    yanitlar = {}
    taslak = threading.Thread(target=lambda: yanitlar.update(taslak=cozumle(ortam.istemci, SES, "taslak")))
    taslak.start()
    assert ortam.whisper.basladi.wait(5)
    assert cozumle(ortam.istemci, SES, "taslak").json()["kod"] == "MESGUL"

    kesin = threading.Thread(target=lambda: yanitlar.update(kesin=cozumle(ortam.istemci, SES, "kesin")))
    kesin.start()
    while not ortam.model._bekleyen_kesin:
        time.sleep(0.01)
    ortam.whisper.devam.set()
    taslak.join(5)
    kesin.join(5)
    assert (yanitlar["taslak"].status_code, yanitlar["taslak"].json()["kod"]) == (409, "MESGUL")
    assert yanitlar["kesin"].json()["metin"] == "Bu hafta robotik ağırlıklı olsun."


@pytest.mark.parametrize(("ses", "asama", "kod"), [(b"bozuk", "kesin", "SES_OKUNAMADI"), (SES, "belirsiz", "GECERSIZ_ISTEK")])
def test_gecersiz_istek_422(ortam, ses, asama, kod):
    y = cozumle(ortam.istemci, ses, asama)
    assert (y.status_code, y.json()["kod"]) == (422, kod)


def test_kullanilmayan_model_bellekten_atilir_ve_gerekince_geri_gelir(ortam):
    cozumle(ortam.istemci, SES)
    ortam.model.bosalt()
    assert ortam.model._model is not None, "az önce kullanıldı"
    ortam.model._son_kullanim -= 11 * 60
    ortam.model.bosalt()
    assert ortam.model._model is None
    assert cozumle(ortam.istemci, SES).status_code == 200


@pytest.fixture
def modelsiz(tmp_path, monkeypatch):
    monkeypatch.setenv("MODEL_KLASORU", str(tmp_path))
    model = Model()
    monkeypatch.setattr(main, "model", model)
    return model


def _bekle(kosul) -> None:
    for _ in range(300):
        if kosul():
            return
        time.sleep(0.01)
    raise AssertionError("beklenen durum gelmedi")


def test_model_ilk_acilista_iner_bu_sirada_durum_bildirilir(modelsiz, monkeypatch):
    devam = threading.Event()

    def indir(depo, revision, local_dir, allow_patterns):
        (local_dir / "model.bin").write_bytes(b"x")
        devam.wait(5)
        for d in allow_patterns:
            (local_dir / d).touch()

    monkeypatch.setattr("huggingface_hub.snapshot_download", indir)
    with TestClient(main.app) as istemci:
        assert istemci.get("/durum").json()["model"] == "indiriliyor"
        y = cozumle(istemci, wav(sessizlik(1)))
        assert y.json()["metin"] == "", "konuşma yoksa modele gerek de yoktur"
        monkeypatch.setattr("app.ses.konusmalar", lambda ses: [(0, 1)])
        y = cozumle(istemci, SES)
        assert (y.status_code, y.json()["kod"]) == (503, "MODEL_HAZIR_DEGIL")
        devam.set()
        _bekle(lambda: istemci.get("/durum").json() == {"model": "hazir"})


def test_indirme_basarisizsa_neden_yazilir_ve_mikrofona_basinca_yeniden_denenir(modelsiz, monkeypatch):
    deneme = []

    def indir(*a, **k):
        deneme.append(1)
        raise OSError("ağ yok")

    monkeypatch.setattr("huggingface_hub.snapshot_download", indir)
    with TestClient(main.app) as istemci:
        _bekle(lambda: "mesaj" in istemci.get("/durum").json())
        assert "indirilemedi" in istemci.get("/durum").json()["mesaj"]
        istemci.post("/hazirla")
        _bekle(lambda: len(deneme) == 2)


def test_sahte_mod_model_istemez(modelsiz, monkeypatch):
    modelsiz.sahte = True
    monkeypatch.setattr("app.ses.konusmalar", lambda ses: [(0, 1)])
    with TestClient(main.app) as istemci:
        assert istemci.get("/saglik").json()["mod"] == "sahte"
        assert istemci.post("/hazirla").json() == {"model": "hazir"}
        assert cozumle(istemci, SES).json()["metin"] == "Sahte modda yazıya döküldü."
