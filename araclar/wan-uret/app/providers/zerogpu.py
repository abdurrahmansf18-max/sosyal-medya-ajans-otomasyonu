"""Canlı Gradio imzası doğrulanan ZeroGPU adaptörü; iş başına tek submit."""
import os
import re
import time
import socket
import ssl
from concurrent.futures import TimeoutError as JobTimeout
from pathlib import Path
from urllib.parse import urlparse, quote

import httpx
from gradio_client import Client, handle_file
from gradio_client.exceptions import AppError, AuthenticationError
from app.core import AracHatasi
from app.providers import tani

KING = ("input_image", "prompt", "height", "width", "negative_prompt", "duration_seconds",
        "guidance_scale", "steps", "seed", "randomize_seed")
AOTI = ("input_image", "prompt", "steps", "negative_prompt", "duration_seconds",
        "guidance_scale", "guidance_scale_2", "seed", "randomize_seed")
MAX_VIDEO = 256 * 1024 * 1024
IS_ZAMAN_SINIRI = 300

def hata_cevir(exc):
    # Sağlayıcı metni yalnızca sınıflandırılır; yanıt ve loglara taşınmaz.
    status = getattr(getattr(exc, "response", None), "status_code", None)
    text = str(exc).lower()
    # httpcore/httpx neden zincirindeki somut ağ hataları sunucu metninden önce gelir.
    chain, seen = [], set()
    current = exc
    while current is not None and id(current) not in seen:
        seen.add(id(current))
        chain.append(current)
        current = current.__cause__ or current.__context__
    if any(isinstance(e, socket.gaierror) for e in chain):
        return AracHatasi("HF_DNS", "Hugging Face adresi DNS üzerinden çözülemedi.")
    if any(isinstance(e, ssl.SSLError) for e in chain):
        return AracHatasi("HF_TLS", "Hugging Face ile güvenli TLS bağlantısı kurulamadı.")
    if any(isinstance(e, ConnectionRefusedError) for e in chain):
        return AracHatasi("HF_BAGLANTI_REDDEDILDI", "Hugging Face bağlantıyı reddetti.")
    if any(isinstance(e, (JobTimeout, httpx.TimeoutException)) for e in chain):
        return AracHatasi("HF_ZAMAN_ASIMI", "Space bekleme veya bağlantı zaman sınırını aştı; iptal istendi.")
    if any(isinstance(e, (httpx.ReadError, httpx.WriteError, httpx.RemoteProtocolError, ConnectionResetError)) for e in chain):
        return AracHatasi("HF_BAGLANTI_KESILDI", "Hugging Face bağlantısı veri aktarımı sırasında kesildi.")
    if any(isinstance(e, httpx.TransportError) for e in chain):
        return AracHatasi("HF_BAGLANTI", "Hugging Face bağlantısı kurulamadı; ağ erişimini kontrol edin.")
    if status in (401, 403) or isinstance(exc, AuthenticationError):
        return AracHatasi("HF_YETKI", "Hugging Face erişimi reddetti; HF_TOKEN yetkisini kontrol edin.")
    if status in (404, 503):
        return AracHatasi("HF_SPACE_KAPALI", "Space bulunamadı, uyuyor veya kullanılamıyor.")
    # Yalnızca Gradio'nun sunucu hata türünde içerik sınıflandırılır.
    text = text if isinstance(exc, AppError) else ""
    if "no gpu was available" in text or "no gpu is available" in text:
        return AracHatasi("HF_GPU_MESGUL", "ZeroGPU ücretsiz GPU tahsis edemedi; otomatik tekrar yapılmadı.")
    if status == 429 or any(x in text for x in ("gpu quota exceeded", "quota exceeded", "daily limit exceeded")):
        return AracHatasi("HF_KOTA", "ZeroGPU ücretsiz kota/hız sınırı doldu; otomatik tekrar yapılmadı.")
    if status in (401, 403) or any(x in text for x in ("unauthorized", "authentication", "invalid token")):
        return AracHatasi("HF_YETKI", "Hugging Face erişimi reddetti; HF_TOKEN yetkisini kontrol edin.")
    if isinstance(exc, (JobTimeout, httpx.TimeoutException)):
        return AracHatasi("HF_ZAMAN_ASIMI", "Space bekleme veya bağlantı zaman sınırını aştı; iptal istendi.")
    if status in (404, 503) or any(x in text for x in ("space sleeping", "space unavailable", "space not found")):
        return AracHatasi("HF_SPACE_KAPALI", "Space bulunamadı, uyuyor veya kullanılamıyor.")
    return AracHatasi("HF_URETIM_HATASI", "Space çağrısı başarısız oldu; API ve Space durumunu kontrol edin.")

def parametreler(info, istek, gorsel):
    try:
        names = tuple(x["parameter_name"] for x in info["named_endpoints"]["/generate_video"]["parameters"])
    except (KeyError, TypeError):
        raise AracHatasi("HF_API_UYUMSUZ", "Space /generate_video API şeması bulunamadı.") from None
    if gorsel is not None and "input_image" not in names:
        raise AracHatasi("HF_I2V_DESTEKLENMIYOR", "Seçilen Space görselden video girdisi sunmuyor.")
    if names not in (KING, AOTI):
        raise AracHatasi("HF_API_UYUMSUZ", "Space imzası doğrulanmış iki arayüzden farklı; adaptörü güncelleyin.")
    if names == AOTI and gorsel is None:
        raise AracHatasi("HF_BASLANGIC_GORSELI_GEREKLI", "Seçilen Space yalnızca görselden video üretir.")
    if istek["sure"] < 2:
        raise AracHatasi("UZAK_SURE_DESTEKLENMIYOR", "Uzak video süresi en az 2 saniye olmalı.")
    values = {"input_image": handle_file(str(gorsel)) if gorsel is not None else None,
        "prompt": istek["istem_en"], "negative_prompt": istek.get("olumsuz_istem_en", ""),
        "duration_seconds": istek["sure"], "steps": 4, "seed": istek.get("tohum", 42) % (2**31),
        "randomize_seed": False, "guidance_scale": 1.0 if names == AOTI else 0.0,
        "guidance_scale_2": 1.0, "height": 1024, "width": 576}
    return {name: values[name] for name in names}

def video_url(result, origin):
    first = result[0] if isinstance(result, (tuple, list)) and result else result
    if isinstance(first, dict):
        first = first.get("video", first)
        if isinstance(first, dict):
            url = first.get("url")
            if not url and isinstance(first.get("path"), str):
                url = origin.rstrip("/") + "/gradio_api/file=" + quote(first["path"], safe="/")
        else:
            url = first
    else:
        url = first
    if not isinstance(url, str):
        raise AracHatasi("HF_YANIT_GECERSIZ", "Space video dosyası döndürmedi.")
    # Gradio'nun uzaktaki /tmp yolu yerel dosya olarak asla açılmaz.
    if url.startswith("/"):
        url = origin.rstrip("/") + url
    parsed, expected = urlparse(url), urlparse(origin)
    if parsed.scheme != "https" or parsed.netloc != expected.netloc or parsed.username or parsed.password:
        raise AracHatasi("HF_YANIT_GECERSIZ", "Video adresi seçilen HTTPS Space kökeninden değil.")
    return url

def indir(url, hedef, token):
    with httpx.Client(timeout=httpx.Timeout(60, connect=10), trust_env=False, follow_redirects=False) as c:
        with c.stream("GET", url, headers={"X-HF-Authorization": "Bearer " + token}) as r:
            r.raise_for_status()
            size = 0
            with hedef.open("wb") as f:
                for chunk in r.iter_bytes():
                    size += len(chunk)
                    if size > MAX_VIDEO:
                        raise AracHatasi("HF_YANIT_GECERSIZ", "Video 256 MiB sınırını aştı.")
                    f.write(chunk)
    return hedef

def uret_impl(istek, ayar, gorsel, gecici, ilerle):
    token = os.getenv("HF_TOKEN", "").strip()
    if not token:
        raise AracHatasi("HF_TOKEN_YOK", "Uzak mod için HF_TOKEN .env içinde tanımlanmalı.")
    space = os.getenv("HF_SPACE", "KingNish/wan2-2-fast")
    if not re.fullmatch(r"[\w-]+/[\w.-]+", space, flags=re.ASCII):
        raise AracHatasi("HF_SPACE_GECERSIZ", "HF_SPACE owner/space biçiminde olmalı; URL kabul edilmez.")
    client = job = None
    try:
        # SDK: dış çağrı + SSE bağlantısı + iptal izleyicisi + olay ayrıştırıcısı.
        with tani.olc("sdk_baslatma"):
            client = Client(space, hf_token=token, verbose=False, download_files=False, max_workers=4,
                            analytics_enabled=False, httpx_kwargs={"timeout": 30.0, "trust_env": False})
        tani.istemci_izle(client)
        tani.kayit("sdk_protokol", protokol=getattr(client,"protocol","bilinmiyor"),
                   gradio=str(getattr(client,"app_version","bilinmiyor")))
        with tani.olc("api_kesfi"):
            params = parametreler(client.view_api(return_format="dict", print_info=False), istek, gorsel)
        if gorsel is not None:
            from PIL import Image, ImageOps
            try:
                with Image.open(gorsel) as img:
                    if img.width * img.height > 16777216:
                        raise ValueError()
                    crop = ImageOps.fit(ImageOps.exif_transpose(img).convert("RGB"), (576, 1024),
                                        method=Image.Resampling.LANCZOS)
                    crop.save(gecici / "baslangic.png", format="PNG")
                params["input_image"] = handle_file(str(gecici / "baslangic.png"))
            except (OSError, ValueError, Image.DecompressionBombError):
                raise AracHatasi("GORSEL_GECERSIZ", "Başlangıç görseli çözülemedi veya güvenli boyut sınırını aştı.") from None
        ilerle(0.15)
        with tani.olc("is_gonderimi"):
            job = client.submit(api_name="/generate_video", **params)
        deadline = time.monotonic() + IS_ZAMAN_SINIRI
        son_durum = None
        while True:
            try:
                if hasattr(job,"status"):
                    status=job.status()
                    code=getattr(status.code,"name",str(status.code))
                    fields={"durum":code,"sira":status.rank,"kuyruk":status.queue_size}
                    progress=status.progress_data or []
                    if progress:
                        fields.update(adim=progress[0].index,toplam=progress[0].length)
                    current=repr(fields)
                    if current != son_durum:
                        tani.kayit("uzak_is_durumu",**fields)
                        son_durum=current
                result = job.result(timeout=min(1.0, max(0.01, deadline - time.monotonic())))
                tani.kayit("sonuc_alindi")
                break
            except JobTimeout:
                if time.monotonic() >= deadline:
                    raise
                # Kuyruk süresi model adımı değildir; gerçek ilerleme yoksa yüzde uydurulmaz.
                ilerle(0.2)
        url = video_url(result, client.src)
        with tani.olc("video_indirme"):
            hedef = indir(url, gecici / "uzak.mp4", token)
        tani.kayit("video_boyutu",bayt=hedef.stat().st_size)
        ilerle(0.8)
        return hedef, "hf-zerogpu"
    except AracHatasi as e:
        tani.kayit("hata",kod=e.kod)
        raise
    except Exception as exc:
        err=hata_cevir(exc)
        tani.kayit("hata",kod=err.kod,sinif=type(exc).__name__)
        raise err from None
    finally:
        if job is not None:
            try:
                job.cancel()  # Biten işte etkisiz; zaman aşımında iptal isteği.
            except Exception:
                pass
        if client is not None:
            with tani.olc("sdk_kapanis"):
                client.close()
                client.executor.shutdown(wait=False, cancel_futures=True)

def uret(istek, ayar, gorsel, gecici, ilerle):
    """SDK arka plan thread'leri dahil mutlak süre sınırı; sırlar argv/çıktıya yazılmaz."""
    import json
    import subprocess
    import sys
    if not os.getenv("HF_TOKEN", "").strip():
        raise AracHatasi("HF_TOKEN_YOK", "Uzak mod için HF_TOKEN .env içinde tanımlanmalı.")
    # Tanı işin geçici dizininde kalır; iş temizliğiyle silinir, kanıt üretmez.
    trace = gecici / "hf-tani.jsonl" if os.getenv("WAN_TANI", "0") == "1" else None
    payload = {"istek": istek, "gorsel": str(gorsel) if gorsel else None, "gecici": str(gecici),
               "diagnostik":str(trace) if trace else None}
    ilerle(0.15)
    try:
        result = subprocess.run([sys.executable, "-m", "app.providers.zerogpu"],
            input=json.dumps(payload).encode(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=360, check=False)
    except subprocess.TimeoutExpired:
        raise AracHatasi("HF_ZAMAN_ASIMI", "Space işlemi 360 saniye sınırını aştı; istemci süreci durduruldu.") from None
    try:
        data = json.loads((gecici / "hf-sonuc.json").read_text("utf-8"))
        if "hata" in data:
            raise AracHatasi(data["hata"]["kod"], data["hata"]["mesaj"])
        if result.returncode != 0 or data["dosya"] != str(gecici / "uzak.mp4"):
            raise ValueError()
        ilerle(0.8)
        return Path(data["dosya"]), "hf-zerogpu"
    except (OSError, ValueError, KeyError, TypeError):
        raise AracHatasi("HF_YANIT_GECERSIZ", "Space istemci süreci geçerli sonuç döndürmedi.") from None

if __name__ == "__main__":
    import json
    import sys
    payload = json.load(sys.stdin)
    gecici = Path(payload["gecici"])
    if payload.get("diagnostik") and os.getenv("WAN_TANI", "0") == "1":
        tani.baslat(gecici / "hf-tani.jsonl")
    try:
        kaynak, uretici = uret_impl(payload["istek"], {}, Path(payload["gorsel"]) if payload["gorsel"] else None,
                                  gecici, lambda n: None)
        sonuc = {"dosya": str(kaynak), "uretici": uretici}
    except AracHatasi as e:
        sonuc = {"hata": {"kod": e.kod, "mesaj": e.mesaj}}
    except Exception:
        sonuc = {"hata": {"kod": "HF_URETIM_HATASI", "mesaj": "Space istemci süreci başarısız."}}
    (gecici / "hf-sonuc.json").write_text(json.dumps(sonuc), encoding="utf-8")
    tani.kayit("alt_surec_sonucu")
