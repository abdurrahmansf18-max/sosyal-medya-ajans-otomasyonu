"""Gerçek TCP/HTTP üzerinden varsayılan dosya davranışı; dış ağ gerekmez."""
import hashlib
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx

from app.core import dogrula, sozlesme


def test_gercek_http_basari_hata_sonrasi_yalniz_sozlesme(tmp_path):
    ayar = json.loads((sozlesme() / "ornekler/ayarlar.json").read_text())
    ayar["gorsel_uret"]["mod"] = "sahte"
    ayar_yolu = tmp_path / "ayarlar.json"
    ayar_yolu.write_text(json.dumps(ayar))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    env = dict(os.environ, AYARLAR_DOSYASI=str(ayar_yolu),
               CLOUDFLARE_ACCOUNT_ID="", CLOUDFLARE_API_TOKEN="")
    with subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1",
                           "--port", str(port)], cwd=tmp_path, env=env,
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as proc:
        try:
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", trust_env=False) as client:
                for _ in range(200):
                    try:
                        if client.get("/saglik").status_code == 200:
                            break
                    except httpx.ConnectError:
                        pass
                    assert proc.poll() is None
                    time.sleep(0.02)
                else:
                    raise AssertionError("HTTP servisi başlamadı")
                req = json.loads((sozlesme() / "ornekler/calistirma/2026-12-04-1/istekler/sahne-3.json").read_text())
                expected = set()
                for mod in ("sahte", "uzak", "sahte"):
                    r = client.post("/isler", json=dict(req, mod=mod))
                    assert r.status_code == 202
                    dogrula("is-baslatildi", r.json())
                    for _ in range(300):
                        job = client.get("/isler/" + r.json()["is_id"]).json()
                        dogrula("is-durumu", job)
                        if job["durum"] in ("tamamlandi", "hata"):
                            break
                        time.sleep(0.01)
                    if mod == "uzak":
                        assert job["durum"] == "hata"
                        assert job["hata"]["kod"] == "CLOUDFLARE_ANAHTAR_YOK"
                    else:
                        assert job["durum"] == "tamamlandi"
                        dogrula("gorsel-sonucu", job["sonuc"])
                        target = Path(req["calistirma_klasoru"]) / req["cikti_dosyasi"]
                        expected = {target.as_posix(), str(target) + ".json"}
                        sample = sozlesme() / "ornekler/calistirma/2026-12-04-1/sahneler/sahne-3.png"
                        assert hashlib.sha256((tmp_path / target).read_bytes()).digest() == hashlib.sha256(sample.read_bytes()).digest()
                    actual = {p.relative_to(tmp_path).as_posix() for p in tmp_path.rglob("*") if p.is_file() and p != ayar_yolu}
                    assert actual == expected
                    expected_dirs = {parent.as_posix() for name in expected for parent in Path(name).parents if parent != Path(".")}
                    assert {p.relative_to(tmp_path).as_posix() for p in tmp_path.rglob("*") if p.is_dir()} == expected_dirs
                    assert {p.name for p in (tmp_path / "veri").iterdir()} == {"calistirmalar"}
                print("HTTP 202 -> tamamlandi; 202 -> CLOUDFLARE_ANAHTAR_YOK; 202 -> tamamlandi; yalnız PNG+JSON, kanıt klasörü yok")
        finally:
            proc.terminate()
            proc.wait(timeout=10)
