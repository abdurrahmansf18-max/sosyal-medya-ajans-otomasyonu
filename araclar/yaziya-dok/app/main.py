"""yaziya-dok: Sohbet ekranındaki mikrofonun Türkçe konuşmasını yazıya döker (sozlesme/README.md → "Mikrofonla yazma")."""
import threading
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import FastAPI, File, Form, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from . import ses as ses_araci
from .hatalar import AracHatasi
from .model import Model

SURUM = "1.0.0"
TASLAK_ICIN_KONUSMA_SN = 2.0
model = Model()


@asynccontextmanager
async def omur(_: FastAPI):
    model.indirmeyi_baslat()
    dur = threading.Event()

    def bekci() -> None:
        while not dur.wait(30):
            model.bosalt()

    threading.Thread(target=bekci, daemon=True).start()
    yield
    dur.set()


app = FastAPI(title="yaziya-dok", version=SURUM, lifespan=omur)


@app.exception_handler(AracHatasi)
def arac_hatasi(_: Request, e: AracHatasi) -> JSONResponse:
    return JSONResponse({"kod": e.kod, "mesaj": e.mesaj}, status_code=e.http)


@app.exception_handler(RequestValidationError)
def gecersiz_istek(_: Request, e: RequestValidationError) -> JSONResponse:
    alanlar = ", ".join(str(h["loc"][-1]) for h in e.errors())
    return JSONResponse({"kod": "GECERSIZ_ISTEK", "mesaj": f"İstek alanları geçersiz: {alanlar}"}, status_code=422)


@app.get("/saglik")
def saglik() -> dict:
    return {"durum": "ok", "arac": "yaziya-dok", "surum": SURUM, "mod": "sahte" if model.sahte else "yok"}


@app.get("/durum")
def durum() -> dict:
    return model.durum()


@app.post("/hazirla")
def hazirla() -> dict:
    model.hazirla()
    return model.durum()


# `def` uçları iş parçacığı havuzunda çalışır; model çalışırken servis diğer isteklere yanıt verir.
@app.post("/cozumle")
def cozumle(
    ses: Annotated[bytes, File()],
    asama: Annotated[Literal["taslak", "kesin"], Form()],
    onceki: Annotated[str, Form(max_length=400)] = "",
) -> dict:
    ornekler = ses_araci.oku(ses)
    sure = len(ornekler) / ses_araci.HIZ
    aralik = ses_araci.konusmalar(ornekler)
    # Konuşma yoksa model hiç çalışmaz: Whisper sessizlikte cümle uydurabilir. Taslak, ilk kelimeler
    # tamamlanmadan (2 sn konuşma) istenmez: yarım kelimeden çoğunlukla ilgisiz bir cümle çıkıyor.
    konusma_sn = sum(b - a for a, b in aralik)
    yeterli = konusma_sn > 0 if asama == "kesin" else konusma_sn >= TASLAK_ICIN_KONUSMA_SN
    metin = model.coz(ornekler, kesin=asama == "kesin", onceki=onceki) if yeterli else ""
    kesme = ses_araci.kesme_yeri(aralik, sure) if asama == "taslak" else None
    return {"asama": asama, "metin": metin, "sure_sn": round(sure, 2), **({"kesme_sn": kesme} if kesme else {})}
