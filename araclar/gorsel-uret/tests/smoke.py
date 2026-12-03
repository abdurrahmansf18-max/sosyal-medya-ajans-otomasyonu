"""Çalışan servis üzerinde kanıt üretir; Docker compose exec ile çağrılır."""
import hashlib
import json
import os
import sys
import time
from pathlib import Path

import httpx
from PIL import Image

from app.core import atomik_yaz, dogrula, sozlesme

kanit = Path(os.getenv("B4_KANIT_KLASORU", "/app/veri/b4-kanit"))


def kaydet(ad, veri):
    onek = "yerel-" if "--local" in sys.argv else "uzak-" if "--real" in sys.argv else "eksik-" if "--missing-credentials" in sys.argv else ""
    atomik_yaz(kanit / (onek + ad), (json.dumps(veri, ensure_ascii=False, indent=2) + "\n").encode())


with httpx.Client(base_url="http://localhost:8000", timeout=10) as client:
    r = client.get("/saglik")
    r.raise_for_status()
    dogrula("saglik", r.json())
    kaydet("saglik.json", r.json())
    print("GET /saglik", r.status_code, r.json())
    real = "--real" in sys.argv
    local = "--local" in sys.argv
    missing = "--missing-credentials" in sys.argv
    if real and not all(os.getenv(k) for k in ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN")):
        print("ENGELLİ: Gerçek uzak üretim için Cloudflare kimlik bilgileri eksik.")
        sys.exit(2)
    req = json.loads((sozlesme() / "ornekler/calistirma/2026-12-04-1/istekler/sahne-3.json").read_text())
    if os.getenv("B4_CALISTIRMA_KLASORU"):
        req["calistirma_klasoru"] = os.environ["B4_CALISTIRMA_KLASORU"]
    if real or missing or local:
        req["mod"] = "yerel" if local else "uzak"
        req["cikti_dosyasi"] = "sahneler/sahne-3-yerel.png" if local else "sahneler/sahne-3-uzak.png"
    if missing:
        assert not all(os.getenv(k) for k in ("CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN")), "Bu test yalnızca eksik kimlik bilgisiyle çalışır."
    r = client.post("/isler", json=req)
    assert r.status_code == 202, r.text
    dogrula("is-baslatildi", r.json())
    kaydet("is-baslatildi.json", r.json())
    print("POST /isler", r.status_code, r.json())
    for _ in range(14400 if local else 300):
        job = client.get("/isler/" + r.json()["is_id"]).json()
        dogrula("is-durumu", job)
        if job["durum"] in ("tamamlandi", "hata"):
            break
        time.sleep(0.5)
    kaydet("eksik-anahtar.json" if missing else "is-durumu.json", job)
    print("GET /isler/{id}", json.dumps(job, ensure_ascii=False))
    if missing:
        assert job["durum"] == "hata" and job["hata"]["kod"] == "CLOUDFLARE_ANAHTAR_YOK"
        sys.exit(0)
    assert job["durum"] == "tamamlandi", job
    dogrula("gorsel-sonucu", job["sonuc"])
    hedef = Path(req["calistirma_klasoru"]) / req["cikti_dosyasi"]
    with Image.open(hedef) as img:
        print("Dosya:", hedef, img.format, img.size)
        assert img.format == "PNG" and img.size == (1080, 1920)
    digest = hashlib.sha256(hedef.read_bytes()).hexdigest()
    print("Çıktı SHA-256:", digest)
    if not real and not local:
        sample = sozlesme() / "ornekler/calistirma/2026-12-04-1/sahneler/sahne-3.png"
        source = hashlib.sha256(sample.read_bytes()).hexdigest()
        print("Örnek SHA-256:", source)
        assert source == digest
    for route, code, response in [
        ("POST /isler (eksik istem_en)", "GECERSIZ_ISTEK", client.post("/isler", json={k: v for k, v in req.items() if k != "istem_en"})),
        ("GET /isler/yok", "IS_BULUNAMADI", client.get("/isler/yok")),
    ]:
        assert response.status_code == (422 if code == "GECERSIZ_ISTEK" else 404)
        assert response.json()["kod"] == code
        print(route, response.status_code, response.json())
        kaydet(code + ".json", response.json())
