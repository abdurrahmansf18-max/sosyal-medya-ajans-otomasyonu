import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { Dogrulayici } from "../src/sema.js";
import { aracOzeti, Sohbetler } from "../src/sohbet.js";
import { sunucuKur } from "../src/sunucu.js";
import { Calistirici } from "../src/calistirici.js";
import type { Yapilandirma } from "../src/yapilandirma.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SAHTE_CLAUDE = join(BURASI, "sahte-claude.mjs");
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
/** Ekibin varsayılan içerik alanı kartı (ajans/alanlar/bilim.json); çalıştırıcı her içerik çalıştırmasında okur. */
const ALANLAR = process.env.ALANLAR_KLASORU ?? resolve(SOZLESME, "../ajans/alanlar");
const PYTHON = process.env.PYTHON ?? "python3";
const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));

function semayaUygun(sema: string, dosya: string): void {
  execFileSync(PYTHON, [join(SOZLESME, "dogrula.py"), sema, dosya], { stdio: "pipe" });
}

function yapilandirma(): Yapilandirma {
  const kok = mkdtempSync(join(tmpdir(), "sohbet-"));
  cpSync(ALANLAR, join(kok, "alanlar"), { recursive: true });
  return {
    port: 0, ajansKlasoru: kok, veriKlasoru: join(kok, "veri"), ayarlarDosyasi: join(kok, "ayarlar.json"),
    sozlesmeKlasoru: SOZLESME, izinDosyasi: join(kok, "settings.json"), claudeKomutu: SAHTE_CLAUDE, claudeModeli: "opus",
    izinModu: "dontAsk", enUzunSureDk: 5, n8nAdresi: "http://127.0.0.1:9", n8nDenemeSayisi: 1, n8nDenemeAraligiMs: 10,
  };
}

/** Konuşmada `bitti` sayısı `n` olana kadar bekler. */
async function bitenYanit(s: Sohbetler, id: string, n: number) {
  for (let i = 0; i < 200; i++) {
    const m = await s.mesajlar(id);
    if (m.filter((x) => x.tur === "bitti").length >= n && (await s.oku(id)).durum === "hazir") return m;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("yanıt gelmedi");
}

const kapat: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const k of kapat.splice(0)) await k();
  delete process.env.SAHTE_SENARYO;
});

describe("şefle konuşma (çalıştırıcı)", () => {
  it("çok mesajlı konuşma: ikinci mesaj aynı Claude oturumunu sürdürür (--resume), bağlam korunur; dosyalar şemaya uygun", async () => {
    const y = yapilandirma();
    const s = new Sohbetler(y, dogrulayici);
    const { sohbet_id: id } = await s.yeni();
    expect(id).toMatch(/^s-\d{4}-\d{2}-\d{2}-1$/);

    await s.mesajGonder(id, "Onay bekleyen video var mı?");
    let m = await bitenYanit(s, id, 1);
    expect(m.map((x) => x.tur)).toEqual(["kullanici", "arac", "sef", "bitti"]);
    expect(m[1].metin).toBe("Okunuyor: onay listesi");
    expect(m[2].metin).toContain("önceki mesaj sayısı: 0");
    const ilk = await s.oku(id);
    expect(ilk).toMatchObject({ baslik: "Onay bekleyen video var mı?", durum: "hazir", mesaj_sayisi: 4 });
    expect(ilk.oturum_id).toBeTruthy();

    await s.mesajGonder(id, "Bu hafta robotik ağırlıklı olsun.");
    m = await bitenYanit(s, id, 2);
    expect(m.at(-2)!.metin).toContain('önceki mesaj sayısı: 1 (ilk: "Onay bekleyen video var mı?")');
    expect(s.argumanlar(await s.oku(id), "x", [])).toEqual(expect.arrayContaining(["--resume", ilk.oturum_id!]));
    // Claude oturumu veri/ altında tutulur (konteyner yeniden başlasa da kalır).
    expect(readFileSync(join(y.veriKlasoru, "sohbetler", ".claude", "sahte-oturumlar", `${ilk.oturum_id}.json`), "utf8")).toContain("robotik");

    semayaUygun("sohbet", join(y.veriKlasoru, "sohbetler", id, "sohbet.json"));
    semayaUygun("sohbet-mesaji", join(y.veriKlasoru, "sohbetler", id, "mesajlar.jsonl"));
    // Şefle konuşmada gelen Claude kota olayı da kaydedilir (panel "Claude kullanımı").
    semayaUygun("claude-kota", join(y.veriKlasoru, "claude-kota.json"));
    expect(JSON.parse(readFileSync(join(y.veriKlasoru, "claude-kota.json"), "utf8")).pencereler).toMatchObject({ bes_saat: { kullanim_yuzde: 54 }, haftalik: { kullanim_yuzde: 24 } });
  });

  it("yeniden başlatma: yeni çalıştırıcı aynı konuşmayı sürdürür; yarım kalan yanıt uyarıyla kapatılır", async () => {
    const y = yapilandirma();
    const once = new Sohbetler(y, dogrulayici);
    const { sohbet_id: id } = await once.yeni();
    await once.mesajGonder(id, "Merhaba");
    await bitenYanit(once, id, 1);

    // Yanıt yazılırken çöken bir çalıştırıcıyı taklit et.
    const yol = join(y.veriKlasoru, "sohbetler", id, "sohbet.json");
    writeFileSync(yol, JSON.stringify({ ...JSON.parse(readFileSync(yol, "utf8")), durum: "yanit_yaziliyor" }));
    const sonra = new Sohbetler(y, dogrulayici);
    expect(await sonra.kurtar()).toEqual([id]);
    expect((await sonra.mesajlar(id)).slice(-2).map((x) => x.tur)).toEqual(["uyari", "bitti"]);

    await sonra.mesajGonder(id, "Devam edelim");
    const m = await bitenYanit(sonra, id, 3);
    expect(m.at(-2)!.metin).toContain('önceki mesaj sayısı: 1 (ilk: "Merhaba")');
    semayaUygun("sohbet-mesaji", join(y.veriKlasoru, "sohbetler", id, "mesajlar.jsonl"));
  });

  it("yanıt sürerken ikinci mesaj 409 SOHBET_MESGUL; boş mesaj 422; konuşmalar ayrı tutulur", async () => {
    const y = yapilandirma();
    const s = new Sohbetler(y, dogrulayici);
    const a = (await s.yeni()).sohbet_id;
    const b = (await s.yeni()).sohbet_id;
    expect(b).not.toBe(a);
    process.env.SAHTE_BEKLEME_MS = "400";
    await s.mesajGonder(a, "Birinci");
    await expect(s.mesajGonder(a, "İkinci")).rejects.toMatchObject({ kod: "SOHBET_MESGUL", http: 409 });
    await expect(s.mesajGonder(b, "  ")).rejects.toMatchObject({ kod: "GECERSIZ_ISTEK", http: 422 });
    await bitenYanit(s, a, 1);
    delete process.env.SAHTE_BEKLEME_MS;
    expect(await s.mesajlar(b)).toEqual([]);
    expect((await s.liste()).map((x) => x.sohbet_id)).toEqual([a, b]);
  });

  it("şef hata verirse konuşma kilitlenmez: uyarı + bitti, durum hazır", async () => {
    const y = yapilandirma();
    const s = new Sohbetler(y, dogrulayici);
    const { sohbet_id: id } = await s.yeni();
    process.env.SAHTE_SENARYO = "sohbet-hata";
    await s.mesajGonder(id, "Merhaba");
    const m = await bitenYanit(s, id, 1);
    expect(m.map((x) => x.tur)).toEqual(["kullanici", "arac", "uyari", "bitti"]);
    expect((await s.oku(id)).durum).toBe("hazir");
  });

  it("HTTP uçları ve canlı akış: POST/GET /sohbetler, mesaj 202, akış `sira`'dan itibaren", async () => {
    const y = yapilandirma();
    const s = new Sohbetler(y, dogrulayici);
    const app = sunucuKur(new Calistirici(y, dogrulayici), dogrulayici, s);
    await app.listen({ host: "127.0.0.1", port: 0 });
    kapat.push(() => app.close());
    const adres = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;

    const yeni = await fetch(`${adres}/sohbetler`, { method: "POST" });
    expect(yeni.status).toBe(201);
    const { sohbet_id: id } = (await yeni.json()) as any;
    expect((await fetch(`${adres}/sohbetler/s-2000-01-01-9`)).status).toBe(404);
    expect((await fetch(`${adres}/sohbetler/${id}/mesajlar`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(422);

    const g = await fetch(`${adres}/sohbetler/${id}/mesajlar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ metin: "Durum nedir?" }) });
    expect(g.status).toBe(202);
    const { sira } = (await g.json()) as any;
    expect(sira).toBe(0);

    const akis = await fetch(`${adres}/sohbetler/${id}/akis?sira=${sira + 1}`);
    expect(akis.headers.get("content-type")).toContain("text/event-stream");
    const okuyucu = akis.body!.getReader();
    let metin = "";
    while (!metin.includes('"tur":"bitti"')) metin += new TextDecoder().decode((await okuyucu.read()).value);
    await okuyucu.cancel();
    const turler = metin.split("\n\n").filter((p) => p.startsWith("data: ")).map((p) => JSON.parse(p.slice(6)).tur);
    expect(turler).toEqual(["arac", "sef", "bitti"]); // kullanıcının mesajı `sira`'da, akışta yok

    await bitenYanit(s, id, 1); // akışta "bitti" görüldükten hemen sonra sohbet.json güncellenir
    const ayrinti = (await (await fetch(`${adres}/sohbetler/${id}`)).json()) as any;
    expect(ayrinti.sohbet.mesaj_sayisi).toBe(4);
    expect(ayrinti.mesajlar).toHaveLength(4);
    expect(((await (await fetch(`${adres}/sohbetler`)).json()) as any[])[0].sohbet_id).toBe(id);
  });

  it("araç özetleri kısa ve Türkçe; yol, komut ve şefin İngilizce açıklaması gösterilmez", () => {
    expect(aracOzeti("Read", { file_path: "/app/veri/hafiza/hedefler.md" })).toBe("Okunuyor: hafızadaki hedefler");
    expect(aracOzeti("Read", { file_path: "/app/.claude/agents/konu.md" })).toBe("Okunuyor: ajan talimatları");
    expect(aracOzeti("Read", { file_path: "/tmp/baska.txt" })).toBe("Okunuyor: dosyalar");
    expect(aracOzeti("Edit", { file_path: "/app/veri/hafiza/kullanici-tercihleri.md" })).toBe("Hafızaya yazılıyor");
    expect(aracOzeti("Bash", { command: "ajans calistir icerik", description: "İçerik çalıştırması başlat" })).toBe("Çalıştırma isteniyor");
    expect(aracOzeti("Bash", { command: "ajans ayar-degistir seslendir.varsayilan_ses=ava --dayanak \"sesi Ava\"" })).toBe("Ayar değişikliği isteniyor");
    expect(aracOzeti("Bash", { command: "jq . veri/onay-listesi.json", description: "Onay listesi" })).toBe("Okunuyor: onay listesi");
    expect(aracOzeti("Bash", { command: "grep -rn alan /app/context/icerik-kurallari.md", description: "Search content rules for subject areas" })).toBe(
      "Okunuyor: ajansın bilgi dosyaları",
    );
    expect(aracOzeti("Bash", { command: "date +%F", description: "Get today's date" })).toBe("Komut çalıştırılıyor");
    expect(aracOzeti("Grep", { pattern: "subject area", path: "/app/veri/calistirmalar" })).toBe("Aranıyor: çalıştırma kayıtları");
    expect(aracOzeti("Grep", { pattern: "subject area" })).toBe("Dosyalarda aranıyor");
    expect(aracOzeti("Skill", { skill: "hafiza" })).toBe("Hafıza becerisi kullanılıyor");
    expect(aracOzeti("Agent", { subagent_type: "konu", description: "Find a topic" })).toBe("Konu ajanı çağrıldı");
    expect(aracOzeti("WebFetch", { url: "https://www.nasa.gov/x" })).toBe("Web sayfası okunuyor: nasa.gov");
    expect(aracOzeti("ToolSearch", { query: "x" })).toBe("Araç kullanılıyor");
  });
});
