"""Kelime zamanı vermeyen seslerde her kelimenin seste nerede söylendiğini bulur (CTC zorunlu hizalama).

Tanıyıcı her 20 ms'lik kare için harf olasılığı verir. Metin zaten bilindiği için yazıya çevrilmez;
metnin harfleri karelere en olası sırayla yerleştirilir.
"""
import numpy as np

from .kelimeler import TIK, metin_kelimeleri, sade

ONCE = 0.04        # tanıyıcı harfi söylenmeye başladıktan biraz sonra işaretler
SONRA = 0.08       # son harfin sönme payı
BITISIK = 0.25     # iki kelime arasındaki boşluk bundan kısaysa kelime, sonraki başlayana kadar sürer


def hizala(logp: np.ndarray, hedef: list[int], bos: int) -> list[tuple[int, int]]:
    """Her hedef harfin (ilk, son) karesi. logp: [kare, harf] log olasılık; bos: CTC boş simgesi."""
    if len(hedef) + sum(a == b for a, b in zip(hedef, hedef[1:])) > len(logp):
        raise ValueError("ses, metnin harflerinden kısa")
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


def harf_dizisi(metin: str, sozluk: dict[str, int]) -> list[list[int]]:
    """Metnin her kelimesinin tanıyıcı harfleri; tanıyıcıda olmayan işaretler atlanır."""
    return [[sozluk[h] for h in sade(k).translate(str.maketrans("âîû", "aiu")) if h in sozluk]
            for k in metin_kelimeleri(metin)]


def kelime_sinirlari(metin: str, logp: np.ndarray, sozluk: dict[str, int], bos: int, sure: float) -> list[tuple[str, int, int]]:
    """edge-tts'in kelime sınırlarıyla aynı biçim: (kelime, başlangıç tık, süre tık)."""
    harfler = harf_dizisi(metin, sozluk)
    kareler = iter(hizala(logp, [h for k in harfler for h in k], bos))
    kare = sure / len(logp)
    araliklar = []
    for k in harfler:
        parca = [next(kareler) for _ in k]
        onceki = araliklar[-1][1] if araliklar else 0.0
        araliklar.append((max(parca[0][0] * kare - ONCE, 0.0), (parca[-1][1] + 1) * kare) if parca else (onceki, onceki))
    sinirlar = []
    for i, (kelime, (bas, son)) in enumerate(zip(metin_kelimeleri(metin), araliklar)):
        sonraki = araliklar[i + 1][0] if i + 1 < len(araliklar) else sure
        son = sonraki if i + 1 < len(araliklar) and sonraki - son < BITISIK else min(son + SONRA, sonraki)
        sinirlar.append((kelime, round(bas * TIK), round(max(son - bas, 0.0) * TIK)))
    return sinirlar


def harf_hatasi(metin: str, logp: np.ndarray, sozluk: dict[str, int], bos: int) -> float:
    """Tanıyıcının metni bilmeden duyduğu harflerle metin arasındaki hata oranı (0 = aynı).
    Modelin kelime atladığı veya uydurduğu ses bununla yakalanır."""
    hedef = [h for k in harf_dizisi(metin, sozluk) for h in k]
    gecerli = set(sozluk[h] for h in sozluk if len(h) == 1 and h.isalpha())
    en_iyi = logp.argmax(1)
    duyulan = [h for t, h in enumerate(en_iyi) if h in gecerli and (t == 0 or h != en_iyi[t - 1])]
    satir = list(range(len(duyulan) + 1))
    for i, h in enumerate(hedef, 1):
        onceki, satir[0] = satir[0], i
        for j, d in enumerate(duyulan, 1):
            onceki, satir[j] = satir[j], min(satir[j] + 1, satir[j - 1] + 1, onceki + (h != d))
    return satir[-1] / max(1, len(hedef))
