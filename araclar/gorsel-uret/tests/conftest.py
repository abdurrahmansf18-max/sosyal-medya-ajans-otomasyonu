import json
import time

import pytest
from fastapi.testclient import TestClient

from app.core import dogrula, sozlesme
from app.main import app


@pytest.fixture
def ortam(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("AYARLAR_DOSYASI", str(tmp_path / "ayarlar.json"))
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)
    monkeypatch.setenv("UZAK_SAGLAYICI", "cloudflare")

    def ayarla(mod):
        ayar = json.loads((sozlesme() / "ornekler/ayarlar.json").read_text("utf-8"))
        ayar["gorsel_uret"]["mod"] = mod
        (tmp_path / "ayarlar.json").write_text(json.dumps(ayar), "utf-8")
    ayarla("sahte")
    return ayarla


@pytest.fixture
def istek():
    return json.loads((sozlesme() / "ornekler/calistirma/2026-12-04-1/istekler/sahne-3.json").read_text("utf-8"))


@pytest.fixture
def client(ortam):
    with TestClient(app) as c:
        yield c


def bekle(client, kimlik):
    for _ in range(300):
        yanit = client.get(f"/isler/{kimlik}")
        assert yanit.status_code == 200
        kayit = yanit.json()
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
