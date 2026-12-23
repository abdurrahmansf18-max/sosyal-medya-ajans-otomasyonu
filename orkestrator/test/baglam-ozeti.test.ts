import { describe, expect, it } from "vitest";
import { hedefleriOku, islenmemisKararlar, tabloOku, tercihleriOku, videoGeciyor } from "../src/baglam-ozeti.js";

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
});
