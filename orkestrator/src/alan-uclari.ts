import type { FastifyInstance, FastifyReply } from "fastify";
import { AlanHatasi, VARSAYILAN_ALAN, ekipOzeti, type AlanKarti } from "./alanlar.js";
import { AyarHatasi, farkMetni } from "./ayar-yonetimi.js";
import type { Calistirici } from "./calistirici.js";
import type { Sohbetler } from "./sohbet.js";

/**
 * İçerik alanlarının uçları (sozlesme/README.md → "İçerik alanları"). Şef sohbette kart taslağı yazar ve kullanıcı
 * isterse alanı kapatır/açar; kartı onaylamak, reddetmek ve önceki sürüme dönmek yalnızca panelden yapılır.
 */
export function alanUclariniKur(app: FastifyInstance, c: Calistirici, sohbetler?: Sohbetler): void {
  const alanlar = c.alanYonetimi;

  const hataYaniti = (yanit: FastifyReply, e: unknown) => {
    if (e instanceof AlanHatasi || e instanceof AyarHatasi) return yanit.code(e.http).send({ kod: e.kod, mesaj: e.message });
    throw e;
  };

  /** Genel ayarda seçili alan kapandıysa Bilim'e döner (kapalı alan seçili kalamaz). */
  async function seciliyseBilimeDon(alanId: string): Promise<string | undefined> {
    const secili = (await c.ayarYonetimi.liste()).find((a) => a.anahtar === "icerik_alani")?.deger;
    if (secili !== alanId) return undefined;
    return farkMetni(await c.ayarYonetimi.degistir({ icerik_alani: VARSAYILAN_ALAN }));
  }

  const kisaKart = (k: AlanKarti) => ({
    alan_id: k.alan_id, ad: k.ad, surum: k.surum, konu_alanlari: k.konu_alanlari.map((a) => a.ad),
    hesap: k.hesap ?? null, ekip: ekipOzeti(k),
  });

  // --- Şefin `ajans` komutları ---

  app.get("/sef/alanlar", async (_istek, yanit) => {
    try {
      const o = await alanlar.ozet();
      const secili = (await c.ayarYonetimi.liste()).find((a) => a.anahtar === "icerik_alani")?.deger ?? VARSAYILAN_ALAN;
      return {
        secili,
        alanlar: o.alanlar.map((a) => ({ ...kisaKart(a.kart), durum: a.durum, ...(a.ekip_yonetir ? { ekip_yonetir: true, kart_dosyasi: "alanlar/bilim.json" } : {}) })),
        bekleyen_taslaklar: o.taslaklar.map((t) => ({ taslak_id: t.taslak_id, alan_id: t.kart.alan_id, ad: t.kart.ad, zaman: t.zaman })),
        kartlarin_tamami: "veri/alanlar.json (alanlar[].kart) ve alanlar/bilim.json",
      };
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  app.post("/sef/alan-taslak", async (istek, yanit) => {
    const g: any = istek.body ?? {};
    try {
      if (!sohbetler?.yetkiliMi(g.sohbet_id, g.yetki)) {
        throw new AlanHatasi("YALNIZCA_SOHBET", "Alan kartı taslağı yalnızca kullanıcıyla konuşurken yazılır.", 403);
      }
      const taslak = await alanlar.taslakEkle(g.kart, String(g.gerekce ?? ""));
      await sohbetler.islemYaz(
        g.sohbet_id,
        `Alan kartı taslağı onayınızı bekliyor: ${taslak.kart.ad} (Ayarlar → İçerik alanları). Onaylanmadan hiçbir videoda kullanılmaz.`,
        { taslak_id: taslak.taslak_id, alan_id: taslak.kart.alan_id },
      );
      return yanit.code(202).send({
        uygulandi: false, taslak_id: taslak.taslak_id, alan_id: taslak.kart.alan_id, surum: taslak.kart.surum,
        not: "Taslak kaydedildi; kullanıcı panelde (Ayarlar → İçerik alanları) onaylarsa geçerli olur.",
      });
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  app.post("/sef/alan-durum", async (istek, yanit) => {
    const g: any = istek.body ?? {};
    try {
      if (!sohbetler?.yetkiliMi(g.sohbet_id, g.yetki)) {
        throw new AlanHatasi("YALNIZCA_SOHBET", "Alan yalnızca kullanıcı konuşmada isterse kapatılır veya açılır.", 403);
      }
      if (typeof g.dayanak !== "string" || !g.dayanak.trim() || !(await sohbetler.kullaniciSoyledi(g.sohbet_id, g.dayanak))) {
        throw new AlanHatasi("DAYANAK_YOK", "Kullanıcının bunu isteyen sözü --dayanak ile aynen yazılmalı.");
      }
      if (g.durum !== "acik" && g.durum !== "kapali") throw new AlanHatasi("GECERSIZ_ISTEK", "Durum acik veya kapali olmalı.");
      const { kayit, degisti } = await alanlar.durumDegistir(String(g.alan_id ?? ""), g.durum);
      const donus = g.durum === "kapali" && degisti ? await seciliyseBilimeDon(kayit.kart.alan_id) : undefined;
      if (degisti) {
        await sohbetler.islemYaz(g.sohbet_id, `İçerik alanı ${g.durum === "kapali" ? "kapatıldı" : "açıldı"}: ${kayit.kart.ad}${donus ? ` (${donus})` : ""}`, { alan_id: kayit.kart.alan_id, durum: g.durum });
      }
      return { uygulandi: degisti, alan_id: kayit.kart.alan_id, durum: kayit.durum, ...(donus ? { ayar: donus } : {}), ...(degisti ? {} : { not: "Alan zaten böyleydi." }) };
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  // --- Panel ---

  app.get("/alanlar", async (_istek, yanit) => {
    try {
      return await alanlar.ozet();
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  app.post<{ Params: { id: string } }>("/alanlar/taslaklar/:id/karar", async (istek, yanit) => {
    const karar = (istek.body as any)?.karar;
    if (karar !== "onay" && karar !== "ret") return yanit.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: "Gövde {karar: \"onay\" | \"ret\"} olmalı." });
    try {
      return await alanlar.taslakKarari(istek.params.id, karar);
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  app.post<{ Params: { id: string } }>("/alanlar/:id/durum", async (istek, yanit) => {
    const durum = (istek.body as any)?.durum;
    if (durum !== "acik" && durum !== "kapali") return yanit.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: "Gövde {durum: \"acik\" | \"kapali\"} olmalı." });
    try {
      const { kayit, degisti } = await alanlar.durumDegistir(istek.params.id, durum);
      const donus = durum === "kapali" && degisti ? await seciliyseBilimeDon(kayit.kart.alan_id) : undefined;
      return { ...kayit, ...(donus ? { ayar: donus } : {}) };
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  app.post<{ Params: { id: string } }>("/alanlar/:id/geri-al", async (istek, yanit) => {
    try {
      return await alanlar.geriAl(istek.params.id);
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });
}
