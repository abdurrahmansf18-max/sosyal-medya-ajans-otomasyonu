import { describe, expect, it } from "vitest";
import {
  acikSorular,
  arsivlenecekler,
  hafizaDegisiklikleri,
  hedefleriOku,
  islenmemisKararlar,
  notsuzOnaylariAyir,
  tabloOku,
  tercihleriOku,
  videoGeciyor,
} from "../src/baglam-ozeti.js";

describe("hazır bağlam özeti", () => {
  it("tabloyu başlık adıyla okur; hücredeki kaçışlı çizgi hücreyi bölmez", () => {
    expect(tabloOku("metin\n| A | B |\n|---|:-:|\n| 1 | onay\\|ret |\n\n| C |\n|---|\n| 3 |")).toEqual([{ A: "1", B: "onay|ret" }, { C: "3" }]);
  });

  it("hedeflerde Durum beşinci sütundur; süresi dolan ayrılır, bugün biten geçerlidir", () => {
    const md = [
      "| Tarih | Hedef | Kaynak | Geçerlilik | Durum |", "|---|---|---|---|---|",
      "| 2026-12-01 | Robotik ağırlıklı | konuşma | 2026-12-01 / 2026-12-23 | aktif |",
      "| 2026-12-01 | Uzay haftası | konuşma | 2026-12-22'ye kadar | aktif |",
      "| 2026-12-01 | Matematik | konuşma |  | aktif |",
      "| 2026-11-01 | Eski | konuşma | 2026-11-07 | süresi doldu |",
    ].join("\n");
    expect(hedefleriOku(md, "2026-12-23")).toEqual({
      gecerli: ["Robotik ağırlıklı (geçerlilik: 2026-12-01 / 2026-12-23)", "Matematik"],
      suresiDolan: ["Uzay haftası (2026-12-22)"],
    });
  });

  it("tercihlerde yalnızca aktif olanlar uygulanır, çelişkiler ayrı bildirilir", () => {
    const md = "| Tarih | Tercih | Dayanak | Durum | Etkilediği alanlar |\n|---|---|---|---|---|\n| t | A | d | aktif | x |\n| t | B | aktif | doğrulanmamış | x |\n| t | C | d | çelişki (2026-12-01: D ile) | x |";
    expect(tercihleriOku(md)).toEqual({ aktif: ["A"], celiskili: ["C"] });
  });

  it("video kimliği tam eşleşir: -1, -11 içinde sayılmaz", () => {
    expect(videoGeciyor("ret · v-2026-12-16-11 · not", "v-2026-12-16-1")).toBe(false);
    expect(videoGeciyor("onay · v-2026-12-16-11, v-2026-12-16-1", "v-2026-12-16-1")).toBe(true);
    const v = { video_id: "v-2026-12-16-1", durum: "onaylandi", baslik: "Pi", karar: { zaman: "2026-12-16T10:00:00Z" } };
    expect(islenmemisKararlar([v, { video_id: "v-2026-12-17-1", durum: "bekliyor" }], "v-2026-12-16-11")).toEqual(['v-2026-12-16-1 onay (2026-12-16) "Pi" notsuz']);
  });

  const TERCIH_BASLIK = "| Tarih | Tercih | Dayanak | Durum | Etkilediği alanlar |\n|---|---|---|---|---|";
  const HEDEF_BASLIK = "| Tarih | Hedef | Kaynak | Geçerlilik | Durum |\n|---|---|---|---|---|";

  it("hafıza değişiklikleri kısa cümlelerle: eklendi, değiştirildi, kaldırıldı, silindi", () => {
    const once = {
      "kullanici-tercihleri.md": `${TERCIH_BASLIK}\n| 2026-12-01 | Müzik az | d | aktif | kurgu |\n| 2026-12-02 | Ses Emma | d | aktif | ses |\n| 2026-12-03 | Eski | d | aktif | x |`,
      "hedefler.md": `${HEDEF_BASLIK}\n| 2026-12-01 | Robotik haftası | konuşma | 2026-12-07 | aktif |`,
    };
    const sonra = {
      "kullanici-tercihleri.md": `${TERCIH_BASLIK}\n| 2026-12-01 | Müzik az | d | aktif | kurgu |\n| 2026-12-02 | Ses Emma | d | değiştirildi (2026-12-23: Ava) | ses |\n| 2026-12-23 | Ses Ava | d | aktif | ses |`,
      "hedefler.md": `${HEDEF_BASLIK}\n| 2026-12-01 | Robotik haftası | konuşma | 2026-12-07 | kaldırıldı (2026-12-23) |`,
      "ekip-talepleri.md": "| Tarih | Talep | Kaynak | Neden şefte uygulanmadı | Durum |\n|---|---|---|---|---|\n| 2026-12-23 | Uzun video | konuşma | biçim | yeni |",
    };
    expect(hafizaDegisiklikleri(once, sonra)).toEqual([
      "Hedef kaldırıldı: «Robotik haftası»",
      "Tercih değiştirildi: «Ses Emma»",
      "Tercih eklendi: «Ses Ava»",
      "Tercih silindi: «Eski»",
      "Ekip talebi eklendi: «Uzun video» (durumu: yeni)",
    ]);
    expect(hafizaDegisiklikleri(sonra, sonra)).toEqual([]);
  });

  it("sorulacaklar: doğrulanmamış ve çelişkili hedef ve tercihler", () => {
    const tercih = `${TERCIH_BASLIK}\n| t | A | d | aktif | x |\n| t | B | d | doğrulanmamış | x |\n| t | C | d | çelişki (D ile) | x |`;
    const hedef = `${HEDEF_BASLIK}\n| t | H | k |  | doğrulanmamış |`;
    expect(acikSorular(hedef, tercih)).toEqual(["Hedef: H (doğrulanmamış)", "Tercih: B (doğrulanmamış)", "Tercih: C (çelişki (D ile))"]);
  });

  it("arşiv: yalnızca kapanmış ve en son tarihi sınırdan eski satırlar taşınır; geri kalan metin aynen kalır", () => {
    const md = [
      "# Tercihler", "", "Açıklama.", "", TERCIH_BASLIK,
      "| 2026-08-01 | Eski aktif | d | aktif | x |",
      "| 2026-08-01 | Eski değişen | d | değiştirildi (2026-08-05: yeni) | x |",
      "| 2026-08-01 | Geç değişen | d | değiştirildi (2026-10-01: yeni) | x |",
      "| 2026-08-02 | Eski bilgi | onay · v-2026-08-02-1 | bilgi | x |",
      "| 2026-08-03 | Kaldırılan | d | kaldırıldı (2026-08-04) | x |",
      "",
    ].join("\n");
    const { kalan, tasinan, baslik } = arsivlenecekler(md, "2026-09-24");
    expect(tasinan).toEqual([
      "| 2026-08-01 | Eski değişen | d | değiştirildi (2026-08-05: yeni) | x |",
      "| 2026-08-02 | Eski bilgi | onay · v-2026-08-02-1 | bilgi | x |",
      "| 2026-08-03 | Kaldırılan | d | kaldırıldı (2026-08-04) | x |",
    ]);
    expect(baslik).toBe(TERCIH_BASLIK);
    expect(kalan).toBe(["# Tercihler", "", "Açıklama.", "", TERCIH_BASLIK, "| 2026-08-01 | Eski aktif | d | aktif | x |", "| 2026-08-01 | Geç değişen | d | değiştirildi (2026-10-01: yeni) | x |", ""].join("\n"));
    expect(arsivlenecekler(md, "2026-01-01").tasinan).toEqual([]);
  });

  it("eski kurala göre aktif yazılmış notsuz onayları bilgi yapar; notlu onaya ve diğer satırlara dokunmaz", () => {
    const md = [
      "# Tercihler", "", TERCIH_BASLIK,
      "| 2026-12-12 | Onaylanan konular ve anlatım: Uydular, Kâğıt | onay · v-2026-12-12-1, v-2026-12-12-2 |  aktif  | konu seçimi |",
      "| 2026-12-13 | Kısa ve net anlatım | onay · v-2026-12-13-1 · \"kısa ve net\" | aktif | senaryo |",
      "| 2026-12-14 | Onaylanan: LiDAR | onay · v-2026-12-14-1 | bilgi | konu seçimi |",
      "| 2026-12-15 | Reddedilen: Pi | ret · v-2026-12-15-1 | doğrulanmamış | konu seçimi |",
      "| 2026-12-16 | Açılış soruyla | konuşma · 2026-12-16 · \"soruyla başlasın\" | aktif | senaryo |",
      "",
    ].join("\n");
    const { metin, degisen } = notsuzOnaylariAyir(md);
    expect(degisen).toBe(1);
    expect(metin).toBe(md.replace("|  aktif  | konu seçimi |", "|  bilgi  | konu seçimi |"));
    expect(notsuzOnaylariAyir(metin)).toEqual({ metin, degisen: 0 });
  });
});
