"""Tek süreç, tek FIFO işçisi; HTTP döngüsünü engellemeyen üretim."""
import asyncio
import copy
import json
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from jsonschema import ValidationError

from app import generation
from app.core import AracHatasi, dogrula, ayar_oku, json_yukle
from app.providers import higgsfield


def simdi():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def hata(status, kod, mesaj):
    return JSONResponse({"kod": kod, "mesaj": mesaj}, status_code=status)


async def isci(app):
    while True:
        kimlik, istek, mod = await app.state.kuyruk.get()
        kayit = app.state.isler[kimlik]
        kayit.update(durum="calisiyor", baslangic=simdi(), ilerleme=0.05)
        loop = asyncio.get_running_loop()

        def ilerle(deger):
            loop.call_soon_threadsafe(kayit.update, {"ilerleme": deger})

        try:
            if isinstance(mod, AracHatasi):
                raise mod
            sonuc = await asyncio.to_thread(generation.uret, istek, mod, ilerle)
            kayit.update(durum="tamamlandi", ilerleme=1, sonuc=sonuc)
        except AracHatasi as e:
            kayit.update(durum="hata", hata={"kod": e.kod, "mesaj": e.mesaj})
        except Exception:
            # Dış servis yanıtı/istisnası sır içerebilir; istemciye veya loga basılmaz.
            kayit.update(durum="hata", hata={"kod": "BEKLENMEYEN_HATA", "mesaj": "Üretim sırasında beklenmeyen bir hata oluştu."})
        finally:
            kayit["bitis"] = simdi()
            app.state.kuyruk.task_done()


@asynccontextmanager
async def omur(app):
    app.state.isler = {}
    app.state.kuyruk = asyncio.Queue(maxsize=128)
    gorev = asyncio.create_task(isci(app))
    yield
    await app.state.kuyruk.join()
    gorev.cancel()
    try:
        await gorev
    except asyncio.CancelledError:
        pass


app = FastAPI(title="wan-uret", version="1.0.0", lifespan=omur)


@app.get("/saglik")
async def saglik():
    try:
        return {"durum": "ok", "arac": "wan-uret", "surum": "1.0.0", "mod": ayar_oku()["mod"]}
    except AracHatasi as e:
        return hata(503, e.kod, e.mesaj)


@app.get("/baglanti")
def baglanti():
    return higgsfield.baglanti()


@app.post("/baglanti/test")
def baglanti_testi():  # eşzamanlı uç: FastAPI iş parçacığında çalıştırır, kuyruğu engellemez
    try:
        return higgsfield.baglanti_testi(ayar_oku())
    except AracHatasi as e:
        return hata(503, e.kod, e.mesaj)


@app.post("/isler")
async def baslat(request: Request):
    try:
        govde = json_yukle(await request.body())
        dogrula("wan-uret-istegi", govde)
    except (ValueError, UnicodeDecodeError, ValidationError):
        return hata(422, "GECERSIZ_ISTEK", "İstek geçerli JSON olmalı ve wan-uret-istegi şemasına uymalı.")
    # Kuyrukta beklerken ayar değişirse kabul edilen işin modu değişmez.
    try:
        ayar_modu = ayar_oku(govde["calistirma_klasoru"])  # explicit override olsa da ayarlar her işte okunur
        mod = dict(ayar_modu, mod=govde.get("mod", ayar_modu["mod"]))
    except AracHatasi as e:
        mod = e
    if app.state.kuyruk.full():
        return hata(503, "KUYRUK_DOLU", "İş kuyruğu dolu; daha sonra deneyin.")
    kimlik = "is-" + uuid.uuid4().hex
    app.state.isler[kimlik] = {"is_id": kimlik, "arac": "wan-uret", "durum": "bekliyor", "ilerleme": 0}
    app.state.kuyruk.put_nowait((kimlik, govde, mod))
    return JSONResponse({"is_id": kimlik, "durum": "bekliyor"}, status_code=202)


@app.get("/isler/{is_id}")
async def getir(is_id: str):
    if is_id not in app.state.isler:
        return hata(404, "IS_BULUNAMADI", "İş kimliği bulunamadı.")
    return copy.deepcopy(app.state.isler[is_id])
