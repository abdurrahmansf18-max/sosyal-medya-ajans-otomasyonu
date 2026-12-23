"""seslendir: Türkçe seslendirme ve kelime zamanlamaları (sozlesme/README.md → "Araçların ortak HTTP API'si")."""
import json
import logging

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from . import ayarlar, elevenlabs, isler, sema
from .hatalar import GECERSIZ_ISTEK_HTTP

SURUM = "1.0.0"

app = FastAPI(title="seslendir", version=SURUM)

# uvicorn yalnızca kendi günlükçülerini ayarlar; bu olmadan yerel sesin deneme satırları
# (tohum, harf hatası) konteyner günlüğüne düşmez.
_gunluk = logging.getLogger("seslendir")
if not _gunluk.handlers:
    _el = logging.StreamHandler()
    _el.setFormatter(logging.Formatter("%(levelname)s:     %(message)s"))
    _gunluk.addHandler(_el)
    _gunluk.setLevel(logging.INFO)
    _gunluk.propagate = False


def _hata(http_kodu: int, kod: str, mesaj: str) -> JSONResponse:
    return JSONResponse({"kod": kod, "mesaj": mesaj}, status_code=http_kodu)


@app.get("/saglik")
def saglik() -> dict:
    return {"durum": "ok", "arac": "seslendir", "surum": SURUM, "mod": ayarlar.saglik_modu()}


@app.get("/baglanti")
def baglanti() -> dict:
    return elevenlabs.baglanti()


@app.post("/baglanti/test")
async def baglanti_testi() -> dict:
    return await elevenlabs.baglanti_testi()


@app.post("/isler")
async def is_baslat(request: Request) -> JSONResponse:
    try:
        govde = json.loads(await request.body())
    except ValueError:
        return _hata(GECERSIZ_ISTEK_HTTP, "GECERSIZ_ISTEK", "İstek gövdesi geçerli bir JSON değil.")
    hatalar = sema.dogrula("seslendir-istegi", govde)
    if hatalar:
        return _hata(GECERSIZ_ISTEK_HTTP, "GECERSIZ_ISTEK",
                     "İstek seslendir-istegi şemasına uymuyor: " + "; ".join(hatalar))
    return JSONResponse(isler.baslat(govde), status_code=202)


@app.get("/isler/{is_id}")
def is_durumu(is_id: str) -> JSONResponse:
    kayit = isler.getir(is_id)
    if kayit is None:
        return _hata(404, "IS_BULUNAMADI", f"{is_id} kimlikli iş bulunamadı.")
    return JSONResponse(kayit)
