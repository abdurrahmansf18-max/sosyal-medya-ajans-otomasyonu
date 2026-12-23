import type { FastifyInstance, FastifyReply } from "fastify";
import { AyarHatasi, farkMetni, secimMetni, type AyarSecimleri } from "./ayar-yonetimi.js";
import { saatte } from "./claude-siniri.js";
import { CalistirmaHatasi, type Calistirici } from "./calistirici.js";
import type { Sohbetler } from "./sohbet.js";
import { YardimciHatasi } from "./yardimci.js";

/**
 * Şefin `ajans` komutlarıyla kullandığı uçlar ve önerilere kullanıcının kararı (sozlesme/README.md →
 * "Şefin ayar değiştirmesi"). Kural burada, kodla uygulanır: değişiklik yalnızca kullanıcının mesajına
 * yazılan yanıttan ve onun kendi sözüne dayanarak doğrudan yapılır; geri kalan her şey öneridir.
 */
export function sefUclariniKur(app: FastifyInstance, c: Calistirici, sohbetler?: Sohbetler): void {
  const a = c.ayarYonetimi;

  const hataYaniti = (yanit: FastifyReply, e: unknown) => {
    if (e instanceof AyarHatasi || e instanceof CalistirmaHatasi) return yanit.code(e.http).send({ kod: e.kod, mesaj: e.message });
    throw e;
  };

  /** Kullanıcının süren konuşması mı; öyleyse dayanak gerçekten onun sözü mü? */
  async function kullaniciIstedi(g: any): Promise<boolean> {
    if (!sohbetler?.yetkiliMi(g.sohbet_id, g.yetki)) return false;
    if (typeof g.dayanak !== "string" || !g.dayanak.trim()) {
      throw new AyarHatasi("DAYANAK_YOK", "Kullanıcının bunu isteyen sözü --dayanak ile yazılmalı. Kendi fikrinse --oneri \"<gerekçe>\" kullan.");
    }
    if (!(await sohbetler.kullaniciSoyledi(g.sohbet_id, g.dayanak))) {
      throw new AyarHatasi("DAYANAK_YOK", "Dayanak, kullanıcının bu konuşmadaki mesajlarında geçmiyor; sözünü aynen alıntıla. Kullanıcı istemediyse --oneri ile öner.");
    }
    return true;
  }

  app.get("/sef/ayarlar", async (_istek, yanit) => {
    try {
      return { ayarlar: await a.liste(), takvim: await a.takvim() };
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  app.post("/sef/ayar-degistir", async (istek, yanit) => {
    const g: any = istek.body ?? {};
    const secimler: AyarSecimleri = g.degisiklikler ?? {};
    try {
      if (!g.oneri && (await kullaniciIstedi(g))) {
        const degisiklikler = await a.degistir(secimler);
        if (degisiklikler.length) await sohbetler!.islemYaz(g.sohbet_id, farkMetni(degisiklikler), { degisiklikler });
        return { uygulandi: true, degisiklikler, ...(degisiklikler.length ? {} : { not: "Ayarlar zaten böyleydi." }) };
      }
      const konusmada = sohbetler?.yetkiliMi(g.sohbet_id, g.yetki) ?? false;
      const oneri = await a.oner(secimler, String(g.oneri || g.dayanak || ""), konusmada ? "sohbet" : "calistirma");
      if (konusmada) await sohbetler!.islemYaz(g.sohbet_id, `Öneri, onayınızı bekliyor: ${farkMetni(oneri.ozet)}`, { oneri_id: oneri.oneri_id });
      return yanit.code(202).send({ uygulandi: false, oneri_id: oneri.oneri_id, not: "Öneri olarak kaydedildi; kullanıcı panelde (Ayarlar) onaylarsa uygulanır." });
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  app.post("/sef/calistir", async (istek, yanit) => {
    const g: any = istek.body ?? {};
    try {
      if (!(await kullaniciIstedi(g))) {
        throw new AyarHatasi("YALNIZCA_SOHBET", "Çalıştırma yalnızca kullanıcı konuşmada isterse başlatılır.", 403);
      }
      if (g.tur !== "icerik" && g.tur !== "analiz") throw new AyarHatasi("GECERSIZ_ISTEK", "Konuşmada yalnızca içerik veya analiz başlatılır; yayın panelden yapılır.");
      const baslatilan = await c.baslat({ tur: g.tur, ...(g.not ? { not: g.not } : {}), ...(g.ayarlar ? { ayarlar: g.ayarlar } : {}) });
      const ozel = g.ayarlar ? secimMetni(await a.videoSecimleri(g.ayarlar)) : "";
      const ne = g.tur === "analiz" ? "Analiz" : "Video üretimi";
      const neden = [
        ...(baslatilan.sira > 0 ? [`önünde ${baslatilan.sira} iş var`] : []),
        ...(baslatilan.en_erken_baslama ? [`Claude kullanım sınırı dolu, ${saatte(baslatilan.en_erken_baslama)} başlar`] : []),
      ];
      const metin = neden.length ? `${ne} sıraya alındı (${neden.join("; ")})` : `${ne} başlatıldı`;
      await sohbetler!.islemYaz(g.sohbet_id, `${metin}${ozel ? ` (${ozel})` : ""}`, { calistirma_id: baslatilan.calistirma_id });
      return yanit.code(202).send(baslatilan);
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  // Şefin bitmiş videoya kalite incelemesi (ajans kalite): rapora yazılır, olay akışında görünür.
  app.post("/sef/kalite", async (istek, yanit) => {
    const g: any = istek.body ?? {};
    try {
      const id = c.yardimci.kimlik(String(g.calistirma_id ?? ""));
      const s = await c.yardimci.kaliteIncele(id, String(g.sonuc ?? ""), String(g.not ?? ""));
      await c.olayYaz(id, {
        tur: "ajan_mesaji",
        ajan: "orkestrator",
        adim: "onaya_sunma",
        mesaj: `Kalite incelemesi: ${s.sonuc === "gecti" ? "geçti" : "kaldı"}. ${String(g.not).trim()}`,
        veri: { kalite: s },
      });
      return { calistirma_id: id, ...s };
    } catch (e) {
      if (e instanceof YardimciHatasi) {
        const [, kod, mesaj] = /^([A-Z][A-Z0-9_]+): ([^]*)$/.exec(e.message) ?? [undefined, "KALITE_INCELEMESI", e.message];
        return yanit.code(422).send({ kod, mesaj });
      }
      return hataYaniti(yanit, e);
    }
  });

  // --- Panel → çalıştırıcı: kullanıcının öneriye kararı (panel listeyi veri/oneriler.json'dan okur) ---
  app.post<{ Params: { id: string } }>("/oneriler/:id/karar", async (istek, yanit) => {
    const karar = (istek.body as any)?.karar;
    if (karar !== "onay" && karar !== "ret") return yanit.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: "Gövde {karar: \"onay\" | \"ret\"} olmalı." });
    try {
      return await a.oneriKarari(istek.params.id, karar);
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });
}
