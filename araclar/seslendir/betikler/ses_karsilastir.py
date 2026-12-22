"""Ücretsiz Türkçe kadın seslerini aynı metinlerle üretir ve ölçer.

Servisin parçası değildir; varsayılan ses seçilirken elle çalıştırılır. Ekran kartı gerekmez.
Bilgisayara paket kurmadan, depo kökünde:

  docker run --rm -v "$PWD/araclar/seslendir/betikler:/betik:ro" -v "$PWD/veri/ses-denemesi:/cikti" \
    python:3.12-slim sh -c "pip install -q -r /betik/requirements-karsilastir.txt \
      --extra-index-url https://download.pytorch.org/whl/cpu && python /betik/ses_karsilastir.py /cikti"

Ölçüler (dinleme yerine geçmez, yalnızca karşılaştırmadır):
  anlasilma_hatasi  Whisper large-v3-turbo'nun duyduğu metinle asıl metin arasındaki kelime hatası oranı
  telaffuz_hatasi   Dil modeli kullanmayan Türkçe tanıyıcının (wav2vec2, CTC) harf hatası oranı.
                    Whisper aksanı bağlamdan düzeltir; bu ölçü düzeltmediği için aksanı daha iyi gösterir
  turkce_olasiligi  Whisper'ın sesin Türkçe olduğuna verdiği olasılık
  dogallik          UTMOS22 tahmini (1-5). Türkçe ile eğitilmedi; yalnızca sesler arası sıralama içindir
  canlilik          Perde (F0) değişiminin yarım ton cinsinden standart sapması; düşük = tekdüze
  zamanli_kelime    Altyazı için kelime zamanı gelen kelimelerin oranı

Seçim kuralı (sonuçlara bakılmadan yazıldı):
  1. zamanli_kelime = 1 olmalı (altyazı buna bağlı).
  2. anlasilma_hatasi ve telaffuz_hatasi, Emel'in değerini en çok 0,03 aşabilir.
  3. Kalanlar içinde dogallik en yüksek olan seçilir; fark 0,05'ten küçükse canlilik'ı yüksek olan.
"""
import asyncio
import json
import re
import statistics
import sys
import traceback
from pathlib import Path

HIZ = "+8%"  # video yönetmeninin kullandığı hız
TEMEL = "tr-TR-EmelNeural"
METINLER = [
    # sozlesme/ornekler/metin.txt: önceki denemelerle aynı metin
    "Bu robot kol bir dişliyi milimetrenin onda biri hassaslıkla yerleştiriyor. Sırrı dişli oranında: "
    "küçük dişli dört tur dönerken büyük dişli yalnızca bir tur döner. Böylece motor hızlı döner, "
    "kol ise yavaş ve güçlü hareket eder.",
    "Güneş, Dünya'dan yaklaşık yüz elli milyon kilometre uzaktadır. Işığı bize ancak sekiz dakikada ulaşır. "
    "Yani şu an gördüğün Güneş, aslında sekiz dakika önceki hâlidir.",
    "Pi sayısı neden hiç bitmez? Çemberin çevresini çapına böldüğünde hep aynı sayıyı bulursun. "
    "Virgülden sonraki basamaklar ise tekrar etmeden sonsuza kadar sürer.",
    "Örümcek ağı, aynı kalınlıktaki çelikten daha güçlüdür. Üstelik çok daha esnektir. "
    "Böylece hızla çarpan bir böceği koparmadan yavaşlatıp durdurabilir.",
    "Robot süpürge evin haritasını nasıl çıkarır? Lazer ışını duvara çarpıp geri döner. "
    "Geçen süreyi ölçen küçük algılayıcı uzaklığı hesaplar ve odayı adım adım çizer.",
    "Beynin, vücut ağırlığının yalnızca yüzde ikisidir. Buna karşın aldığın oksijenin beşte birini tüketir. "
    "Şaşırtıcı olan şu: Uyurken bile çalışmayı bırakmaz.",
]


def sade(metin: str) -> str:
    """Türkçe küçük harf; noktalama ve kesme işareti atılır, düzeltme işareti sadeleşir."""
    metin = metin.replace("I", "ı").replace("İ", "i").lower()
    metin = metin.translate(str.maketrans("âîû", "aiu")).replace("'", "").replace("’", "")
    return " ".join(re.sub(r"[^a-zçğıöşü0-9 ]", " ", metin).split())


async def edge_sesleri() -> list[str]:
    import edge_tts
    hepsi = await edge_tts.list_voices()
    return [TEMEL] + sorted(s["ShortName"] for s in hepsi if s["Gender"] == "Female"
                            and "Multilingual" in s["ShortName"])


async def edge_uret(ses: str, metin: str, hedef: Path) -> float:
    import edge_tts
    veri, kelimeler = bytearray(), []
    async for p in edge_tts.Communicate(metin, ses, rate=HIZ, boundary="WordBoundary").stream():
        if p["type"] == "audio":
            veri.extend(p["data"])
        elif p["type"] == "WordBoundary":
            kelimeler.append(p["text"])
    if not veri:
        raise RuntimeError("ses verisi gelmedi")
    hedef.write_bytes(bytes(veri))
    istenen, gelen = sade(metin).replace(" ", ""), sade(" ".join(kelimeler)).replace(" ", "")
    return 1.0 if istenen == gelen else round(len(gelen) / len(istenen), 3)


def supertonic_uret(klasor: Path) -> dict[str, float]:
    """İnternetsiz aday (yalnızca karşılaştırma). Kelime zamanı vermez."""
    import soundfile as sf
    from supertonic import TTS
    tts = TTS()
    sesler = {}
    for ad in [s for s in tts.voice_style_names if s.startswith("F")]:
        for i, metin in enumerate(METINLER, 1):
            dalga, _ = tts.synthesize(metin, voice_style=tts.get_voice_style(ad), lang="tr")
            sf.write(klasor / f"supertonic-{ad}-{i}.mp3", dalga.squeeze(), tts.sample_rate)
        sesler[f"supertonic-{ad}"] = 0.0
    return sesler


class Olcer:
    def __init__(self):
        import torch
        from faster_whisper import WhisperModel
        from transformers import AutoModelForCTC, Wav2Vec2CTCTokenizer, Wav2Vec2FeatureExtractor
        self.torch = torch
        self.whisper = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")
        ctc = "mpoyraz/wav2vec2-xls-r-300m-cv7-turkish"
        # Dil modeli bilerek yüklenmez: en olası harfler doğrudan okunur.
        self.oznitelik, self.harfler = Wav2Vec2FeatureExtractor.from_pretrained(ctc), Wav2Vec2CTCTokenizer.from_pretrained(ctc)
        self.ctc = AutoModelForCTC.from_pretrained(ctc).eval()
        self.utmos = torch.hub.load("tarepan/SpeechMOS:v1.2.0", "utmos22_strong", trust_repo=True)

    def olc(self, dosya: Path, metin: str) -> dict:
        import jiwer
        import librosa
        import numpy as np
        from faster_whisper.audio import decode_audio
        dalga = decode_audio(str(dosya), sampling_rate=16000)
        parcalar, bilgi = self.whisper.transcribe(dalga, language="tr", beam_size=5, temperature=0.0)
        duyulan = " ".join(p.text for p in parcalar)
        _, _, olasiliklar = self.whisper.detect_language(dalga)
        with self.torch.no_grad():
            girdi = self.oznitelik(dalga, sampling_rate=16000, return_tensors="pt")
            ham = self.harfler.batch_decode(self.ctc(girdi.input_values).logits.argmax(-1))[0]
            dogallik = float(self.utmos(self.torch.from_numpy(dalga).unsqueeze(0), 16000))
        f0 = librosa.pyin(dalga, fmin=80, fmax=500, sr=16000)[0]
        f0 = f0[~np.isnan(f0)]
        return {
            "sure": round(len(dalga) / 16000, 2), "duyulan": duyulan.strip(), "ham": ham,
            "anlasilma_hatasi": jiwer.wer(sade(metin), sade(duyulan)),
            "telaffuz_hatasi": jiwer.cer(sade(metin), sade(ham)),
            "turkce_olasiligi": dict(olasiliklar).get("tr", 0.0),
            "dogallik": dogallik,
            "canlilik": float(np.std(12 * np.log2(f0 / np.median(f0)))),
        }


def sec(ozet: dict[str, dict]) -> str:
    temel = ozet[TEMEL]
    uygun = {s: o for s, o in ozet.items() if s != TEMEL and o["zamanli_kelime"] == 1
             and all(o[k] <= temel[k] + 0.03 for k in ("anlasilma_hatasi", "telaffuz_hatasi"))}
    if not uygun:
        return TEMEL
    en_iyi = max(o["dogallik"] for o in uygun.values())
    yakin = [s for s, o in uygun.items() if en_iyi - o["dogallik"] < 0.05]
    return max(yakin, key=lambda s: uygun[s]["canlilik"])


def main(klasor: Path) -> None:
    klasor.mkdir(parents=True, exist_ok=True)
    zamanli, atlanan = {}, {}
    for ses in asyncio.run(edge_sesleri()):
        try:
            zamanli[ses] = min(asyncio.run(edge_uret(ses, m, klasor / f"{ses}-{i}.mp3")) for i, m in enumerate(METINLER, 1))
        except Exception as e:
            atlanan[ses] = f"{type(e).__name__}: {e}"
    try:
        zamanli.update(supertonic_uret(klasor))
    except Exception as e:
        traceback.print_exc()
        atlanan["supertonic"] = f"{type(e).__name__}: {e}"
    olcer, ayrinti, ozet = Olcer(), {}, {}
    for ses in zamanli:
        ayrinti[ses] = [olcer.olc(klasor / f"{ses}-{i}.mp3", m) for i, m in enumerate(METINLER, 1)]
        ozet[ses] = {k: round(statistics.mean(o[k] for o in ayrinti[ses]), 3)
                     for k in ("anlasilma_hatasi", "telaffuz_hatasi", "turkce_olasiligi", "dogallik", "canlilik", "sure")}
        ozet[ses]["zamanli_kelime"] = zamanli[ses]
        print(ses, json.dumps(ozet[ses]), flush=True)
    sonuc = {"hiz": HIZ, "metinler": METINLER, "secilen": sec(ozet), "ozet": ozet, "atlanan": atlanan, "ayrinti": ayrinti}
    (klasor / "sonuc.json").write_text(json.dumps(sonuc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("SEÇİLEN:", sonuc["secilen"], "| atlanan:", atlanan)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
