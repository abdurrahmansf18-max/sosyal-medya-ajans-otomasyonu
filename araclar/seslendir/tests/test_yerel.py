"""Yerel ses (Yazgı): hizalama, yeniden deneme, hız ve edge-tts yedeği. Modeller taklit edilir."""
import io
import itertools

import av
import numpy as np
import pytest

from app import hizalama, sema, seslendirme, yerel
from app.hatalar import AracHatasi
from app.kelimeler import TIK, eslestir
from tests.conftest import is_bitir

HARFLER = {h: i for i, h in enumerate("_abcçdefgğhıijklmnoöprsştuüvyz|")}
BOS = HARFLER["_"]
KARE = 0.02


def olasilik(kareler: list[int]) -> np.ndarray:
    logp = np.full((len(kareler), len(HARFLER)), -9.0)
    logp[np.arange(len(kareler)), kareler] = -0.01
    return logp


def soyle(kelimeler: list[tuple[str, float]], sure: float) -> np.ndarray:
    """Her harfi 40 ms aralıkla işaretleyen kusursuz tanıyıcı çıktısı."""
    kareler = [BOS] * round(sure / KARE)
    for kelime, bas in kelimeler:
        for i, h in enumerate(kelime):
            kareler[round(bas / KARE) + 2 * i] = HARFLER[h]
    return olasilik(kareler)


# ---------- Hizalama ----------

def test_hizalama_en_olasi_yolu_bulur():
    """Bütün yolları deneyen kaba kuvvetle aynı puan (yinelenen harf dahil)."""
    rng = np.random.default_rng(0)
    for hedef in ([1, 2, 2], [1, 2, 1], [3]):
        for _ in range(10):
            logp = np.log(rng.dirichlet(np.ones(4), 7))
            en_iyi = max(sum(logp[t, x] for t, x in enumerate(yol)) for yol in itertools.product(range(4), repeat=7)
                         if [k for k, _ in itertools.groupby(yol) if k] == hedef)
            yol = [0] * 7
            for (a, b), h in zip(hizalama.hizala(logp, hedef, 0), hedef):
                yol[a:b + 1] = [h] * (b - a + 1)
            assert sum(logp[t, x] for t, x in enumerate(yol)) == pytest.approx(en_iyi)


def test_kelime_sinirlari_metindeki_kelimelerle_ayni():
    metin = "Kâğıt Ay'ı geçer; 42 kat, değil mi?"
    logp = soyle([("kağıt", 0.5), ("ayı", 0.8), ("geçer", 1.4), ("kat", 2.4), ("değil", 2.8), ("mi", 3.2)], 4.0)
    sinirlar = hizalama.kelime_sinirlari(metin, logp, HARFLER, BOS, 4.0)
    kelimeler = eslestir(metin, sinirlar)
    assert [k["kelime"] for k in kelimeler] == ["Kâğıt", "Ay'ı", "geçer", "42", "kat", "değil", "mi"]
    assert kelimeler[0]["baslangic"] == pytest.approx(0.5 - hizalama.ONCE, abs=KARE)
    assert kelimeler[1]["baslangic"] == pytest.approx(0.8 - hizalama.ONCE, abs=KARE)
    assert kelimeler[0]["bitis"] == pytest.approx(kelimeler[1]["baslangic"])  # bitişik kelimeler arasında boşluk yok
    assert kelimeler[4]["baslangic"] - kelimeler[2]["bitis"] > 0.5           # duraklama korunur
    for onceki, k in zip(kelimeler, kelimeler[1:]):
        assert k["baslangic"] >= onceki["baslangic"] and k["bitis"] >= k["baslangic"]
    assert kelimeler[-1]["bitis"] <= 4.0


def test_uzun_metin_hizalanir():
    """Geri izleme int8 dizisinden okunur; uzun metinde durum sayısı 127'yi aşar (taşma hatası olmamalı)."""
    kelimeler = ["kâğıt", "katlanır", "kalınlık", "iki", "katına", "çıkar"] * 6
    zamanlar = [(sade, 0.3 + i * 0.6) for i, sade in enumerate(k.replace("â", "a") for k in kelimeler)]
    logp = soyle(zamanlar, 0.6 * len(kelimeler) + 1)
    metin = " ".join(kelimeler) + "."
    sinirlar = hizalama.kelime_sinirlari(metin, logp, HARFLER, BOS, logp.shape[0] * KARE)
    baslangiclar = [b / TIK for _, b, _ in sinirlar]
    assert baslangiclar == pytest.approx([z - hizalama.ONCE for _, z in zamanlar], abs=KARE)


def test_harf_hatasi_atlanan_kelimeyi_gorur():
    tam = soyle([("güneş", 0.2), ("doğar", 0.8)], 1.5)
    eksik = soyle([("güneş", 0.2)], 1.5)
    assert hizalama.harf_hatasi("Güneş doğar.", tam, HARFLER, BOS) == 0
    assert hizalama.harf_hatasi("Güneş doğar.", eksik, HARFLER, BOS) == 0.5


def test_ses_metinden_kisaysa_hata():
    with pytest.raises(ValueError):
        hizalama.hizala(olasilik([BOS] * 3), [1, 2, 2], BOS)


# ---------- Üretim ----------

METIN = "Güneş doğar."
IYI = soyle([("güneş", 0.5), ("doğar", 1.0)], 2.0)
KOTU = soyle([("güneş", 0.5)], 2.0)


def modeller(monkeypatch, sonuclar: list[np.ndarray]) -> list[tuple]:
    cagrilar = []

    def konus(metin, ses, tohum):
        cagrilar.append((metin, ses, tohum))
        t = np.arange(yerel.ORNEKLEME * 2) / yerel.ORNEKLEME
        return (0.2 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)

    monkeypatch.setattr(yerel, "_yukle", lambda: (konus, lambda dalga: sonuclar[len(cagrilar) - 1], HARFLER, BOS))
    return cagrilar


def test_ilk_iyi_deneme_alinir(monkeypatch):
    cagrilar = modeller(monkeypatch, [KOTU, IYI, IYI])
    mp3, sinirlar = yerel.seslendir(METIN, "yazgi", "+0%")
    assert [c[2] for c in cagrilar] == [0, 1]
    assert [k for k, _, _ in sinirlar] == ["Güneş", "doğar"]
    with av.open(io.BytesIO(mp3)) as kap:
        akis = kap.streams.audio[0]
        assert akis.codec_context.name.startswith("mp3") and akis.rate == yerel.ORNEKLEME
        assert sum(k.samples for k in kap.decode(akis)) / akis.rate == pytest.approx(2.0, abs=0.06)


def test_hic_deneme_iyi_degilse_hata(monkeypatch):
    cagrilar = modeller(monkeypatch, [KOTU] * yerel.DENEME)
    with pytest.raises(AracHatasi) as e:
        yerel.seslendir(METIN, "yazgi", "+0%")
    assert e.value.kod == "SESLENDIRME_HATASI" and len(cagrilar) == yerel.DENEME


@pytest.mark.parametrize("hiz,tempo", [("+8%", 1.08), ("-10%", 0.9)])
def test_hiz_sureyi_degistirir(monkeypatch, hiz, tempo):
    modeller(monkeypatch, [IYI])
    mp3, _ = yerel.seslendir(METIN, "yazgi", hiz)
    with av.open(io.BytesIO(mp3)) as kap:
        assert sum(k.samples for k in kap.decode(audio=0)) / yerel.ORNEKLEME == pytest.approx(2.0 / tempo, abs=0.08)


# ---------- Servis ----------

def test_yazgi_edge_tts_saglayicisiyla_yerelde_uretilir(ortam, istemci, ornek_istek, sahte_edge_tts, monkeypatch):
    ortam("edge-tts")
    modeller(monkeypatch, [IYI])
    durum = is_bitir(istemci, {**ornek_istek, "metin": METIN, "ses": "yazgi", "hiz": "+0%"})
    assert durum["durum"] == "tamamlandi", durum.get("hata")
    sonuc = durum["sonuc"]
    assert sema.dogrula("ses-sonucu", sonuc) == []
    assert sonuc["saglayici"] == "cevrimdisi" and "yedek" not in sonuc
    assert [k["kelime"] for k in sonuc["kelimeler"]] == ["Güneş", "doğar"]
    assert sahte_edge_tts == {}  # metin internete gönderilmedi


def test_yerel_ses_uretilemezse_edge_tts(ortam, istemci, ornek_istek, sahte_edge_tts, monkeypatch):
    ortam("edge-tts")
    monkeypatch.setenv("SES_MODELLERI", "/olmayan-klasor")
    durum = is_bitir(istemci, {**ornek_istek, "ses": "yazgi"})
    assert durum["durum"] == "tamamlandi", durum.get("hata")
    assert sahte_edge_tts["ses"] == seslendirme.YEREL_YEDEGI
    sonuc = durum["sonuc"]
    assert sonuc["saglayici"] == "edge-tts" and sonuc["yedek"]["istenen"] == "cevrimdisi"
    assert sema.dogrula("ses-sonucu", sonuc) == []


def test_elevenlabs_yoksa_istenen_ses_yazgi_ise_yerelde_uretilir(ortam, istemci, ornek_istek, monkeypatch):
    ortam("elevenlabs")
    modeller(monkeypatch, [IYI])
    sonuc = is_bitir(istemci, {**ornek_istek, "metin": METIN, "ses": "yazgi", "hiz": "+0%"})["sonuc"]
    assert sonuc["saglayici"] == "cevrimdisi" and sonuc["yedek"]["istenen"] == "elevenlabs"
