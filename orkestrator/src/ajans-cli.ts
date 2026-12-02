/**
 * `ajans`: orkestratörün (Claude Code) defter tutma komutları. Çıktı her zaman JSON'dur.
 * Çıkış kodu: 0 başarılı, 1 hata, 3 araç işi hâlâ sürüyor (ajans is-bekle ile devam edilir).
 */
import type { AdimDurumu } from "./durum.js";
import { Yardimci, YardimciHatasi, yollariOku } from "./yardimci.js";

const KULLANIM = `Kullanım:
  ajans adim <calistirma_id> <adim> <calisiyor|tamamlandi|hata|atlandi> [--cikti <yol>] [--hata-kod <KOD> --hata-mesaj <metin>]
  ajans durum <calistirma_id> <onay_bekliyor|tamamlandi|hata> [--video-id <id>] [--hata-kod <KOD> --hata-mesaj <metin>]
  ajans is <arac> <istek_dosyasi> [--bekle-sn <sn>]      (iş başlatır, bitene veya süre dolana kadar bekler)
  ajans is-bekle <arac> <is_id> [--bekle-sn <sn>]
  ajans altyazi-aktar <calistirma_id>
  ajans onaya-sun <calistirma_id>
  ajans hafiza-esitle
  ajans konu-ekle <calistirma_id> [--video-id <id>]`;

function ayir(argv: string[]): { konumlu: string[]; secenek: Record<string, string> } {
  const konumlu: string[] = [];
  const secenek: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) secenek[argv[i].slice(2)] = argv[++i] ?? "";
    else konumlu.push(argv[i]);
  }
  return { konumlu, secenek };
}

function hataNesnesi(s: Record<string, string>) {
  return s["hata-kod"] || s["hata-mesaj"]
    ? { kod: s["hata-kod"] || "HATA", mesaj: s["hata-mesaj"] || s["hata-kod"] }
    : undefined;
}

async function main(): Promise<number> {
  const [komut, ...geri] = process.argv.slice(2);
  const { konumlu: k, secenek: s } = ayir(geri);
  const y = new Yardimci(yollariOku(), Number(process.env.AJANS_SORGU_ARALIGI_SN ?? 10) * 1000);
  const bekleSn = Number(s["bekle-sn"] ?? 270);
  const yaz = (o: unknown) => console.log(JSON.stringify(o));

  switch (komut) {
    case "adim": {
      if (k.length !== 3) break;
      const d = await y.adim(k[0], k[1], k[2] as AdimDurumu, { cikti: s.cikti, hata: hataNesnesi(s) });
      yaz({ tamam: true, adim: d.adimlar.find((a) => a.ad === k[1]) });
      return 0;
    }
    case "durum": {
      if (k.length !== 2) break;
      const d = await y.durum(k[0], k[1] as "onay_bekliyor" | "tamamlandi" | "hata", { videoId: s["video-id"], hata: hataNesnesi(s) });
      yaz({ tamam: true, durum: d.durum, video_id: d.video_id, hata: d.hata });
      return 0;
    }
    case "is":
    case "is-bekle": {
      if (k.length !== 2) break;
      const { sonuc, bitti } = komut === "is" ? await y.isBaslat(k[0], k[1], bekleSn) : await y.isBekle(k[0], k[1], bekleSn);
      if (!bitti) {
        yaz({ ...sonuc, not: `İş sürüyor; devam etmek için: ajans is-bekle ${k[0]} ${sonuc.is_id}` });
        return 3;
      }
      yaz(sonuc);
      return sonuc.durum === "tamamlandi" ? 0 : 1;
    }
    case "altyazi-aktar": {
      if (k.length !== 1) break;
      yaz({ tamam: true, kelime_sayisi: await y.altyaziAktar(k[0]) });
      return 0;
    }
    case "onaya-sun": {
      if (k.length !== 1) break;
      yaz({ tamam: true, kayit: await y.onayaSun(k[0]) });
      return 0;
    }
    case "hafiza-esitle": {
      yaz({ tamam: true, guncellenen: await y.hafizaEsitle() });
      return 0;
    }
    case "konu-ekle": {
      if (k.length !== 1) break;
      yaz({ tamam: true, kayit: await y.konuEkle(k[0], s["video-id"]) });
      return 0;
    }
  }
  console.error(KULLANIM);
  return 1;
}

main().then(
  (kod) => process.exit(kod),
  (hata) => {
    const mesaj = hata instanceof YardimciHatasi ? hata.message : String((hata as Error).message ?? hata);
    console.log(JSON.stringify({ tamam: false, hata: mesaj }));
    process.exit(1);
  },
);
