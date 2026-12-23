"""Örnek JSON dosyalarını şemalara karşı doğrular.

Kullanım (depo kökünden):
  docker run --rm -v "$PWD:/w" -w /w python:3.12-slim sh -c "pip install -q 'jsonschema[format-nongpl]' && python sozlesme/dogrula.py"
Kendi çıktını doğrulamak için:
  ... python sozlesme/dogrula.py <sema-adi> <dosya.json>     (ör. senaryo veri/.../senaryo.json)
"""
import json, pathlib, sys
from jsonschema import Draft202012Validator, FormatChecker

KOK = pathlib.Path(__file__).parent
SEMALAR = KOK / "semalar"
ORNEK = KOK / "ornekler"
CAL = "calistirma/2026-12-04-1/"

# örnek dosya -> şema adı
ESLESME = {
    "konu-gecmisi.json": "konu-gecmisi", "senaryo-hatali.json": "senaryo", "dogrulama-reddedildi.json": "dogrulama",
    "ayarlar.json": "ayarlar", "is-baslatildi.json": "is-baslatildi", "is-durumu-calisiyor.json": "is-durumu",
    "is-durumu-tamamlandi.json": "is-durumu", "is-durumu-hata.json": "is-durumu", "saglik.json": "saglik",
    "instagram-yayinla-istegi.json": "instagram-yayinla-istegi", "yayin-sonucu.json": "yayin-sonucu",
    "istatistik-al-istegi.json": "istatistik-al-istegi", "istatistik.json": "istatistik", "analiz-raporu.json": "analiz-raporu",
    "calistir-istegi-icerik.json": "calistir-istegi", "calistir-istegi-yayin.json": "calistir-istegi",
    "calistir-istegi-ozel-ayar.json": "calistir-istegi", "oneriler.json": "oneriler",
    "calistir-yaniti.json": "calistir-yaniti", "onay-listesi.json": "onay-listesi",
    "yayin-denemesi.json": "yayin-denemesi",
    "yayin-takvimi.json": "yayin-takvimi", "yayin-takvimi-durumu.json": "yayin-takvimi-durumu",
    "yayin-plani.json": "yayin-plani", "n8n/yayin-tetikleme-yaniti.json": "yayin-tetikleme-yaniti",
    "uretim-takvimi.json": "uretim-takvimi", "uretim-takvimi-durumu.json": "uretim-takvimi-durumu",
    "uretim-plani.json": "uretim-plani", "kuyruk.json": "kuyruk", "kuyruk-claude-siniri.json": "kuyruk",
    "claude-kota.json": "claude-kota", "claude-hesap.json": "claude-hesap",
    CAL + "konu.json": "konu", CAL + "senaryo.json": "senaryo", CAL + "dogrulama-1.json": "dogrulama",
    CAL + "sahne-plani.json": "sahne-plani", CAL + "istekler/sahne-1.json": "wan-uret-istegi",
    CAL + "istekler/sahne-2.json": "threejs-render-istegi", CAL + "istekler/sahne-3.json": "gorsel-uret-istegi",
    CAL + "istekler/seslendirme.json": "seslendir-istegi", CAL + "istekler/kurgu.json": "kurgu-istegi",
    CAL + "sahneler/sahne-1.mp4.json": "video-sonucu", CAL + "sahneler/sahne-2.mp4.json": "video-sonucu",
    CAL + "sahneler/sahne-3.png.json": "gorsel-sonucu", CAL + "ses/anlatim.json": "ses-sonucu",
    CAL + "son-video.json": "son-video", CAL + "durum.json": "calistirma-durumu",
    CAL + "paylasim-metni.json": "paylasim-metni", CAL + "kaynak-notu.json": "kaynak-notu",
    CAL + "kalite-raporu.json": "kalite-raporu",
    "yayin-calistirmasi/2026-12-04-2/istekler/instagram-yayinla.json": "instagram-yayinla-istegi",
    "n8n/akis-istegi.json": "akis-istegi", "n8n/akis-baslatildi.json": "akis-baslatildi",
    "n8n/akis-bildirimi.json": "akis-bildirimi", "n8n/akis-sonucu.json": "akis-sonucu", "n8n/akis-durumu.json": "akis-durumu",
    "n8n/defter-istegi.json": "defter-istegi", "n8n/arac-isi.json": "arac-isi",
    "sohbet/sohbet.json": "sohbet",
    "baglanti.json": "baglanti", "baglanti-testi.json": "baglanti-testi",
    "yazi-sonucu.json": "yazi-sonucu",
    "dis-erisim-durumu.json": "dis-erisim-durumu",
    "alan-karti.json": "alan-karti", "alanlar.json": "alanlar", "kaynaklar.json": "kaynaklar",
}
# satır başına bir belge olan örnekler
SATIRLI = {CAL + "olaylar.jsonl": "olay", "sohbet/mesajlar.jsonl": "sohbet-mesaji"}


def ek_denetim(sema_adi, veri):
    """Şemanın ifade edemediği kurallar."""
    hatalar = []
    if sema_adi == "kaynak-notu" and isinstance(veri, dict):
        kimlikler = [k.get("kimlik") for k in veri.get("kaynaklar", []) if isinstance(k, dict)]
        hatalar += [f"kaynaklar: {k} birden çok kez var" for k in sorted({k for k in kimlikler if kimlikler.count(k) > 1})]
        for i, b in enumerate(veri.get("bilgiler", [])):
            if isinstance(b, dict) and b.get("kaynak") not in kimlikler:
                hatalar.append(f"bilgiler/{i}/kaynak: {b.get('kaynak')} kaynaklar[].kimlik değerlerinde yok")
        nolar = [b.get("no") for b in veri.get("bilgiler", []) if isinstance(b, dict)]
        hatalar += [f"bilgiler: no {n} birden çok kez var" for n in sorted({n for n in nolar if n is not None and nolar.count(n) > 1})]
    if sema_adi == "kaynaklar" and isinstance(veri, dict):
        idler = [k.get("kaynak_id") for k in veri.get("kaynaklar", []) if isinstance(k, dict)]
        hatalar += [f"kaynaklar: {k} birden çok kez var" for k in sorted({k for k in idler if idler.count(k) > 1})]
        for i, k in enumerate(veri.get("kaynaklar", [])):
            if isinstance(k, dict) and k.get("dosya") and f"/{k.get('icerik_alani')}/{k.get('kaynak_id')}.md" not in k["dosya"]:
                hatalar.append(f"kaynaklar/{i}/dosya: veri/hafiza/kaynaklar/<icerik_alani>/<kaynak_id>.md olmalı")
    return hatalar


def dogrula(sema_adi, veri):
    sema = json.loads((SEMALAR / f"{sema_adi}.schema.json").read_text(encoding="utf-8"))
    return [f"{'/'.join(map(str, e.absolute_path)) or '(kök)'}: {e.message}"
            for e in Draft202012Validator(sema, format_checker=FormatChecker()).iter_errors(veri)] + ek_denetim(sema_adi, veri)


def main():
    if len(sys.argv) == 3:
        yol = pathlib.Path(sys.argv[2])
        metin = yol.read_text(encoding="utf-8")
        if yol.suffix == ".jsonl":  # her satır ayrı bir JSON belgesidir
            hatalar = [f"satır {i}: {h}" for i, s in enumerate(metin.splitlines(), 1) if s.strip()
                       for h in dogrula(sys.argv[1], json.loads(s))]
        else:
            hatalar = dogrula(sys.argv[1], json.loads(metin))
        print("\n".join(hatalar) or "geçerli")
        sys.exit(1 if hatalar else 0)
    toplam = 0
    for dosya, sema_adi in ESLESME.items():
        hatalar = dogrula(sema_adi, json.loads((ORNEK / dosya).read_text(encoding="utf-8")))
        print(f"{'HATA' if hatalar else 'ok  '} {dosya} -> {sema_adi}")
        for h in hatalar:
            print("     ", h)
        toplam += len(hatalar)
    for dosya, sema_adi in SATIRLI.items():
        for satir_no, satir in enumerate((ORNEK / dosya).read_text(encoding="utf-8").splitlines(), 1):
            hatalar = dogrula(sema_adi, json.loads(satir))
            print(f"{'HATA' if hatalar else 'ok  '} {dosya}:{satir_no} -> {sema_adi}")
            toplam += len(hatalar)
    # alanlar.json'daki kartlar ayrıca alan-karti şemasıyla; ekibin varsayılan kartları da (ajans/alanlar/)
    kayit = json.loads((ORNEK / "alanlar.json").read_text(encoding="utf-8"))
    kartlar = [(f"alanlar.json:{bolum}[{i}].kart", k["kart"]) for bolum in ("alanlar", "taslaklar", "gecmis")
               for i, k in enumerate(kayit[bolum])]
    kartlar += [(str(p.relative_to(KOK.parent)), json.loads(p.read_text(encoding="utf-8")))
                for p in sorted((KOK.parent / "ajans" / "alanlar").glob("*.json"))]
    for ad, kart in kartlar:
        hatalar = dogrula("alan-karti", kart)
        print(f"{'HATA' if hatalar else 'ok  '} {ad} -> alan-karti")
        for h in hatalar:
            print("     ", h)
        toplam += len(hatalar)
    kullanilmayan = {p.name.removesuffix(".schema.json") for p in SEMALAR.glob("*.schema.json")} - set(ESLESME.values()) - set(SATIRLI.values())
    if kullanilmayan:
        print("Örneği olmayan şemalar:", ", ".join(sorted(kullanilmayan)))
        toplam += 1
    print("SONUÇ:", "geçerli" if toplam == 0 else f"{toplam} hata")
    sys.exit(1 if toplam else 0)


if __name__ == "__main__":
    main()
