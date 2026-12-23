import numpy as np
import pytest

from app import ses
from app.hatalar import AracHatasi

from .conftest import HIZ, sessizlik, wav


def test_wav_ornekleri_olcegiyle_okunur():
    assert np.allclose(ses.oku(wav(np.array([0.0, 0.5, -0.5], dtype=np.float32))), [0, 0.5, -0.5], atol=1e-4)


@pytest.mark.parametrize(("veri", "kod"), [
    (b"webm degil", "SES_OKUNAMADI"),
    (b"", "SES_OKUNAMADI"),
    (wav(sessizlik(1), hiz=48_000), "SES_OKUNAMADI"),
    (wav(sessizlik(1), kanal=2), "SES_OKUNAMADI"),
    (wav(sessizlik(ses.AZAMI_SN + 1)), "SES_UZUN"),
])
def test_uygun_olmayan_ses_reddedilir(veri, kod):
    with pytest.raises(AracHatasi) as h:
        ses.oku(veri)
    assert (h.value.kod, h.value.http) == (kod, 422)


def test_sessizlikte_ve_hisirtida_konusma_bulunmaz():
    """Gerçek ses algılayıcıyla: konuşma yoksa Whisper hiç çalıştırılmaz, uydurma cümle yazamaz."""
    assert ses.konusmalar(sessizlik(3)) == []
    hisirti = np.random.default_rng(0).normal(0, 0.01, 3 * HIZ).astype(np.float32)
    assert ses.konusmalar(hisirti) == []


def test_kisa_bolum_kesilmez():
    assert ses.kesme_yeri([(0, 5), (6, 9)], 9.9) is None


def test_uzun_bolum_son_duraklamanin_ortasindan_kesilir():
    assert ses.kesme_yeri([(0, 8), (9, 13), (14, 16)], 16) == 13.5
    # Konuşmacı şu an susuyorsa kesme yeri oradadır.
    assert ses.kesme_yeri([(0, 8), (9, 15)], 16) == 15.5


def test_duraklamasiz_ya_da_yalnizca_basta_duraklayan_konusma_kesilmez():
    assert ses.kesme_yeri([(0, 20)], 20) is None
    assert ses.kesme_yeri([(0, 1), (2, 20)], 20.1) is None
