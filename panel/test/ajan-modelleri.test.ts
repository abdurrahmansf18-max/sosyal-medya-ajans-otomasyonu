import { readFileSync, writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { GET, PUT } from "../src/app/api/ayarlar/route";
import { elleDegistir, mimariSec, type AjanModelleriAyari } from "../src/lib/ajan-modelleri";
import { ortamKur } from "./yardimci";

const KRITIK = ["sef", "senaryo", "dogrulama"];
const DIGER = ["konu", "video-yonetmeni", "threejs", "yayin", "analiz"];

let o: ReturnType<typeof ortamKur>;
beforeEach(() => {
  o = ortamKur();
  yaz(undefined);
});

function yaz(ajan_modelleri: unknown) {
  const a = JSON.parse(readFileSync(o.ayarYolu, "utf8"));
  writeFileSync(o.ayarYolu, JSON.stringify({ ...a, ajan_modelleri }));
}
const oku = async () => (await GET()).json();
async function kaydet(ajan_modelleri: unknown) {
  const { ayarlar } = await oku();
  return PUT(new Request("http://panel/api/ayarlar", { method: "PUT", body: JSON.stringify({ ayarlar: { ...ayarlar, ajan_modelleri } }) }));
}

describe("Ajan modelleri", () => {
  it("hiç seçim yoksa karma: kritik ajanlar Opus/yüksek, diğerleri Sonnet/orta", async () => {
    const { ajan_modelleri: m } = await oku();
    for (const a of KRITIK) expect(m[a]).toEqual({ model: "opus", effort: "high" });
    for (const a of DIGER) expect(m[a]).toEqual({ model: "sonnet", effort: "medium" });
    expect(Object.keys(m)).toHaveLength(8);
  });

  it("tam opus kaydedilir: bütün ajanlar Opus'u ve seçilen effort'u miras alır", async () => {
    expect((await kaydet({ mimari: "tam_opus", opus_effort: "xhigh", sonnet_effort: "low" })).status).toBe(200);
    const { ajan_modelleri: m } = await oku();
    for (const a of [...KRITIK, ...DIGER]) expect(m[a]).toEqual({ model: "opus", effort: "xhigh" });
  });

  it("elle ayar yalnızca o ajanı değiştirir; model değişince effort o modelden miras alınır", async () => {
    const karma: AjanModelleriAyari = { mimari: "karma", opus_effort: "high", sonnet_effort: "low" };
    const ayar = elleDegistir(elleDegistir(karma, "threejs", "model", "opus"), "konu", "effort", "max");
    expect(ayar.elle).toEqual({ threejs: { model: "opus" }, konu: { effort: "max" } });
    expect((await kaydet(ayar)).status).toBe(200);
    const { ajan_modelleri: m } = await oku();
    expect(m.threejs).toEqual({ model: "opus", effort: "high" });
    expect(m.konu).toEqual({ model: "sonnet", effort: "max" });
    expect(m.yayin).toEqual({ model: "sonnet", effort: "low" });
  });

  it("mirasa dönmek elle kaydını siler; mimari seçmek elle ayarları kaldırır, effort'u korur", () => {
    const karma: AjanModelleriAyari = { mimari: "karma", opus_effort: "high", sonnet_effort: "low" };
    const elle = elleDegistir(karma, "konu", "model", "opus");
    expect(elleDegistir(elle, "konu", "model", "")).toEqual(karma);
    expect(mimariSec(elle, "tam_opus")).toEqual({ ...karma, mimari: "tam_opus" });
  });

  it("geçersiz seçim kaydedilmez; dosyada bilinmeyen mimari varsa ekran varsayılanla açılır", async () => {
    const once = readFileSync(o.ayarYolu, "utf8");
    const gecerli = { mimari: "karma", opus_effort: "high", sonnet_effort: "low" };
    for (const b of [{ ...gecerli, mimari: "yok" }, { ...gecerli, opus_effort: "cok" }, { mimari: "karma" }, { ...gecerli, elle: { muhasebe: { model: "opus" } } }, { ...gecerli, elle: { konu: { model: "gpt" } } }]) {
      expect((await kaydet(b)).status).toBe(422);
    }
    expect(readFileSync(o.ayarYolu, "utf8")).toBe(once);
    yaz({ ...gecerli, mimari: "yok" });
    expect((await oku()).ajan_modelleri.sef).toEqual({ model: "opus", effort: "high" });
  });
});
