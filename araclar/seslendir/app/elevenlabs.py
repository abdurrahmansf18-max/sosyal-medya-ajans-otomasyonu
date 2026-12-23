"""ElevenLabs sağlayıcısı: kullanıcının kendi hesabıyla seslendirme ve bağlantı testi.

Kaynak: https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps (2026-12-22).
Servisin ham hata metni yanıtlara ve kayıtlara taşınmaz; yalnızca hata kodu sınıflandırılır.
"""
import asyncio
import base64
import binascii
import re
from pathlib import Path

import httpx

from . import ayarlar, gizli
from .hatalar import AracHatasi
from .kelimeler import TIK

TABAN = "https://api.elevenlabs.io"
ANAHTAR_ADI = "ELEVENLABS_API_KEY"
VARSAYILAN_MODEL = "eleven_multilingual_v2"
AZAMI_YANIT = 64 * 1024 * 1024

# speed ayarı v3 ve v4 modellerinde yoktur; gönderilmez.
_HIZSIZ_MODEL = re.compile(r"eleven_v[34]")
# language_code multilingual_v2'de desteklenmez; diğer modellerde Türkçe okunuşu sabitler.
_DILSIZ_MODEL = re.compile(r"eleven_(multilingual|monolingual)_")


def _anahtar() -> str:
    degerler, _ = gizli.oku(ANAHTAR_ADI)
    if degerler is None:
        raise AracHatasi("ELEVENLABS_ANAHTAR_YOK", "ElevenLabs hesabı bağlı değil (Ayarlar → Hesap Bağlantıları).")
    if not gizli.GECERLI.fullmatch(degerler[0]):
        raise AracHatasi("ELEVENLABS_ANAHTAR_GECERSIZ", "Kayıtlı ElevenLabs anahtarının biçimi geçersiz; yeniden girin.")
    return degerler[0]


def istemci(anahtar: str) -> httpx.AsyncClient:
    """Testlerde bu fonksiyon sahte taşıyıcılı istemciyle değiştirilir."""
    return httpx.AsyncClient(
        base_url=TABAN, headers={"xi-api-key": anahtar},
        timeout=httpx.Timeout(90, connect=10), trust_env=False, follow_redirects=False,
    )


def _servis_kodu(yanit: httpx.Response) -> str:
    """Gövde {"detail": {"code": ..., "status": ...}}; eski yanıtlarda yalnızca status bulunur."""
    try:
        detay = yanit.json()["detail"]
        kod = detay.get("code") or detay.get("status")
    except (ValueError, KeyError, TypeError, AttributeError):
        return ""
    return kod if isinstance(kod, str) and re.fullmatch(r"[a-z0-9_]{1,60}", kod) else ""


def hata_cevir(yanit: httpx.Response) -> AracHatasi:
    kod, http = _servis_kodu(yanit), yanit.status_code
    if kod in ("quota_exceeded", "insufficient_credits") or (http == 402 and kod != "paid_plan_required"):
        return AracHatasi("ELEVENLABS_KREDI_YETERSIZ", "ElevenLabs hesabındaki karakter kredisi yetmiyor.")
    if kod in ("missing_permissions", "insufficient_permissions"):
        return AracHatasi("ELEVENLABS_IZIN_YOK", "ElevenLabs anahtarının bu işlem için izni yok; anahtarın izinlerini kontrol edin.")
    if kod in ("paid_plan_required", "subscription_required", "feature_not_available", "voice_access_denied", "model_access_denied"):
        return AracHatasi("ELEVENLABS_PLAN_YETERSIZ", "Seçili ses veya model bu ElevenLabs planında kullanılamıyor.")
    if kod in ("voice_not_found", "invalid_voice_id"):
        return AracHatasi("ELEVENLABS_SES_BULUNAMADI", "Seçili ses ElevenLabs hesabında bulunamadı; Ayarlar'dan yeni ses seçin.")
    if kod in ("model_not_found", "unsupported_model"):
        return AracHatasi("ELEVENLABS_MODEL_GECERSIZ", "Seçili ElevenLabs modeli kullanılamıyor; Ayarlar'dan başka model seçin.")
    if http == 401:
        return AracHatasi("ELEVENLABS_ANAHTAR_GECERSIZ", "ElevenLabs anahtarı kabul edilmedi; anahtarı yeniden girin.")
    if http == 403:
        return AracHatasi("ELEVENLABS_IZIN_YOK", "ElevenLabs erişimi reddetti; anahtarın izinlerini ve IP kısıtını kontrol edin.")
    if http == 429:
        return AracHatasi("ELEVENLABS_SINIR", "ElevenLabs istek sınırı doldu.")
    if http >= 500:
        return AracHatasi("ELEVENLABS_SERVIS_HATASI", f"ElevenLabs şu anda yanıt veremiyor (HTTP {http}).")
    return AracHatasi("ELEVENLABS_HATASI", f"ElevenLabs isteği kabul etmedi (HTTP {http}{', ' + kod if kod else ''}).")


async def _iste(c: httpx.AsyncClient, yontem: str, yol: str, **secenekler) -> dict | list:
    """Tek istek. Yalnızca 429 ve 503'te bir kez yeniden denenir: bu yanıtlarda ses üretilmemiştir."""
    for deneme in (1, 2):
        try:
            yanit = await c.request(yontem, yol, **secenekler)
        except httpx.TimeoutException:
            raise AracHatasi("ELEVENLABS_ZAMAN_ASIMI", "ElevenLabs zamanında yanıt vermedi.") from None
        except httpx.HTTPError:
            raise AracHatasi("ELEVENLABS_BAGLANTI", "ElevenLabs'e bağlanılamadı; internet bağlantısını kontrol edin.") from None
        if yanit.status_code in (429, 503) and deneme == 1:
            await asyncio.sleep(2)
            continue
        break
    if yanit.status_code != 200:
        raise hata_cevir(yanit)
    if len(yanit.content) > AZAMI_YANIT:
        raise AracHatasi("ELEVENLABS_YANIT_GECERSIZ", "ElevenLabs beklenenden büyük yanıt döndürdü.")
    try:
        return yanit.json()
    except ValueError:
        raise AracHatasi("ELEVENLABS_YANIT_GECERSIZ", "ElevenLabs yanıtı okunamadı.") from None


def hiz_carpani(hiz: str) -> float:
    """"+8%" → 1.08; ElevenLabs'in kabul ettiği 0,7–1,2 aralığına sıkıştırılır."""
    return round(min(1.2, max(0.7, 1 + int(hiz.rstrip("%")) / 100)), 2)


def kelime_sinirlari(hizalama: dict) -> list[tuple[str, int, int]]:
    """Harf zamanlarından boşluklara göre kelime sınırları (kelimeler.eslestir biçiminde, tık)."""
    sinirlar, kelime, bas, bit = [], "", 0.0, 0.0
    ucluler = zip(hizalama["characters"], hizalama["character_start_times_seconds"],
                  hizalama["character_end_times_seconds"], strict=True)
    for harf, b, s in [*ucluler, (" ", 0.0, 0.0)]:
        if harf.isspace():
            if kelime:
                sinirlar.append((kelime, round(bas * TIK), round((bit - bas) * TIK)))
            kelime = ""
            continue
        if not kelime:
            bas = float(b)
        kelime, bit = kelime + harf, float(s)
    return sinirlar


async def seslendir(metin: str, ses: str, hiz: str, klasor: Path | None = None) -> tuple[bytes, list[tuple[str, int, int]]]:
    """(MP3 baytları, kelime sınırları)."""
    anahtar = _anahtar()
    secim = ayarlar.elevenlabs_ayari(klasor)
    ses_id = secim.get("ahmet_ses_id" if ses == "ahmet" else "emel_ses_id")  # hesaptan bir kadın, bir erkek sesi seçilir
    if not isinstance(ses_id, str) or not re.fullmatch(r"[A-Za-z0-9]{8,64}", ses_id):
        raise AracHatasi("ELEVENLABS_SES_SECILMEDI", f"\"{ses}\" için ElevenLabs sesi seçilmemiş (Ayarlar → Hesap Bağlantıları).")
    model = secim.get("model") or VARSAYILAN_MODEL
    govde: dict = {"text": metin, "model_id": model}
    if not _HIZSIZ_MODEL.match(model):
        govde["voice_settings"] = {"speed": hiz_carpani(hiz)}
    if not _DILSIZ_MODEL.match(model):
        govde["language_code"] = "tr"
    async with istemci(anahtar) as c:
        yanit = await _iste(c, "POST", f"/v1/text-to-speech/{ses_id}/with-timestamps",
                            params={"output_format": "mp3_44100_128"}, json=govde)
    try:
        ses_verisi = base64.b64decode(yanit["audio_base64"], validate=True)
        sinirlar = kelime_sinirlari(yanit["alignment"])
    except (KeyError, TypeError, ValueError, binascii.Error):
        raise AracHatasi("ELEVENLABS_YANIT_GECERSIZ", "ElevenLabs yanıtında ses veya kelime zamanı yok.") from None
    if not ses_verisi:
        raise AracHatasi("ELEVENLABS_YANIT_GECERSIZ", "ElevenLabs ses verisi döndürmedi.")
    return ses_verisi, sinirlar


# ---------- Bağlantı ----------

def baglanti() -> dict:
    return gizli.durum("elevenlabs", ANAHTAR_ADI)


def _ses(v: dict) -> dict:
    etiketler = {**((v.get("sharing") or {}).get("labels") or {}), **(v.get("labels") or {})}
    diller = {d.get("language") for d in v.get("verified_languages") or [] if isinstance(d, dict)}
    return {"id": v["voice_id"], "ad": v.get("name") or v["voice_id"],
            "cinsiyet": {"female": "kadin", "male": "erkek"}.get(str(etiketler.get("gender")).lower()),
            "turkce": "tr" in diller or etiketler.get("language") == "tr"}


async def _sesler(c: httpx.AsyncClient) -> list[dict]:
    sesler, jeton = [], None
    for _ in range(5):  # en çok 500 ses
        parametreler = {"page_size": 100, "include_total_count": "false"} | ({"next_page_token": jeton} if jeton else {})
        yanit = await _iste(c, "GET", "/v2/voices", params=parametreler)
        sesler += [_ses(v) for v in yanit["voices"]]
        jeton = yanit.get("next_page_token")
        if not (yanit.get("has_more") and jeton):
            break
    return sorted(sesler, key=lambda s: (not s["turkce"], s["ad"].lower()))


async def baglanti_testi() -> dict:
    """Anahtarı üretim yapmadan dener; ses ve model listelerini getirir. Karakter kredisi harcanmaz."""
    sonuc: dict = {"saglayici": "elevenlabs"}
    try:
        async with istemci(_anahtar()) as c:
            notlar = []
            try:
                a = await _iste(c, "GET", "/v1/user/subscription")
                sonuc["kalan_karakter"] = max(0, int(a["character_limit"]) - int(a["character_count"]))
                notlar.append(f"Bu dönemde kalan: {sonuc['kalan_karakter']:,} karakter.".replace(",", "."))
            except AracHatasi as e:
                if e.kod != "ELEVENLABS_IZIN_YOK":
                    raise
                notlar.append("Anahtarın kullanıcı bilgisi izni olmadığı için kalan kredi okunamadı.")
            sonuc["sesler"] = await _sesler(c)  # ses seçimi için gereklidir; izin yoksa test başarısızdır
            try:
                sonuc["modeller"] = [
                    {"id": m["model_id"], "ad": m.get("name") or m["model_id"]}
                    for m in await _iste(c, "GET", "/v1/models")
                    if m.get("can_do_text_to_speech") and any(d.get("language_id") == "tr" for d in m.get("languages") or [])
                ]
            except AracHatasi:
                notlar.append("Model listesi alınamadı; varsayılan model kullanılabilir.")
    except AracHatasi as e:
        return {"saglayici": "elevenlabs", "basarili": False, "kod": e.kod, "mesaj": e.mesaj}
    except (KeyError, TypeError, ValueError, AttributeError):
        return {"saglayici": "elevenlabs", "basarili": False, "kod": "ELEVENLABS_YANIT_GECERSIZ",
                "mesaj": "ElevenLabs yanıtı beklenen biçimde değil."}
    return {**sonuc, "basarili": True, "mesaj": " ".join(["Bağlantı çalışıyor.", *notlar])}
