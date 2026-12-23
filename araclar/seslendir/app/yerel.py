"""Yerel ses: Yazgı (Apache-2.0). Yalnızca Türkçe konuşur, internet ve ekran kartı istemez.

Model kelime zamanı vermez; zamanlar Türkçe tanıyıcıyla hizalanarak bulunur (hizalama.py).
Modeller imaj derlenirken indirilir (model_indir.py). Günde birkaç iş için bellekte tutulmaz.
"""
import io
import logging
import os
from pathlib import Path

from . import hizalama
from .hatalar import AracHatasi

log = logging.getLogger("seslendir")

SESLER = {"yazgi": "female-04"}  # genç, açık ses; ölçüm: docs/arastirma/seslendir.md
ORNEKLEME = 24000
TANIYICI_ORNEKLEME = 16000
DENEME = 3             # model kelime atlarsa başka tohumla yeniden denenir
IYI_HATA = 0.06        # bu harf hatasının altındaki ilk deneme alınır
EN_COK_HATA = 0.20     # en iyi deneme bile bunun üstündeyse ses kullanılmaz


def model_klasoru() -> Path:
    return Path(os.environ.get("SES_MODELLERI", "/modeller"))


def _filtrele(dalga, giris: int, cikis: int, tempo: float = 1.0):
    """Örnekleme oranını ve hızı (perdeyi bozmadan) değiştirir; float32 tek kanal."""
    import av
    import numpy as np
    grafik = av.filter.Graph()
    dugumler = [grafik.add_abuffer(sample_rate=giris, format="flt", layout="mono", time_base=f"1/{giris}")]
    if tempo != 1.0:
        dugumler.append(grafik.add("atempo", f"{tempo:.4f}"))
    dugumler += [grafik.add("aresample", str(cikis)), grafik.add("aformat", "sample_fmts=flt:channel_layouts=mono"),
                 grafik.add("abuffersink")]
    grafik.link_nodes(*dugumler).configure()
    kare = av.AudioFrame.from_ndarray(np.ascontiguousarray(dalga, dtype=np.float32)[None, :], format="flt", layout="mono")
    kare.sample_rate, kare.pts = giris, 0
    grafik.push(kare)
    grafik.push(None)
    parcalar = []
    while True:
        try:
            parcalar.append(grafik.pull().to_ndarray()[0])
        except (av.BlockingIOError, av.EOFError):
            return np.concatenate(parcalar)


def _mp3(dalga) -> bytes:
    import av
    import numpy as np
    cikti = io.BytesIO()
    with av.open(cikti, "w", format="mp3") as kap:
        akis = kap.add_stream("libmp3lame", rate=ORNEKLEME, layout="mono", bit_rate=96_000)
        kare = av.AudioFrame.from_ndarray(np.ascontiguousarray(dalga, dtype=np.float32)[None, :], format="fltp", layout="mono")
        kare.sample_rate = ORNEKLEME
        for paket in [*akis.encode(kare), *akis.encode(None)]:
            kap.mux(paket)
    return cikti.getvalue()


def _yukle():
    """(konuş(metin, ses, tohum) → dalga, dinle(dalga) → log olasılık, harf sözlüğü, boş simge)."""
    import torch
    from transformers import AutoModelForCTC, Wav2Vec2CTCTokenizer, Wav2Vec2FeatureExtractor
    from yazgi_tts import YazgiTTS
    tts = YazgiTTS(str(model_klasoru() / "yazgi"), device="cpu")
    yol = model_klasoru() / "taniyici"
    oznitelik, harfler = Wav2Vec2FeatureExtractor.from_pretrained(yol), Wav2Vec2CTCTokenizer.from_pretrained(yol)
    taniyici = AutoModelForCTC.from_pretrained(yol).eval()

    def dinle(dalga):
        girdi = oznitelik(dalga, sampling_rate=TANIYICI_ORNEKLEME, return_tensors="pt")
        with torch.no_grad():
            return taniyici(girdi.input_values).logits[0].log_softmax(-1).numpy()

    return (lambda metin, ses, tohum: tts.say(metin, voice=ses, seed=tohum)), dinle, harfler.get_vocab(), harfler.pad_token_id


def seslendir(metin: str, ses: str, hiz: str) -> tuple[bytes, list[tuple[str, int, int]]]:
    """MP3 verisi ve edge-tts ile aynı biçimde kelime sınırları. Uzun sürer; ayrı iş parçacığında çağrılır."""
    tempo = max(0.5, 1 + int(hiz.rstrip("%")) / 100)
    try:
        konus, dinle, sozluk, bos = _yukle()
        en_iyi = None
        for tohum in range(DENEME):
            dalga = _filtrele(konus(metin, SESLER[ses], tohum), ORNEKLEME, ORNEKLEME, tempo)
            logp = dinle(_filtrele(dalga, ORNEKLEME, TANIYICI_ORNEKLEME))
            hata = hizalama.harf_hatasi(metin, logp, sozluk, bos)
            log.info("yerel ses: tohum %d, harf hatası %.3f", tohum, hata)
            if en_iyi is None or hata < en_iyi[0]:
                en_iyi = (hata, dalga, logp)
            if hata <= IYI_HATA:
                break
        hata, dalga, logp = en_iyi
        if hata > EN_COK_HATA:
            raise AracHatasi("SESLENDIRME_HATASI", f"Yerel ses metni doğru okuyamadı (harf hatası {hata:.0%}).")
        return _mp3(dalga), hizalama.kelime_sinirlari(metin, logp, sozluk, bos, len(dalga) / ORNEKLEME)
    except AracHatasi:
        raise
    except Exception as e:  # model dosyası eksik, bellek yetmedi vb.
        raise AracHatasi("SESLENDIRME_HATASI", f"Yerel ses üretilemedi: {type(e).__name__}: {e}") from e
