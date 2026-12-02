"""İş başlat → durumunu sor → sonucu al. İşler bellekte tutulur (servis yeniden başlarsa silinir)."""
import asyncio
import logging
import uuid
from datetime import datetime, timezone

from .hatalar import AracHatasi
from .seslendirme import seslendir

log = logging.getLogger("seslendir")

ISLER: dict[str, dict] = {}
_gorevler: set[asyncio.Task] = set()  # görevlerin çöp toplayıcıya gitmemesi için


def _simdi() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def baslat(istek: dict) -> dict:
    is_id = "is-" + uuid.uuid4().hex[:12]
    ISLER[is_id] = {"is_id": is_id, "arac": "seslendir", "durum": "bekliyor", "ilerleme": 0}
    gorev = asyncio.get_running_loop().create_task(_calistir(ISLER[is_id], istek))
    _gorevler.add(gorev)
    gorev.add_done_callback(_gorevler.discard)
    return {"is_id": is_id, "durum": "bekliyor"}


def getir(is_id: str) -> dict | None:
    kayit = ISLER.get(is_id)
    return dict(kayit) if kayit else None


async def _calistir(kayit: dict, istek: dict) -> None:
    kayit.update(durum="calisiyor", baslangic=_simdi(), ilerleme=0.1)
    try:
        sonuc = await seslendir(istek)
    except AracHatasi as e:
        log.warning("iş %s hata: %s", kayit["is_id"], e.kod)
        kayit.update(durum="hata", bitis=_simdi(), hata={"kod": e.kod, "mesaj": e.mesaj})
    except Exception as e:  # beklenmeyen hata servisi çökertmez
        log.exception("iş %s beklenmeyen hata", kayit["is_id"])
        kayit.update(durum="hata", bitis=_simdi(),
                     hata={"kod": "BEKLENMEYEN_HATA", "mesaj": f"{type(e).__name__}: {e}"})
    else:
        kayit.update(durum="tamamlandi", ilerleme=1, bitis=_simdi(), sonuc=sonuc)
