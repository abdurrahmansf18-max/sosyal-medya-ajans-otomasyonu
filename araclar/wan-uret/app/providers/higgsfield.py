"""Higgsfield API sağlayıcısı: kullanıcının kendi API hesabıyla video üretimi ve bağlantı testi.

Kaynak: https://docs.higgsfield.ai (quickstart, requests, polling, errors, file-uploads, model sayfaları; 2026-12-22).
Resmî Python SDK'sı kullanılmaz: üretim isteğini 500/504'te tekrar anahtarı (Idempotency-Key) olmadan
yeniden gönderir; bu, ücretli bir üretimin iki kez başlamasına yol açabilir.
Servisin ham hata metni yanıtlara ve loglara taşınmaz.
"""
import math
import os
import re
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlparse

import httpx

from app import gizli
from app.core import AracHatasi

TABAN = "https://api.higgsfield.ai"
ANAHTAR_ADLARI = ("HIGGSFIELD_API_KEY_ID", "HIGGSFIELD_API_KEY_SECRET")
VARSAYILAN_MODEL = "happy-wan"
MAX_VIDEO = 256 * 1024 * 1024
YENIDEN_DENENEN = (429, 500, 502, 503, 504)
GECICI = ("HIGGSFIELD_BAGLANTI", "HIGGSFIELD_ZAMAN_ASIMI", "HIGGSFIELD_SINIR", "HIGGSFIELD_SERVIS_HATASI")
_UUID = re.compile(r"[0-9a-fA-F-]{8,64}")


@dataclass(frozen=True)
class Model:
    ad: str
    yol: str
    en_az_sn: int
    metinden: dict = field(default_factory=dict)
    gorselden: dict = field(default_factory=dict)


# Alanlar model sayfalarındaki şemalardandır; şemalar fazladan alan kabul etmez.
# Ses üretimi kapatılır: anlatım seslendir aracından gelir, video sessiz kullanılır.
MODELLER = {
    "happy-wan": Model(
        "Happy Wan (720p)", "alibaba/happy-wan", 2,
        {"resolution": "720p", "aspect_ratio": "9:16", "generate_audio": False},
        {"resolution": "720p", "aspect_ratio": "9:16", "generate_audio": False}),
    "kling-4.5-preview": Model(
        "Kling 4.5 Preview (1080p)", "kling-video/v4.5-preview", 3,
        {"resolution": "1080p", "aspect_ratio": "9:16"}, {"resolution": "1080p"}),
    "seedance-2.5": Model(
        "Seedance 2.5 (720p)", "bytedance/seedance-2.5", 4,
        {"resolution": "720p", "aspect_ratio": "9:16", "generate_audio": False},
        {"resolution": "720p", "generate_audio": False}),
}


def _zaman_siniri():
    try:
        return max(60, int(os.getenv("HIGGSFIELD_ZAMAN_SINIRI_SN", "900")))
    except ValueError:
        return 900


def _anahtar():
    degerler, _ = gizli.oku(*ANAHTAR_ADLARI)
    if degerler is None:
        raise AracHatasi("HIGGSFIELD_ANAHTAR_YOK", "Higgsfield API hesabı bağlı değil (Ayarlar → Hesap Bağlantıları).")
    if not all(gizli.GECERLI.fullmatch(d) for d in degerler) or ":" in degerler[0]:
        raise AracHatasi("HIGGSFIELD_ANAHTAR_GECERSIZ", "Kayıtlı Higgsfield anahtarının biçimi geçersiz; yeniden girin.")
    return ":".join(degerler)


def istemci(anahtar=None):
    """Anahtarsız istemci yalnızca imzalı yükleme ve indirme adresleri içindir. Testlerde değiştirilir."""
    return httpx.Client(
        base_url=TABAN if anahtar else "", headers={"Authorization": "Key " + anahtar} if anahtar else {},
        timeout=httpx.Timeout(60, connect=10), trust_env=False, follow_redirects=False)


def bekle(sn):
    time.sleep(sn)


def hata_cevir(status):
    if status == 401:
        return AracHatasi("HIGGSFIELD_ANAHTAR_GECERSIZ", "Higgsfield anahtarı kabul edilmedi; anahtarı yeniden girin.")
    if status == 403:
        return AracHatasi("HIGGSFIELD_BAKIYE_YETERSIZ", "Higgsfield isteği reddetti: API bakiyesi yetersiz ya da anahtar kapatılmış.")
    if status in (404, 423):
        return AracHatasi("HIGGSFIELD_MODEL_KAPALI", "Seçili Higgsfield modeli bu hesapta şu anda kullanılamıyor.")
    if status in (400, 422):
        return AracHatasi("HIGGSFIELD_ISTEK_GECERSIZ", "Higgsfield üretim isteğini kabul etmedi.")
    if status == 429:
        return AracHatasi("HIGGSFIELD_SINIR", "Higgsfield üretim kuyruğu veya istek sınırı dolu.")
    if status >= 500:
        return AracHatasi("HIGGSFIELD_SERVIS_HATASI", f"Higgsfield şu anda yanıt veremiyor (HTTP {status}).")
    return AracHatasi("HIGGSFIELD_HATASI", f"Higgsfield beklenmeyen yanıt verdi (HTTP {status}).")


def _iste(c, yontem, yol, deneme=3, **secenekler):
    """Geçici hatalarda aynı isteği (aynı başlıklarla) yeniden gönderir."""
    for kalan in range(deneme - 1, -1, -1):
        try:
            r = c.request(yontem, yol, **secenekler)
        except httpx.TransportError as e:
            if kalan:
                bekle(2)
                continue
            if isinstance(e, httpx.TimeoutException):
                raise AracHatasi("HIGGSFIELD_ZAMAN_ASIMI", "Higgsfield zamanında yanıt vermedi.") from None
            raise AracHatasi("HIGGSFIELD_BAGLANTI", "Higgsfield'e bağlanılamadı; internet bağlantısını kontrol edin.") from None
        if r.status_code in YENIDEN_DENENEN and kalan:
            sure = r.headers.get("retry-after", "")
            bekle(min(30, int(sure)) if sure.isdigit() else 2)
            continue
        return r


def _json(r):
    try:
        veri = r.json()
    except ValueError:
        veri = None
    if not isinstance(veri, dict):
        raise AracHatasi("HIGGSFIELD_YANIT_GECERSIZ", "Higgsfield yanıtı okunamadı.")
    return veri


def _https(url):
    p = urlparse(url) if isinstance(url, str) else None
    if p is None or p.scheme != "https" or not p.hostname or p.username or p.password:
        raise AracHatasi("HIGGSFIELD_YANIT_GECERSIZ", "Higgsfield geçerli bir HTTPS adresi döndürmedi.")
    return url


def _gorsel_yukle(c, gorsel, gecici):
    """Başlangıç karesini 9:16 kırpar, imzalı adrese yükler; anahtar depolama adresine gönderilmez."""
    from PIL import Image, ImageOps
    kare = gecici / "higgsfield-kare.jpg"
    try:
        with Image.open(gorsel) as img:
            if img.width * img.height > 16777216:
                raise ValueError()
            ImageOps.fit(ImageOps.exif_transpose(img).convert("RGB"), (1080, 1920),
                         method=Image.Resampling.LANCZOS).save(kare, format="JPEG", quality=95)
    except (OSError, ValueError, Image.DecompressionBombError):
        raise AracHatasi("GORSEL_GECERSIZ", "Başlangıç görseli çözülemedi veya güvenli boyut sınırını aştı.") from None
    r = _iste(c, "POST", "/files/generate-upload-url", json={"content_type": "image/jpeg"})
    if r.status_code != 200:
        raise hata_cevir(r.status_code)
    adres = _json(r)
    basliklar = adres.get("upload_headers") or {"Content-Type": "image/jpeg"}
    if not isinstance(basliklar, dict):
        raise AracHatasi("HIGGSFIELD_YANIT_GECERSIZ", "Higgsfield yükleme yanıtı geçersiz.")
    with istemci() as depo:
        r = _iste(depo, "PUT", _https(adres.get("upload_url")), content=kare.read_bytes(), headers=basliklar)
    if r.status_code not in (200, 201, 204):
        raise AracHatasi("HIGGSFIELD_YUKLEME_HATASI", "Başlangıç görseli Higgsfield'e yüklenemedi.")
    return _https(adres.get("public_url"))


def _indir_bir_kez(url, hedef):
    with istemci() as c:
        for _ in range(4):  # en çok üç yönlendirme; her adım HTTPS olmalıdır
            with c.stream("GET", _https(url)) as r:
                if r.is_redirect:
                    url = str(r.next_request.url)
                    continue
                if r.status_code != 200:
                    return False
                boyut = 0
                with hedef.open("wb") as f:
                    for parca in r.iter_bytes():
                        boyut += len(parca)
                        if boyut > MAX_VIDEO:
                            raise AracHatasi("HIGGSFIELD_YANIT_GECERSIZ", "Video 256 MiB sınırını aştı.")
                        f.write(parca)
                return True
    return False


def _indir(url, hedef):
    """Video ücretlendirilmiştir; geçici bir ağ hatasında kaybedilmemesi için üç kez denenir."""
    for deneme in range(3):
        if deneme:
            bekle(3)
        try:
            if _indir_bir_kez(url, hedef):
                return hedef
        except httpx.HTTPError:
            pass
    raise AracHatasi("HIGGSFIELD_INDIRME_HATASI", "Higgsfield videosu üretildi ama indirilemedi.")


def _govde(model, istek, gorsel_url):
    # Bu modellerin şemasında olumsuz istem ve tohum alanı yoktur; gönderilirse istek reddedilir.
    govde = {"prompt": istek["istem_en"], "duration": max(model.en_az_sn, math.ceil(istek["sure"]))}
    return govde | (model.metinden if gorsel_url is None else model.gorselden | {"image_url": gorsel_url})


def _model(ayar):
    ad = (ayar.get("higgsfield") or {}).get("model", VARSAYILAN_MODEL)
    return ad, MODELLER[ad]  # ad ayarlar şemasında enum ile sınırlıdır


def _sonucu_bekle(c, kimlik, ilerle):
    bitis, ara, ardisik_hata = time.monotonic() + _zaman_siniri(), 2.0, 0
    while time.monotonic() < bitis:
        bekle(ara)
        ara = min(10.0, ara * 1.5)
        # Üretim sürerken kısa bir kesinti işi (ve ödenen ücreti) boşa çıkarmamalıdır.
        try:
            r = _iste(c, "GET", f"/requests/{kimlik}/status", deneme=1)
            if r.status_code != 200:
                raise hata_cevir(r.status_code)
        except AracHatasi as e:
            ardisik_hata += 1
            if e.kod not in GECICI or ardisik_hata >= 12:
                raise
            continue
        ardisik_hata = 0
        veri = _json(r)
        durum = veri.get("status")
        if durum == "completed":
            video = veri.get("video")
            return _https(video.get("url") if isinstance(video, dict) else None)
        if durum == "nsfw":
            raise AracHatasi("HIGGSFIELD_ICERIK_REDDI", "Higgsfield sahne tarifini içerik kuralına takıldığı için üretmedi (ücret alınmaz).")
        if durum in ("failed", "canceled"):
            raise AracHatasi("HIGGSFIELD_URETIM_HATASI", "Higgsfield üretimi tamamlayamadı (ücret alınmaz).")
        ilerle(0.3 if durum == "in_progress" else 0.2)
    try:  # yalnızca kuyruktaki iş iptal edilebilir; başlamış iş ücretlendirilebilir
        c.request("POST", f"/requests/{kimlik}/cancel")
    except httpx.HTTPError:
        pass
    raise AracHatasi("HIGGSFIELD_ZAMAN_ASIMI", "Higgsfield üretimi süre sınırında bitmedi; iptal istendi.")


def uret(istek, ayar, gorsel, gecici, ilerle):
    ad, model = _model(ayar)
    with istemci(_anahtar()) as c:
        ilerle(0.1)
        gorsel_url = _gorsel_yukle(c, gorsel, Path(gecici)) if gorsel is not None else None
        yol = f"/{model.yol}/{'text' if gorsel_url is None else 'image'}-to-video"
        # Aynı tekrar anahtarı: bağlantı koparsa yeniden gönderim ikinci bir ücretli üretim başlatmaz.
        r = _iste(c, "POST", yol, json=_govde(model, istek, gorsel_url), headers={"Idempotency-Key": str(uuid.uuid4())})
        if r.status_code not in (200, 201, 202):
            raise hata_cevir(r.status_code)
        kimlik = _json(r).get("request_id")
        # Durum adresi yanıttan alınmaz; anahtar yalnızca sabit API kökenine gider.
        if not isinstance(kimlik, str) or not _UUID.fullmatch(kimlik):
            raise AracHatasi("HIGGSFIELD_YANIT_GECERSIZ", "Higgsfield iş kimliği döndürmedi.")
        ilerle(0.2)
        url = _sonucu_bekle(c, kimlik, ilerle)
    ilerle(0.7)
    return _indir(url, Path(gecici) / "higgsfield.mp4"), "higgsfield/" + ad


# ---------- Bağlantı ----------

def baglanti():
    return gizli.durum("higgsfield", *ANAHTAR_ADLARI)


def baglanti_testi(ayar):
    """Anahtarı üretim yapmadan dener: rastgele bir iş kimliği sorulur; geçerli anahtarda 404, geçersizde 401 döner."""
    sonuc = {"saglayici": "higgsfield"}
    try:
        with istemci(_anahtar()) as c:
            r = _iste(c, "GET", f"/requests/{uuid.uuid4()}/status", deneme=2)
            if r.status_code != 404:
                raise hata_cevir(r.status_code)
            mesaj = "Bağlantı çalışıyor. API bakiyesi buradan okunamaz; Higgsfield konsolundan kontrol edin."
            _, model = _model(ayar)
            try:  # yalnızca bilgi: ücret tahmini alınamazsa bağlantı yine geçerlidir
                r = _iste(c, "POST", f"/estimate/{model.yol}/text-to-video", deneme=1,
                          json=_govde(model, {"istem_en": "A quiet lake at dawn.", "sure": 5}, None))
                usd = str(_json(r).get("usd", "")) if r.status_code == 200 else ""
                if re.fullmatch(r"[0-9]{1,6}(\.[0-9]{1,8})?", usd):
                    sonuc["tahmini_ucret_usd"] = usd
            except AracHatasi:
                pass
    except AracHatasi as e:
        return {"saglayici": "higgsfield", "basarili": False, "kod": e.kod, "mesaj": e.mesaj}
    return {**sonuc, "basarili": True, "mesaj": mesaj}
