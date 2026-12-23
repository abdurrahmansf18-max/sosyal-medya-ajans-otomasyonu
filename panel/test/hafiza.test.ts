import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GET } from "../src/app/api/hafiza/route";
import { durumCoz, hafizaGorunumu, kaynakMetni, tabloOku, tarihleriOkunur } from "../src/lib/hafiza";
import { ortamKur } from "./yardimci";

const SABLON = resolve(__dirname, "../../ajans/hafiza-sablonu");
const sablon = (d: string) => readFileSync(join(SABLON, d), "utf8");

const HEDEFLER = `${sablon("hedefler.md").trimEnd()}
| 2026-12-10 | Uzay haftası | konuşma · 2026-12-10 | 2026-12-10 / 2026-12-17 | süresi doldu |
| 2026-12-21 | Robotik ağırlıklı | konuşma · 2026-12-21 · "bu hafta robotik ağırlıklı olsun" | 2026-12-21 / 2026-12-28 | aktif |
| 2026-12-01 | Matematik ağırlıklı | konuşma | 2026-12-01 / 2026-12-07 | aktif |
| 2026-12-22 | Yılbaşı videosu | konuşma | 2026-12-31'e kadar | doğrulanmamış |
`;
const TERCIHLER = `${sablon("kullanici-tercihleri.md").trimEnd()}
| 2026-12-05 | Açılış bir soruyla başlasın | ret · v-2026-12-05-1 · "giriş yavaş" | aktif | senaryo |
| 2026-12-14 | Onaylanan konular ve anlatım: LiDAR | onay · v-2026-12-14-1 | bilgi | konu seçimi |
| 2026-12-07 | Kısa cümleler | konuşma · s-2026-12-07-1 · "cümleler kısa olsun" | aktif | senaryo |
| 2026-12-12 | Onaylanan konular ve anlatım: Uydular, Kâğıt katlama | onay · v-2026-12-12-1, v-2026-12-12-2 | aktif | konu seçimi |
| 2026-12-13 | Kısa ve net anlatım | onay · v-2026-12-13-1 · "kısa ve net, böyle devam" | aktif | senaryo |
| 2026-12-18 | Ses Emma olsun | konuşma · 2026-12-18 | değiştirildi (2026-12-21: Ses Ava olsun) | seslendirme |
| 2026-12-20 | Fon müziği yok | konuşma · 2026-12-20 | kaldırıldı (2026-12-22) | müzik |
| 2026-12-21 | Kısa giriş \\| hızlı | konuşma | çelişki (2026-12-21: Açılış ile; kullanıcıya sorulacak) | senaryo |
| 2026-12-22 | — (ana yapı isteği; ekip taleplerine yazıldı) | onay · v-2026-12-22-1 · "onaysız paylaş" | ekip talebi | — |
`;
const EKIP = `${sablon("ekip-talepleri.md").trimEnd()}
| 2026-12-15 | Koyu tema | konuşma | Panel kodu | uygulandı (2026-12-22) |
| 2026-12-20 | Uzun video | konuşma | Biçim değişikliği kod ister | yeni |
`;

describe("Hafıza ekranı", () => {
  it("tabloyu başlık adıyla okur; kaçışlı dikey çizgi hücreyi bölmez", () => {
    expect(tabloOku("| A | B |\n|---|---|\n| 1 | x \\| y |")).toEqual([{ A: "1", B: "x | y" }]);
  });

  it("durum, kaynak ve tarihler okunur hâle gelir", () => {
    expect(durumCoz("değiştirildi (2026-12-21: Ses Ava olsun)", "tercih")).toEqual({ ad: "Değiştirildi", ayrinti: `${tarihleriOkunur("2026-12-21")}: Ses Ava olsun`, yer: "gecmis" });
    expect(durumCoz("kaldırıldı (2026-12-22)", "hedef").yer).toBe("gecmis");
    expect(durumCoz("doğrulanmamış", "tercih")).toMatchObject({ ad: "Sana sorulacak", yer: "sorulacak" });
    expect(durumCoz("reddedildi (2026-12-22: kapsam dışı)", "ekip")).toMatchObject({ ad: "Reddedildi", yer: "ekip" });
    expect(kaynakMetni('konuşma · 2026-12-21 · "müzik az olsun"')).toBe("Sohbette söylendi · «müzik az olsun»");
    expect(kaynakMetni('ret · v-2026-12-05-1 · "giriş yavaş"')).toBe("Video reddi · «giriş yavaş»");
    expect(kaynakMetni("onay · v-2026-12-12-1, v-2026-12-12-2")).toBe("Video onayı");
    expect(kaynakMetni('konuşma · s-2026-12-07-1 · "müzik az olsun"')).toBe("Sohbette söylendi · «müzik az olsun»");
    expect(kaynakMetni("konuşma · 2026-12-07 · s-2026-12-07-1")).toBe("Sohbette söylendi");
    expect(kaynakMetni("konuşma s-2026-12-07-1")).toBe("konuşma");
    expect(kaynakMetni('not · 2026-12-20-2 · "hep kısa giriş"')).toBe("Üretim notu · «hep kısa giriş»");
    expect(kaynakMetni("—")).toBeUndefined();
    expect(tarihleriOkunur("2026-12-01 / 2026-12-07", 2026)).toBe("1 Aralık / 7 Aralık");
    expect(tarihleriOkunur("2026-08-02", 2027)).toBe("2 Ağustos 2026");
  });

  it("kayıtlar yerine ayrılır: geçerli, sorulacak, ekip, geçmiş (arşiv dahil); en yenisi önce", () => {
    const g = hafizaGorunumu(
      {
        hedefler: HEDEFLER,
        tercihler: TERCIHLER,
        ekip: EKIP,
        arsiv: [{ tur: "tercih", metin: "| Tarih | Tercih | Dayanak | Durum | Etkilediği alanlar |\n|---|---|---|---|---|\n| 2026-08-02 | Eski bilgi | onay · v-2026-08-02-1 | bilgi | konu |" }],
        konuGecmisi: { konular: [{ tarih: "2026-12-20", alan: "robotik", baslik: "Denge", onay_durumu: "onaylandi" }, { tarih: "2026-12-21", alan: "bilim", baslik: "Nöron" }, { tarih: "2026-12-22", alan: "robotik", baslik: "LiDAR" }] },
        sohbetler: [{ sohbet_id: "s-2026-12-22-1", baslik: "Robotik", ozet: "Robotik istendi.", zaman: "2026-12-22T17:06:00Z" }],
      },
      "2026-12-23",
    );
    expect(g.mevcut).toBe(true);
    expect(g.hedefler.map((k) => k.metin)).toEqual(["Robotik ağırlıklı"]);
    expect(g.hedefler[0]).toMatchObject({ tarih: "2026-12-21", gecerlilik: tarihleriOkunur("2026-12-21 / 2026-12-28"), kaynak: "Sohbette söylendi · «bu hafta robotik ağırlıklı olsun»" });
    // Eski kurala göre "aktif" yazılmış notsuz onay da tercih sayılmaz; notlu onay tercihtir.
    expect(g.tercihler.map((k) => k.metin)).toEqual(["Kısa ve net anlatım", "Kısa cümleler", "Açılış bir soruyla başlasın"]);
    expect(g.tercihler[1]).toMatchObject({ kaynak: "Sohbette söylendi · «cümleler kısa olsun»", sohbet_id: "s-2026-12-07-1" });
    expect(g.tercihler[0].sohbet_id).toBeUndefined();
    expect(g.onaylar.map((k) => [k.metin, k.arsivde ?? false])).toEqual([
      ["Onaylanan konular ve anlatım: LiDAR", false],
      ["Onaylanan konular ve anlatım: Uydular, Kâğıt katlama", false],
      ["Eski bilgi", true],
    ]);
    expect(g.sorulacaklar.map((k) => [k.tur, k.metin])).toEqual([
      ["hedef", "Yılbaşı videosu"],
      ["tercih", "Kısa giriş | hızlı"],
    ]);
    expect(g.ekip.map((k) => [k.metin, k.durum])).toEqual([
      ["Uzun video", "Ekibe iletildi"],
      ["Koyu tema", "Uygulandı"],
    ]);
    // Süresi geçmiş ama "aktif" kalmış hedef geçmişe düşer; ana yapı satırı gösterilmez.
    expect(g.gecmis.map((k) => [k.metin, k.durum, k.arsivde ?? false])).toEqual([
      ["Fon müziği yok", "Kaldırıldı", false],
      ["Ses Emma olsun", "Değiştirildi", false],
      ["Uzay haftası", "Süresi doldu", false],
      ["Matematik ağırlıklı", "Süresi doldu", false],
    ]);
    expect(g.konular.toplam).toBe(3);
    expect(g.konular.alanlar).toEqual([
      { alan: "robotik", sayi: 2 },
      { alan: "bilim", sayi: 1 },
    ]);
    expect(g.konular.son[0]).toEqual({ tarih: "2026-12-22", alan: "robotik", baslik: "LiDAR" });
    expect(g.sohbetler).toHaveLength(1);
  });

  it("GET /api/hafiza dosyalardan ve konuşma özetlerinden okur; hafıza yoksa boş", async () => {
    const o = ortamKur();
    expect(((await (await GET()).json()) as any).mevcut).toBe(false);
    const h = join(o.dizin, "veri/hafiza");
    mkdirSync(join(h, "arsiv"), { recursive: true });
    writeFileSync(join(h, "hedefler.md"), HEDEFLER);
    writeFileSync(join(h, "kullanici-tercihleri.md"), TERCIHLER);
    writeFileSync(join(h, "ekip-talepleri.md"), EKIP);
    writeFileSync(join(h, "arsiv", "hedefler.md"), "| Tarih | Hedef | Kaynak | Geçerlilik | Durum |\n|---|---|---|---|---|\n| 2026-07-01 | Yaz serisi | konuşma | 2026-07-31 | süresi doldu |\n");
    for (const [id, ozet] of [["s-2026-12-21-1", "Eski özet."], ["s-2026-12-22-1", "Yeni özet."], ["s-2026-12-22-2", undefined]] as const) {
      mkdirSync(join(o.dizin, "veri/sohbetler", id), { recursive: true });
      writeFileSync(
        join(o.dizin, "veri/sohbetler", id, "sohbet.json"),
        JSON.stringify({ sohbet_id: id, olusturma_zamani: `${id.slice(2, 12)}T10:00:00Z`, son_mesaj_zamani: `${id.slice(2, 12)}T11:00:00Z`, durum: "hazir", mesaj_sayisi: 2, baslik: id, ...(ozet ? { ozet } : {}) }),
      );
    }
    const yanit = await GET();
    expect(yanit.status).toBe(200);
    const g = (await yanit.json()) as any;
    expect(g.mevcut).toBe(true);
    expect(g.tercihler.at(-1).metin).toBe("Açılış bir soruyla başlasın");
    expect(g.gecmis.at(-1)).toMatchObject({ tur: "hedef", metin: "Yaz serisi", arsivde: true });
    expect(g.sohbetler.map((s: any) => s.ozet)).toEqual(["Yeni özet.", "Eski özet."]);
  });
});
