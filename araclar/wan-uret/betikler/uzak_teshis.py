"""Salt okunur ZeroGPU teşhisi: submit/predict veya GPU çağrısı içermez."""
import json
import os
import time
from pathlib import Path
from datetime import datetime, timezone
import httpx
from gradio_client import Client

ROOT=Path(os.getenv("WAN_KANIT_KLASORU", "/app/veri/b1-kanit/teshis"))
ROOT.mkdir(parents=True,exist_ok=True)
log=ROOT/"on-kontrol.jsonl"
started=time.monotonic()
def emit(stage,**fields):
    obj={"asama":stage,"zaman":datetime.now(timezone.utc).isoformat(),"gecen_sn":round(time.monotonic()-started,3),**fields}
    line=json.dumps(obj,ensure_ascii=False)
    print(line,flush=True)
    with log.open("a",encoding="utf-8") as f:f.write(line+"\n")
token=os.getenv("HF_TOKEN","").strip()
if not token:
    emit("kimlik",sonuc="HF_TOKEN_YOK")
    raise SystemExit(2)
space=os.getenv("HF_SPACE","KingNish/wan2-2-fast")
with httpx.Client(timeout=httpx.Timeout(15,connect=10),trust_env=False,follow_redirects=False) as h:
    t=time.monotonic()
    try:
        r=h.get("https://huggingface.co/api/whoami-v2",headers={"Authorization":"Bearer "+token})
        emit("kimlik",http=r.status_code,sure_sn=round(time.monotonic()-t,3),
             gecerli=r.status_code==200,pro=bool(r.json().get("isPro")) if r.status_code==200 else None)
        r.raise_for_status()
        if r.json().get("isPro"):
            emit("uygunluk", sonuc="UCRETLI_HESAPLA_DENEME_YOK")
            raise SystemExit(2)
        r=h.get("https://huggingface.co/api/spaces/zero-gpu/quota",headers={"Authorization":"Bearer "+token})
        r.raise_for_status()
        quota={k:r.json().get(k) for k in ("base","current","remaining","resetsAt","overquotaUsed")}
        emit("kota",http=r.status_code,**quota)
        remaining=quota.get("remaining") if quota.get("remaining") is not None else quota.get("current")
        if not isinstance(remaining,(int,float)) or remaining < 60 or quota.get("overquotaUsed") != 0:
            emit("uygunluk",sonuc="KOTA_UYGUN_DEGIL")
            raise SystemExit(2)
        r=h.get("https://huggingface.co/api/spaces/"+space,headers={"Authorization":"Bearer "+token})
        r.raise_for_status()
        meta=r.json()
        emit("space_metadata",http=r.status_code,space=space,runtime_durumu=meta.get("runtime",{}).get("stage"),
             revision=meta.get("sha"),donanim=meta.get("runtime",{}).get("hardware",{}).get("current"))
        host=meta["host"]
        if meta.get("runtime",{}).get("stage") != "RUNNING" or meta.get("runtime",{}).get("hardware",{}).get("current") not in ("zero-a10g","zero-a100"):
            emit("uygunluk",sonuc="HF_SPACE_KAPALI")
            raise SystemExit(2)
        for path in ("/config","/gradio_api/info"):
            t=time.monotonic()
            r=h.get(host+path,headers={"X-HF-Authorization":"Bearer "+token})
            r.raise_for_status()
            obj=r.json()
            emit(path,http=r.status_code,sure_sn=round(time.monotonic()-t,3),
                 gradio=obj.get("version"),protokol=obj.get("protocol"),
                 parametreler=[p.get("parameter_name") for p in obj.get("named_endpoints",{}).get("/generate_video",{}).get("parameters",[])])
    except Exception as e:
        from app.providers.zerogpu import hata_cevir
        emit("http_hatasi",kod=hata_cevir(e).kod,sinif=type(e).__name__,http=getattr(getattr(e,"response",None),"status_code",None))
        raise SystemExit(1)
for name in ("_space_name_to_src","_get_space_state","_get_config","_get_api_info"):
    old=getattr(Client,name)
    def wrap(self,*a,_old=old,_name=name,**kw):
        t=time.monotonic()
        emit("sdk."+_name+".baslangic")
        try:
            result=_old(self,*a,**kw)
            emit("sdk."+_name+".bitis",sure_sn=round(time.monotonic()-t,3))
            return result
        except Exception as e:
            emit("sdk."+_name+".hata",sinif=type(e).__name__)
            raise
    setattr(Client,name,wrap)
c=None
try:
    emit("sdk_baslatma.baslangic")
    c=Client(space,hf_token=token,verbose=False,download_files=False,max_workers=1,
             analytics_enabled=False,httpx_kwargs={"timeout":15.0,"trust_env":False})
    emit("sdk_baslatma.bitis",protokol=c.protocol,gradio=str(c.app_version))
    api=c.view_api(return_format="dict",print_info=False)
    from app.providers.zerogpu import parametreler
    parametreler(api, {"sure":5,"istem_en":"preflight"}, None)
    emit("api_kesfi",endpointler=list(api["named_endpoints"]))
    with httpx.Client(timeout=5,trust_env=False) as h:
        with h.stream("GET",c.sse_url,params={"session_hash":c.session_hash},headers=c.headers) as r:
            emit("sse_baglanti",http=r.status_code,content_type=r.headers.get("content-type"))
    emit("gpu_submit",adet=0)
    emit("uygunluk",sonuc="TEK_DENEMEYE_UYGUN")
except Exception as e:
    emit("sdk_hatasi",sinif=type(e).__name__,http=getattr(getattr(e,"response",None),"status_code",None))
    raise SystemExit(1)
finally:
    if c:
        emit("sdk_kapanis.baslangic")
        c.close()
        c.executor.shutdown(wait=False,cancel_futures=True)
        emit("sdk_kapanis.bitis")
