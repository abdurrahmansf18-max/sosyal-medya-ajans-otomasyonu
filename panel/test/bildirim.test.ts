import { describe, expect, it } from "vitest";
import { bildirimOzeti, bildirimSesi, durduBildirimi, hazirBildirimi, paylasilamadiBildirimi, yeniOlaylar } from "../src/lib/bildirim";
import type { CalistirmaDurumu, OnayKaydi } from "../src/lib/tipler";

const SIMDI = Date.parse("2026-12-25T12:00:00Z");

const video = (id: string, durum: OnayKaydi["durum"], zaman: string): OnayKaydi => ({
  video_id: `v-${id}`,
  calistirma_klasoru: `veri/calistirmalar/${id}`,
  video_dosyasi: "son-video.mp4",
  baslik: `Video ${id}`,
  aciklama_metni: "",
  etiketler: [],
  durum,
  olusturma_zamani: zaman,
});

const calistirma = (id: string, ek: Partial<CalistirmaDurumu>): CalistirmaDurumu => ({
  calistirma_id: id,
  tur: "icerik",
  baslangic: "2026-12-25T11:00:00Z",
  durum: "hata",
  adimlar: [{ ad: "konu", durum: "tamamlandi" }],
  bitis: "2026-12-25T11:30:00Z",
  hata: { kod: "ARAC_ZAMAN_ASIMI", mesaj: "…" },
  ...ek,
});

describe("Bildirim özeti", () => {
  it("onay bekleyen videoları yeniden eskiye verir; karar verilmişleri almaz", () => {
    const o = bildirimOzeti(
      [video("2026-12-25-1", "bekliyor", "2026-12-25T09:00:00Z"), video("2026-12-25-2", "bekliyor", "2026-12-25T11:40:00Z"), video("2026-12-24-1", "onaylandi", "2026-12-24T09:00:00Z")],
      [],
      SIMDI,
    );
    expect(o.hazir.map((v) => v.video_id)).toEqual(["v-2026-12-25-2", "v-2026-12-25-1"]);
    expect(o.hazir[0]).toMatchObject({ baslik: "Video 2026-12-25-2", calistirma_id: "2026-12-25-2" });
  });

  it("duran üretim: kullanıcının durdurduğu, yeniden denenecek, eski veya video dışı işler bildirilmez", () => {
    const o = bildirimOzeti(
      [],
      [
        calistirma("2026-12-25-3", { video_basligi: "Uydu" }),
        calistirma("2026-12-25-4", { hata: { kod: "KULLANICI_IPTAL", mesaj: "" } }),
        calistirma("2026-12-25-5", { hata: { kod: "CLAUDE_SINIRI", mesaj: "" } }),
        calistirma("2026-12-25-6", { durum: "sirada", hata: undefined, bitis: undefined, yeniden_deneme: { onceki: "2026-12-25-5", neden: "claude_siniri" } }),
        calistirma("2026-12-23-1", { bitis: "2026-12-23T10:00:00Z" }),
        calistirma("2026-12-25-7", { tur: "analiz" }),
        calistirma("2026-12-25-8", { durum: "onay_bekliyor", hata: undefined }),
      ],
      SIMDI,
    );
    expect(o.duran).toEqual([{ calistirma_id: "2026-12-25-3", baslik: "Uydu", kod: "ARAC_ZAMAN_ASIMI", zaman: "2026-12-25T11:30:00Z" }]);
  });

  it("Claude sınırından sonraki yeniden deneme de durursa bildirilir", () => {
    const o = bildirimOzeti(
      [],
      [calistirma("2026-12-25-6", { hata: { kod: "CLAUDE_SINIRI", mesaj: "" }, yeniden_deneme: { onceki: "2026-12-25-5", neden: "claude_siniri" } })],
      SIMDI,
    );
    expect(o.duran.map((d) => d.calistirma_id)).toEqual(["2026-12-25-6"]);
    expect(durduBildirimi(o.duran[0]).metin).toContain("Claude kullanım sınırı");
  });
});

describe("Yeni olaylar", () => {
  const ozet = (hazir: string[], duran: string[] = []) => ({
    hazir: hazir.map((id) => ({ video_id: `v-${id}`, baslik: id, calistirma_id: id, zaman: "2026-12-25T11:00:00Z" })),
    duran: duran.map((id) => ({ calistirma_id: id, kod: "KALITE_KONTROLU", zaman: "2026-12-25T11:00:00Z" })),
  });

  it("sekme açıldığında var olanlar bildirilmez, sonradan gelen bir kez bildirilir", () => {
    const ilk = yeniOlaylar(null, ozet(["a"]));
    expect(ilk.yeni).toEqual([]);
    const ikinci = yeniOlaylar(ilk.bilinen, ozet(["b", "a"], ["c"]));
    expect(ikinci.yeni.map((b) => b.anahtar)).toEqual(["hazir:v-b", "durdu:c"]);
    expect(ikinci.yeni[0]).toMatchObject({ baslik: "Video hazır", metin: "b", baglanti: "/onay", eylem: "İncele ve onayla" });
    expect(ikinci.yeni[1]).toMatchObject({ baslik: "Video üretilemedi", baglanti: "/calistirmalar/c" });
    expect(ikinci.yeni[1].metin).toContain("Kalite kontrolünden geçmedi");
    expect(yeniOlaylar(ikinci.bilinen, ozet(["b", "a"], ["c"])).yeni).toEqual([]);
  });

  it("hatalar kapalıyken yalnızca hazır video bildirilir; kapalıyken gelen hata sonradan da çalmaz", () => {
    const ilk = yeniOlaylar(new Set(), ozet(["a"], ["c"]), false);
    expect(ilk.yeni.map((b) => b.anahtar)).toEqual(["hazir:v-a"]);
    expect(yeniOlaylar(ilk.bilinen, ozet(["a"], ["c"]), true).yeni).toEqual([]);
  });

  it("bildirim metinleri", () => {
    expect(hazirBildirimi({ video_id: "v-1", baslik: "Prizma", calistirma_id: "1", zaman: "" }).anahtar).toBe("hazir:v-1");
    const p = paylasilamadiBildirimi({ calistirma_id: "2026-12-25-9", baslik: "Prizma", yenidenDenenecek: true });
    expect(p).toMatchObject({ anahtar: "paylasilamadi:2026-12-25-9", tur: "paylasilamadi", baglanti: "/calistirmalar/2026-12-25-9" });
    expect(p.metin).toBe("Prizma. Kendiliğinden yeniden denenecek.");
    expect(durduBildirimi({ calistirma_id: "x", baslik: "Uydu neden düşmez?", kod: "KALITE_KONTROLU", zaman: "" }).metin).toBe(
      "Uydu neden düşmez? Kalite kontrolünden geçmedi, onaya gönderilmedi.",
    );
  });
});

describe("Bildirim sesi", () => {
  it("geçerli, kısa, kırpılmamış bir WAV üretir", () => {
    for (const tur of ["hazir", "durdu"] as const) {
      const wav = bildirimSesi(tur);
      const g = new DataView(wav.buffer);
      const metin = (yer: number) => String.fromCharCode(...wav.slice(yer, yer + 4));
      expect(metin(0)).toBe("RIFF");
      expect(metin(8)).toBe("WAVE");
      expect(g.getUint32(24, true)).toBe(22_050);
      const sure = g.getUint32(40, true) / 2 / 22_050;
      expect(sure).toBeGreaterThan(0.8);
      expect(sure).toBeLessThan(1.5);
      let tepe = 0;
      for (let i = 44; i < wav.length; i += 2) tepe = Math.max(tepe, Math.abs(g.getInt16(i, true)));
      expect(tepe).toBeGreaterThan(0.2 * 0x7fff);
      expect(tepe).toBeLessThan(0x7fff); // kırpılma yok
      expect(Math.abs(g.getInt16(wav.length - 2, true))).toBeLessThan(50); // sonda tıkırtı yok
    }
  });
});
