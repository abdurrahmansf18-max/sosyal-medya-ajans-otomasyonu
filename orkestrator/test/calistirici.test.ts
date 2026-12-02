import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AkisCevirici, altAjanCiktisi } from "../src/akis.js";
import { Calistirici } from "../src/calistirici.js";
import { ilkDurum } from "../src/durum.js";
import { yeniCalistirma } from "../src/kimlik.js";
import { Dogrulayici } from "../src/sema.js";
import { sunucuKur } from "../src/sunucu.js";
import type { Yapilandirma } from "../src/yapilandirma.js";
import { zamanlayicilariKur } from "../src/zamanlayici.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SAHTE_CLAUDE = join(BURASI, "sahte-claude.mjs");
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
const PYTHON = process.env.PYTHON ?? "python3";
const sessiz = { log: () => {}, warn: () => {}, error: () => {} };

/** Sözleşmedeki "şemaya uygun" tanımı: dogrula.py çıkış kodu 0. */
function semayaUygun(sema: string, dosya: string): void {
  execFileSync(PYTHON, [join(SOZLESME, "dogrula.py"), sema, dosya], { stdio: "pipe" });
}

const kapatilacaklar: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const k of kapatilacaklar.splice(0)) await k();
  vi.unstubAllEnvs();
});

function kur(ek: Partial<Yapilandirma> = {}) {
  const kok = mkdtempSync(join(tmpdir(), "calistirici-"));
  mkdirSync(join(kok, "veri"));
  const y: Yapilandirma = {
    port: 0,
    ajansKlasoru: kok,
    veriKlasoru: join(kok, "veri"),
    ayarlarDosyasi: join(kok, "ayarlar.json"),
    sozlesmeKlasoru: SOZLESME,
    izinDosyasi: join(kok, ".claude", "settings.json"),
    claudeKomutu: SAHTE_CLAUDE,
    claudeModeli: "opus",
    izinModu: "dontAsk",
    zamanlamaIcerik: "",
    zamanlamaAnaliz: "",
    enUzunSureDk: 5,
    ...ek,
  };
  const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
  const c = new Calistirici(y, dogrulayici, sessiz);
  const app = sunucuKur(c, dogrulayici);
  kapatilacaklar.push(() => c.durdur(), () => app.close());
  return { kok, y, c, app };
}

async function dinle(app: ReturnType<typeof sunucuKur>): Promise<string> {
  await app.listen({ host: "127.0.0.1", port: 0 });
  const adres = app.server.address();
  if (!adres || typeof adres === "string") throw new Error("adres yok");
  return `http://127.0.0.1:${adres.port}`;
}

function olaylar(kok: string, id: string): any[] {
  return readFileSync(join(kok, "veri", "calistirmalar", id, "olaylar.jsonl"), "utf8")
    .trim().split("\n").map((s) => JSON.parse(s));
}

async function bitmesiniBekle(kok: string, id: string, sureMs = 15_000): Promise<any[]> {
  const son = Date.now() + sureMs;
  while (Date.now() < son) {
    try {
      const o = olaylar(kok, id);
      if (o.at(-1)?.tur === "bitis") return o;
    } catch {
      // henüz yok
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`${id} zamanında bitmedi`);
}

async function baslat(app: ReturnType<typeof sunucuKur>, govde: unknown) {
  const yanit = await app.inject({ method: "POST", url: "/calistir", payload: govde as any });
  return { kod: yanit.statusCode, govde: yanit.json() };
}

describe("POST /calistir ve çalıştırma yaşam döngüsü", () => {
  it("içerik çalıştırması: 202, durum.json ve olaylar.jsonl şemaya uygun, olay akışı bitis ile kapanır", async () => {
    vi.stubEnv("SAHTE_BEKLEME_MS", "150");
    const { kok, app } = kur();
    const argDosyasi = join(kok, "argumanlar.json");
    vi.stubEnv("SAHTE_ARG_DOSYASI", argDosyasi);

    const { kod, govde } = await baslat(app, { tur: "icerik", not: "Robotik olsun." });
    expect(kod).toBe(202);
    const yanitDosyasi = join(kok, "yanit.json");
    writeFileSync(yanitDosyasi, JSON.stringify(govde));
    semayaUygun("calistir-yaniti", yanitDosyasi);
    expect(govde.calistirma_klasoru).toBe(`veri/calistirmalar/${govde.calistirma_id}`);

    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    const klasor = join(kok, govde.calistirma_klasoru);
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
    semayaUygun("olay", join(klasor, "olaylar.jsonl"));

    const durum = JSON.parse(readFileSync(join(klasor, "durum.json"), "utf8"));
    expect(durum.durum).toBe("onay_bekliyor");
    expect(durum.bitis).toBeTruthy();

    expect(o[0].tur).toBe("baslangic");
    expect(o[0].mesaj).toContain("Robotik olsun.");
    expect(o.at(-1)).toMatchObject({ tur: "bitis", mesaj: `Video onaya sunuldu: v-${govde.calistirma_id}.` });
    expect(o.filter((x) => x.tur === "bitis")).toHaveLength(1);
    expect(o).toContainEqual(expect.objectContaining({ tur: "adim", adim: "konu", veri: { durum: "calisiyor" } }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "adim", adim: "onaya_sunma", veri: { durum: "tamamlandi" } }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "ajan_mesaji", veri: expect.objectContaining({ model: "claude-opus-5-5", izin_modu: "dontAsk" }) }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "ajan_mesaji", ajan: "konu", mesaj: "Konu seçildi." }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "arac_cagrisi", veri: expect.objectContaining({ arac: "wan-uret" }) }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "arac_sonucu", veri: expect.objectContaining({ arac: "wan-uret", is_id: "is-7f3a" }) }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "uyari", veri: { arac: "Bash", izin_reddi: true } }));

    const { argv, cwd } = JSON.parse(readFileSync(argDosyasi, "utf8"));
    expect(cwd).toBe(kok);
    const arg = (ad: string) => argv[argv.indexOf(ad) + 1];
    expect(arg("--permission-mode")).toBe("dontAsk");
    expect(arg("--model")).toBe("opus");
    expect(arg("--settings")).toBe(join(kok, ".claude", "settings.json"));
    expect(arg("--output-format")).toBe("stream-json");
    expect(arg("-p")).toContain(`calistirma_id=${govde.calistirma_id}`);
    expect(arg("-p")).toContain("Kullanıcı notu: Robotik olsun.");
    expect(arg("-p")).toContain("Ayarlar dosyası: ayarlar.json.");
  });

  it("yayın çalıştırması: durum.json video_id taşır ve tek adımı yayin'dır", async () => {
    const { kok, app } = kur();
    const { kod, govde } = await baslat(app, { tur: "yayin", video_id: "v-2026-12-04-1" });
    expect(kod).toBe(202);
    await bitmesiniBekle(kok, govde.calistirma_id);
    const durum = JSON.parse(readFileSync(join(kok, govde.calistirma_klasoru, "durum.json"), "utf8"));
    expect(durum).toMatchObject({ tur: "yayin", video_id: "v-2026-12-04-1", durum: "tamamlandi" });
    expect(durum.adimlar.map((a: any) => a.ad)).toEqual(["yayin"]);
  });

  it("şemaya uymayan veya okunamayan gövde: HTTP 422 GECERSIZ_ISTEK, çalıştırma açılmaz", async () => {
    const { kok, app } = kur();
    for (const govde of [{}, { tur: "yayin" }, { tur: "baska" }, { tur: "icerik", fazla: 1 }]) {
      const { kod, govde: yanit } = await baslat(app, govde);
      expect(kod).toBe(422);
      expect(yanit.kod).toBe("GECERSIZ_ISTEK");
    }
    const bozuk = await app.inject({ method: "POST", url: "/calistir", headers: { "content-type": "application/json" }, payload: "{bozuk" });
    expect(bozuk.statusCode).toBe(422);
    expect(bozuk.json().kod).toBe("GECERSIZ_ISTEK");
    const liste = await app.inject({ method: "GET", url: "/calistirmalar" });
    expect(liste.json()).toEqual([]);
    expect(() => olaylar(kok, "x")).toThrow();
  });

  it("bilinmeyen kimlik: HTTP 404 CALISTIRMA_BULUNAMADI", async () => {
    const { app } = kur();
    for (const url of ["/calistirmalar/2026-01-01-9", "/calistirmalar/2026-01-01-9/olaylar", "/calistirmalar/..%2F..%2Fetc"]) {
      const yanit = await app.inject({ method: "GET", url });
      expect(yanit.statusCode).toBe(404);
      expect(yanit.json().kod).toBe("CALISTIRMA_BULUNAMADI");
    }
  });

  it("GET /calistirmalar ve /calistirmalar/{id}: şemaya uygun durumlar", async () => {
    const { kok, app } = kur();
    const { govde } = await baslat(app, { tur: "analiz" });
    await bitmesiniBekle(kok, govde.calistirma_id);
    const liste = (await app.inject({ method: "GET", url: "/calistirmalar" })).json();
    expect(liste).toHaveLength(1);
    const tek = (await app.inject({ method: "GET", url: `/calistirmalar/${govde.calistirma_id}` })).json();
    expect(tek).toEqual(liste[0]);
    const dosya = join(kok, "tek.json");
    writeFileSync(dosya, JSON.stringify(tek));
    semayaUygun("calistirma-durumu", dosya);
  });

  it("aynı anda iki başlatma farklı calistirma_id alır; ikincisi sırada bekler", async () => {
    const { kok, app } = kur();
    const [a, b] = await Promise.all([baslat(app, { tur: "icerik" }), baslat(app, { tur: "icerik" })]);
    expect(a.kod).toBe(202);
    expect(b.kod).toBe(202);
    expect(a.govde.calistirma_id).not.toBe(b.govde.calistirma_id);
    const oa = await bitmesiniBekle(kok, a.govde.calistirma_id);
    const ob = await bitmesiniBekle(kok, b.govde.calistirma_id);
    const sirada = [oa, ob].filter((o) => o.some((x) => x.tur === "uyari" && x.mesaj.includes("sırada")));
    expect(sirada).toHaveLength(1);
  });

  it("orkestratör hatayı kendisi yazarsa: durum hata, önce hata sonra bitis olayı", async () => {
    vi.stubEnv("SAHTE_SENARYO", "hata");
    const { kok, app } = kur();
    const { govde } = await baslat(app, { tur: "icerik" });
    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    expect(o.at(-2)).toMatchObject({ tur: "hata", veri: { kod: "DOGRULAMA_RED" } });
    expect(o.at(-1).tur).toBe("bitis");
    semayaUygun("calistirma-durumu", join(kok, govde.calistirma_klasoru, "durum.json"));
  });
});

describe("çökme ve zorla durdurma", () => {
  it("Claude Code süreci zorla durdurulduğunda durum.json hata olur ve olay akışı bitis ile kapanır", async () => {
    vi.stubEnv("SAHTE_SENARYO", "asili");
    const { kok, app } = kur();
    const argDosyasi = join(kok, "argumanlar.json");
    vi.stubEnv("SAHTE_ARG_DOSYASI", argDosyasi);
    const { govde } = await baslat(app, { tur: "icerik" });
    const son = Date.now() + 5000;
    while (Date.now() < son) {
      try {
        if (olaylar(kok, govde.calistirma_id).some((x) => x.tur === "adim" && x.adim === "konu")) break;
      } catch {
        // henüz yok
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    const { pid } = JSON.parse(readFileSync(argDosyasi, "utf8"));
    process.kill(pid, "SIGKILL");

    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    const klasor = join(kok, govde.calistirma_klasoru);
    const durum = JSON.parse(readFileSync(join(klasor, "durum.json"), "utf8"));
    expect(durum.durum).toBe("hata");
    expect(durum.hata.kod).toBe("ORKESTRATOR_DURDU");
    expect(durum.hata.mesaj).toContain("SIGKILL");
    expect(durum.adimlar[0]).toMatchObject({ ad: "konu", durum: "hata" });
    expect(o.at(-2).tur).toBe("hata");
    expect(o.at(-1).tur).toBe("bitis");
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
    semayaUygun("olay", join(klasor, "olaylar.jsonl"));
  });

  it("süreç durum yazmadan çıkarsa (çıkış kodu 3) çalıştırma hata olur", async () => {
    vi.stubEnv("SAHTE_SENARYO", "cokme");
    const { kok, app } = kur();
    const { govde } = await baslat(app, { tur: "icerik" });
    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    expect(o.at(-2)).toMatchObject({ tur: "hata", veri: { kod: "ORKESTRATOR_DURDU" } });
    expect(o.at(-2).mesaj).toContain("çıkış kodu 3");
  });

  it("Claude Code başlatılamazsa çalıştırma hata olur", async () => {
    const { kok, app } = kur({ claudeKomutu: "/yok/claude" });
    const { govde } = await baslat(app, { tur: "analiz" });
    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    expect(o.at(-2).mesaj).toContain("başlatılamadı");
  });

  it("çalıştırıcı yeniden başlayınca yarım kalan çalıştırma hata olarak kapatılır", async () => {
    const { kok, c } = kur();
    const klasor = join(kok, "veri", "calistirmalar", "2026-12-02-1");
    mkdirSync(klasor, { recursive: true });
    const d = ilkDurum("2026-12-02-1", "icerik");
    d.adimlar[0].durum = "calisiyor";
    writeFileSync(join(klasor, "durum.json"), JSON.stringify(d));
    writeFileSync(join(klasor, "olaylar.jsonl"), JSON.stringify({ zaman: d.baslangic, tur: "baslangic", mesaj: "başladı" }) + "\n");
    expect(await c.kurtar()).toEqual(["2026-12-02-1"]);
    expect(await c.kurtar()).toEqual([]);
    const o = olaylar(kok, "2026-12-02-1");
    expect(o.at(-1).tur).toBe("bitis");
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
    semayaUygun("olay", join(klasor, "olaylar.jsonl"));
  });
});

describe("canlı olay akışı (SSE)", () => {
  it("geçmiş olayları baştan, yenileri geldikçe gönderir; event: alanı yok; bitis sonrası kapanır", async () => {
    vi.stubEnv("SAHTE_BEKLEME_MS", "250");
    const { kok, app } = kur();
    const adres = await dinle(app);
    const { govde } = await baslat(app, { tur: "icerik" });

    const alinan: { zaman: number; ham: string }[] = [];
    const yanit = await fetch(`${adres}/calistirmalar/${govde.calistirma_id}/olaylar`);
    expect(yanit.headers.get("content-type")).toContain("text/event-stream");
    const cozucu = new TextDecoder();
    let tampon = "";
    for await (const parca of yanit.body as unknown as AsyncIterable<Uint8Array>) {
      tampon += cozucu.decode(parca, { stream: true });
      let i: number;
      while ((i = tampon.indexOf("\n\n")) >= 0) {
        alinan.push({ zaman: Date.now(), ham: tampon.slice(0, i) });
        tampon = tampon.slice(i + 2);
      }
    }
    const veri = alinan.filter((m) => !m.ham.startsWith(":"));
    expect(veri.every((m) => m.ham.startsWith("data: ") && !m.ham.includes("\nevent:"))).toBe(true);
    const turler = veri.map((m) => JSON.parse(m.ham.slice(6)).tur);
    expect(turler[0]).toBe("baslangic");
    expect(turler.at(-1)).toBe("bitis");
    expect(veri.at(-1)!.zaman - veri[0].zaman).toBeGreaterThan(1000); // canlı geldi, hepsi birden değil
    expect(veri).toHaveLength(olaylar(kok, govde.calistirma_id).length);

    // Bitmiş çalıştırmaya yeniden bağlanınca bütün geçmiş gelir ve akış kapanır.
    const tekrar = await (await fetch(`${adres}/calistirmalar/${govde.calistirma_id}/olaylar`)).text();
    expect(tekrar.trim().split("\n\n")).toHaveLength(veri.length);
  });
});

describe("zamanlayıcı", () => {
  it("kısa aralıklı zamanlamayla çalıştırma kendiliğinden başlar", async () => {
    const { kok, c } = kur();
    const isler = zamanlayicilariKur(c, { zamanlamaIcerik: "* * * * * *", zamanlamaAnaliz: "" }, sessiz);
    kapatilacaklar.push(() => isler.forEach((i) => i.stop()));
    expect(isler).toHaveLength(1);
    const son = Date.now() + 5000;
    let liste = await c.liste();
    while (liste.length === 0 && Date.now() < son) {
      await new Promise((r) => setTimeout(r, 100));
      liste = await c.liste();
    }
    isler.forEach((i) => i.stop());
    expect(liste.length).toBeGreaterThanOrEqual(1);
    const o = await bitmesiniBekle(kok, liste.at(-1)!.calistirma_id);
    expect(o[0].mesaj).toContain("Zamanlayıcı başlattı (ZAMANLAMA_ICERIK: * * * * * *)");
  });

  it("zamanlama boşken hiçbir çalıştırma başlamaz", async () => {
    const { c } = kur();
    const isler = zamanlayicilariKur(c, { zamanlamaIcerik: "", zamanlamaAnaliz: "" }, sessiz);
    expect(isler).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 2500));
    expect(await c.liste()).toEqual([]);
  });

  it("geçersiz cron ifadesi açık bir hatayla reddedilir", () => {
    const { c } = kur();
    expect(() => zamanlayicilariKur(c, { zamanlamaIcerik: "her gün", zamanlamaAnaliz: "" }, sessiz)).toThrow(/ZAMANLAMA_ICERIK/);
  });
});

describe("çalıştırma kimliği", () => {
  it("aynı anda 20 başlatma 20 farklı, sıralı kimlik alır", async () => {
    const kok = mkdtempSync(join(tmpdir(), "kimlik-"));
    const sonuc = await Promise.all(Array.from({ length: 20 }, () => yeniCalistirma(kok, "2026-12-04")));
    const kimlikler = sonuc.map((s) => s.id).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    expect(new Set(kimlikler).size).toBe(20);
    expect(kimlikler[0]).toBe("2026-12-04-1");
    expect(kimlikler[19]).toBe("2026-12-04-20");
  });
});

describe("stream-json → olay çevirisi", () => {
  it("alt ajan çıktısındaki iç bilgiler temizlenir", () => {
    const ham = "[Subagent hand-back] The text below...\nselam, alt ajan çalışıyor\nagentId: a7f5 (use SendMessage ...)\n<usage>subagent_tokens: 2356</usage>";
    expect(altAjanCiktisi(ham)).toBe("selam, alt ajan çalışıyor");
  });

  it("hafıza dosyalarının okunması olay akışına yazılır", () => {
    const c = new AkisCevirici();
    const sonuc = ["/app/context/README.md", "veri/hafiza/konu-gecmisi.json", "/app/veri/onay-listesi.json", "/app/sozlesme/README.md"]
      .flatMap((f, i) => c.cevir({ type: "assistant", message: { content: [{ type: "tool_use", id: `r${i}`, name: "Read", input: { file_path: f } }] } }));
    expect(sonuc.map((o) => o.mesaj)).toEqual([
      "Hafıza okunuyor: context/README.md",
      "Hafıza okunuyor: veri/hafiza/konu-gecmisi.json",
      "Hafıza okunuyor: veri/onay-listesi.json",
    ]);
  });

  it("izin reddi tek uyarı olarak yazılır; okuma araçları sessizdir", () => {
    const c = new AkisCevirici();
    const sonuc = [
      { type: "assistant", message: { content: [{ type: "tool_use", id: "r1", name: "Read", input: { file_path: "/app/CLAUDE.md" } }] } },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "r1", content: "..." }] } },
      { type: "assistant", message: { content: [{ type: "tool_use", id: "w1", name: "Write", input: { file_path: "/app/b.txt" } }] } },
      { type: "system", subtype: "permission_denied", tool_name: "Write", tool_use_id: "w1" },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "w1", is_error: true, content: "denied" }] } },
    ].flatMap((o) => c.cevir(o));
    expect(sonuc.map((o) => o.tur)).toEqual(["arac_cagrisi", "uyari"]);
    expect(sonuc[1].veri).toEqual({ arac: "Write", izin_reddi: true });
  });
});
