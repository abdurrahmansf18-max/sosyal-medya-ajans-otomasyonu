import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import formatlar from "ajv-formats";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { uygulamaOlustur } from "../src/app.js";
import { QuickTunnel, type TunelAcici, TunelHatasi, tunelAdresiBul } from "../src/tunel.js";
import { PAROLA, bekleKadar, iste, ozetle } from "./yardimci.js";

const SOZLESME = existsSync("/app/sozlesme") ? "/app/sozlesme" : resolve(import.meta.dirname, "../../sozlesme");
const ajv = new Ajv2020({ strict: false });
(formatlar as any)(ajv);
const oku = (y: string) => JSON.parse(readFileSync(join(SOZLESME, y), "utf8"));
const semaUygun = ajv.compile(oku("semalar/dis-erisim-durumu.schema.json"));
const ADRES = "https://deneme-kelime.trycloudflare.com";

let app: FastifyInstance;
afterEach(() => app?.close());

/** Sahte tünel: kapının portunu ve kapanışı kaydeder. */
function sahteTunel(ac?: (i: AbortSignal) => Promise<void>) {
  const t = { port: 0, kapandi: 0, kopar: () => {} };
  const acici: TunelAcici = {
    async ac(port, yoklama, iptal) {
      await ac?.(iptal);
      t.port = port;
      expect((await iste(port, yoklama.yol)).govde).toBe(yoklama.yanit);
      return { adres: ADRES, koptu: new Promise((k) => (t.kopar = k)), kapat: async () => void t.kapandi++ };
    },
  };
  return { t, acici };
}
const durum = async () => {
  const d = (await app.inject("/durum")).json();
  expect(semaUygun(d), JSON.stringify(semaUygun.errors)).toBe(true);
  return d;
};
const ac = (g: object) => app.inject({ method: "POST", url: "/ac", payload: g });

describe("linki açma ve kapatma", () => {
  it("örnek dosya şemaya uyar", () => expect(semaUygun(oku("ornekler/dis-erisim-durumu.json"))).toBe(true));

  it("servis kapalı başlar; parola özeti olmadan veya geçersiz süreyle açılmaz", async () => {
    const { t, acici } = sahteTunel();
    app = uygulamaOlustur({ tunel: acici });
    expect(await durum()).toEqual({ durum: "kapali" });
    for (const g of [{}, { parola_ozeti: "" }, { parola_ozeti: PAROLA }, { parola_ozeti: ozetle(PAROLA), sure_saat: 0 }, { parola_ozeti: ozetle(PAROLA), sure_saat: 169 }, { parola_ozeti: ozetle(PAROLA), sure_saat: "8" }]) {
      expect((await ac(g)).statusCode).toBe(422);
    }
    expect(t.port).toBe(0);
    expect(await durum()).toEqual({ durum: "kapali" });
  });

  it("açılır, ikinci kez açılmaz, kapatılınca kapı da kapanır", async () => {
    const { t, acici } = sahteTunel();
    app = uygulamaOlustur({ tunel: acici });
    expect((await ac({ parola_ozeti: ozetle(PAROLA), sure_saat: 24 })).statusCode).toBe(202);
    await bekleKadar(async () => (await durum()).durum === "acik");
    const d = await durum();
    expect(d.adres).toBe(ADRES);
    expect(Date.parse(d.kapanis) - Date.parse(d.acilis)).toBe(24 * 3600_000);
    expect(JSON.stringify(d)).not.toContain("scrypt");
    expect((await ac({ parola_ozeti: ozetle("baska parola 1") })).statusCode).toBe(409);
    expect((await iste(t.port, "/")).durum).toBe(401);
    expect((await app.inject({ method: "POST", url: "/kapat" })).json()).toEqual({ durum: "kapali" });
    expect(t.kapandi).toBe(1);
    await expect(iste(t.port, "/")).rejects.toThrow();
  });

  it("açılırken vazgeçilirse link açılmaz", async () => {
    const { t, acici } = sahteTunel((i) => new Promise((_, hata) => i.addEventListener("abort", () => hata(i.reason))));
    app = uygulamaOlustur({ tunel: acici });
    await ac({ parola_ozeti: ozetle(PAROLA) });
    expect((await durum()).durum).toBe("aciliyor");
    await app.inject({ method: "POST", url: "/kapat" });
    await new Promise((r) => setTimeout(r, 30));
    expect(await durum()).toEqual({ durum: "kapali" });
    expect(t.port).toBe(0);
  });

  it("tünel açılamazsa veya koparsa kapalıya döner ve nedenini söyler", async () => {
    app = uygulamaOlustur({ tunel: sahteTunel(() => Promise.reject(new TunelHatasi("neden"))).acici });
    await ac({ parola_ozeti: ozetle(PAROLA) });
    await bekleKadar(async () => (await durum()).durum === "kapali");
    expect(await durum()).toEqual({ durum: "kapali", hata: "neden" });
    await app.close();

    const { t, acici } = sahteTunel();
    app = uygulamaOlustur({ tunel: acici });
    await ac({ parola_ozeti: ozetle(PAROLA), sure_saat: null });
    await bekleKadar(async () => (await durum()).durum === "acik");
    expect((await durum()).kapanis).toBeUndefined();
    t.kopar();
    await bekleKadar(async () => (await durum()).durum === "kapali");
    expect((await durum()).hata).toContain("koptuğu");
    await expect(iste(t.port, "/")).rejects.toThrow();
  });
});

describe("cloudflared (taklit komutla)", () => {
  /** Her başlatmada adı değişen adres yazan ve SIGTERM'e kadar bekleyen taklit cloudflared. */
  function taklit(govde: string) {
    const dizin = mkdtempSync(join(tmpdir(), "dis-erisim-"));
    const komut = join(dizin, "cloudflared");
    writeFileSync(komut, `#!/usr/bin/env node\nconst fs=require("fs");const g=${JSON.stringify(join(dizin, "gunluk"))};fs.appendFileSync(g,JSON.stringify({a:process.argv.slice(2),e:Object.keys(process.env)})+"\\n");const n=fs.readFileSync(g,"utf8").trim().split("\\n").length;\n${govde}\n`);
    chmodSync(komut, 0o755);
    return { komut, gunluk: () => readFileSync(join(dizin, "gunluk"), "utf8").trim().split("\n").map((s) => JSON.parse(s)) };
  }
  const CALISAN = `console.error("INF Requesting new quick Tunnel on api.trycloudflare.com... https://api.trycloudflare.com");setTimeout(()=>console.error("|  https://ad-"+n+".trycloudflare.com  |"),20);setInterval(()=>{},1000);`;
  const kur = (komut: string, oku: (u: string) => Promise<string>) =>
    new QuickTunnel({ komut, protokol: "http2", deneme: 3, adresSuresiMs: 3000, erisimSuresiMs: 120, yoklamaAraligiMs: 10, oku, kayit: () => {} });
  const YOKLAMA = { yol: "/__kapi/yokla", yanit: "abc" };

  it("kayıt adresini tünel adresi sanmaz", () => {
    expect(tunelAdresiBul("https://api.trycloudflare.com")).toBeNull();
    expect(tunelAdresiBul(`x https://api.trycloudflare.com ${ADRES} |`)).toBe(ADRES);
  });

  it("adres dışarıdan açılmazsa yeni adres dener; açılanı verir, kapatınca süreç biter", async () => {
    const { komut, gunluk } = taklit(CALISAN);
    process.env.GIZLI_DENEME = "x";
    const t = await kur(komut, async (u) => {
      if (!u.startsWith("https://ad-2.")) throw Object.assign(new Error("yok"), { code: "ENOTFOUND" });
      return "abc";
    }).ac(4321, YOKLAMA, new AbortController().signal);
    delete process.env.GIZLI_DENEME;
    expect(t.adres).toBe("https://ad-2.trycloudflare.com");
    const g = gunluk();
    expect(g).toHaveLength(2);
    expect(g[0].a).toContain("http://127.0.0.1:4321");
    expect(g[0].e).not.toContain("GIZLI_DENEME");
    await t.kapat();
    await t.koptu;
  });

  it("başka bir sunucunun yanıtı kabul edilmez; üç denemeden sonra neden söylenir", async () => {
    const { komut, gunluk } = taklit(CALISAN);
    await expect(kur(komut, async () => "baska").ac(1, YOKLAMA, new AbortController().signal)).rejects.toThrow("link dışarıdan açılmadı");
    expect(gunluk()).toHaveLength(3);
  });

  it("cloudflared yoksa veya hemen kapanırsa hata verir", async () => {
    await expect(kur("/olmayan/cloudflared", async () => "").ac(1, YOKLAMA, new AbortController().signal)).rejects.toThrow("ENOENT");
    await expect(kur(taklit("process.exit(1)").komut, async () => "").ac(1, YOKLAMA, new AbortController().signal)).rejects.toThrow("internet bağlantısını");
  });
});
