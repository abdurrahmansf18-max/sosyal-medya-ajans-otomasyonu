"""Testler gerçek modeli indirmez ve çalıştırmaz: Whisper yerine çağrıları kaydeden bir taklit konur."""
import io
import threading
import wave
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import main, model as model_modulu, ses as ses_araci
from app.model import DOSYALAR, SURUM, Model

HIZ = ses_araci.HIZ


def wav(ornekler: np.ndarray, hiz: int = HIZ, kanal: int = 1) -> bytes:
    tampon = io.BytesIO()
    with wave.open(tampon, "wb") as w:
        w.setparams((kanal, 2, hiz, 0, "NONE", ""))
        w.writeframes((np.clip(ornekler, -1, 1) * 32767).astype("<i2").tobytes())
    return tampon.getvalue()


def sessizlik(sn: float) -> np.ndarray:
    return np.zeros(int(sn * HIZ), dtype=np.float32)


class SahteWhisper:
    """`transcribe` çağrılarını tutar; `metinler` sırayla bölüm olarak döner."""

    def __init__(self) -> None:
        self.cagrilar: list[dict] = []
        self.metinler = [(" Bu hafta robotik ağırlıklı olsun.", 0.01)]
        self.guven = -0.2
        self.basladi = threading.Event()
        self.devam = threading.Event()
        self.devam.set()
        self.denetim = lambda: None

    def transcribe(self, ses, **ayar):
        self.cagrilar.append({"sure": len(ses) / HIZ, **ayar})
        self.basladi.set()
        self.devam.wait(5)
        self.denetim()
        return iter([SimpleNamespace(text=m, no_speech_prob=p, avg_logprob=self.guven) for m, p in self.metinler]), None


@pytest.fixture
def ortam(tmp_path: Path, monkeypatch):
    """İndirilmiş görünen model klasörü, taklit Whisper ve HTTP istemcisi."""
    monkeypatch.setenv("MODEL_KLASORU", str(tmp_path))
    monkeypatch.delenv("YAZIYA_DOK_MODU", raising=False)
    model = Model()
    model.klasor.mkdir()
    for d in DOSYALAR:
        (model.klasor / d).touch()
    (model.klasor / f".tamam-{SURUM[:12]}").touch()
    whisper = SahteWhisper()
    kurulan = []
    monkeypatch.setattr(model_modulu, "_Whisper", lambda *a, **k: kurulan.append(k) or whisper)
    monkeypatch.setattr(main, "model", model)
    # Yapay seste konuşma bulunmaz; konuşma aralıkları testte verilir.
    aralik = [(0.2, 2.8)]
    monkeypatch.setattr(ses_araci, "konusmalar", lambda ses: list(aralik))
    with TestClient(main.app) as istemci:
        yield SimpleNamespace(istemci=istemci, model=model, whisper=whisper, aralik=aralik, kurulan=kurulan)


def cozumle(istemci, ses: bytes, asama: str = "kesin", **alanlar):
    return istemci.post("/cozumle", files={"ses": ("ses.wav", ses, "audio/wav")}, data={"asama": asama, **alanlar})
