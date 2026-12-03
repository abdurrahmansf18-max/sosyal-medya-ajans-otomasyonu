"""Önceki uzak sonucu doğrular ve kopyalar. Ağ/üretim çağrısı içermez."""
import hashlib
import json
from pathlib import Path

from PIL import Image
from app.core import dogrula

root = Path("/app/veri")
source = root / "calistirmalar/2026-12-04-1/sahneler/sahne-3-uzak.png"
meta = Path(str(source) + ".json")
original = meta.read_bytes()
data = source.read_bytes()
digest = hashlib.sha256(data).hexdigest()
assert digest == "455db302998e3b7cae85842aed8102d6a45d401c469e4a86f820f4e3a9d8b71f"
assert len(data) == 1700136
with Image.open(source) as image:
    assert image.format == "PNG" and image.size == (1080, 1920)
    image.verify()
metadata = json.loads(original)
dogrula("gorsel-sonucu", metadata)
assert metadata["dosya"] == "sahneler/sahne-3-uzak.png"
assert metadata["uretim_suresi_sn"] == 3.329
job = json.loads((root / "b4-kanit/uzak-is-durumu.json").read_text())
dogrula("is-durumu", job)
assert job["durum"] == "tamamlandi" and job["sonuc"] == metadata
destination = root / "b4-kanit/lider-denetimi/uzak-pr"
assert not destination.exists(), "Eski kanıtın üzerine yazılmaz"
(destination / "sahneler").mkdir(parents=True)
(destination / "ozgun").mkdir()
(destination / "ozgun/sahne-3-uzak.png.json").write_bytes(original)
(destination / "sahneler/sahne-3.png").write_bytes(data)
adapted = dict(metadata, dosya="sahneler/sahne-3.png")
dogrula("gorsel-sonucu", adapted)
(destination / "sahneler/sahne-3.png.json").write_text(json.dumps(adapted, ensure_ascii=False, indent=2), encoding="utf-8")
report = dict(yeni_uretim=False, islem="baytları değiştirmeden kopyalama; metadata dosya alanı uyarlama",
              kaynak=str(source), sha256=digest, bayt=len(data), format="PNG", boyut=[1080,1920],
              oran="9:16", uretim_suresi_sn=3.329, kaynak_is_id=job["is_id"],
              kaynak_baslangic=job["baslangic"], kaynak_bitis=job["bitis"], ozgun_metadata_sha256=hashlib.sha256(original).hexdigest(),
              sonuc_semasi="geçti", dosya=adapted["dosya"])
assert source.read_bytes() == data and meta.read_bytes() == original
assert (destination / adapted["dosya"]).read_bytes() == data
(destination / "butunluk.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(report, ensure_ascii=False, indent=2))
