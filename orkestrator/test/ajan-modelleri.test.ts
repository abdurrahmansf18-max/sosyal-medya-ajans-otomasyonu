import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { ajanModelleriOku, modelOzeti, sefModelArgumanlari } from "../src/ajan-modelleri.js";
import { Dogrulayici } from "../src/sema.js";

const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(dirname(fileURLToPath(import.meta.url)), "../../sozlesme");
/** Ekibin varsayılan içerik alanı kartı (ajans/alanlar/bilim.json); çalıştırıcı her içerik çalıştırmasında okur. */
const ALANLAR = process.env.ALANLAR_KLASORU ?? resolve(SOZLESME, "../ajans/alanlar");
const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
const ALT_AJANLAR = ["konu", "senaryo", "dogrulama", "video-yonetmeni", "threejs", "yayin", "analiz"];

let y: Parameters<typeof ajanModelleriOku>[0];
beforeEach(() => {
  const kok = mkdtempSync(join(tmpdir(), "ajan-modelleri-"));
  cpSync(ALANLAR, join(kok, "alanlar"), { recursive: true });
  y = { ajansKlasoru: kok, ayarlarDosyasi: join(kok, "ayarlar.json"), sozlesmeKlasoru: SOZLESME, claudeModeli: "opus" };
  mkdirSync(join(kok, ".claude", "agents"), { recursive: true });
  for (const ad of [...ALT_AJANLAR, "yeni-ajan"]) {
    writeFileSync(join(kok, ".claude", "agents", `${ad}.md`), `---\nname: ${ad}\ndescription: ${ad} ajanı: iş\ntools: Read, Write\nmodel: sonnet\n---\n\n${ad} istemi.\n`);
  }
});

function ayarla(ajan_modelleri?: unknown): void {
  const a = JSON.parse(readFileSync(join(SOZLESME, "ornekler", "ayarlar.json"), "utf8"));
  delete a.ajan_modelleri;
  writeFileSync(y.ayarlarDosyasi, JSON.stringify(ajan_modelleri ? { ...a, ajan_modelleri } : a));
}
const oku = () => ajanModelleriOku(y, dogrulayici);

describe("ajan modelleri", () => {
  it("karma: kritik ajanlar Opus, diğerleri Sonnet; effort modelden miras alınır", async () => {
    ayarla({ mimari: "karma", opus_effort: "xhigh", sonnet_effort: "low" });
    const m = await oku();
    const opus = { model: "opus", effort: "xhigh" };
    const sonnet = { model: "sonnet", effort: "low" };
    expect(m).toEqual({
      mimari: "karma",
      ajanlar: { sef: opus, konu: sonnet, senaryo: opus, dogrulama: opus, "video-yonetmeni": sonnet, threejs: sonnet, yayin: sonnet, analiz: sonnet },
    });
    expect(modelOzeti(m)).toContain("Ajan modelleri (Karma): sef opus/xhigh, konu sonnet/low, senaryo opus/xhigh");
  });

  it("tam opus: şef ve bütün alt ajanlar Opus'u ve effort'unu miras alır", async () => {
    ayarla({ mimari: "tam_opus", opus_effort: "max", sonnet_effort: "low" });
    const { ajanlar } = await oku();
    expect(Object.keys(ajanlar)).toEqual(["sef", ...ALT_AJANLAR]);
    for (const a of Object.values(ajanlar)) expect(a).toEqual({ model: "opus", effort: "max" });
  });

  it("elle ayar yalnızca o ajanı değiştirir; yazılmayan alan mirası izler", async () => {
    ayarla({ mimari: "karma", opus_effort: "high", sonnet_effort: "medium", elle: { threejs: { model: "opus" }, konu: { effort: "low" }, sef: { model: "sonnet", effort: "max" } } });
    const { ajanlar } = await oku();
    expect(ajanlar.threejs).toEqual({ model: "opus", effort: "high" });
    expect(ajanlar.konu).toEqual({ model: "sonnet", effort: "low" });
    expect(ajanlar.sef).toEqual({ model: "sonnet", effort: "max" });
    expect(ajanlar.yayin).toEqual({ model: "sonnet", effort: "medium" });
  });

  it("ayar yoksa karma varsayılanı ve şef için CLAUDE_MODELI; geçersiz veya eksik dosyada uyarı", async () => {
    y.claudeModeli = "claude-opus-5-5";
    ayarla();
    const m = await oku();
    expect(m.uyari).toBeUndefined();
    expect(m.mimari).toBe("karma");
    expect(m.ajanlar.sef).toEqual({ model: "claude-opus-5-5", effort: "high" });
    expect(m.ajanlar.konu).toEqual({ model: "sonnet", effort: "medium" });

    ayarla({ mimari: "tam_opus", opus_effort: "cok", sonnet_effort: "low" });
    expect(await oku()).toMatchObject({ mimari: "karma", uyari: expect.stringContaining("opus_effort") });
    rmSync(y.ayarlarDosyasi);
    expect(await oku()).toMatchObject({ mimari: "karma", uyari: expect.stringContaining("okunamadı") });
  });

  it("şefin argümanları: --model, --effort ve ayardaki model/effort ile alt ajan tanımları", async () => {
    ayarla({ mimari: "tam_opus", opus_effort: "high", sonnet_effort: "medium" });
    const argv = await sefModelArgumanlari(y, await oku());
    expect(argv.slice(0, 4)).toEqual(["--model", "opus", "--effort", "high"]);
    const tanimlar = JSON.parse(argv[argv.indexOf("--agents") + 1]);
    expect(Object.keys(tanimlar).sort()).toEqual([...ALT_AJANLAR].sort()); // ayarda karşılığı olmayan yeni-ajan dosyasından yüklenir
    expect(tanimlar.konu).toEqual({ description: "konu ajanı: iş", prompt: "konu istemi.", tools: ["Read", "Write"], model: "opus", effort: "high" });
  });

  it("şefin talimatı (CLAUDE.md) yalnızca şefe sistem istemi olarak verilir, alt ajan tanımlarına girmez", async () => {
    ayarla();
    expect(await sefModelArgumanlari(y, await oku())).not.toContain("--append-system-prompt-file");
    const talimat = join(y.ajansKlasoru, "CLAUDE.md");
    writeFileSync(talimat, "Sen şefsin.");
    const argv = await sefModelArgumanlari(y, await oku());
    expect(argv[argv.indexOf("--append-system-prompt-file") + 1]).toBe(talimat);
    expect(argv[argv.indexOf("--agents") + 1]).not.toContain("Sen şefsin.");
  });
});
