/**
 * `ajans`: şefin (Claude Code) defter tutma ve n8n akışı başlatma komutları. Çıktı her zaman JSON'dur.
 * Çıkış kodu: 0 başarılı, 1 hata, 3 akış hâlâ sürüyor (ajans akis-bekle ile devam edilir).
 * Sabit işler (araç işleri, altyazı aktarımı, onay kaydı) n8n akışlarındadır; şef araç işi başlatmaz.
 */
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import type { AdimDurumu } from "./durum.js";
import { Yardimci, YardimciHatasi, yollariOku } from "./yardimci.js";

const KULLANIM = `Kullanım:
  ajans adim <calistirma_id> <adim> <calisiyor|tamamlandi|hata|atlandi> [--cikti <yol>] [--hata-kod <KOD> --hata-mesaj <metin>]
  ajans durum <calistirma_id> <onay_bekliyor|tamamlandi|hata> [--video-id <id>] [--hata-kod <KOD> --hata-mesaj <metin>]
  ajans akis <akis> <calistirma_id> [--bekle-sn <sn>]   (n8n akışını başlatır, bitene veya süre dolana kadar bekler)
  ajans akis-bekle <akis_is_id> [--bekle-sn <sn>]
  ajans altyazi-aktar <calistirma_id>
  ajans onaya-sun <calistirma_id>
  ajans kalite <calistirma_id> <gecti|kaldi> --not "<ne gördün>"   (bitmiş videonun incelemesi; onaya yalnızca geçen video sunulur)
  ajans onizleme <calistirma_id> <sahne_no>   (Three.js sahnesinin başını, iki ara anını ve sonunu çizer: <K>/onizleme/sahne-<n>.jpg; video üretmez)
  ajans karar <calistirma_id> <yeniden-dene|geri-gonder|talep-kabul|talep-red|atla|bitir> "<gerekçe>" [--kimden <ajan>] [--kime <ajan>]
  ajans calistir <icerik|analiz> [<ayar>=<değer> ...] --dayanak "<kullanıcının sözü>" [--not <metin>]   (yalnızca konuşmada; ayarlar yalnızca o videoya)
  ajans kuyruk   (yürüyen ve sırada bekleyen çalıştırmalar, sırasıyla ve yaklaşık başlama saatiyle)
  ajans ayarlar   (değiştirilebilen ayarlar, geçerli değerleri ve seçenekleri; üretim ve paylaşım takvimi)
  ajans ayar-degistir <ayar>=<değer> ... --dayanak "<kullanıcının sözü>"   (yalnızca konuşmada, kullanıcı istediyse)
  ajans ayar-degistir <ayar>=<değer> ... --oneri "<gerekçe>"   (kendi fikrin: kullanıcı panelde onaylarsa uygulanır)
      takvim örnekleri: uretim.bugun=10:00,13:00,16:00,20:00   uretim.yarin.13:00.seslendir.varsayilan_ses=ava
                        uretim.her_gun=09:00,20:00   uretim.otomatik=kapali   yayin.hafta_sonu=12:00,20:00
  ajans alanlar   (içerik alanları: seçili alan, açık/kapalı kartlar, onay bekleyen taslaklar)
  ajans alan-taslak <veri/... kart.json> --gerekce "<kullanıcının isteği>"   (yalnızca konuşmada; kullanıcı panelde onaylarsa geçerli)
  ajans alan-durum <alan_id> <acik|kapali> --dayanak "<kullanıcının sözü>"   (yalnızca konuşmada, kullanıcı istediyse)
  ajans kaynaklar [<alan_id>]   (kullanıcının içerik alanlarına verdiği kaynaklar ve kaç konuda kullanıldıkları)
  ajans kaynak-ekle <alan_id> --baslik "<kısa başlık>" (--baglanti <https://...> | --dosya <veri/... .md>) [--not "<ne için>"] --dayanak "<kullanıcının sözü>"   (yalnızca konuşmada, kullanıcı istediyse)
  ajans kaynak-kaldir <kaynak_id> --dayanak "<kullanıcının sözü>"   (yalnızca konuşmada, kullanıcı istediyse)
  ajans hafiza-hazirla   (yaşayan hafızanın eksik dosyalarını şablondan oluşturur, eski biçimi taşır, kapanmış eski kayıtları arşive taşır)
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

/** `anahtar=değer` sözcükleri → düz nesne. */
function secimler(sozcukler: string[]): Record<string, string> {
  return Object.fromEntries(sozcukler.map((s) => {
    const i = s.indexOf("=");
    if (i < 1) throw new YardimciHatasi(`"${s}" anlaşılamadı; <ayar>=<değer> biçiminde yazın.`);
    return [s.slice(0, i), s.slice(i + 1)];
  }));
}

/** Kullanıcının mesajına yanıt yazılırken çalıştırıcının bu sürece verdiği kimlik; üretimde yoktur. */
const konusma = () => ({ sohbet_id: process.env.AJANS_SOHBET_ID, yetki: process.env.AJANS_SOHBET_YETKISI });

const CALISTIRICI = (process.env.CALISTIRICI_ADRESI ?? `http://localhost:${process.env.CALISTIRICI_PORT ?? 8000}`).replace(/\/$/, "");

/** Çalıştırıcıya istek; hata yanıtını ({kod, mesaj}) YardimciHatasi'na çevirir. */
async function calistiriciya(yol: string, govde?: unknown): Promise<any> {
  let yanit: Response;
  try {
    yanit = await fetch(`${CALISTIRICI}${yol}`, govde === undefined ? {} : {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(govde),
    });
  } catch (hata) {
    throw new YardimciHatasi(`Çalıştırıcıya ulaşılamadı (${CALISTIRICI}): ${(hata as Error).message}`);
  }
  const j: any = await yanit.json().catch(() => ({}));
  if (!yanit.ok) {
    const e = new YardimciHatasi(j.mesaj ?? `HTTP ${yanit.status}`);
    (e as any).kod = j.kod;
    throw e;
  }
  return j;
}

/** Akış bitene veya `sn` dolana kadar bekler (uzun beklemeyi kısa sorgulara böler). */
async function akisBekle(akisIsId: string, sn: number): Promise<any> {
  const son = Date.now() + sn * 1000;
  for (;;) {
    const kalan = Math.max(0, Math.min(60, Math.ceil((son - Date.now()) / 1000)));
    const durum = await calistiriciya(`/n8n/akis/${encodeURIComponent(akisIsId)}?bekle_sn=${kalan}`);
    if (durum.durum !== "calisiyor" || Date.now() >= son) return durum;
  }
}

function hataNesnesi(s: Record<string, string>) {
  return s["hata-kod"] || s["hata-mesaj"]
    ? { kod: s["hata-kod"] || "HATA", mesaj: s["hata-mesaj"] || s["hata-kod"] }
    : undefined;
}

async function main(): Promise<number> {
  const [komut, ...geri] = process.argv.slice(2);
  const { konumlu: k, secenek: s } = ayir(geri);
  const y = new Yardimci(yollariOku());
  const bekleSn = Number(s["bekle-sn"] ?? 540);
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
    case "akis":
    case "akis-bekle": {
      if (komut === "akis" ? k.length !== 2 : k.length !== 1) break;
      const id = komut === "akis"
        ? (await calistiriciya("/n8n/akis-baslat", { akis: k[0], calistirma_id: y.kimlik(k[1]) })).akis_is_id
        : k[0];
      const durum = await akisBekle(id, bekleSn);
      if (durum.durum === "calisiyor") {
        yaz({ ...durum, not: `Akış sürüyor; devam etmek için: ajans akis-bekle ${durum.akis_is_id}` });
        return 3;
      }
      yaz(durum);
      return durum.durum === "tamamlandi" ? 0 : 1;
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
    case "kalite": {
      if (k.length !== 2) break;
      if (process.env.AJANS_SOHBET_ID) throw new YardimciHatasi("Kalite incelemesi yalnızca çalıştırmada yazılır, konuşmada değil.");
      yaz({ tamam: true, ...(await calistiriciya("/sef/kalite", { calistirma_id: y.kimlik(k[0]), sonuc: k[1], not: s.not ?? "" })) });
      return 0;
    }
    case "onizleme": {
      if (k.length !== 2) break;
      yaz({ tamam: true, ...(await y.onizleme(k[0], Number(k[1]))) });
      return 0;
    }
    case "karar": {
      if (k.length < 3) break;
      const ek = Object.fromEntries(Object.entries({ kimden: s.kimden, kime: s.kime }).filter(([, d]) => d));
      yaz({ tamam: true, karar: await y.karar(k[0], k[1], k.slice(2).join(" "), ek) });
      return 0;
    }
    case "calistir": {
      if (!["icerik", "analiz"].includes(k[0])) break;
      const ayarlar = secimler(k.slice(1));
      yaz({ tamam: true, ...(await calistiriciya("/sef/calistir", {
        ...konusma(), tur: k[0], dayanak: s.dayanak, ...(s.not ? { not: s.not } : {}), ...(k.length > 1 ? { ayarlar } : {}),
      })) });
      return 0;
    }
    case "kuyruk": {
      if (k.length) break;
      yaz(await calistiriciya("/kuyruk"));
      return 0;
    }
    case "ayarlar": {
      yaz(await calistiriciya("/sef/ayarlar"));
      return 0;
    }
    case "ayar-degistir": {
      if (!k.length) break;
      yaz({ tamam: true, ...(await calistiriciya("/sef/ayar-degistir", { ...konusma(), degisiklikler: secimler(k), dayanak: s.dayanak, oneri: s.oneri })) });
      return 0;
    }
    case "alanlar": {
      if (k.length) break;
      yaz({ tamam: true, ...(await calistiriciya("/sef/alanlar")) });
      return 0;
    }
    case "alan-taslak": {
      if (k.length !== 1) break;
      // Kart yalnızca veri/ altından okunur (şef oraya yazar); başka dosyanın içeriği çalıştırıcıya gönderilmez.
      const veri = resolve(y.y.veri);
      const dosya = resolve(y.y.kok, k[0]);
      if (!dosya.startsWith(veri + sep)) throw new YardimciHatasi("Kart dosyası veri/ altında olmalı (ör. veri/alan-taslaklari/<alan_id>.json).");
      let kart: unknown;
      try {
        kart = JSON.parse(await readFile(dosya, "utf8"));
      } catch (hata) {
        throw new YardimciHatasi(`Kart dosyası okunamadı veya JSON değil: ${(hata as Error).message}`);
      }
      yaz({ tamam: true, ...(await calistiriciya("/sef/alan-taslak", { ...konusma(), kart, gerekce: s.gerekce })) });
      return 0;
    }
    case "alan-durum": {
      if (k.length !== 2) break;
      yaz({ tamam: true, ...(await calistiriciya("/sef/alan-durum", { ...konusma(), alan_id: k[0], durum: k[1], dayanak: s.dayanak })) });
      return 0;
    }
    case "kaynaklar": {
      if (k.length > 1) break;
      yaz({ tamam: true, ...(await calistiriciya(`/sef/kaynaklar${k[0] ? `?alan=${encodeURIComponent(k[0])}` : ""}`)) });
      return 0;
    }
    case "kaynak-ekle": {
      if (k.length !== 1 || !s.baslik || Boolean(s.baglanti) === Boolean(s.dosya)) break;
      let metin: string | undefined;
      if (s.dosya) {
        // Kullanıcının konuşmada verdiği metni şef veri/ altına yazar; başka dosyanın içeriği gönderilmez.
        const veri = resolve(y.y.veri);
        const dosya = resolve(y.y.kok, s.dosya);
        if (!dosya.startsWith(veri + sep)) throw new YardimciHatasi("Metin dosyası veri/ altında olmalı (ör. veri/kaynak-taslaklari/<ad>.md).");
        metin = await readFile(dosya, "utf8").catch((hata) => {
          throw new YardimciHatasi(`Metin dosyası okunamadı: ${(hata as Error).message}`);
        });
      }
      yaz({ tamam: true, ...(await calistiriciya("/sef/kaynak-ekle", {
        ...konusma(), alan_id: k[0], baslik: s.baslik, ...(s.not ? { not: s.not } : {}),
        ...(s.baglanti ? { url: s.baglanti } : { metin }), dayanak: s.dayanak,
      })) });
      return 0;
    }
    case "kaynak-kaldir": {
      if (k.length !== 1) break;
      yaz({ tamam: true, ...(await calistiriciya("/sef/kaynak-kaldir", { ...konusma(), kaynak_id: k[0], dayanak: s.dayanak })) });
      return 0;
    }
    case "hafiza-hazirla": {
      yaz({ tamam: true, ...(await y.hafizaHazirla()) });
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
    const kod = (hata as any).kod;
    console.log(JSON.stringify(kod ? { tamam: false, kod, hata: mesaj } : { tamam: false, hata: mesaj }));
    process.exit(1);
  },
);
