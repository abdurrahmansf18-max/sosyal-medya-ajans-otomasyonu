import type { FastifyInstance, FastifyReply } from "fastify";
import type { Calistirici } from "./calistirici.js";
import type { AdimDurumu } from "./durum.js";
import { AKIS_DESENI, N8nHatasi, akisAdi } from "./n8n.js";
import type { Dogrulayici } from "./sema.js";
import { YardimciHatasi } from "./yardimci.js";
import type { YayinTakvimcisi } from "./yayin-takvimi.js";

/** N8nHatasi kodlarının HTTP karşılığı. */
const N8N_HTTP: Record<string, number> = {
  N8N_ULASILAMIYOR: 503,
  N8N_AKIS_YOK: 404,
  N8N_AKIS_HATASI: 502,
  AKIS_BULUNAMADI: 404,
  GECERSIZ_ISTEK: 422,
};

function hataYaniti(yanit: FastifyReply, hata: unknown) {
  if (hata instanceof N8nHatasi) return yanit.code(N8N_HTTP[hata.kod] ?? 500).send({ kod: hata.kod, mesaj: hata.message });
  if (hata instanceof YardimciHatasi) {
    // "SAHNE_KODU_YOK: ..." gibi kodla başlayan mesajlarda kod ayrıca verilir, mesajda yinelenmez.
    const [, kod, mesaj] = /^([A-Z][A-Z0-9_]+): ([^]*)$/.exec(hata.message) ?? [undefined, "DEFTER_HATASI", hata.message];
    return yanit.code(422).send({ kod, mesaj });
  }
  if ((hata as NodeJS.ErrnoException).code === "ENOENT") {
    return yanit.code(404).send({ kod: "DOSYA_YOK", mesaj: `Dosya bulunamadı: ${(hata as NodeJS.ErrnoException).path ?? ""}` });
  }
  throw hata;
}

/**
 * Orkestratör ↔ n8n uçları (sozlesme/README.md → "Orkestratör ↔ n8n"):
 * - n8n → çalıştırıcı: ilerleme bildirimi, akış sonucu, defter işleri, hazırlık.
 * - şef (`ajans akis`) → çalıştırıcı: akış başlatma ve bekleme.
 * Defter uçları `ajans` komutlarıyla aynı yardımcıyı kullanır (atomik yazma, şema, onay listesi kilidi).
 */
export function n8nUclariniKur(app: FastifyInstance, c: Calistirici, dogrulayici: Dogrulayici, takvim: YayinTakvimcisi): void {
  const y = c.yardimci;

  /** Gövdeyi şemayla ve gereken alanlarla denetler; uygunsa gövdeyi döner. */
  function govde(sema: string, gereken: string[], body: unknown, yanit: FastifyReply): any {
    const hata = dogrulayici.dogrula(sema, body ?? {});
    const eksik = gereken.filter((a) => (body as any)?.[a] === undefined);
    if (hata || eksik.length) {
      void yanit.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: hata ?? `Eksik alan: ${eksik.join(", ")}` });
      return undefined;
    }
    return body;
  }

  const n8nOlayi = (g: any, mesaj: string, veri: Record<string, unknown> = {}) =>
    c.olayYaz(g.calistirma_id, { tur: "arac_sonucu", ajan: "n8n", adim: g.adim, mesaj, veri: { arac: "defter", ...(g.akis ? { akis: g.akis } : {}), ...veri } });

  /** Kurgunun otomatik kalite denetiminin özeti (kalite-raporu.json); rapor yoksa veya okunamazsa yazılmaz. */
  async function kaliteOlayi(g: any): Promise<void> {
    const k = await y.kaliteRaporu(g.calistirma_id).catch(() => undefined);
    if (!k) return;
    const hatalar = k.rapor.bulgular.filter((b: any) => b.seviye === "hata").map((b: any) => b.mesaj);
    const uyarilar = k.rapor.bulgular.filter((b: any) => b.seviye === "uyari").map((b: any) => b.mesaj);
    const ses = k.rapor.ses.denetlendi ? `ses %${Math.round((k.rapor.ses.dogruluk ?? 0) * 100)} anlaşıldı` : "ses denetlenmedi";
    await c.olayYaz(g.calistirma_id, {
      tur: hatalar.length ? "uyari" : "arac_sonucu",
      ajan: "n8n",
      adim: "kurgu",
      mesaj: hatalar.length
        ? `Otomatik kalite denetimi: ${hatalar.length} sorun. ${hatalar.join(" ")}`
        : `Otomatik kalite denetimi: sorun bulunmadı (${ses}${uyarilar.length ? `; ${uyarilar.join(" ")}` : ""}).`,
      veri: { arac: "kurgu", ...(g.akis ? { akis: g.akis } : {}), kalite: { sonuc: k.rapor.sonuc, bulgular: k.rapor.bulgular } },
    });
  }

  /** Defter veya hazırlık ucu: şema denetimi + iş + hata eşlemesi. */
  function uc(yol: string, gereken: string[], is: (g: any) => Promise<unknown>) {
    app.post(yol, async (istek, yanit) => {
      const g = govde("defter-istegi", gereken, istek.body, yanit);
      if (!g) return yanit;
      try {
        return await is(g);
      } catch (hata) {
        return hataYaniti(yanit, hata);
      }
    });
  }

  // --- n8n → çalıştırıcı: ilerleme ve sonuç ---
  app.post("/n8n/olay", async (istek, yanit) => {
    const g = govde("akis-bildirimi", [], istek.body, yanit);
    if (!g) return yanit;
    await c.olayYaz(g.calistirma_id, {
      tur: g.tur,
      ajan: "n8n",
      adim: g.adim,
      mesaj: g.mesaj,
      veri: { ...g.veri, akis: g.akis, ...(g.akis_is_id ? { akis_is_id: g.akis_is_id } : {}) },
    });
    return { tamam: true };
  });

  app.post("/n8n/akis-sonucu", async (istek, yanit) => {
    const g = govde("akis-sonucu", [], istek.body, yanit);
    if (!g) return yanit;
    const is = await c.n8n.sonucAl(g);
    if (!is) return yanit.code(404).send({ kod: "AKIS_BULUNAMADI", mesaj: `Akış işi bulunamadı: ${g.akis_is_id ?? `yürütme ${g.yurutme_id}`}` });
    return { tamam: true, akis_is_id: is.akis_is_id, durum: is.durum };
  });

  // --- n8n → çalıştırıcı: defter işleri (ajans komutlarıyla aynı sonuç) ---
  uc("/n8n/defter/adim", ["calistirma_id", "adim", "durum"], async (g) => {
    c.adimKaynagi(g.calistirma_id, g.adim, "n8n", g.akis ? { akis: g.akis } : undefined);
    const d = await y.adim(g.calistirma_id, g.adim, g.durum as AdimDurumu, { cikti: g.cikti, hata: g.hata });
    if (g.adim === "kurgu" && g.durum === "tamamlandi") await kaliteOlayi(g);
    return { tamam: true, adim: d.adimlar.find((a) => a.ad === g.adim) };
  });
  uc("/n8n/defter/durum", ["calistirma_id", "durum"], async (g) => {
    if (!["onay_bekliyor", "tamamlandi", "hata"].includes(g.durum)) throw new YardimciHatasi(`Çalıştırma durumu olamaz: ${g.durum}`);
    const d = await y.durum(g.calistirma_id, g.durum, { videoId: g.video_id, hata: g.hata });
    return { tamam: true, durum: d.durum, video_id: d.video_id, hata: d.hata };
  });
  uc("/n8n/defter/altyazi-aktar", ["calistirma_id"], async (g) => {
    const sayi = await y.altyaziAktar(g.calistirma_id);
    await n8nOlayi(g, `Altyazı aktarıldı: ${sayi} kelime (ses/anlatim.json → istekler/kurgu.json).`, { kelime_sayisi: sayi });
    return { tamam: true, kelime_sayisi: sayi };
  });
  uc("/n8n/defter/onaya-sun", ["calistirma_id"], async (g) => {
    const kayit = await y.onayaSun(g.calistirma_id);
    await n8nOlayi(g, `Onay listesine eklendi: ${kayit.video_id} (bekliyor).`, { video_id: kayit.video_id });
    return { tamam: true, kayit };
  });
  uc("/n8n/defter/hafiza-esitle", [], async (g) => {
    const sayi = await y.hafizaEsitle();
    if (g.calistirma_id) await n8nOlayi(g, `Ajans hafızası onay listesiyle eşitlendi (${sayi} kayıt güncellendi).`);
    return { tamam: true, guncellenen: sayi };
  });
  uc("/n8n/defter/konu-ekle", ["calistirma_id"], async (g) => {
    const kayit = await y.konuEkle(g.calistirma_id, g.video_id);
    await n8nOlayi(g, `Konu geçmişine eklendi: ${kayit.baslik}.`, { konu_id: kayit.konu_id });
    return { tamam: true, kayit };
  });
  uc("/n8n/defter/istek-yaz", ["calistirma_id", "arac", "istek"], async (g) => {
    const is = await y.istekYaz(g.calistirma_id, g.arac, g.istek);
    await n8nOlayi(g, `${g.arac} isteği yazıldı: ${is.istek_dosyasi}.`, { dosya: is.istek_dosyasi });
    return is;
  });

  // --- n8n → çalıştırıcı: hazırlık (dosyaları sözleşmeyle denetleyip akışa verir) ---
  uc("/n8n/hazirla/uretim", ["calistirma_id"], (g) => y.hazirlaUretim(g.calistirma_id));
  uc("/n8n/hazirla/anlatim", ["calistirma_id"], async (g) => {
    const s = await y.anlatimDenetle(g.calistirma_id);
    if (s.denetlendi) await n8nOlayi(g, `Anlatım ${s.sure} sn; ${s.plan_suresi} sn'lik sahne planına sığıyor.`, { sure: s.sure, plan_suresi: s.plan_suresi });
    return s;
  });
  uc("/n8n/hazirla/is", ["calistirma_id", "arac", "istek_dosyasi"], (g) => y.hazirlaIs(g.calistirma_id, g.arac, g.istek_dosyasi));
  uc("/n8n/hazirla/yayin", ["calistirma_id", "video_id"], (g) => y.hazirlaYayin(g.calistirma_id, g.video_id));
  uc("/n8n/hazirla/istatistik", ["calistirma_id"], (g) => y.hazirlaIstatistik(g.calistirma_id));
  // Zamanlama akışı: aynı türden çalıştırma sürüyor veya sıradaysa yeni çalıştırma başlatılmaz (çift tetikleme yok).
  uc("/n8n/hazirla/zamanlama", ["tur"], async (g) => ({ tur: g.tur, calisan_veya_sirada: c.aktifVeyaSirada(g.tur) }));

  // Yayın takvimi akışı (her dakika): vadesi gelen paylaşımı ve yeniden denemeleri başlatır.
  app.post("/n8n/yayin-takvimi/tetikle", async () => ({ tamam: true, baslatilan: await takvim.tetikle() }));

  // --- şef (ajans akis) → çalıştırıcı: akış başlatma ve bekleme ---
  app.post("/n8n/akis-baslat", async (istek, yanit) => {
    const g: any = istek.body ?? {};
    if (typeof g.akis !== "string" || !AKIS_DESENI.test(g.akis) || typeof g.calistirma_id !== "string") {
      return yanit.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: "Gövde {akis, calistirma_id} olmalı." });
    }
    if (!(await c.durumOku(g.calistirma_id))) {
      return yanit.code(404).send({ kod: "CALISTIRMA_BULUNAMADI", mesaj: `Çalıştırma bulunamadı: ${g.calistirma_id}` });
    }
    try {
      const orkestrator = await y.servisAdresi("orkestrator");
      return yanit.code(202).send(await c.n8n.baslat(g.akis, g.calistirma_id, orkestrator, g.video_id));
    } catch (hata) {
      if (hata instanceof N8nHatasi) {
        await c.olayYaz(g.calistirma_id, { tur: "uyari", ajan: "n8n", mesaj: `n8n "${akisAdi(g.akis)}" akışı başlatılamadı: ${hata.kod} — ${hata.message}`, veri: { arac: "n8n", akis: g.akis, hata: { kod: hata.kod, mesaj: hata.message } } });
      }
      return hataYaniti(yanit, hata);
    }
  });

  app.get<{ Params: { id: string }; Querystring: { bekle_sn?: string } }>("/n8n/akis/:id", async (istek, yanit) => {
    const sn = Math.min(60, Math.max(0, Number(istek.query.bekle_sn ?? 0) || 0));
    try {
      return await c.n8n.bekle(istek.params.id, sn);
    } catch (hata) {
      return hataYaniti(yanit, hata);
    }
  });
}
