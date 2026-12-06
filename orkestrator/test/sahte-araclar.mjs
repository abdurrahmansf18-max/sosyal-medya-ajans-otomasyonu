#!/usr/bin/env node
// Sahte araçlar: Yedi aracın HTTP API'sini (POST /isler, GET /isler/{id}, GET /saglik) sözleşmedeki
// "sahte mod" davranışıyla sunar; araçlar hazır olmadan orkestratörü baştan sona denemek içindir.
// Orkestratör konteynerinde çalışır (/app çalışma dizini, /app/sozlesme bağlı). Test ayar kopyasında
// servis adresleri http://localhost:<port> yapılır. İstekler şemaya göre doğrulanır (422).
// Ortam: SAHTE_WAN_SN (wan işinin süresi, varsayılan 20), SAHTE_GORSEL_SN (varsayılan 5).
// Hata denemesi: /app/veri/sahte-hata.json {"arac": "kurgu", "kalan": 2} varsa o aracın sonraki
// `kalan` işi SAHTE_HATA ile biter (her işte yeniden okunur; konteyneri yeniden başlatmak gerekmez).
// {"arac": "seslendir", "tur": "uyusmaz", "kalan": 2}: iş tamamlanır ama sonuç gerçek mod gibi görünür
// (saglayici: edge-tts) ve kelimeleri istekteki metinle uyuşmaz (şefin gerçek moddaki içerik denetimi için).
// Kayıt: /app/veri/sahte-araclar.jsonl (her işin başlama ve bitme zamanı).
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { Dogrulayici } from "/opt/calistirici/dist/sema.js";

const KOK = "/app";
const ORNEK = join(KOK, "sozlesme/ornekler/calistirma/2026-12-04-1");
const dogrulayici = new Dogrulayici(join(KOK, "sozlesme/semalar"));
const zaman = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const kayit = (o) => appendFileSync(join(KOK, "veri/sahte-araclar.jsonl"), JSON.stringify({ zaman: zaman(), ...o }) + "\n");
const yaz = (dosya, veri) => {
  mkdirSync(dirname(dosya), { recursive: true });
  writeFileSync(dosya + ".tmp", JSON.stringify(veri, null, 2));
  renameSync(dosya + ".tmp", dosya);
};
const kopyala = (kaynak, hedef) => {
  mkdirSync(dirname(hedef), { recursive: true });
  copyFileSync(join(ORNEK, kaynak), hedef);
};

const ARACLAR = {
  "threejs-render": {
    port: 8101, sema: "threejs-render-istegi", sure: 2,
    calis(i, k) {
      kopyala("sahneler/sahne-2.mp4", join(k, i.cikti_dosyasi));
      const s = { dosya: i.cikti_dosyasi, genislik: i.genislik, yukseklik: i.yukseklik, tur: "video", sure: i.sure, fps: i.fps, uretici: "sahte" };
      yaz(join(k, i.cikti_dosyasi + ".json"), s);
      return s;
    },
  },
  "wan-uret": {
    port: 8102, sema: "wan-uret-istegi", sure: Number(process.env.SAHTE_WAN_SN ?? 20), agir: true,
    calis(i, k) {
      kopyala("sahneler/sahne-1.mp4", join(k, i.cikti_dosyasi));
      const s = { dosya: i.cikti_dosyasi, genislik: 704, yukseklik: 1280, tur: "video", sure: 5.04, fps: 24, uretici: "sahte" };
      yaz(join(k, i.cikti_dosyasi + ".json"), s);
      return s;
    },
  },
  "gorsel-uret": {
    port: 8103, sema: "gorsel-uret-istegi", sure: Number(process.env.SAHTE_GORSEL_SN ?? 5), agir: true,
    calis(i, k) {
      kopyala("sahneler/sahne-3.png", join(k, i.cikti_dosyasi));
      const s = { dosya: i.cikti_dosyasi, genislik: i.genislik, yukseklik: i.yukseklik, tur: "gorsel", uretici: "sahte" };
      yaz(join(k, i.cikti_dosyasi + ".json"), s);
      return s;
    },
  },
  seslendir: {
    port: 8104, sema: "seslendir-istegi", sure: 1,
    calis(i, k, deneme) {
      kopyala("ses/anlatim.mp3", join(k, i.cikti_dosyasi));
      const saglayici = deneme === "uyusmaz" ? "edge-tts" : "sahte";
      const s = { ...JSON.parse(readFileSync(join(ORNEK, "ses/anlatim.json"), "utf8")), dosya: i.cikti_dosyasi, saglayici };
      yaz(join(k, i.cikti_dosyasi.replace(/\.[^.]+$/, ".json")), s);
      return s;
    },
  },
  kurgu: {
    port: 8105, sema: "kurgu-istegi", sure: 2,
    calis(i, k) {
      if (!i.altyazi.kelimeler.length) throw Object.assign(new Error("Altyazı kelimeleri boş (aktarım yapılmamış)."), { kod: "ALTYAZI_YOK" });
      kopyala("son-video.mp4", join(k, i.cikti_dosyasi));
      const s = { ...JSON.parse(readFileSync(join(ORNEK, "son-video.json"), "utf8")), dosya: i.cikti_dosyasi };
      yaz(join(k, i.cikti_dosyasi.replace(/\.[^.]+$/, ".json")), s);
      return s;
    },
  },
  "instagram-yayinla": {
    port: 8106, sema: "instagram-yayinla-istegi", sure: 1,
    calis(i) {
      const dosya = join(KOK, i.onay_listesi_dosyasi ?? "veri/onay-listesi.json");
      const liste = JSON.parse(readFileSync(dosya, "utf8"));
      const v = liste.videolar.find((x) => x.video_id === i.video_id);
      if (!v || !["onaylandi", "yayin_hatasi"].includes(v.durum)) {
        throw Object.assign(new Error(`${i.video_id} onaylanmamış; yayınlanmadı.`), { kod: "ONAY_YOK" });
      }
      const sonuc = { video_id: i.video_id, medya_id: `sahte-${i.video_id}`, yayin_zamani: zaman(), yayin_modu: "sahte" };
      Object.assign(v, { durum: "yayinlandi", yayin: { medya_id: sonuc.medya_id, zaman: sonuc.yayin_zamani } });
      delete v.hata;
      yaz(dosya, liste);
      yaz(join(KOK, v.calistirma_klasoru, "yayin.json"), sonuc);
      return sonuc;
    },
  },
  "istatistik-al": {
    port: 8107, sema: "istatistik-al-istegi", sure: 1,
    calis(i) {
      const ornek = JSON.parse(readFileSync(join(KOK, "sozlesme/ornekler/istatistik.json"), "utf8")).gonderiler[0];
      const s = { toplama_zamani: zaman(), gonderiler: i.medya_idleri.map((m) => ({ ...ornek, medya_id: m })) };
      if (i.cikti_dosyasi) yaz(join(KOK, i.cikti_dosyasi), s);
      return s;
    },
  },
};

/** veri/sahte-hata.json'daki denemeyi uygular: "hata" türünde fırlatır, diğer türleri (ör. "uyusmaz") döndürür. */
function hataDenemesi(ad) {
  const dosya = join(KOK, "veri/sahte-hata.json");
  let h;
  try {
    h = JSON.parse(readFileSync(dosya, "utf8"));
  } catch {
    return undefined;
  }
  if (h.arac !== ad || !(h.kalan > 0)) return undefined;
  yaz(dosya, { ...h, kalan: h.kalan - 1 });
  if (h.tur && h.tur !== "hata") return h.tur;
  throw Object.assign(new Error(`Sahte hata denemesi (${ad}; kalan ${h.kalan - 1}).`), { kod: "SAHTE_HATA" });
}

for (const [ad, arac] of Object.entries(ARACLAR)) {
  const isler = new Map();
  let sayac = 0;
  createServer((istek, yanit) => {
    let govde = "";
    istek.on("data", (p) => (govde += p));
    istek.on("end", () => {
      const gonder = (kod, veri) => {
        yanit.writeHead(kod, { "content-type": "application/json" });
        yanit.end(JSON.stringify(veri));
      };
      if (istek.method === "GET" && istek.url === "/saglik") return gonder(200, { durum: "ok", arac: ad, surum: "sahte", mod: "sahte" });
      if (istek.method === "POST" && istek.url === "/isler") {
        let i;
        try {
          i = JSON.parse(govde);
        } catch {
          return gonder(422, { kod: "GECERSIZ_ISTEK", mesaj: "JSON okunamadı" });
        }
        const hata = dogrulayici.dogrula(arac.sema, i);
        if (hata) return gonder(422, { kod: "GECERSIZ_ISTEK", mesaj: hata });
        const is_id = `${ad}-${++sayac}`;
        const is = { is_id, arac: ad, durum: "calisiyor", ilerleme: 0, baslangic: zaman() };
        isler.set(is_id, is);
        kayit({ arac: ad, is_id, olay: "basladi" });
        setTimeout(() => {
          try {
            const deneme = hataDenemesi(ad);
            is.sonuc = arac.calis(i, join(KOK, i.calistirma_klasoru ?? ""), deneme);
            is.durum = "tamamlandi";
          } catch (e) {
            is.durum = "hata";
            is.hata = { kod: e.kod ?? "SAHTE_HATA", mesaj: e.message };
          }
          is.ilerleme = 1;
          is.bitis = zaman();
          kayit({ arac: ad, is_id, olay: "bitti", durum: is.durum });
        }, arac.sure * 1000);
        return gonder(202, { is_id, durum: "bekliyor" });
      }
      const m = /^\/isler\/([^/]+)$/.exec(istek.url ?? "");
      if (istek.method === "GET" && m) {
        const is = isler.get(decodeURIComponent(m[1]));
        return is ? gonder(200, is) : gonder(404, { kod: "IS_BULUNAMADI", mesaj: m[1] });
      }
      gonder(404, { kod: "BULUNAMADI", mesaj: istek.url });
    });
  }).listen(arac.port);
}
console.log("Sahte araçlar hazır: " + Object.entries(ARACLAR).map(([a, x]) => `${a}:${x.port}`).join(", "));
