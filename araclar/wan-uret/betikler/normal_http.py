"""Ağsız konteynerde gerçek HTTP; servis kanıt klasörü oluşturmamalı."""
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import httpx
from app.core import sozlesme, dogrula

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    settings = json.loads((sozlesme()/"ornekler/ayarlar.json").read_text())
    settings["wan_uret"]["mod"] = "sahte"
    (root/"ayarlar.json").write_text(json.dumps(settings))
    env = dict(os.environ, AYARLAR_DOSYASI=str(root/"ayarlar.json"), WAN_TANI="0", HF_TOKEN="")
    server = subprocess.Popen([sys.executable,"-m","uvicorn","app.main:app","--host","127.0.0.1","--port","8000"],
                              cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        with httpx.Client(base_url="http://127.0.0.1:8000", trust_env=False, timeout=3) as client:
            for _ in range(200):
                try:
                    if client.get("/saglik").status_code == 200: break
                except httpx.TransportError: pass
                time.sleep(0.05)
            else: raise AssertionError("HTTP servisi başlamadı")
            request = json.loads((sozlesme()/"ornekler/calistirma/2026-12-04-1/istekler/sahne-1.json").read_text())
            results = []
            for mode, expected in (("sahte","tamamlandi"),("uzak","hata")):
                response = client.post("/isler",json=dict(request,mod=mode))
                assert response.status_code == 202
                for _ in range(500):
                    job = client.get("/isler/"+response.json()["is_id"]).json()
                    dogrula("is-durumu",job)
                    if job["durum"] in ("tamamlandi","hata"): break
                    time.sleep(0.02)
                assert job["durum"] == expected
                if mode == "uzak": assert job["hata"]["kod"] == "HF_TOKEN_YOK"
                assert not (root/"veri/b1-kanit").exists()
                results.append({"mod":mode,"durum":job["durum"],"b1_kanit_var":False})
            print(json.dumps({"normal_http":results,"sonuc":"GEÇTİ"},ensure_ascii=False))
    finally:
        server.terminate()
        server.wait(timeout=10)
