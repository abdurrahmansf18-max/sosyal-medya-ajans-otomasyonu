"""Kelime eşleştirme: noktalama, Türkçe harfler, bölünen/birleşen sınırlar, eşleşmeme."""
import pytest

from app.hatalar import AracHatasi
from app.kelimeler import TIK, eslestir, metin_kelimeleri, sureye_gore_duzelt


def s(yazi, bas, bit):
    return (yazi, round(bas * TIK), round((bit - bas) * TIK))


def test_noktalama_atilir_turkce_harfler_korunur():
    assert metin_kelimeleri("Sırrı dişli oranında: küçük — İğne, güçlü.") == [
        "Sırrı", "dişli", "oranında", "küçük", "İğne", "güçlü"]


def test_ornek_metin_35_kelime():
    from tests.conftest import ornekler
    metin = (ornekler() / "metin.txt").read_text(encoding="utf-8")
    k = metin_kelimeleri(metin)
    assert len(k) == 35 and k[0] == "Bu" and k[-1] == "eder"


def test_birebir_eslesme_kelimeleri_metinden_alir():
    sonuc = eslestir("Bu, robot.", [s("Bu", 0.1, 0.2), s("robot", 0.25, 0.5)])
    assert sonuc == [{"kelime": "Bu", "baslangic": 0.1, "bitis": 0.2},
                     {"kelime": "robot", "baslangic": 0.25, "bitis": 0.5}]


def test_servis_kelimeyi_bolerse_zamanlar_birlesir():
    sonuc = eslestir("dişliyi döndür", [s("diş", 0.0, 0.2), s("liyi", 0.2, 0.5), s("döndür", 0.6, 0.9)])
    assert [k["kelime"] for k in sonuc] == ["dişliyi", "döndür"]
    assert sonuc[0]["baslangic"] == 0.0 and sonuc[0]["bitis"] == 0.5


def test_servis_kelimeleri_birlestirirse_ayni_zaman_paylasilir():
    sonuc = eslestir("on beş", [s("onbeş", 1.0, 1.6)])
    assert [(k["kelime"], k["baslangic"], k["bitis"]) for k in sonuc] == [("on", 1.0, 1.6), ("beş", 1.0, 1.6)]


def test_buyuk_i_ve_kucuk_harf_farki_eslesir():
    assert eslestir("İSTANBUL ılık", [s("İstanbul", 0, 1), s("ILIK", 1, 2)])[0]["kelime"] == "İSTANBUL"


def test_eslesmeyen_sinirlar_hata_verir_uydurmaz():
    with pytest.raises(AracHatasi) as e:
        eslestir("Bu robot kol", [s("Bu", 0, 0.1), s("robot", 0.1, 0.4)])
    assert e.value.kod == "KELIME_ESLESMEDI"


def test_sureye_gore_duzelt_kurallari():
    k = [{"kelime": "a", "baslangic": 0.5, "bitis": 0.4},
         {"kelime": "b", "baslangic": 0.3, "bitis": 0.9},
         {"kelime": "c", "baslangic": 1.0, "bitis": 2.5}]
    sonuc = sureye_gore_duzelt(k, 2.0)
    assert sonuc[0] == {"kelime": "a", "baslangic": 0.5, "bitis": 0.5}
    assert sonuc[1]["baslangic"] == 0.5          # azalmaz
    assert sonuc[2]["bitis"] == 2.0              # süreyi aşmaz
