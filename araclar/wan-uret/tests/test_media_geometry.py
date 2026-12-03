import io
from pathlib import Path
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw
from app import media

def test_normalizasyon_goruntuyu_germez(tmp_path):
    image = Image.new("RGB", (240,240), "white")
    ImageDraw.Draw(image).ellipse((100,100,140,140),fill="black")
    image.save(tmp_path/"girdi.png")
    kaynak,hedef = tmp_path/"kaynak.mp4",tmp_path/"son.mp4"
    media.komut(["ffmpeg","-v","error","-loop","1","-i",str(tmp_path/"girdi.png"),
                 "-t","2","-r","24","-c:v","mpeg4","-y",str(kaynak)])
    media.normallestir(kaynak,hedef,2)
    raw = media.komut(["ffmpeg","-v","error","-i",str(hedef),"-frames:v","1","-c:v","png","-f","image2pipe","-"])
    with Image.open(io.BytesIO(raw)) as frame:
        bbox = frame.convert("L").point(lambda x:255 if x < 100 else 0).getbbox()
        assert abs((bbox[2]-bbox[0])-(bbox[3]-bbox[1])) <= 4

def test_gercek_alt_surec_giris_cikis(tmp_path,monkeypatch,istek):
    monkeypatch.delenv("HF_TOKEN",raising=False)
    payload = {"istek":istek,"gorsel":None,"gecici":str(tmp_path)}
    r = subprocess.run([sys.executable,"-m","app.providers.zerogpu"],input=json.dumps(payload).encode(),
                       stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=10)
    assert r.returncode == 0
    sonuc = json.loads((tmp_path/"hf-sonuc.json").read_text())
    assert sonuc["hata"]["kod"] == "HF_TOKEN_YOK"
