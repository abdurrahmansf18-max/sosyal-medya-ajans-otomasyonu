import hashlib
import io
import json
import threading
import time
from pathlib import Path

import pytest
from PIL import Image

from app import generation
from app.core import AracHatasi, atomik_yaz, dogrula, sozlesme
from conftest import bekle, bitir


def test_sahte_sozlesme_sha(client, istek):
    health = client.get("/saglik").json()
    dogrula("saglik", health)
    assert health["mod"] == "sahte"
    kayit = bitir(client, istek)
    assert kayit["durum"] == "tamamlandi", kayit
    sonuc = kayit["sonuc"]
    dogrula("gorsel-sonucu", sonuc)
    assert sonuc["uretici"] == "sahte"
    hedef = Path(istek["calistirma_klasoru"]) / istek["cikti_dosyasi"]
    ornek = sozlesme() / "ornekler/calistirma/2026-12-04-1/sahneler/sahne-3.png"
    assert hashlib.sha256(hedef.read_bytes()).digest() == hashlib.sha256(ornek.read_bytes()).digest()
    with Image.open(hedef) as img:
        assert img.format == "PNG"
        assert img.size == (sonuc["genislik"], sonuc["yukseklik"]) == (1080, 1920)
    assert json.loads(Path(str(hedef) + ".json").read_text()) == sonuc
    assert not list(hedef.parent.glob(".*.tmp"))


@pytest.mark.parametrize("govde", [{}, [], None, {"istem_en": "x"}, {"extra": True}])
def test_422(client, govde):
    r = client.post("/isler", json=govde)
    assert r.status_code == 422
    assert r.json()["kod"] == "GECERSIZ_ISTEK"


@pytest.mark.parametrize("govde", [b"{", b"\xff", b"NaN"])
def test_bozuk_json(client, govde):
    assert client.post("/isler", content=govde).status_code == 422


def test_404(client):
    r = client.get("/isler/bilinmiyor")
    assert r.status_code == 404
    assert r.json()["kod"] == "IS_BULUNAMADI"


def test_mod_ayar_yenileme_override(client, istek, ortam):
    ortam("uzak")
    assert client.get("/saglik").json()["mod"] == "uzak"
    assert bitir(client, istek)["hata"]["kod"] == "CLOUDFLARE_ANAHTAR_YOK"
    assert bitir(client, dict(istek, mod="sahte"))["sonuc"]["uretici"] == "sahte"
    ortam("sahte")
    assert client.get("/saglik").json()["mod"] == "sahte"
    assert bitir(client, istek)["durum"] == "tamamlandi"


def test_videoya_ozel_ayar_genel_ayarin_yerine_gecer(client, istek, ortam):
    ortam("uzak")
    ozel = Path(istek["calistirma_klasoru"]) / "ayarlar.json"
    ozel.parent.mkdir(parents=True, exist_ok=True)
    ayar = json.loads(Path("ayarlar.json").read_text("utf-8"))
    ayar["gorsel_uret"]["mod"] = "sahte"
    ozel.write_text(json.dumps(ayar), "utf-8")
    assert bitir(client, istek)["sonuc"]["uretici"] == "sahte"
    ozel.unlink()  # başka video: genel ayar geçerli
    assert bitir(client, istek)["hata"]["kod"] == "CLOUDFLARE_ANAHTAR_YOK"


def test_gecersiz_ayar(client, istek):
    Path("ayarlar.json").write_text("{", "utf-8")
    assert client.get("/saglik").status_code == 503
    assert bitir(client, istek)["hata"]["kod"] == "AYARLAR_GECERSIZ"
    assert bitir(client, dict(istek, mod="sahte"))["durum"] == "tamamlandi"


@pytest.mark.parametrize("alan,yol", [
    ("calistirma_klasoru", "../disari"), ("calistirma_klasoru", "/tmp/disari"),
    ("calistirma_klasoru", "veri/calistirmalar/../../sozlesme"),
    ("calistirma_klasoru", "veri"), ("cikti_dosyasi", "../disari.png"),
    ("cikti_dosyasi", "/tmp/disari.png"), ("cikti_dosyasi", "C:\\disari.png"),
    ("cikti_dosyasi", "sahneler/../../disari.png"), ("cikti_dosyasi", "sahneler/a.jpg"),
    ("cikti_dosyasi", "veri/calistirmalar/baska/a.png"), ("cikti_dosyasi", "a\x00.png"),
])
def test_yol_saldirilari(client, istek, alan, yol):
    sonuc = bitir(client, dict(istek, **{alan: yol}))
    assert sonuc["hata"]["kod"] == "GECERSIZ_YOL"


def test_veri_on_ekli_yol(client, istek):
    istek["cikti_dosyasi"] = istek["calistirma_klasoru"] + "/sahneler/tam.png"
    assert bitir(client, istek)["sonuc"]["dosya"] == "sahneler/tam.png"


@pytest.mark.parametrize("tur", ["klasor", "png", "json"])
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
        Path(str(hedef) + (".json" if tur == "json" else "")).symlink_to(disari / "hedef")
    assert bitir(client, istek)["hata"]["kod"] == "GECERSIZ_YOL"
    assert not list(disari.iterdir())


def test_atomik_yaz_symlink_yarisi(tmp_path, ortam):
    disari = tmp_path / "disari"
    disari.mkdir()
    (tmp_path / "veri").symlink_to(disari)
    with pytest.raises(AracHatasi):
        atomik_yaz(tmp_path / "veri/a.png", b"x")
    assert not list(disari.iterdir())


def test_tek_isci_fifo_ilerleme_ve_hata_sonrasi(client, istek, monkeypatch):
    basladi, birak = threading.Event(), threading.Event()
    siralama = []

    def uret(req, mod, ilerle):
        siralama.append(req["sahne_no"])
        if req["sahne_no"] == 1:
            ilerle(0.4)
            basladi.set()
            assert birak.wait(5)
            raise AracHatasi("TEST_HATA", "Deneme hatası")
        return {"ok": True}
    monkeypatch.setattr(generation, "uret", uret)
    ilk = client.post("/isler", json=dict(istek, sahne_no=1)).json()["is_id"]
    assert basladi.wait(3)
    try:
        ikinci = client.post("/isler", json=dict(istek, sahne_no=2)).json()["is_id"]
        ucuncu = client.post("/isler", json=dict(istek, sahne_no=3)).json()["is_id"]
        assert client.get(f"/isler/{ilk}").json()["ilerleme"] == 0.4
        assert client.get(f"/isler/{ikinci}").json()["durum"] == "bekliyor"
        assert siralama == [1]
        assert client.get("/saglik").status_code == 200
    finally:
        birak.set()
    assert bekle(client, ilk)["durum"] == "hata"
    assert bekle(client, ikinci)["durum"] == "tamamlandi"
    assert bekle(client, ucuncu)["durum"] == "tamamlandi"
    assert siralama == [1, 2, 3]


def test_beklenmeyen_hata_sir_sizdirmaz(client, istek, monkeypatch):
    def uret(*args):
        raise RuntimeError("secret-token")
    monkeypatch.setattr(generation, "uret", uret)
    kayit = bitir(client, istek)
    assert kayit["hata"]["kod"] == "BEKLENMEYEN_HATA"
    assert "secret-token" not in json.dumps(kayit)


def test_boyut_siniri(client, istek):
    assert bitir(client, dict(istek, genislik=100000))["hata"]["kod"] == "BOYUT_SINIRI"


def test_sahte_baska_boyutta_baytlari_korur(client, istek):
    sonuc = bitir(client, dict(istek, genislik=20, yukseklik=20))["sonuc"]
    assert (sonuc["genislik"], sonuc["yukseklik"]) == (1080, 1920)


def test_yerel_hafif_imajda_hata(client, istek):
    assert bitir(client, dict(istek, mod="yerel"))["hata"]["kod"] == "YEREL_BAGIMLILIK_YOK"


def test_saglayici_yok(client, istek, monkeypatch):
    monkeypatch.setenv("UZAK_SAGLAYICI", "../../evil")
    assert bitir(client, dict(istek, mod="uzak"))["hata"]["kod"] == "SAGLAYICI_YOK"


@pytest.mark.parametrize("degisim", [{"genislik": True}, {"tohum": -1}, {"yukseklik": 0}, {"ek": "x"}])
def test_sema_sinirlari(client, istek, degisim):
    assert client.post("/isler", json=dict(istek, **degisim)).status_code == 422


def test_kuyruk_dolulugu_ve_mod_anlik_goruntusu(client, istek, ortam, monkeypatch):
    basladi, birak = threading.Event(), threading.Event()
    modlar = []

    def uret(req, mod, ilerle):
        modlar.append(mod)
        basladi.set()
        assert birak.wait(5)
        return {}
    monkeypatch.setattr(generation, "uret", uret)
    client.post("/isler", json=istek)
    assert basladi.wait(3)
    try:
        for _ in range(128):
            assert client.post("/isler", json=istek).status_code == 202
        ortam("uzak")
        r = client.post("/isler", json=istek)
        assert r.status_code == 503 and r.json()["kod"] == "KUYRUK_DOLU"
    finally:
        birak.set()
    # lifespan kapanışı bütün kuyruğu tüketir; her işin kabul anındaki modu korunur.
    for _ in range(300):
        if len(modlar) == 129:
            break
        time.sleep(0.01)
    assert modlar == ["sahte"] * 129


def test_atomik_yaz_hatasinda_eski_icerik_korunur(tmp_path, ortam, monkeypatch):
    import os
    hedef = tmp_path / "sonuc.json"
    hedef.write_bytes(b"eski")
    def fail(*args, **kwargs):
        raise OSError("disk dolu")
    monkeypatch.setattr(os, "replace", fail)
    with pytest.raises(AracHatasi) as e:
        atomik_yaz(hedef, b"yeni")
    assert e.value.kod == "DOSYA_YAZILAMADI"
    assert hedef.read_bytes() == b"eski"
    assert not list(tmp_path.glob(".*.tmp"))
