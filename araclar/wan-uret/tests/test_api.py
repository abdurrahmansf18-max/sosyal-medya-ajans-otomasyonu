import hashlib
import json
import os
import threading
import time
from pathlib import Path

import pytest
from app import generation, media
from app.core import AracHatasi, atomik_yaz, dogrula, sozlesme
from conftest import bitir, bekle

def test_sahte_sha_ffprobe_sonuc(client, istek):
    health = client.get("/saglik").json()
    dogrula("saglik", health)
    assert health["mod"] == "sahte" and health["arac"] == "wan-uret"
    kayit = bitir(client, istek)
    assert kayit["durum"] == "tamamlandi", kayit
    sonuc = kayit["sonuc"]
    dogrula("video-sonucu", sonuc)
    hedef = Path(istek["calistirma_klasoru"]) / istek["cikti_dosyasi"]
    ornek = sozlesme() / "ornekler/calistirma/2026-12-04-1/sahneler/sahne-1.mp4"
    assert hashlib.sha256(hedef.read_bytes()).digest() == hashlib.sha256(ornek.read_bytes()).digest()
    meta = media.olc(hedef)
    assert meta == media.olc(ornek)
    assert (sonuc["genislik"], sonuc["yukseklik"], sonuc["fps"]) == (704, 1280, 24)
    assert abs(sonuc["sure"] - meta["sure"]) < 0.1
    assert sonuc["uretici"] == "sahte"
    assert json.loads(Path(str(hedef) + ".json").read_text()) == sonuc
    assert not list(hedef.parent.glob(".*.tmp"))

@pytest.mark.parametrize("govde", [{}, [], None, {"istem_en": "x"}])
def test_422(client, govde):
    before = len(client.app.state.isler)
    r = client.post("/isler", json=govde)
    assert r.status_code == 422 and r.json()["kod"] == "GECERSIZ_ISTEK"
    assert len(client.app.state.isler) == before

@pytest.mark.parametrize("degisim", [{"genislik":1080}, {"yukseklik":720}, {"sure":0}, {"sure":6}, {"tohum":-1}, {"extra":True}])
def test_422_sema(client, istek, degisim):
    assert client.post("/isler", json=dict(istek, **degisim)).status_code == 422

@pytest.mark.parametrize("data", [b"{", b"\xff", b"NaN"])
def test_bozuk_json(client, data):
    assert client.post("/isler", content=data).status_code == 422

def test_404(client):
    r = client.get("/isler/yok")
    assert r.status_code == 404 and r.json()["kod"] == "IS_BULUNAMADI"

def test_mod_ayar_yenileme_override(client, istek, ortam):
    ortam("uzak")
    assert client.get("/saglik").json()["mod"] == "uzak"
    assert bitir(client, istek)["hata"]["kod"] == "HF_TOKEN_YOK"
    assert bitir(client, dict(istek, mod="sahte"))["sonuc"]["uretici"] == "sahte"
    ortam("sahte")
    assert client.get("/saglik").json()["mod"] == "sahte"
    assert bitir(client, istek)["durum"] == "tamamlandi"

def test_videoya_ozel_ayar_genel_ayarin_yerine_gecer(client, istek, ortam):
    ortam("uzak")
    ozel = Path(istek["calistirma_klasoru"]) / "ayarlar.json"
    ozel.parent.mkdir(parents=True, exist_ok=True)
    ayar = json.loads(Path("ayarlar.json").read_text("utf-8"))
    ayar["wan_uret"]["mod"] = "sahte"
    ozel.write_text(json.dumps(ayar), "utf-8")
    assert bitir(client, istek)["sonuc"]["uretici"] == "sahte"
    ozel.unlink()  # başka video: genel ayar geçerli
    assert bitir(client, istek)["hata"]["kod"] == "HF_TOKEN_YOK"

def test_yerel_model_secimi_yenilenir(client, istek, ortam, monkeypatch):
    models = []
    def uret(req, ayar, ilerle):
        models.append(ayar["yerel_model"])
        return {}
    monkeypatch.setattr(generation, "uret", uret)
    for model in ("LTX-2.5-Fast", "FastWan2.2-TI2V-5B", "Wan2.2-TI2V-5B"):
        ortam("yerel", model)
        bitir(client, istek)
    assert models == ["LTX-2.5-Fast", "FastWan2.2-TI2V-5B", "Wan2.2-TI2V-5B"]

def test_bozuk_ayar(client, istek):
    Path("ayarlar.json").write_text("{")
    assert client.get("/saglik").status_code == 503
    assert bitir(client, istek)["hata"]["kod"] == "AYARLAR_GECERSIZ"

@pytest.mark.parametrize("alan,yol", [
    ("calistirma_klasoru", "../disari"), ("calistirma_klasoru", "/tmp/disari"),
    ("calistirma_klasoru", "veri/calistirmalar/../../sozlesme"), ("calistirma_klasoru", "veri"),
    ("cikti_dosyasi", "../disari.mp4"), ("cikti_dosyasi", "/tmp/disari.mp4"),
    ("cikti_dosyasi", "C:\\disari.mp4"), ("cikti_dosyasi", "sahneler/../../disari.mp4"),
    ("cikti_dosyasi", "sahneler/a.png"), ("cikti_dosyasi", "veri/calistirmalar/baska/a.mp4"),
    ("baslangic_gorseli", "../disari.png"), ("baslangic_gorseli", "/tmp/a.png"),
    ("baslangic_gorseli", "veri/calistirmalar/baska/a.png"), ("cikti_dosyasi", "a\x00.mp4"),
])
def test_yol_saldirilari(client, istek, alan, yol):
    assert bitir(client, dict(istek, **{alan:yol}))["hata"]["kod"] == "GECERSIZ_YOL"

def test_gorsel_yok(client, istek):
    kayit = bitir(client, dict(istek, baslangic_gorseli="gorsel/yok.png"))
    assert kayit["hata"]["kod"] == "GORSEL_BULUNAMADI"
    assert kayit["hata"]["mesaj"] and kayit["bitis"]

def test_sahte_baslangic_gorseli_var(client, istek):
    target = Path(istek["calistirma_klasoru"]) / "gorsel.png"
    target.parent.mkdir(parents=True)
    target.write_bytes((sozlesme() / "ornekler/calistirma/2026-12-04-1/sahneler/sahne-3.png").read_bytes())
    assert bitir(client, dict(istek, baslangic_gorseli="gorsel.png"))["durum"] == "tamamlandi"

@pytest.mark.parametrize("tur", ["klasor", "video", "json", "gorsel"])
def test_symlink(client, istek, tmp_path, tur):
    klasor = Path(istek["calistirma_klasoru"])
    klasor.mkdir(parents=True)
    disari = tmp_path / "disari"
    disari.mkdir()
    if tur == "klasor":
        (klasor / "sahneler").symlink_to(disari, target_is_directory=True)
    else:
        (klasor / "sahneler").mkdir()
        hedef = klasor / istek["cikti_dosyasi"]
        if tur == "json":
            hedef = Path(str(hedef) + ".json")
        if tur == "gorsel":
            hedef = klasor / "gorsel.png"
            istek["baslangic_gorseli"] = "gorsel.png"
        hedef.symlink_to(disari / "hedef")
    assert bitir(client, istek)["hata"]["kod"] == "GECERSIZ_YOL"
    assert not list(disari.iterdir())

def test_veri_onekli_cikti(client, istek):
    istek["cikti_dosyasi"] = istek["calistirma_klasoru"] + "/sahneler/tam.mp4"
    assert bitir(client, istek)["sonuc"]["dosya"] == "sahneler/tam.mp4"

def test_tek_isci_fifo_ara_durum_ilerleme(client, istek, monkeypatch):
    basladi, birak = threading.Event(), threading.Event()
    siralama = []
    def uret(req, ayar, ilerle):
        siralama.append(req["sahne_no"])
        if req["sahne_no"] == 1:
            ilerle(0.4)
            basladi.set()
            assert birak.wait(5)
            raise AracHatasi("TEST_HATA", "Deneme hatası")
        return {}
    monkeypatch.setattr(generation, "uret", uret)
    ilk = client.post("/isler", json=dict(istek, sahne_no=1)).json()["is_id"]
    assert basladi.wait(3)
    try:
        ikinci = client.post("/isler", json=dict(istek, sahne_no=2)).json()["is_id"]
        ucuncu = client.post("/isler", json=dict(istek, sahne_no=3)).json()["is_id"]
        ara = client.get("/isler/" + ilk).json()
        dogrula("is-durumu", ara)
        assert ara["durum"] == "calisiyor" and ara["ilerleme"] == 0.4
        assert client.get("/isler/" + ikinci).json()["durum"] == "bekliyor"
        assert client.get("/saglik").status_code == 200
        assert siralama == [1]
    finally:
        birak.set()
    assert bekle(client, ilk)["durum"] == "hata"
    assert bekle(client, ikinci)["durum"] == bekle(client, ucuncu)["durum"] == "tamamlandi"
    assert siralama == [1,2,3]

def test_beklenmeyen_hata_sizdirmaz(client, istek, monkeypatch):
    def fail(*args):
        raise RuntimeError("secret-token")
    monkeypatch.setattr(generation, "uret", fail)
    kayit = bitir(client, istek)
    assert kayit["hata"]["kod"] == "BEKLENMEYEN_HATA"
    assert "secret-token" not in str(kayit)

def test_hafif_imajda_yerel_hatasi(client, istek):
    assert bitir(client, dict(istek, mod="yerel"))["hata"]["kod"] == "YEREL_BAGIMLILIK_YOK"

def test_atomik_hata_eski_icerigi_korur(ortam, tmp_path, monkeypatch):
    hedef = tmp_path / "sonuc.json"
    hedef.write_bytes(b"eski")
    def fail(*args, **kwargs):
        raise OSError("disk dolu")
    monkeypatch.setattr(os, "replace", fail)
    with pytest.raises(AracHatasi) as e:
        atomik_yaz(hedef, b"yeni")
    assert e.value.kod == "DOSYA_YAZILAMADI"
    assert hedef.read_bytes() == b"eski" and not list(tmp_path.glob(".*.tmp"))

def test_atomik_symlink_yarisi(ortam, tmp_path):
    disari = tmp_path / "disari"
    disari.mkdir()
    (tmp_path / "veri").symlink_to(disari, target_is_directory=True)
    with pytest.raises(AracHatasi):
        atomik_yaz(tmp_path / "veri/a.mp4", b"x")
    assert not list(disari.iterdir())

@pytest.mark.parametrize("sayi", ["NaN","Infinity","-Infinity"])
def test_sonlu_json_sayilari(client, istek, sayi):
    govde = json.dumps(istek).replace('"sure": 5', '"sure": ' + sayi)
    assert client.post("/isler", content=govde).status_code == 422

def test_kuyruk_dolulugu_ayar_snapshot(client, istek, ortam, monkeypatch):
    basladi, birak = threading.Event(), threading.Event()
    modlar = []
    def uret(req, ayar, ilerle):
        modlar.append(ayar["mod"])
        basladi.set()
        assert birak.wait(5)
        return {}
    monkeypatch.setattr(generation,"uret",uret)
    client.post("/isler",json=istek)
    assert basladi.wait(3)
    try:
        for _ in range(128):
            assert client.post("/isler",json=istek).status_code == 202
        ortam("uzak")
        r = client.post("/isler",json=istek)
        assert r.status_code == 503 and r.json()["kod"] == "KUYRUK_DOLU"
    finally:
        birak.set()
    for _ in range(300):
        if len(modlar) == 129: break
        time.sleep(0.01)
    assert modlar == ["sahte"]*129
