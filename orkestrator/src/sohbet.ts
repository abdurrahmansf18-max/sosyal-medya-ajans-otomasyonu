import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { appendFile, mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { ajanModelleriOku, sefModelArgumanlari } from "./ajan-modelleri.js";
import { AkisCevirici, tokenVeMaliyet } from "./akis.js";
import { jsonOku, jsonYaz, simdi, yerelTarih } from "./dosya.js";
import { kisalt } from "./olaylar.js";
import type { Dogrulayici } from "./sema.js";
import { claudeOrtam, type Yapilandirma } from "./yapilandirma.js";

/**
 * Şefle konuşma (sözleşme → "Panel ↔ orkestratör çalıştırıcısı" → "Şefle konuşma"). Her konuşma
 * veri/sohbetler/<sohbet_id>/ altındadır: sohbet.json (bilgi) ve mesajlar.jsonl (tek yazıcısı burası).
 * Şefin her yanıtı ayrı bir `claude -p` sürecidir; ikinci mesajdan itibaren aynı Claude Code oturumu
 * `--resume <oturum_id>` ile sürdürülür. Oturum kayıtları veri/sohbetler/.claude altında tutulur
 * (CLAUDE_CONFIG_DIR); böylece konteyner yeniden başlasa da konuşma kaldığı yerden sürer.
 */

export const SOHBET_DESENI = /^s-\d{4}-\d{2}-\d{2}-[1-9]\d*$/;
const EN_UZUN_YANIT_MS = 10 * 60_000;

export interface Sohbet {
  sohbet_id: string;
  olusturma_zamani: string;
  baslik?: string;
  oturum_id?: string;
  durum: "hazir" | "yanit_yaziliyor";
  son_mesaj_zamani?: string;
  mesaj_sayisi: number;
}

export interface SohbetMesaji {
  zaman: string;
  tur: "kullanici" | "sef" | "arac" | "islem" | "uyari" | "bitti";
  metin: string;
  veri?: Record<string, unknown>;
}

export class SohbetHatasi extends Error {
  constructor(readonly kod: string, mesaj: string, readonly http: number) {
    super(mesaj);
  }
}

/** Süren yanıt. `yetki` yalnızca bu yanıtın Claude sürecine verilir ve yanıt bitince geçersizleşir. */
interface Yanit {
  iptal: AbortController;
  yetki: string;
  yaz?: (m: Omit<SohbetMesaji, "zaman">) => Promise<void>;
}

/** Karşılaştırma için sade metin: küçük harf, noktalama ve fazla boşluk yok. */
const sade = (metin: string) => metin.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Şefin kullandığı aracı konuşmada tek satırla gösterir (ör. "Okunuyor: veri/onay-listesi.json"). */
export function aracOzeti(ad: string, girdi: any): string {
  const yol = (d: unknown) => String(d ?? "").replace(/^\/app\//, "");
  switch (ad) {
    case "Read":
      return `Okunuyor: ${yol(girdi?.file_path)}`;
    case "Write":
    case "Edit":
      return `Yazılıyor: ${yol(girdi?.file_path)}`;
    case "Glob":
    case "Grep":
      return `Aranıyor: ${kisalt(String(girdi?.pattern ?? ""), 120)}`;
    case "Bash": {
      // Sonucu çalıştırıcının "islem" satırı gösterir; komutun kendisi kullanıcıya gösterilmez.
      const ajans = /^ajans (ayarlar|ayar-degistir|calistir)\b/.exec(String(girdi?.command ?? ""))?.[1];
      if (ajans) return { ayarlar: "Ayarlara bakılıyor", "ayar-degistir": "Ayar değişikliği isteniyor", calistir: "Çalıştırma isteniyor" }[ajans]!;
      return kisalt(String(girdi?.description || girdi?.command || "komut"), 200);
    }
    case "Skill":
      return `Beceri: ${girdi?.skill ?? girdi?.command ?? ""}`;
    case "Agent":
    case "Task":
      return `${girdi?.subagent_type ?? "alt"} ajanı çağrıldı`;
    default:
      return `${ad} çağrıldı`;
  }
}

export class Sohbetler {
  readonly klasor: string;
  /** Claude Code oturum kayıtları (konuşmalar yeniden başlatmadan sonra --resume ile sürer). */
  readonly oturumKlasoru: string;
  private readonly surecler = new Map<string, Yanit>();
  private olusturmaSirasi: Promise<unknown> = Promise.resolve();

  constructor(private readonly y: Yapilandirma, private readonly dogrulayici: Dogrulayici) {
    this.klasor = join(y.veriKlasoru, "sohbetler");
    this.oturumKlasoru = join(this.klasor, ".claude");
  }

  private sohbetKlasoru(id: string): string {
    if (!SOHBET_DESENI.test(id)) throw new SohbetHatasi("SOHBET_BULUNAMADI", `Sohbet bulunamadı: ${id}`, 404);
    return join(this.klasor, id);
  }

  mesajDosyasi(id: string): string {
    return join(this.sohbetKlasoru(id), "mesajlar.jsonl");
  }

  async oku(id: string): Promise<Sohbet> {
    try {
      return await jsonOku<Sohbet>(join(this.sohbetKlasoru(id), "sohbet.json"));
    } catch (hata) {
      if (hata instanceof SohbetHatasi) throw hata;
      throw new SohbetHatasi("SOHBET_BULUNAMADI", `Sohbet bulunamadı: ${id}`, 404);
    }
  }

  private async kaydet(s: Sohbet): Promise<void> {
    const hata = this.dogrulayici.dogrula("sohbet", s);
    if (hata) throw new SohbetHatasi("SEMA_HATASI", `sohbet.json şemaya uymuyor: ${hata}`, 500);
    await jsonYaz(join(this.sohbetKlasoru(s.sohbet_id), "sohbet.json"), s);
  }

  /** Yeni konuşma: kimlik s-YYYY-AA-GG-<sıra>; aynı anda gelen isteklerde sıra çakışmaz. */
  async yeni(): Promise<Sohbet> {
    const is = this.olusturmaSirasi.then(async () => {
      await mkdir(this.klasor, { recursive: true });
      const gun = `s-${yerelTarih()}-`;
      const sira = (await readdir(this.klasor))
        .filter((a) => a.startsWith(gun) && SOHBET_DESENI.test(a))
        .map((a) => Number(a.slice(gun.length)))
        .reduce((a, b) => Math.max(a, b), 0);
      const s: Sohbet = { sohbet_id: `${gun}${sira + 1}`, olusturma_zamani: simdi(), durum: "hazir", mesaj_sayisi: 0 };
      await mkdir(this.sohbetKlasoru(s.sohbet_id), { recursive: true });
      await this.kaydet(s);
      return s;
    });
    this.olusturmaSirasi = is.catch(() => undefined);
    return is;
  }

  async liste(): Promise<Sohbet[]> {
    let adlar: string[] = [];
    try {
      adlar = await readdir(this.klasor);
    } catch {
      return [];
    }
    const liste: Sohbet[] = [];
    for (const ad of adlar.filter((a) => SOHBET_DESENI.test(a))) {
      try {
        liste.push(await this.oku(ad));
      } catch {
        // bozuk kayıt listede gösterilmez
      }
    }
    return liste.sort((a, b) => (b.son_mesaj_zamani ?? b.olusturma_zamani).localeCompare(a.son_mesaj_zamani ?? a.olusturma_zamani));
  }

  async mesajlar(id: string): Promise<SohbetMesaji[]> {
    await this.oku(id);
    let metin = "";
    try {
      metin = await readFile(this.mesajDosyasi(id), "utf8");
    } catch {
      return [];
    }
    return metin.split("\n").filter((s) => s.trim()).map((s) => JSON.parse(s) as SohbetMesaji);
  }

  private async mesajYaz(id: string, m: Omit<SohbetMesaji, "zaman">): Promise<void> {
    const mesaj: SohbetMesaji = { zaman: simdi(), ...m };
    if (m.veri && Object.keys(m.veri).length === 0) delete mesaj.veri;
    await appendFile(this.mesajDosyasi(id), JSON.stringify(mesaj) + "\n", "utf8");
  }

  /** Çalıştırıcı yeniden başlarken yarım kalan yanıtları kapatır (konuşma bozulmaz, bir uyarı eklenir). */
  async kurtar(): Promise<string[]> {
    const kapatilan: string[] = [];
    for (const s of await this.liste()) {
      if (s.durum !== "yanit_yaziliyor") continue;
      await this.mesajYaz(s.sohbet_id, { tur: "uyari", metin: "Çalıştırıcı yeniden başlatıldı; yarım kalan yanıt kesildi. Mesajınızı yeniden gönderebilirsiniz." });
      await this.mesajYaz(s.sohbet_id, { tur: "bitti", metin: "Yanıt kesildi." });
      await this.kaydet({ ...s, durum: "hazir", mesaj_sayisi: s.mesaj_sayisi + 2, son_mesaj_zamani: simdi() });
      kapatilan.push(s.sohbet_id);
    }
    return kapatilan;
  }

  /**
   * Mesajı kaydeder ve şefin yanıtını arka planda başlatır (HTTP 202). Bir konuşmada aynı anda tek
   * yanıt yazılır; yanıt sürerken gelen mesaj 409 SOHBET_MESGUL alır.
   */
  async mesajGonder(id: string, metin: string): Promise<{ sohbet_id: string; sira: number }> {
    const modelArgumanlari = await sefModelArgumanlari(this.y, await ajanModelleriOku(this.y, this.dogrulayici));
    const s = await this.oku(id);
    const temiz = metin.trim();
    if (!temiz) throw new SohbetHatasi("GECERSIZ_ISTEK", "Mesaj boş olamaz.", 422);
    if (temiz.length > 4000) throw new SohbetHatasi("GECERSIZ_ISTEK", "Mesaj en fazla 4000 karakter olabilir.", 422);
    if (s.durum === "yanit_yaziliyor" || this.surecler.has(id)) {
      throw new SohbetHatasi("SOHBET_MESGUL", "Şef önceki mesaja yanıt yazıyor; bitince yeniden gönderin.", 409);
    }
    const sira = (await this.mesajlar(id)).length;
    await this.mesajYaz(id, { tur: "kullanici", metin: temiz });
    const guncel: Sohbet = {
      ...s,
      baslik: s.baslik ?? kisalt(temiz, 80),
      durum: "yanit_yaziliyor",
      mesaj_sayisi: s.mesaj_sayisi + 1,
      son_mesaj_zamani: simdi(),
    };
    await this.kaydet(guncel);
    const yanit: Yanit = { iptal: new AbortController(), yetki: randomBytes(24).toString("hex") };
    this.surecler.set(id, yanit);
    void this.yanitla(guncel, temiz, modelArgumanlari, yanit).finally(() => {
      if (this.surecler.get(id) === yanit) this.surecler.delete(id);
    });
    return { sohbet_id: id, sira };
  }

  /**
   * İstek, kullanıcının mesajına yazılmakta olan yanıttan mı geliyor? Üretimdeki şef bu yetkiye sahip değildir:
   * orada kullanıcı mesajı yoktur, değişiklik yalnızca öneri olabilir.
   */
  yetkiliMi(id: string | undefined, yetki: string | undefined): boolean {
    return Boolean(id && yetki) && this.surecler.get(id!)?.yetki === yetki;
  }

  /** Şefin dayanak gösterdiği söz, kullanıcının bu konuşmadaki bir mesajında geçiyor mu? */
  async kullaniciSoyledi(id: string, dayanak: string): Promise<boolean> {
    const aranan = sade(dayanak);
    return aranan.length > 0 && (await this.mesajlar(id)).some((m) => m.tur === "kullanici" && ` ${sade(m.metin)} `.includes(` ${aranan} `));
  }

  /** Süren yanıta çalıştırıcının yaptığı işlemi yazar (ör. değişen ayar): kullanıcı sonucu şefin sözünden değil buradan görür. */
  async islemYaz(id: string, metin: string, veri?: Record<string, unknown>): Promise<void> {
    await this.surecler.get(id)?.yaz?.({ tur: "islem", metin, ...(veri ? { veri } : {}) });
  }

  /** Şefin konuşma istemi: çalıştırma değil, sohbet; CLAUDE.md → "Konuşma". */
  istem(s: Sohbet, metin: string): string {
    return [
      `Sohbet modu: sohbet_id=${s.sohbet_id}, konuşma klasörü=veri/sohbetler/${s.sohbet_id}. Ayarlar dosyası: ${this.y.ayarlarDosyasi.replace(/^\/app\//, "")}.`,
      "Bu bir içerik çalıştırması değildir. CLAUDE.md → \"Konuşma\" bölümüne göre, Türkçe ve kısa yanıt ver.",
      `Mesaj: ${metin}`,
    ].join("\n");
  }

  /** @param modelArgumanlari Şefin model, effort ve alt ajan seçimi (ajan-modelleri.ts → sefModelArgumanlari). */
  argumanlar(s: Sohbet, metin: string, modelArgumanlari: string[]): string[] {
    const azamiTur = this.y.sohbetAzamiTur ?? 30;
    const a = ["-p", this.istem(s, metin), ...modelArgumanlari, "--permission-mode", this.y.izinModu, "--settings", this.y.izinDosyasi, "--output-format", "stream-json", "--verbose"];
    if (azamiTur > 0) a.push("--max-turns", String(azamiTur));
    if (s.oturum_id) a.push("--resume", s.oturum_id);
    return a;
  }

  private async yanitla(s: Sohbet, metin: string, modelArgumanlari: string[], yanit: Yanit): Promise<void> {
    const id = s.sohbet_id;
    await mkdir(this.oturumKlasoru, { recursive: true });
    const ham = createWriteStream(join(this.sohbetKlasoru(id), "claude-akisi.jsonl"), { flags: "a" });
    const env = claudeOrtam(this.y, { CLAUDE_CONFIG_DIR: this.oturumKlasoru, AJANS_SOHBET_ID: id, AJANS_SOHBET_YETKISI: yanit.yetki });
    let oturum = s.oturum_id;
    let yazilan = 0;
    let sonuc: Record<string, unknown> | undefined;
    let sirali: Promise<void> = Promise.resolve(); // satırlar geliş sırasıyla yazılır
    const yaz = (m: Omit<SohbetMesaji, "zaman">) => {
      yazilan++;
      return (sirali = sirali.then(() => this.mesajYaz(id, m)));
    };
    yanit.yaz = yaz;
    const surec = spawn(this.y.claudeKomutu, this.argumanlar(s, metin, modelArgumanlari), { cwd: this.y.ajansKlasoru, env, stdio: ["ignore", "pipe", "pipe"] });
    const zamanAsimi = setTimeout(() => surec.kill("SIGTERM"), EN_UZUN_YANIT_MS);
    yanit.iptal.signal.addEventListener("abort", () => surec.kill("SIGTERM"));
    let hataMetni = "";
    surec.stderr.on("data", (p) => (hataMetni = (hataMetni + p).slice(-2000)));
    createInterface({ input: surec.stdout }).on("line", (satir) => {
      ham.write(satir + "\n");
      let o: any;
      try {
        o = JSON.parse(satir);
      } catch {
        return;
      }
      if (o.type === "system" && o.subtype === "init" && o.session_id) oturum = o.session_id;
      if (o.type === "assistant" && !o.parent_tool_use_id) {
        for (const p of o.message?.content ?? []) {
          if (p.type === "text" && p.text?.trim()) yaz({ tur: "sef", metin: p.text.trim() });
          if (p.type === "tool_use") yaz({ tur: "arac", metin: aracOzeti(p.name, p.input), veri: { arac: p.name } });
        }
      }
      if (o.type === "result") {
        sonuc = { tur_sayisi: o.num_turns, sure_sn: Math.round((o.duration_ms ?? 0) / 1000), izin_reddi: (o.permission_denials ?? []).length, ...tokenVeMaliyet(o) };
        if (o.is_error) yaz({ tur: "uyari", metin: `Şef yanıtı tamamlayamadı: ${kisalt(String(o.result ?? o.subtype ?? "hata"), 300)}` });
      }
    });
    const kod = await new Promise<number | null>((coz) => {
      surec.on("close", (k) => coz(k));
      surec.on("error", (e) => {
        hataMetni = String(e.message);
        coz(-1);
      });
    });
    clearTimeout(zamanAsimi);
    ham.end();
    await sirali;
    if (kod !== 0 && !sonuc) {
      await this.mesajYaz(id, { tur: "uyari", metin: `Şef yanıt veremedi (çıkış ${kod}). ${kisalt(hataMetni, 300)}`.trim() });
      yazilan++;
    }
    await this.mesajYaz(id, { tur: "bitti", metin: "Yanıt tamamlandı.", veri: sonuc ?? {} });
    yazilan++;
    const guncel = await this.oku(id);
    // "hazir" yazılmadan önce bırakılır: dosyada "hazir" gören kullanıcının mesajı 409 almasın.
    this.surecler.delete(id);
    await this.kaydet({
      ...guncel,
      ...(oturum ? { oturum_id: oturum } : {}),
      durum: "hazir",
      mesaj_sayisi: guncel.mesaj_sayisi + yazilan,
      son_mesaj_zamani: simdi(),
    });
  }

  /** Çalıştırıcı kapanırken süren yanıtları durdurur. */
  durdur(): void {
    for (const s of this.surecler.values()) s.iptal.abort();
  }
}
