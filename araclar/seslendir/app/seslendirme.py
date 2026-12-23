"""Bir seslendirme isteğini sağlayıcıya göre çalıştırır ve sonucu dosyalara yazar."""
import asyncio
import json
import logging
import os
from pathlib import Path

import edge_tts
from mutagen.mp3 import MP3, HeaderNotFoundError

from . import ayarlar, dosyalar, elevenlabs, kelimeler, sema, yerel
from .hatalar import AracHatasi

log = logging.getLogger("seslendir")

# edge-tts sesleri. emma ve ava İngilizce kökenli çok dilli seslerdir; Türkçede aksan duyulabilir
# (ölçüm: docs/arastirma/seslendir.md). Yalnızca Türkçe konuşan ses: yerel.SESLER
SESLER = {
    "emma": "en-US-EmmaMultilingualNeural",
    "ava": "en-US-AvaMultilingualNeural",
    "emel": "tr-TR-EmelNeural",
    "ahmet": "tr-TR-AhmetNeural",
}

# Sahte modda kopyalanan örnek (sozlesme/ornekler, gerçek edge-tts çıktısı)
ORNEK_SES = Path("ornekler/calistirma/2026-12-04-1/ses")

YEREL_YEDEGI = "emma"  # yerel ses üretilemezse iş durmaz; bu edge-tts sesiyle sürer


async def edge_tts_akisi(metin: str, ses: str, hiz: str):
    """edge-tts parçaları: {"type": "audio", "data": ...} ve {"type": "WordBoundary", ...}.

    edge-tts 7.x varsayılan olarak cümle sınırı verir; kelime zamanı için
    boundary="WordBoundary" açıkça istenir. Testlerde bu fonksiyon sahtesiyle değiştirilir.
    """
    iletisim = edge_tts.Communicate(metin, SESLER[ses], rate=hiz, boundary="WordBoundary")
    async for parca in iletisim.stream():
        yield parca


def mp3_suresi(yol: Path) -> float:
    try:
        return round(MP3(yol).info.length, 3)
    except (HeaderNotFoundError, OSError) as e:
        raise AracHatasi("SESLENDIRME_HATASI", f"Üretilen ses dosyası okunamadı: {e}") from e


async def _edge_tts(istek: dict, mp3_yolu: Path) -> tuple[float, list[dict]]:
    ses_verisi = bytearray()
    sinirlar = []
    try:
        async for parca in edge_tts_akisi(istek["metin"], istek["ses"], istek.get("hiz", "+0%")):
            if parca["type"] == "audio":
                ses_verisi.extend(parca["data"])
            elif parca["type"] == "WordBoundary":
                sinirlar.append((parca["text"], parca["offset"], parca["duration"]))
    except AracHatasi:
        raise
    except Exception as e:  # ağ hatası, servis değişikliği vb.
        raise AracHatasi("SESLENDIRME_HATASI", f"edge-tts seslendirme yapamadı: {type(e).__name__}: {e}") from e
    if not ses_verisi:
        raise AracHatasi("SESLENDIRME_HATASI", "edge-tts ses verisi döndürmedi.")

    eslesen = kelimeler.eslestir(istek["metin"], sinirlar)
    dosyalar.atomik_yaz(mp3_yolu, bytes(ses_verisi))
    sure = mp3_suresi(mp3_yolu)
    return sure, kelimeler.sureye_gore_duzelt(eslesen, sure)


async def _yerel(istek: dict, mp3_yolu: Path) -> tuple[float, list[dict]]:
    ses_verisi, sinirlar = await asyncio.to_thread(yerel.seslendir, istek["metin"], istek["ses"], istek.get("hiz", "+0%"))
    eslesen = kelimeler.eslestir(istek["metin"], sinirlar)
    dosyalar.atomik_yaz(mp3_yolu, ses_verisi)
    sure = mp3_suresi(mp3_yolu)
    return sure, kelimeler.sureye_gore_duzelt(eslesen, sure)


async def _elevenlabs(istek: dict, klasor: Path, mp3_yolu: Path) -> tuple[float, list[dict]]:
    ses_verisi, sinirlar = await elevenlabs.seslendir(istek["metin"], istek["ses"], istek.get("hiz", "+0%"), klasor)
    eslesen = kelimeler.eslestir(istek["metin"], sinirlar)
    dosyalar.atomik_yaz(mp3_yolu, ses_verisi)
    sure = mp3_suresi(mp3_yolu)
    return sure, kelimeler.sureye_gore_duzelt(eslesen, sure)


def _yedek(istenen: str, neden: AracHatasi) -> dict:
    ad = {"elevenlabs": "ElevenLabs", "cevrimdisi": "Yazgı sesi"}[istenen]
    return {"istenen": istenen, "kod": neden.kod, "mesaj": f"{ad} yerine ücretsiz ses kullanıldı: {neden.mesaj}"}


async def _ucretsiz(istek: dict, mp3_yolu: Path) -> tuple[float, list[dict], str, dict | None]:
    """Ücretsiz sesler: istenen ses yerelse bilgisayarda, değilse edge-tts ile üretilir."""
    if istek["ses"] not in yerel.SESLER:
        return *await _edge_tts(istek, mp3_yolu), "edge-tts", None
    try:
        return *await _yerel(istek, mp3_yolu), "cevrimdisi", None
    except AracHatasi as e:
        if e.kod == "DOSYA_YAZILAMADI":  # disk sorunu; başka ses çözmez
            raise
        neden = e
    log.warning("Yerel ses kullanılamadı (%s); edge-tts ile devam ediliyor", neden.mesaj)
    try:
        sure, kelime_listesi = await _edge_tts({**istek, "ses": YEREL_YEDEGI}, mp3_yolu)
    except AracHatasi as e:
        raise AracHatasi(e.kod, f"{neden.mesaj} Yedek ses de üretilemedi: {e.mesaj}") from e
    return sure, kelime_listesi, "edge-tts", _yedek("cevrimdisi", neden)


async def _elevenlabs_veya_ucretsiz(istek: dict, klasor: Path, mp3_yolu: Path) -> tuple[float, list[dict], str, dict | None]:
    """ElevenLabs kullanılamazsa iş durmaz: ücretsiz sesle üretilir, neden sonuca yazılır."""
    try:
        return *await _elevenlabs(istek, klasor, mp3_yolu), "elevenlabs", None
    except AracHatasi as e:
        if e.kod == "DOSYA_YAZILAMADI":  # disk sorunu; başka sağlayıcı çözmez
            raise
        neden = e
    log.warning("ElevenLabs kullanılamadı (%s); ücretsiz sesle devam ediliyor", neden.kod)
    try:
        sure, kelime_listesi, uretilen, _ = await _ucretsiz(istek, mp3_yolu)
    except AracHatasi as e:
        raise AracHatasi(e.kod, f"ElevenLabs kullanılamadı ({neden.mesaj}) ve ücretsiz sese dönülemedi: {e.mesaj}") from e
    return sure, kelime_listesi, uretilen, _yedek("elevenlabs", neden)


def _sahte(mp3_yolu: Path) -> tuple[float, list[dict]]:
    ornek = sema.sozlesme_klasoru() / ORNEK_SES
    try:
        ses_verisi = (ornek / "anlatim.mp3").read_bytes()
        ornek_sonuc = json.loads((ornek / "anlatim.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise AracHatasi("ORNEK_BULUNAMADI", f"Sahte mod örnek dosyaları okunamadı: {ornek}") from e
    dosyalar.atomik_yaz(mp3_yolu, ses_verisi)
    return ornek_sonuc["sure"], ornek_sonuc["kelimeler"]


def _azure() -> tuple[float, list[dict]]:
    if not (os.environ.get("AZURE_SPEECH_KEY") and os.environ.get("AZURE_SPEECH_REGION")):
        raise AracHatasi(
            "AZURE_ANAHTAR_YOK",
            "Azure sağlayıcısı seçili ama AZURE_SPEECH_KEY / AZURE_SPEECH_REGION tanımlı değil (.env).",
        )
    # Issue #10: Azure for Students hesabı yalnızca edge-tts yetersiz kalırsa açılır.
    # edge-tts yeterli olduğu için V1'de Azure çağrısı yazılmadı (docs/arastirma/seslendir.md).
    raise AracHatasi("AZURE_UYGULANMADI", "Azure sağlayıcısı V1'de uygulanmadı; edge-tts kullanın.")


async def seslendir(istek: dict) -> dict:
    klasor = dosyalar.calistirma_klasoru(istek["calistirma_klasoru"])
    saglayici = ayarlar.saglayici(klasor)
    mp3_yolu = dosyalar.cikti_yolu(klasor, istek["cikti_dosyasi"])

    yedek = None
    if saglayici == "edge-tts":
        sure, kelime_listesi, saglayici, yedek = await _ucretsiz(istek, mp3_yolu)  # sonuca sesi gerçekten üreten yazılır
    elif saglayici == "elevenlabs":
        sure, kelime_listesi, saglayici, yedek = await _elevenlabs_veya_ucretsiz(istek, klasor, mp3_yolu)
    elif saglayici == "sahte":
        sure, kelime_listesi = _sahte(mp3_yolu)
    elif saglayici == "azure":
        sure, kelime_listesi = _azure()
    else:  # cevrimdisi
        raise AracHatasi("SAGLAYICI_DESTEKLENMIYOR", "Çevrimdışı seslendirme V1 kapsamı dışında; desteklenmiyor.")

    sonuc = {
        "dosya": mp3_yolu.relative_to(klasor).as_posix(),
        "sure": sure,
        "kelimeler": kelime_listesi,
        "saglayici": saglayici,
    }
    if yedek:
        sonuc["yedek"] = yedek
    hatalar = sema.dogrula("ses-sonucu", sonuc)
    if hatalar:  # kendi çıktımız şemaya uymuyorsa yazmayız
        raise AracHatasi("SONUC_GECERSIZ", "Sonuç ses-sonucu şemasına uymuyor: " + "; ".join(hatalar))
    dosyalar.atomik_yaz(
        mp3_yolu.with_suffix(".json"),
        (json.dumps(sonuc, ensure_ascii=False, indent=2) + "\n").encode("utf-8"),
    )
    return sonuc
