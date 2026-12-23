"""Gelen sesin okunması ve içindeki konuşmanın bulunması (Silero VAD, faster-whisper paketinin içinde gelir)."""
import io
import wave

import numpy as np
from faster_whisper.vad import VadOptions, get_speech_timestamps

from .hatalar import AracHatasi

HIZ = 16_000
AZAMI_SN = 120

# Bir bölüm bu uzunluğa gelince, konuşmacının durakladığı bir yerden kesilmesi önerilir. Böylece konuşma sürerken
# baştaki cümleler kesinleşir, canlı yazı hep kısa bir bölümü yeniden çözer ve bitirince yalnızca son bölüm beklenir.
# Kesim yalnızca duraklamada olduğu için cümle bölünmez; önceki bölümün yazısı modele bağlam olarak verilir.
KESME_ESIGI_SN = 10.0
# Kesilen bölüm bundan kısa olmaz: çok kısa bölümde model bağlamı kaybeder.
EN_KISA_BOLUM_SN = 4.0
DURAKLAMA_MS = 500


def oku(veri: bytes) -> np.ndarray:
    """16 kHz, tek kanal, 16 bit WAV → [-1, 1] aralığında örnekler. Panel sesi bu biçimde gönderir."""
    try:
        with wave.open(io.BytesIO(veri)) as w:
            bicim = (w.getframerate(), w.getnchannels(), w.getsampwidth())
            ham = w.readframes(w.getnframes())
    except (wave.Error, EOFError) as e:
        raise AracHatasi(422, "SES_OKUNAMADI", "Ses okunamadı; WAV olmalı.") from e
    if bicim != (HIZ, 1, 2):
        raise AracHatasi(422, "SES_OKUNAMADI", "Ses 16 kHz, tek kanal, 16 bit WAV olmalı.")
    ses = np.frombuffer(ham[: len(ham) // 2 * 2], dtype="<i2").astype(np.float32) / 32768
    if len(ses) > AZAMI_SN * HIZ:
        raise AracHatasi(422, "SES_UZUN", f"Ses en çok {AZAMI_SN} saniye olabilir.")
    return ses


def konusmalar(ses: np.ndarray) -> list[tuple[float, float]]:
    """Konuşma olan aralıklar (saniye). Boş liste: ses var ama konuşma yok."""
    ayar = VadOptions(min_silence_duration_ms=DURAKLAMA_MS, speech_pad_ms=0)
    return [(p["start"] / HIZ, p["end"] / HIZ) for p in get_speech_timestamps(ses, ayar)]


def kesme_yeri(aralik: list[tuple[float, float]], sure: float) -> float | None:
    """Uzayan bölümün kesilebileceği son duraklamanın ortası; bölüm kısaysa veya duraklama yoksa None."""
    if sure < KESME_ESIGI_SN:
        return None
    duraklar = [(a[1], b[0]) for a, b in zip(aralik, aralik[1:])]
    if aralik and sure - aralik[-1][1] >= DURAKLAMA_MS / 1000:
        duraklar.append((aralik[-1][1], sure))
    uygun = [(a + b) / 2 for a, b in duraklar if (a + b) / 2 >= EN_KISA_BOLUM_SN]
    return round(uygun[-1], 2) if uygun else None
