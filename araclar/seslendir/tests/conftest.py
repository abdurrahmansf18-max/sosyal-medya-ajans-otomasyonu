"""Ortak test düzeni: geçici /app benzeri klasör (veri/ + ayarlar.json), örnek istek, iş bekleme."""
import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import seslendirme, sema
from app.kelimeler import TIK
from app.main import app

CAL = "calistirma/2026-12-04-1"


def ornekler() -> Path:
    return sema.sozlesme_klasoru() / "ornekler"


@pytest.fixture
def ornek_istek() -> dict:
    return json.loads((ornekler() / CAL / "istekler/seslendirme.json").read_text(encoding="utf-8"))


@pytest.fixture
def ortam(tmp_path, monkeypatch):
    """Çalışma dizini = tmp_path (konteynerdeki /app gibi). Dönen fonksiyon sağlayıcıyı ayarlar."""
    monkeypatch.chdir(tmp_path)
    (tmp_path / "veri/calistirmalar/2026-12-04-1").mkdir(parents=True)
    ayar_dosyasi = tmp_path / "ayarlar.json"
    monkeypatch.setenv("AYARLAR_DOSYASI", str(ayar_dosyasi))
    monkeypatch.delenv("AZURE_SPEECH_KEY", raising=False)
    monkeypatch.delenv("AZURE_SPEECH_REGION", raising=False)
    monkeypatch.setenv("GIZLI_DOSYASI", str(tmp_path / "gizli/.env"))
    monkeypatch.delenv("ELEVENLABS_API_KEY", raising=False)

    def ayarla(saglayici: str) -> None:
        ayarlar = json.loads((ornekler() / "ayarlar.json").read_text(encoding="utf-8"))
        ayarlar["seslendir"]["saglayici"] = saglayici
        ayar_dosyasi.write_text(json.dumps(ayarlar), encoding="utf-8")

    ayarla("sahte")
    return ayarla


@pytest.fixture
def istemci():
    with TestClient(app) as c:
        yield c


def is_bitir(istemci, govde: dict) -> dict:
    """POST /isler → 202; iş bitene kadar GET /isler/{id}; son durumu döner."""
    yanit = istemci.post("/isler", json=govde)
    assert yanit.status_code == 202, yanit.text
    assert sema.dogrula("is-baslatildi", yanit.json()) == []
    is_id = yanit.json()["is_id"]
    for _ in range(200):
        durum = istemci.get(f"/isler/{is_id}").json()
        if durum["durum"] in ("tamamlandi", "hata"):
            assert sema.dogrula("is-durumu", durum) == []
            return durum
        time.sleep(0.02)
    raise AssertionError("iş bitmedi")


@pytest.fixture
def sahte_edge_tts(monkeypatch):
    """edge-tts'i internetsiz taklit eder: örnek MP3 + örnek anlatim.json'dan WordBoundary olayları.

    Dönen sözlük, aracın edge-tts'e hangi ses ve hızla gittiğini kaydeder.
    """
    ornek = ornekler() / CAL / "ses"
    ses = (ornek / "anlatim.mp3").read_bytes()
    kelimeler = json.loads((ornek / "anlatim.json").read_text(encoding="utf-8"))["kelimeler"]
    cagri = {}

    async def akis(metin, ses_adi, hiz):
        cagri.update(metin=metin, ses=ses_adi, hiz=hiz)
        for k in kelimeler:
            yield {"type": "WordBoundary", "text": k["kelime"],
                   "offset": round(k["baslangic"] * TIK), "duration": round((k["bitis"] - k["baslangic"]) * TIK)}
        for i in range(0, len(ses), 4096):
            yield {"type": "audio", "data": ses[i:i + 4096]}

    monkeypatch.setattr(seslendirme, "edge_tts_akisi", akis)
    return cagri
