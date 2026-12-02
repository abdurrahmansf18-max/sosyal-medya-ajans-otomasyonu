"""Seslendirme servisinin kelime sınırlarını metindeki kelimelerle eşleştirir.

Sonuçtaki kelimeler **metinden** alınır (noktalama çıkarılmış, Türkçe harfler korunmuş),
zamanlar servisin sınırlarından. Eşleştirme harf düzeyinde yapılır: servis bir kelimeyi
ikiye bölse veya iki kelimeyi birleştirse de doğru zaman bulunur. Harfler tutmazsa
uydurma zaman yazılmaz, hata verilir.
"""
import re

from .hatalar import AracHatasi

TIK = 10_000_000  # edge-tts / Azure zamanları 100 ns birimindedir

_UC_NOKTALAMA = re.compile(r"^\W+|\W+$")


def _sade(s: str) -> str:
    """Karşılaştırma için: Türkçe kurala göre küçük harf, yalnızca harf ve rakam.

    Python'un lower() fonksiyonu "I" → "i" yapar; Türkçede "I" → "ı", "İ" → "i" olmalıdır.
    """
    s = s.replace("I", "ı").replace("İ", "i").lower()
    return "".join(ch for ch in s if ch.isalnum())


def metin_kelimeleri(metin: str) -> list[str]:
    """Metni kelimelere ayırır, baştaki/sondaki noktalamayı atar ("oranında:" → "oranında")."""
    kelimeler = (_UC_NOKTALAMA.sub("", parca) for parca in metin.split())
    return [k for k in kelimeler if _sade(k)]


def eslestir(metin: str, sinirlar: list[tuple[str, int, int]]) -> list[dict]:
    """sinirlar: (servisin kelimesi, başlangıç tık, süre tık) listesi, sırasıyla."""
    kelimeler = metin_kelimeleri(metin)

    hedef_harf, hedef_sahip = [], []  # metnin harfleri ve her harfin ait olduğu kelime
    for i, k in enumerate(kelimeler):
        for ch in _sade(k):
            hedef_harf.append(ch)
            hedef_sahip.append(i)
    kaynak_harf, kaynak_sahip = [], []  # servisin harfleri ve ait oldukları sınır
    for j, (yazi, _, _) in enumerate(sinirlar):
        for ch in _sade(yazi):
            kaynak_harf.append(ch)
            kaynak_sahip.append(j)

    if not kelimeler or hedef_harf != kaynak_harf:
        raise AracHatasi(
            "KELIME_ESLESMEDI",
            f"Servisin kelime sınırları metinle eşleşmedi (metin {len(kelimeler)} kelime, "
            f"servis {len(sinirlar)} sınır).",
        )

    sonuc = []
    for i, kelime in enumerate(kelimeler):
        sinir_idleri = {kaynak_sahip[n] for n, sahip in enumerate(hedef_sahip) if sahip == i}
        baslangic = min(sinirlar[j][1] for j in sinir_idleri) / TIK
        bitis = max(sinirlar[j][1] + sinirlar[j][2] for j in sinir_idleri) / TIK
        sonuc.append({"kelime": kelime, "baslangic": baslangic, "bitis": bitis})
    return sonuc


def sureye_gore_duzelt(kelimeler: list[dict], sure: float) -> list[dict]:
    """Kuralları garanti eder: bitis ≥ baslangic, baslangic azalmaz, bitis ≤ sure. 3 basamak."""
    onceki = 0.0
    for k in kelimeler:
        b = round(min(max(k["baslangic"], onceki), sure), 3)
        k["baslangic"] = b
        k["bitis"] = round(min(max(k["bitis"], b), sure), 3)
        onceki = b
    return kelimeler
