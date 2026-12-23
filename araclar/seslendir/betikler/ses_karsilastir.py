"""Ücretsiz Türkçe kadın seslerini aynı metinlerle üretir ve ölçer.

Servisin parçası değildir; varsayılan ses seçilirken elle çalıştırılır. Ekran kartı gerekmez.
Bilgisayara paket kurmadan, depo kökünde (yaklaşık 4 GB model indirir):

  docker run --rm -v "$PWD/araclar/seslendir/betikler:/betik:ro" -v "$PWD/veri/ses-denemesi:/cikti" \
    -e HF_HOME=/cikti/onbellek/hf -e TORCH_HOME=/cikti/onbellek/torch python:3.12-slim \
    sh -c "pip install -q -r /betik/requirements-karsilastir.txt \
      --extra-index-url https://download.pytorch.org/whl/cpu && python /betik/ses_karsilastir.py /cikti"

Adaylar: Emel (Türkçe ses, temel), Emma ve Ava (çok dilli), aynı ikisi Türkçeye sabitlenmiş SSML ile,
Yazgı (yalnızca Türkçe) ve Supertonic. "insan" satırı FLEURS'teki gerçek Türkçe okuyuculardır.

Ölçüler (dinleme yerine geçmez, yalnızca karşılaştırmadır):
  anlasilma_hatasi  Whisper large-v3-turbo'nun duyduğu metinle asıl metin arasındaki kelime hatası oranı
  dogallik          UTMOS22 tahmini (1-5). Türkçe ile eğitilmedi; yalnızca sesler arası sıralama içindir
  canlilik          Perde (F0) değişiminin yarım ton cinsinden standart sapması; düşük = tekdüze
  zamanli_kelime    Servisin kelime zamanı verdiği kelimelerin oranı (0 = zamanı hizalama bulur)
Aksan ölçüleri (Whisper bozuk söyleyişi bağlamdan düzelttiği için ayrı tutulur):
  telaffuz_hatasi   Dil modeli kullanmayan Türkçe tanıyıcının (wav2vec2, CTC) harf hatası oranı
  zayif_kelime      Harfleri Türkçe tanıyıcıya uymayan (uyum < ZAYIF) kelimelerin oranı
  yabanci_ses       Çok dilli ses birimi tanıyıcısının duyduğu, Türkçede olmayan İngilizce seslerin oranı
  turkce_olasiligi  Whisper'ın 3 saniyelik parçalara verdiği Türkçe olasılığı: ortalama ve en düşük parça

Seçim kuralı (sonuçlara bakılmadan yazıldı):
  1. Aksan: telaffuz_hatasi, zayif_kelime ve yabanci_ses, Emel'in değerini en çok 0,01 aşabilir;
     turkce_olasiligi (en düşük parça) Emel'inkinin en çok 0,05 altında olabilir.
  2. anlasilma_hatasi Emel'inkini aşamaz.
  3. Kalanlar içinde dogallik en yüksek olan seçilir; fark 0,05'ten küçükse canlilik'ı yüksek olan.
  Kelime zamanı vermeyen ses seçilirse zaman hizalamayla bulunur; hizalamanın hatası burada
  edge-tts'in kendi zamanlarıyla karşılaştırılarak ölçülür (hizalama_farki).
"""
import asyncio
import json
import re
import statistics
import sys
import tarfile
import traceback
import urllib.request
from pathlib import Path
from unittest import mock

HIZ = "+8%"  # video yönetmeninin kullandığı hız
TEMEL = "tr-TR-EmelNeural"
COK_DILLI = ("en-US-EmmaMultilingualNeural", "en-US-AvaMultilingualNeural")
YAZGI = ("muhammedekinci/yazgi-tts-1-safe", "3a1333b771391e97c443466a1fb5c73954518bbb")  # Apache-2.0
FLEURS = "https://huggingface.co/datasets/google/fleurs/resolve/main/data/tr_tr"  # CC BY 4.0
ZAYIF = -1.0  # kelimenin ortalama harf uyumu (log olasılık); 0 = tam uyum
# Türkçede bulunmayan, İngilizce söyleyişte çıkan ses birimleri (eSpeak yazımı)
YABANCI_SESLER = {"ɹ", "ɚ", "ɝ", "ɜː", "ɜ", "ʌ", "ə", "ɐ", "θ", "ð", "w", "æ", "ŋ", "ɔː", "ɑː", "ɒ",
                  "oʊ", "əʊ", "eɪ", "aɪ", "aʊ", "ɔɪ", "əl", "ᵻ", "iə", "ɑːɹ", "ɔːɹ", "ɛɹ", "ɪɹ", "ʊɹ", "oːɹ", "aɪɚ"}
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
    # Aksan şikâyetinin geldiği video
    "Bu kâğıdı kırk iki kez katlasan Ay'ı geçerdi. Kâğıt yaklaşık milimetrenin onda biri kalınlığında. "
    "Her katta kalınlık iki katına çıkar. Kırk iki katta yaklaşık dört yüz kırk bin kilometre eder. "
    "Ay ise yaklaşık üç yüz seksen dört bin kilometre uzakta. Gerçekte bu kadar katlanamaz ama hesap Ay'ı geçer.",
]


def sade(metin: str) -> str:
    """Türkçe küçük harf; noktalama ve kesme işareti atılır, düzeltme işareti sadeleşir."""
    metin = metin.replace("I", "ı").replace("İ", "i").lower()
    metin = metin.translate(str.maketrans("âîû", "aiu")).replace("'", "").replace("’", "")
    return " ".join(re.sub(r"[^a-zçğıöşü0-9 ]", " ", metin).split())


def ssml_dilli(kalip: str):
    """edge-tts'in SSML'i dili hep en-US yazar; çok dilli ses dili metinden kendisi tahmin eder.
    Bu kalıplar dili Türkçeye sabitlemeyi dener (servis kabul etmezse aday "atlanan"a yazılır)."""
    def mkssml(tc, metin):
        metin = metin.decode("utf-8") if isinstance(metin, bytes) else metin
        govde = f"<prosody pitch='{tc.pitch}' rate='{tc.rate}' volume='{tc.volume}'>{metin}</prosody>"
        if kalip == "lang":
            govde = f"<lang xml:lang='tr-TR'>{govde}</lang>"
        ust = "tr-TR" if kalip == "speak" else "en-US"
        return (f"<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='{ust}'>"
                f"<voice name='{tc.voice}'>{govde}</voice></speak>")
    return mkssml


async def edge_uret(ses: str, metin: str, hedef: Path) -> list[tuple[str, float]]:
    """Sesi yazar, servisin verdiği (kelime, başlangıç saniyesi) listesini döndürür."""
    import edge_tts
    veri, kelimeler = bytearray(), []
    async for p in edge_tts.Communicate(metin, ses, rate=HIZ, boundary="WordBoundary").stream():
        if p["type"] == "audio":
            veri.extend(p["data"])
        elif p["type"] == "WordBoundary":
            kelimeler.append((p["text"], p["offset"] / 1e7))
    if not veri:
        raise RuntimeError("ses verisi gelmedi")
    hedef.write_bytes(bytes(veri))
    return kelimeler


def edge_adaylari(klasor: Path, atlanan: dict) -> dict[str, list]:
    import edge_tts
    zamanlar = {}
    adaylar = [(TEMEL, TEMEL, None)] + [(f"{ses}{'+' + k if k else ''}", ses, k)
                                        for ses in COK_DILLI for k in (None, "speak", "lang")]
    for ad, ses, kalip in adaylar:
        try:
            with mock.patch.object(edge_tts.communicate, "mkssml",
                                   ssml_dilli(kalip) if kalip else edge_tts.communicate.mkssml):
                zamanlar[ad] = [asyncio.run(edge_uret(ses, m, klasor / f"{ad}-{i}.mp3")) for i, m in enumerate(METINLER, 1)]
        except Exception as e:
            atlanan[ad] = f"{type(e).__name__}: {e}"
    return zamanlar


def yazgi_uret(klasor: Path) -> list[str]:
    """Yalnızca Türkçe konuşan yerel model; kelime zamanı vermez."""
    import soundfile as sf
    from huggingface_hub import snapshot_download
    from yazgi_tts import YazgiTTS
    tts = YazgiTTS(snapshot_download(YAZGI[0], revision=YAZGI[1], allow_patterns=["*.safetensors", "*.json", "SHA256SUMS"]))
    adlar = []
    for ses in [s for s in tts.voices if s.startswith("female")]:
        for i, metin in enumerate(METINLER, 1):
            sf.write(klasor / f"yazgi-{ses}-{i}.mp3", tts.say(metin, voice=ses, seed=0), 24000)
        adlar.append(f"yazgi-{ses}")
    return adlar


def insan_kayitlari(klasor: Path, adet: int = 10) -> list[str]:
    """FLEURS Türkçe deneme kümesinden ilk kayıtlar; arşivin tamamı indirilmez."""
    satirlar = urllib.request.urlopen(f"{FLEURS}/test.tsv", timeout=60).read().decode("utf-8").splitlines()
    metin = {s.split("\t")[1]: s.split("\t")[2] for s in satirlar}
    metinler = []
    with urllib.request.urlopen(f"{FLEURS}/audio/test.tar.gz", timeout=60) as yanit, \
            tarfile.open(fileobj=yanit, mode="r|gz") as arsiv:
        for uye in arsiv:
            ad = Path(uye.name).name
            if ad not in metin or re.search(r"[0-9]", metin[ad]):  # rakamlı metin harf harf karşılaştırılamaz
                continue
            metinler.append(metin[ad])
            (klasor / f"insan-{len(metinler)}.wav").write_bytes(arsiv.extractfile(uye).read())
            if len(metinler) == adet:
                break
    return metinler


def supertonic_uret(klasor: Path) -> list[str]:
    """Çok dilli yerel model (yalnızca karşılaştırma); kelime zamanı vermez."""
    import soundfile as sf
    from supertonic import TTS
    tts, adlar = TTS(), []
    for ad in [s for s in tts.voice_style_names if s.startswith("F")]:
        for i, metin in enumerate(METINLER, 1):
            dalga, _ = tts.synthesize(metin, voice_style=tts.get_voice_style(ad), lang="tr")
            sf.write(klasor / f"supertonic-{ad}-{i}.mp3", dalga.squeeze(), tts.sample_rate)
        adlar.append(f"supertonic-{ad}")
    return adlar


def hizala(logp, hedef: list[int], bos: int) -> list[tuple[int, int]]:
    """CTC zorunlu hizalama: her hedef harfin (ilk, son) karesi. logp: [kare, harf] log olasılık."""
    import numpy as np
    durumlar = [bos]
    for h in hedef:
        durumlar += [h, bos]
    puan = np.full(len(durumlar), -np.inf)
    puan[:2] = logp[0, durumlar[:2]]
    geri = np.zeros((len(logp), len(durumlar)), dtype=np.int8)
    atlanir = np.array([j >= 2 and d != bos and d != durumlar[j - 2] for j, d in enumerate(durumlar)])
    for t in range(1, len(logp)):
        secenek = np.stack([puan, np.r_[-np.inf, puan[:-1]],
                            np.where(atlanir, np.r_[-np.inf, -np.inf, puan[:-2]], -np.inf)])
        geri[t] = secenek.argmax(0)
        puan = secenek.max(0) + logp[t, durumlar]
    j = len(durumlar) - 1 if puan[-1] >= puan[-2] else len(durumlar) - 2
    kareler = [[len(logp), -1] for _ in hedef]
    for t in range(len(logp) - 1, -1, -1):
        if j % 2:
            k = kareler[j // 2]
            k[0], k[1] = min(k[0], t), max(k[1], t)
        j -= int(geri[t, j])  # int8 ile çıkarma büyük j değerinde taşar
    return [tuple(k) for k in kareler]


class Olcer:
    def __init__(self):
        import torch
        from faster_whisper import WhisperModel
        from huggingface_hub import hf_hub_download
        from transformers import AutoModelForCTC, Wav2Vec2CTCTokenizer, Wav2Vec2FeatureExtractor
        self.torch = torch
        self.whisper = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")
        ctc = "mpoyraz/wav2vec2-xls-r-300m-cv7-turkish"
        # Dil modeli bilerek yüklenmez: en olası harfler doğrudan okunur.
        self.oznitelik, self.harfler = Wav2Vec2FeatureExtractor.from_pretrained(ctc), Wav2Vec2CTCTokenizer.from_pretrained(ctc)
        self.ctc = AutoModelForCTC.from_pretrained(ctc).eval()
        birim = "facebook/wav2vec2-lv-60-espeak-cv-ft"
        self.birim_oznitelik = Wav2Vec2FeatureExtractor.from_pretrained(birim)
        self.birim_model = AutoModelForCTC.from_pretrained(birim).eval()
        sozluk = json.loads(Path(hf_hub_download(birim, "vocab.json")).read_text(encoding="utf-8"))
        self.birimler = {no: ad for ad, no in sozluk.items()}
        self.utmos = torch.hub.load("tarepan/SpeechMOS:v1.2.0", "utmos22_strong", trust_repo=True)

    def kelime_uyumu(self, logp, metin: str, sure: float) -> list[dict]:
        """Her kelimenin başlangıcı ve harflerinin Türkçe tanıyıcıya uyumu."""
        sozluk, bos = self.harfler.get_vocab(), self.harfler.pad_token_id
        kelimeler = [[sozluk[h] for h in k if h in sozluk] for k in sade(metin).split()]
        kareler = hizala(logp, [h for k in kelimeler for h in k], bos)
        en_iyi, sonuc, n = logp.max(1), [], 0
        for yazi, harfler in zip(sade(metin).split(), kelimeler):
            parca, n = kareler[n:n + len(harfler)], n + len(harfler)
            if not parca:
                continue
            uyum = [max(logp[t, h] - en_iyi[t] for t in range(a, b + 1)) for (a, b), h in zip(parca, harfler)]
            sonuc.append({"kelime": yazi, "baslangic": round(parca[0][0] * sure / len(logp), 3),
                          "uyum": round(float(statistics.mean(uyum)), 2)})
        return sonuc

    def olc(self, dosya: Path, metin: str) -> dict:
        import jiwer
        import librosa
        import numpy as np
        from faster_whisper.audio import decode_audio
        dalga = decode_audio(str(dosya), sampling_rate=16000)
        sure = len(dalga) / 16000
        parcalar, _ = self.whisper.transcribe(dalga, language="tr", beam_size=5, temperature=0.0)
        duyulan = " ".join(p.text for p in parcalar)
        turkce, ingilizce = [], []
        for bas in range(0, max(1, len(dalga) - 32000), 24000):  # 3 sn'lik parçalar, 1,5 sn adım
            olasilik = dict(self.whisper.detect_language(dalga[bas:bas + 48000])[2])
            turkce.append(olasilik.get("tr", 0.0))
            ingilizce.append(olasilik.get("en", 0.0))
        with self.torch.no_grad():
            girdi = self.oznitelik(dalga, sampling_rate=16000, return_tensors="pt")
            logp = self.ctc(girdi.input_values).logits[0].log_softmax(-1).numpy()
            girdi = self.birim_oznitelik(dalga, sampling_rate=16000, return_tensors="pt")
            birim_no = self.birim_model(girdi.input_values).logits[0].argmax(-1).tolist()
            dogallik = float(self.utmos(self.torch.from_numpy(dalga).unsqueeze(0), 16000))
        ham = self.harfler.decode(logp.argmax(-1))
        sesler = [self.birimler[n] for i, n in enumerate(birim_no) if i == 0 or n != birim_no[i - 1]]
        sesler = [s for s in sesler if not re.fullmatch(r"<.*>|\[.*\]|\|", s)]
        kelimeler = self.kelime_uyumu(logp, metin, sure)
        f0 = librosa.pyin(dalga, fmin=80, fmax=500, sr=16000)[0]
        f0 = f0[~np.isnan(f0)]
        return {
            "sure": round(sure, 2), "duyulan": duyulan.strip(), "ham": ham, "sesler": " ".join(sesler),
            "kelimeler": kelimeler,
            "anlasilma_hatasi": jiwer.wer(sade(metin), sade(duyulan)),
            "telaffuz_hatasi": jiwer.cer(sade(metin), sade(ham)),
            "zayif_kelime": sum(k["uyum"] < ZAYIF for k in kelimeler) / len(kelimeler),
            "yabanci_ses": sum(s in YABANCI_SESLER for s in sesler) / len(sesler),
            "turkce_olasiligi": statistics.mean(turkce), "turkce_en_dusuk": min(turkce),
            "ingilizce_en_yuksek": max(ingilizce),
            "dogallik": dogallik,
            "canlilik": float(np.std(12 * np.log2(f0 / np.median(f0)))),
        }


ORTALAMALAR = ("anlasilma_hatasi", "telaffuz_hatasi", "zayif_kelime", "yabanci_ses", "turkce_olasiligi",
               "turkce_en_dusuk", "ingilizce_en_yuksek", "dogallik", "canlilik", "sure")


def sec(ozet: dict[str, dict]) -> str:
    temel = ozet[TEMEL]
    uygun = {s: o for s, o in ozet.items() if s not in (TEMEL, "insan")
             and all(o[k] <= temel[k] + 0.01 for k in ("telaffuz_hatasi", "zayif_kelime", "yabanci_ses"))
             and o["turkce_en_dusuk"] >= temel["turkce_en_dusuk"] - 0.05
             and o["anlasilma_hatasi"] <= temel["anlasilma_hatasi"]}
    if not uygun:
        return TEMEL
    en_iyi = max(o["dogallik"] for o in uygun.values())
    yakin = [s for s, o in uygun.items() if en_iyi - o["dogallik"] < 0.05]
    return max(yakin, key=lambda s: uygun[s]["canlilik"])


def zaman_farklari(servis: list[tuple[str, float]], hizalanan: list[dict]) -> list[float]:
    """Kelimeleri birebir aynı olan metinlerde hizalama ile servisin başlangıç zamanı farkı (sn)."""
    if [sade(k) for k, _ in servis] != [k["kelime"] for k in hizalanan]:
        return []
    return [abs(z - h["baslangic"]) for (_, z), h in zip(servis, hizalanan)]


def main(klasor: Path) -> None:
    klasor.mkdir(parents=True, exist_ok=True)
    atlanan, insan = {}, []
    zamanlar = edge_adaylari(klasor, atlanan)
    adlar = list(zamanlar)
    for uret in (yazgi_uret, supertonic_uret):
        try:
            adlar += uret(klasor)
        except Exception as e:
            traceback.print_exc()
            atlanan[uret.__name__] = f"{type(e).__name__}: {e}"
    try:
        insan = insan_kayitlari(klasor)
        adlar.append("insan")
    except Exception as e:
        traceback.print_exc()
        atlanan["insan"] = f"{type(e).__name__}: {e}"
    olcer, ayrinti, ozet, farklar = Olcer(), {}, {}, []
    for ses in adlar:
        ayrinti[ses] = [olcer.olc(klasor / f"{ses}-{i}.{'wav' if ses == 'insan' else 'mp3'}", m)
                        for i, m in enumerate(insan if ses == "insan" else METINLER, 1)]
        ozet[ses] = {k: round(statistics.mean(o[k] for o in ayrinti[ses]), 3) for k in ORTALAMALAR}
        ozet[ses]["zamanli_kelime"] = 0.0
        if ses in zamanlar:
            istenen = "".join(sade(m).replace(" ", "") for m in METINLER)
            gelen = "".join(sade(k).replace(" ", "") for z in zamanlar[ses] for k, _ in z)
            ozet[ses]["zamanli_kelime"] = 1.0 if istenen == gelen else round(len(gelen) / len(istenen), 3)
            farklar += [f for z, o in zip(zamanlar[ses], ayrinti[ses]) for f in zaman_farklari(z, o["kelimeler"])]
        print(ses, json.dumps(ozet[ses]), flush=True)
    farklar.sort()
    hizalama = {"kelime": len(farklar), "ortanca": round(statistics.median(farklar), 3),
                "yuzde95": round(farklar[int(len(farklar) * 0.95)], 3)} if farklar else {}
    sonuc = {"hiz": HIZ, "metinler": METINLER, "secilen": sec(ozet), "ozet": ozet, "hizalama_farki": hizalama,
             "atlanan": atlanan, "ayrinti": ayrinti}
    (klasor / "sonuc.json").write_text(json.dumps(sonuc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("SEÇİLEN:", sonuc["secilen"], "| hizalama farkı:", hizalama, "| atlanan:", atlanan)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
