"""Whisper large-v3: indirme, belleğe alma, boşta kalınca bellekten atma ve sıraya koyma."""
import gc
import re
import logging
import os
import threading
import time
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel

from .hatalar import AracHatasi

kayit = logging.getLogger("uvicorn.error")

# MIT lisanslı; OpenAI'ın whisper-large-v3 ağırlıklarının CTranslate2 biçimi. Sürüm sabittir.
DEPO = "Systran/faster-whisper-large-v3"
SURUM = "edaa852ec7e145841d8ffdb056a99866b5f0a478"
DOSYALAR = ["config.json", "preprocessor_config.json", "tokenizer.json", "vocabulary.json", "model.bin"]
TOPLAM_BAYT = 3_094_000_000

# Şefle konuşmada geçen adlar. Modele "önceki yazı" olarak verilir; bu yazımları tanımasını kolaylaştırır.
SOZLUK = (
    "Şefle sohbet: Instagram Reels videosu, senaryo, seslendirme, altyazı, kurgu, fon müziği, onay, paylaşım takvimi. "
    "Robotik, yapay zekâ, nörobilim, nanoteknoloji, LiDAR, Three.js, n8n, FastWan, LTX, ElevenLabs, Higgsfield, Opus, Sonnet. "
    "Sesler: Emma, Ava, Emel, Ahmet."
)

# Whisper'ın konuşma olmayan yerde uydurduğu, eğitimindeki video altyazılarından kalma kalıplar.
_ALTYAZI_IMZASI = re.compile(r"altyazı\b.*", re.I)
_UYDURMALAR = re.compile(
    r"((bu )?videoyu )?izlediğiniz için (çok )?teşekkür(ler| ederim| ediyorum)"
    r"|abone olmayı( ve beğenmeyi)? unutmayın|bir sonraki videoda görüşmek üzere|kanalıma abone ol(un)?",
    re.I,
)
_UYDURMA_ESIGI = 0.5

# Whisper sesi 30 saniyelik pencerede dinler; kısa seste pencerenin boş kalan kısmı dinlenmez, sesin ardında bu kadar
# pay bırakılır. Çözüm yaklaşık iki kat hızlanır, doğruluk düşmez (README.md → "Ölçümler").
_PENCERE_PAYI_SN = 3


class TaslakBirakildi(Exception):
    """Kesin çözüm beklerken süren taslak yarıda bırakıldı."""


class _Whisper(WhisperModel):
    """Taslak için iki ek: yarıda bırakılabilir ve 30 saniyelik pencerenin boş kalan kısmını dinlemez."""

    denetim = staticmethod(lambda: None)
    pencere: int | None = None  # 10 ms'lik kare sayısı

    def encode(self, features):
        self.denetim()
        sonuc = super().encode(features[..., : self.pencere])
        self.denetim()
        return sonuc


def _is_parcacigi() -> int:
    istenen = int(os.environ.get("YAZIYA_DOK_IS_PARCACIGI") or 0)
    if istenen > 0:
        return istenen
    cekirdek = os.cpu_count() or 4
    return max(min(8, cekirdek // 2), min(4, cekirdek))


class Model:
    """Aynı anda tek çözüm yapılır. Kesin çözüm sıra bekler; taslak beklemez ve kesin çözüme yol verir."""

    def __init__(self) -> None:
        self.klasor = Path(os.environ.get("MODEL_KLASORU", "/modeller")) / "whisper-large-v3"
        self.sahte = os.environ.get("YAZIYA_DOK_MODU") == "sahte"
        self._bosta_sn = float(os.environ.get("YAZIYA_DOK_BOSTA_DK") or 10) * 60
        self._model: _Whisper | None = None
        self._sira = threading.Lock()
        self._bekleyen_kesin = 0
        self._son_kullanim = 0.0
        self._indirme_kilidi = threading.Lock()
        self._indiren: threading.Thread | None = None
        self._indirme_hatasi: str | None = None

    # --- indirme ---

    @property
    def _isaret(self) -> Path:
        """Bu sürüm tamamen indiyse var olan dosya; varsa internete hiç bakılmaz."""
        return self.klasor / f".tamam-{SURUM[:12]}"

    def durum(self) -> dict:
        if self.sahte or self._isaret.is_file():
            return {"model": "hazir"}
        if self._indiren and self._indiren.is_alive():
            inen = sum(d.stat().st_size for d in self.klasor.rglob("*") if d.is_file())
            return {"model": "indiriliyor", "ilerleme": round(min(inen / TOPLAM_BAYT, 0.99), 2)}
        return {"model": "yok", **({"mesaj": self._indirme_hatasi} if self._indirme_hatasi else {})}

    def indirmeyi_baslat(self) -> None:
        with self._indirme_kilidi:
            if self.durum()["model"] != "yok":
                return
            self._indirme_hatasi = None
            self._indiren = threading.Thread(target=self._indir, daemon=True)
            self._indiren.start()

    def _indir(self) -> None:
        from huggingface_hub import snapshot_download

        try:
            self.klasor.mkdir(parents=True, exist_ok=True)
            snapshot_download(DEPO, revision=SURUM, local_dir=self.klasor, allow_patterns=DOSYALAR)
            eksik = [d for d in DOSYALAR if not (self.klasor / d).is_file()]
            if eksik:
                raise RuntimeError(f"eksik dosya: {', '.join(eksik)}")
            self._isaret.touch()
            kayit.info("Konuşma tanıma modeli indirildi.")
        except Exception as e:  # ağ, disk, Hugging Face: hepsi aynı sonuca çıkar, kişi yeniden dener
            kayit.warning("Konuşma tanıma modeli indirilemedi: %s", e)
            self._indirme_hatasi = "Konuşma tanıma modeli indirilemedi. İnternet bağlantısını ve boş disk alanını (4 GB) denetleyin."

    # --- bellek ---

    def hazirla(self) -> None:
        """Mikrofon açılınca çağrılır: model, ilk sözler söylenirken belleğe alınır."""
        self.indirmeyi_baslat()
        if self.durum()["model"] != "hazir" or self.sahte or not self._sira.acquire(blocking=False):
            return

        def isit() -> None:
            try:
                self._yukle()
            except Exception:
                kayit.exception("Model belleğe alınamadı")
            finally:
                self._sira.release()

        threading.Thread(target=isit, daemon=True).start()

    def _yukle(self) -> _Whisper:
        self._son_kullanim = time.monotonic()
        if self._model is None:
            bas = time.monotonic()
            self._model = _Whisper(str(self.klasor), device="cpu", compute_type="int8", cpu_threads=_is_parcacigi())
            kayit.info("Model belleğe alındı (%.1f sn, %d iş parçacığı).", time.monotonic() - bas, _is_parcacigi())
        return self._model

    def bosalt(self) -> None:
        """Bir süredir kullanılmıyorsa ~1,7 GB belleği video üretimine geri verir."""
        if self._model is None or time.monotonic() - self._son_kullanim < self._bosta_sn or not self._sira.acquire(blocking=False):
            return
        try:
            self._model = None
            gc.collect()
            kayit.info("Model bellekten atıldı (kullanılmıyor).")
        finally:
            self._sira.release()

    # --- çözüm ---

    def coz(self, ses: np.ndarray, *, kesin: bool, onceki: str = "") -> str:
        if self.durum()["model"] != "hazir":
            self.indirmeyi_baslat()
            raise AracHatasi(503, "MODEL_HAZIR_DEGIL", "Konuşma tanıma modeli henüz hazır değil.")
        if kesin:
            self._bekleyen_kesin += 1
            try:
                self._sira.acquire()
            finally:
                self._bekleyen_kesin -= 1
        elif not self._sira.acquire(blocking=False):
            raise AracHatasi(409, "MESGUL", "Önceki ses hâlâ yazıya dökülüyor.")
        try:
            return self._calistir(ses, kesin, onceki)
        except TaslakBirakildi:
            raise AracHatasi(409, "MESGUL", "Taslak, kesin yazı için bırakıldı.") from None
        finally:
            self._son_kullanim = time.monotonic()
            self._sira.release()

    def _calistir(self, ses: np.ndarray, kesin: bool, onceki: str) -> str:
        if self.sahte:
            return "Sahte modda yazıya döküldü." if kesin else "Sahte modda"

        def denetim() -> None:
            if not kesin and self._bekleyen_kesin:
                raise TaslakBirakildi

        model = self._yukle()
        model.denetim = denetim
        # Çift sayı: kodlayıcı kareleri ikişer ikişer birleştirir. 27 saniyeden uzun seste pencerenin tamamı kullanılır.
        model.pencere = min(3000, (len(ses) * 50 // 16_000 + _PENCERE_PAYI_SN * 50) * 2)
        bolumler, _ = model.transcribe(
            ses,
            language="tr",
            beam_size=5 if kesin else 1,
            # Model emin olamazsa daha yüksek "sıcaklıkla" yeniden dener. Taslakta bu, yarım kalmış bir kelimede
            # bir çözümü dakikalara uzatabiliyordu; taslak tek denemede kalır, kesin yazı en çok üç kez dener.
            temperature=(0.0, 0.2, 0.4) if kesin else 0.0,
            # Saniyede ~7 parça konuşulur; taslakta modelin kendini tekrarlayıp uzaması burada kesilir.
            max_new_tokens=None if kesin else min(440, 16 + int(len(ses) / 16_000 * 12)),
            initial_prompt=f"{SOZLUK} {onceki}".strip(),
            condition_on_previous_text=False,
            vad_filter=True,
            # 30 saniyeyi aşan seste zaman damgası gerekir: pencere, sözün ortasından değil cümle sonundan kayar.
            without_timestamps=len(ses) <= 29 * 16_000,
        )
        parcalar = []
        for b in bolumler:
            denetim()
            yalin = b.text.strip().strip(".!… ").replace("İ", "i").lower()
            # Taslakta kalıp hiç gösterilmez (yarım kalan kelimede uydurulabiliyor); kesin yazıda yalnızca model emin değilse atılır.
            supheli = not kesin or b.no_speech_prob > _UYDURMA_ESIGI or b.avg_logprob < -1
            if _ALTYAZI_IMZASI.fullmatch(yalin) or (_UYDURMALAR.fullmatch(yalin) and supheli):
                continue
            parcalar.append(b.text.strip())
        return " ".join(p for p in parcalar if p)
