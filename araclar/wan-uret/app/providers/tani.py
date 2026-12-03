"""Sadece izinli aşama/timing alanları; kimlik bilgisi ve temizlenmiş hata özeti kaydeder."""
import json
import os
import re
import time
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

_yol=None
_t0=0.0
_kilit=threading.Lock()
ALANLAR={"sure_sn","durum","sira","kuyruk","adim","toplam","protokol","gradio","sinif","kod","bayt","mesaj"}

def baslat(yol):
    global _yol,_t0
    _yol=Path(yol)
    _t0=time.monotonic()

def kayit(asama,**alanlar):
    if _yol is None:
        return
    obj={"asama":asama,"gecen_sn":round(time.monotonic()-_t0,3),
         "zaman":datetime.now(timezone.utc).isoformat()}
    token=os.getenv("HF_TOKEN","")
    for key,value in alanlar.items():
        if key not in ALANLAR or not isinstance(value,(str,int,float,bool,type(None))):
            continue
        if isinstance(value,str):
            if token: value=value.replace(token,"[GIZLENDI]")
            value=re.sub(r"hf_[A-Za-z0-9]+","[GIZLENDI]",value)
            value=re.sub(r"(?i)bearer\s+\S+","Bearer [GIZLENDI]",value)
            value=re.sub(r"https?://\S+","[URL_GIZLENDI]",value)[:600]
        obj[key]=value
    try:
        with _kilit:
            with _yol.open("a",encoding="utf-8") as f:
                f.write(json.dumps(obj,ensure_ascii=False)+"\n")
    except OSError:
        pass  # Tanı kaydı üretimin sonucunu değiştirmez.

@contextmanager
def olc(asama):
    t=time.monotonic()
    kayit(asama+".baslangic")
    try:
        yield
    except Exception as e:
        kayit(asama+".hata",sure_sn=round(time.monotonic()-t,3),sinif=type(e).__name__)
        raise
    else:
        kayit(asama+".bitis",sure_sn=round(time.monotonic()-t,3))

def istemci_izle(client):
    """İş başlatan çağrı ile gerçek HTTP/SSE görevini ayrı zamanlar."""
    for method,stage in (("send_data","kuyruk_http"),("stream_messages","sse_okuyucu")):
        old=getattr(client,method,None)
        if old is None:
            continue
        def wrapped(*args,_old=old,_stage=stage,**kwargs):
            with olc(_stage):
                return _old(*args,**kwargs)
        setattr(client,method,wrapped)
