import json
import time
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from app.core import dogrula, sozlesme
from app.main import app

@pytest.fixture
def ortam(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("AYARLAR_DOSYASI", str(tmp_path / "ayarlar.json"))
    monkeypatch.delenv("HF_TOKEN", raising=False)
    monkeypatch.setenv("HF_SPACE", "KingNish/wan2-2-fast")
    monkeypatch.setenv("GIZLI_DOSYASI", str(tmp_path / "gizli/.env"))
    monkeypatch.delenv("HIGGSFIELD_API_KEY_ID", raising=False)
    monkeypatch.delenv("HIGGSFIELD_API_KEY_SECRET", raising=False)
    def ayarla(mod, model="FastWan2.2-TI2V-5B"):
        ayar = json.loads((sozlesme() / "ornekler/ayarlar.json").read_text("utf-8"))
        ayar["wan_uret"] = {"mod": mod, "yerel_model": model}
        (tmp_path / "ayarlar.json").write_text(json.dumps(ayar), "utf-8")
    ayarla("sahte")
    return ayarla

@pytest.fixture
def istek():
    return json.loads((sozlesme() / "ornekler/calistirma/2026-12-04-1/istekler/sahne-1.json").read_text("utf-8"))

@pytest.fixture
def client(ortam):
    with TestClient(app) as c:
        yield c

def bekle(client, kimlik):
    for _ in range(500):
        r = client.get(f"/isler/{kimlik}")
        assert r.status_code == 200
        kayit = r.json()
        dogrula("is-durumu", kayit)
        if kayit["durum"] in ("tamamlandi", "hata"):
            return kayit
        time.sleep(0.01)
    pytest.fail("İş zamanında bitmedi")

def bitir(client, istek):
    r = client.post("/isler", json=istek)
    assert r.status_code == 202, r.text
    dogrula("is-baslatildi", r.json())
    return bekle(client, r.json()["is_id"])
