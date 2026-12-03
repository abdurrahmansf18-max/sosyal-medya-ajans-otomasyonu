"""Çalışan HTTP servisinde kanıt kaydeder. Ağır üretim yalnızca açık bayraklarla."""
import argparse
import hashlib
import json
import os
import subprocess
import time
from pathlib import Path
import httpx
from app.core import atomik_yaz, dogrula, sozlesme
from app.media import olc

p = argparse.ArgumentParser()
p.add_argument("--real", action="store_true")
p.add_argument("--local", action="store_true")
p.add_argument("--missing-token", action="store_true")
p.add_argument("--missing-image", action="store_true")
p.add_argument("--image")
p.add_argument("--kanit-klasoru", default="/app/veri/b1-kanit")
p.add_argument("--calistirma-klasoru")
args = p.parse_args()
prefix = "uzak-" if args.real else "yerel-" if args.local else "eksik-token-" if args.missing_token else "eksik-gorsel-" if args.missing_image else ""
root = Path(args.kanit_klasoru)

def kaydet(ad, obj):
    atomik_yaz(root / (prefix + ad), (json.dumps(obj,ensure_ascii=False,indent=2)+"\n").encode())

with httpx.Client(base_url="http://localhost:8000", timeout=10) as c:
    health = c.get("/saglik")
    assert health.status_code == 200
    dogrula("saglik",health.json())
    kaydet("saglik.json",health.json())
    print("GET /saglik",health.status_code,health.json(),flush=True)
    if args.real and not os.getenv("HF_TOKEN","").strip():
        print("ENGELLİ: HF_TOKEN eksik; gerçek ZeroGPU çağrısı yapılmadı.",flush=True)
        raise SystemExit(2)
    if args.missing_token:
        assert not os.getenv("HF_TOKEN","").strip(), "Bu kanıt yalnızca HF_TOKEN yokken çalışır."
    req = json.loads((sozlesme()/"ornekler/calistirma/2026-12-04-1/istekler/sahne-1.json").read_text())
    if args.calistirma_klasoru:
        req["calistirma_klasoru"] = args.calistirma_klasoru
    if args.real or args.missing_token:
        req.update(mod="uzak",cikti_dosyasi="sahneler/sahne-1-uzak.mp4")
    if args.local:
        req.update(mod="yerel",cikti_dosyasi="sahneler/sahne-1-yerel.mp4")
    if args.missing_image:
        req["baslangic_gorseli"] = "gorseller/yok.png"
    if args.image:
        req["baslangic_gorseli"] = args.image
    r = c.post("/isler",json=req)
    assert r.status_code == 202,r.text
    dogrula("is-baslatildi",r.json())
    kaydet("is-baslatildi.json",r.json())
    print("POST /isler",r.status_code,r.json(),flush=True)
    deadline = time.monotonic() + (7200 if args.local else 400)
    gorulen = set()
    while time.monotonic() < deadline:
        job = c.get("/isler/"+r.json()["is_id"]).json()
        dogrula("is-durumu",job)
        if job["durum"] not in gorulen:
            kaydet("is-durumu-"+job["durum"]+".json",job)
            gorulen.add(job["durum"])
            print("Ara durum:",job["durum"],"ilerleme:",job["ilerleme"],flush=True)
        if job["durum"] in ("hata","tamamlandi"):
            break
        time.sleep(0.02 if not(args.local or args.real) else 0.5)
    kaydet("is-durumu.json",job)
    print("GET /isler/{id}",json.dumps(job,ensure_ascii=False),flush=True)
    if args.missing_token or args.missing_image:
        assert job["durum"] == "hata"
        assert job["hata"]["kod"] == ("HF_TOKEN_YOK" if args.missing_token else "GORSEL_BULUNAMADI")
        raise SystemExit(0)
    assert job["durum"] == "tamamlandi",job
    dogrula("video-sonucu",job["sonuc"])
    hedef = Path(req["calistirma_klasoru"])/req["cikti_dosyasi"]
    meta = olc(hedef)
    kaydet("ffprobe.json",meta)
    raw = subprocess.run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(hedef)],
                          capture_output=True,check=True)
    atomik_yaz(root/(prefix+"ffprobe-ham.json"),raw.stdout)
    print("ffprobe:",json.dumps(meta),flush=True)
    for key in ("genislik","yukseklik","fps"):
        assert meta[key] == job["sonuc"][key]
    assert abs(meta["sure"]-job["sonuc"]["sure"]) <= 0.1
    digest = hashlib.sha256(hedef.read_bytes()).hexdigest()
    print("Çıktı SHA-256:",digest,flush=True)
    if not(args.real or args.local):
        sample = sozlesme()/"ornekler/calistirma/2026-12-04-1/sahneler/sahne-1.mp4"
        source_meta = olc(sample)
        kaydet("ffprobe-ornek.json", source_meta)
        print("Örnek ffprobe:", json.dumps(source_meta), flush=True)
        assert meta == source_meta
        source = hashlib.sha256(sample.read_bytes()).hexdigest()
        print("Örnek SHA-256:",source,flush=True)
        assert digest == source
    if args.real:
        assert meta["codec"] == "h264" and "mp4" in meta["format"]
        assert 0.54 <= meta["genislik"]/meta["yukseklik"] <= 0.58
        assert 2 <= meta["sure"] <= req["sure"] + 0.2
        assert "calisiyor" in gorulen and job["sonuc"]["uretici"] == "hf-zerogpu"
    for r,code,status in [
        (c.post("/isler",json=dict(req,genislik=1080)),"GECERSIZ_ISTEK",422),
        (c.get("/isler/yok"),"IS_BULUNAMADI",404)]:
        assert r.status_code == status and r.json()["kod"] == code
        kaydet(code+".json",r.json())
        print("HTTP",status,r.json(),flush=True)
