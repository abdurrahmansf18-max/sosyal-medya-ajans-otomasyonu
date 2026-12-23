import type { FastifyInstance, FastifyReply } from "fastify";
import type { Calistirici } from "./calistirici.js";
import { KaynakHatasi, type KullaniciKaynagi } from "./kaynaklar.js";
import type { Sohbetler } from "./sohbet.js";

/**
 * Kullanıcının kaynaklarının uçları (sozlesme/README.md → "Kaynaklar ve kaynak notu"). Panel ekler ve kaldırır;
 * şef yalnızca konuşmada, kullanıcı isterse (`--dayanak`: kullanıcının sözü aynen).
 */
export function kaynakUclariniKur(app: FastifyInstance, c: Calistirici, sohbetler?: Sohbetler): void {
  const kaynaklar = c.kaynakYonetimi;

  const hataYaniti = (yanit: FastifyReply, e: unknown) => {
    if (e instanceof KaynakHatasi) return yanit.code(e.http).send({ kod: e.kod, mesaj: e.message });
    throw e;
  };

  /** Kaynak yalnızca bilinen bir içerik alanına eklenir (kapalı alan da olur: açılınca kullanılır). */
  async function alanVarMi(alanId: unknown): Promise<string> {
    const id = String(alanId ?? "");
    const ad = (await c.alanYonetimi.butunAdlar()).get(id);
    if (!ad) throw new KaynakHatasi("ALAN_BULUNAMADI", `"${id}" adlı bir içerik alanı yok.`, 404);
    return ad;
  }

  const listele = async (alanId?: string) => {
    const [hepsi, kullanim] = await Promise.all([kaynaklar.hepsi(), kaynaklar.kullanim()]);
    return hepsi
      .filter((k) => !alanId || k.icerik_alani === alanId)
      .map((k) => ({ ...k, kullanim: kullanim.get(k.kaynak_id) ?? { sayi: 0 } }));
  };

  const ozet = (k: KullaniciKaynagi) =>
    `${k.baslik} (${k.tur === "baglanti" ? "bağlantı" : k.tur === "pdf" ? "PDF" : "metin"})`;

  // --- Panel ---

  app.get<{ Querystring: { alan?: string } }>("/kaynaklar", async (istek, yanit) => {
    try {
      return { kaynaklar: await listele(istek.query.alan || undefined) };
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  // PDF'in metni de bu istekle gelir (panel en çok EN_FAZLA_KARAKTER karakter gönderir).
  app.post("/kaynaklar", { bodyLimit: 2 * 1024 * 1024 }, async (istek, yanit) => {
    const g: any = istek.body ?? {};
    try {
      await alanVarMi(g.alan_id);
      const kayit = await kaynaklar.ekle({
        alan_id: g.alan_id, baslik: g.baslik, not: g.not || undefined, url: g.url, metin: g.metin,
        pdf: g.pdf && typeof g.pdf === "object" ? g.pdf : undefined, kirpildi: g.kirpildi === true, ekleyen: "panel",
      });
      return yanit.code(201).send(kayit);
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  app.delete<{ Params: { id: string } }>("/kaynaklar/:id", async (istek, yanit) => {
    try {
      return await kaynaklar.kaldir(istek.params.id);
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  // --- Şefin `ajans` komutları ---

  app.get<{ Querystring: { alan?: string } }>("/sef/kaynaklar", async (istek, yanit) => {
    try {
      return {
        kaynaklar: (await listele(istek.query.alan || undefined)).map((k) => ({
          kaynak_id: k.kaynak_id, icerik_alani: k.icerik_alani, tur: k.tur, baslik: k.baslik, ...(k.not ? { not: k.not } : {}),
          ...(k.url ? { url: k.url } : {}), ...(k.dosya ? { dosya: k.dosya, karakter: k.karakter } : {}),
          kullanildigi_konu: k.kullanim.sayi,
        })),
        not: "Kaynak notunu konu ajanı yazar; sen kaynağın içeriğini değiştirmezsin.",
      };
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  /** Konuşmada mı ve kullanıcı bunu istedi mi? */
  async function kullaniciIstedi(g: any, ne: string): Promise<void> {
    if (!sohbetler?.yetkiliMi(g.sohbet_id, g.yetki)) throw new KaynakHatasi("YALNIZCA_SOHBET", `${ne} yalnızca kullanıcıyla konuşurken yapılır.`, 403);
    if (typeof g.dayanak !== "string" || !g.dayanak.trim() || !(await sohbetler.kullaniciSoyledi(g.sohbet_id, g.dayanak))) {
      throw new KaynakHatasi("DAYANAK_YOK", "Kullanıcının bunu isteyen sözü --dayanak ile aynen yazılmalı.");
    }
  }

  app.post("/sef/kaynak-ekle", async (istek, yanit) => {
    const g: any = istek.body ?? {};
    try {
      await kullaniciIstedi(g, "Kaynak ekleme");
      const alanAdi = await alanVarMi(g.alan_id);
      const kayit = await kaynaklar.ekle({
        alan_id: g.alan_id, baslik: g.baslik, not: g.not || undefined, url: g.url, metin: g.metin, ekleyen: "sef", dayanak: g.dayanak,
      });
      await sohbetler!.islemYaz(g.sohbet_id, `Kaynak eklendi (${alanAdi}): ${ozet(kayit)}`, { kaynak_id: kayit.kaynak_id, alan_id: kayit.icerik_alani });
      return yanit.code(201).send({ uygulandi: true, kaynak_id: kayit.kaynak_id, alan_id: kayit.icerik_alani, tur: kayit.tur });
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });

  app.post("/sef/kaynak-kaldir", async (istek, yanit) => {
    const g: any = istek.body ?? {};
    try {
      await kullaniciIstedi(g, "Kaynak kaldırma");
      const kayit = await kaynaklar.kaldir(String(g.kaynak_id ?? ""));
      await sohbetler!.islemYaz(g.sohbet_id, `Kaynak kaldırıldı: ${ozet(kayit)}`, { kaynak_id: kayit.kaynak_id, alan_id: kayit.icerik_alani });
      return { uygulandi: true, kaynak_id: kayit.kaynak_id };
    } catch (e) {
      return hataYaniti(yanit, e);
    }
  });
}
