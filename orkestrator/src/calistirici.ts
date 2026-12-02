import { spawn } from "node:child_process";
import { createWriteStream, watch } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { createInterface } from "node:readline";
import { AkisCevirici } from "./akis.js";
import { jsonOku, jsonYaz, simdi } from "./dosya.js";
import {
  ADIM_ADLARI, TUR_ADLARI, ilkDurum,
  type Adim, type CalistirmaDurumu, type CalistirmaTuru, type Hata,
} from "./durum.js";
import { KIMLIK_DESENI, yeniCalistirma } from "./kimlik.js";
import { OlayYazici, type OlayGirdisi } from "./olaylar.js";
import type { Dogrulayici } from "./sema.js";
import type { Yapilandirma } from "./yapilandirma.js";

export interface CalistirIstegi {
  tur: CalistirmaTuru;
  video_id?: string;
  not?: string;
}

interface Is {
  id: string;
  klasor: string;
  istek: CalistirIstegi;
  olaylar: OlayYazici;
}

interface SurecSonu {
  kod: number | null;
  sinyal: NodeJS.Signals | null;
  baslatmaHatasi?: string;
}

function adimMesaji(a: Adim): string {
  const ad = ADIM_ADLARI[a.ad] ?? a.ad;
  switch (a.durum) {
    case "calisiyor": return `${ad} adımı başladı.`;
    case "tamamlandi": return `${ad} adımı tamamlandı${a.cikti ? ` (${a.cikti})` : ""}.`;
    case "hata": return `${ad} adımı hata verdi${a.hata ? `: ${a.hata.mesaj}` : "."}`;
    case "atlandi": return `${ad} adımı atlandı.`;
    default: return `${ad} adımı bekliyor.`;
  }
}

function bitisMesaji(d: CalistirmaDurumu): string {
  switch (d.durum) {
    case "onay_bekliyor": return `Video onaya sunuldu: ${d.video_id ?? `v-${d.calistirma_id}`}.`;
    case "tamamlandi": return `${TUR_ADLARI[d.tur]} çalıştırması tamamlandı.`;
    default: return `${TUR_ADLARI[d.tur]} çalıştırması hatayla bitti.`;
  }
}

/** durum.json'u izler; adımların durumu değiştikçe `adim` olayı yazar. */
class DurumIzleyici {
  private readonly onceki = new Map<string, string>();
  private zincir: Promise<void> = Promise.resolve();

  constructor(private readonly dosya: string, private readonly olaylar: OlayYazici) {}

  kontrol(): Promise<void> {
    this.zincir = this.zincir.then(() => this.kontrolEt()).catch(() => undefined);
    return this.zincir;
  }

  private async kontrolEt(): Promise<void> {
    let durum: CalistirmaDurumu;
    try {
      durum = await jsonOku<CalistirmaDurumu>(this.dosya, 1);
    } catch {
      return; // o an yazılıyor olabilir; bir sonraki kontrolde okunur
    }
    for (const a of durum.adimlar ?? []) {
      const eski = this.onceki.get(a.ad);
      if (eski === a.durum) continue;
      this.onceki.set(a.ad, a.durum);
      if (eski === undefined && a.durum === "bekliyor") continue;
      const veri: Record<string, unknown> = { durum: a.durum };
      if (a.cikti) veri.cikti = a.cikti;
      if (a.hata) veri.hata = a.hata;
      await this.olaylar.yaz({ tur: "adim", adim: a.ad, mesaj: adimMesaji(a), veri });
    }
  }
}

/**
 * Çalıştırıcı: çalıştırma klasörünü açar, Claude Code'u (orkestratör) başlatır,
 * stream-json çıktısından olaylar.jsonl üretir ve süreç nasıl biterse bitsin
 * olay akışını kapatır. Çalıştırmalar sırayla yürütülür (abonelik limiti ve
 * tek ekran kartı nedeniyle); aynı anda gelen başlatmalar sıraya alınır.
 */
export class Calistirici {
  readonly calistirmalarKlasoru: string;
  private readonly kuyruk: Is[] = [];
  /** Yürütülen çalıştırma; süreç başladıktan sonra durdurma işlevi de atanır. */
  private aktif?: { is: Is; durdur?: () => void };

  constructor(
    private readonly y: Yapilandirma,
    private readonly dogrulayici: Dogrulayici,
    private readonly gunluk: Pick<Console, "log" | "warn" | "error"> = console,
  ) {
    this.calistirmalarKlasoru = join(y.veriKlasoru, "calistirmalar");
  }

  klasor(id: string): string {
    return join(this.calistirmalarKlasoru, id);
  }

  aktifVeyaSirada(tur: CalistirmaTuru): boolean {
    return this.aktif?.is.istek.tur === tur || this.kuyruk.some((i) => i.istek.tur === tur);
  }

  async baslat(istek: CalistirIstegi): Promise<{ calistirma_id: string; calistirma_klasoru: string }> {
    const { id, klasor } = await yeniCalistirma(this.calistirmalarKlasoru);
    const videoId = istek.tur === "yayin" ? istek.video_id : undefined;
    await jsonYaz(join(klasor, "durum.json"), ilkDurum(id, istek.tur, videoId));
    const olaylar = new OlayYazici(join(klasor, "olaylar.jsonl"));
    let mesaj = `${TUR_ADLARI[istek.tur]} çalıştırması başladı (${id}).`;
    if (videoId) mesaj += ` Video: ${videoId}.`;
    if (istek.not) mesaj += ` Not: ${istek.not}`;
    await olaylar.yaz({ tur: "baslangic", mesaj, veri: istek.not ? { not: istek.not } : undefined });
    if (this.aktif || this.kuyruk.length > 0) {
      await olaylar.yaz({ tur: "uyari", mesaj: "Önceki çalıştırma bitene kadar sırada bekliyor." });
    }
    this.kuyruk.push({ id, klasor, istek, olaylar });
    void this.sonraki();
    return { calistirma_id: id, calistirma_klasoru: relative(this.y.ajansKlasoru, klasor) };
  }

  private async sonraki(): Promise<void> {
    if (this.aktif) return;
    const is = this.kuyruk.shift();
    if (!is) return;
    this.aktif = { is };
    try {
      await this.yurut(is);
    } catch (hata) {
      this.gunluk.error(`[${is.id}] çalıştırıcı hatası:`, hata);
    } finally {
      this.aktif = undefined;
      void this.sonraki();
    }
  }

  private istem(is: Is): string {
    const { tur, video_id, not } = is.istek;
    const satirlar = [
      `Yeni çalıştırma: tur=${tur}, calistirma_id=${is.id}, çalıştırma klasörü=${relative(this.y.ajansKlasoru, is.klasor)}.`,
    ];
    if (video_id) satirlar.push(`video_id=${video_id}.`);
    satirlar.push(`Ayarlar dosyası: ${relative(this.y.ajansKlasoru, this.y.ayarlarDosyasi)}.`);
    if (not) satirlar.push(`Kullanıcı notu: ${not}`);
    satirlar.push(
      "durum.json çalıştırıcı tarafından oluşturuldu. CLAUDE.md'deki talimatlara göre bu çalıştırmayı baştan sona, " +
        "kimseye soru sormadan yürüt; durum.json'u adım adım güncelle ve bitirince çalıştırmanın durumunu " +
        "(onay_bekliyor, tamamlandi veya hata) yaz.",
    );
    return satirlar.join("\n");
  }

  private async yurut(is: Is): Promise<void> {
    const durumDosyasi = join(is.klasor, "durum.json");
    const ham = createWriteStream(join(is.klasor, "claude-akisi.jsonl"), { flags: "a" });
    const cevirici = new AkisCevirici();
    const izleyici = new DurumIzleyici(durumDosyasi, is.olaylar);
    await izleyici.kontrol();

    const argumanlar = [
      "-p", this.istem(is),
      "--model", this.y.claudeModeli,
      "--permission-mode", this.y.izinModu,
      "--settings", this.y.izinDosyasi,
      "--output-format", "stream-json",
      "--verbose",
    ];
    const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1" };
    delete env.ANTHROPIC_API_KEY; // abonelik anahtarı (CLAUDE_CODE_OAUTH_TOKEN) kullanılsın

    let sureAsildi = false;
    const sonuc = await new Promise<SurecSonu>((coz) => {
      const surec = spawn(this.y.claudeKomutu, argumanlar, {
        cwd: this.y.ajansKlasoru,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });
      const yaz = (o: OlayGirdisi) => void is.olaylar.yaz(o);
      createInterface({ input: surec.stdout }).on("line", (satir) => {
        ham.write(satir + "\n");
        try {
          cevirici.cevir(JSON.parse(satir)).forEach(yaz);
        } catch {
          // JSON olmayan satırlar yalnızca ham kayıtta kalır
        }
      });
      surec.stderr.on("data", (parca) => ham.write(JSON.stringify({ type: "stderr", metin: String(parca) }) + "\n"));
      // durum.json değişince hemen, ayrıca her saniye kontrol edilir (izleme olayı kaçarsa diye).
      const izle = setInterval(() => void izleyici.kontrol(), 1000);
      const dosyaIzleyici = watch(is.klasor, (_tur, ad) => {
        if (ad === "durum.json") void izleyici.kontrol();
      });
      const sure = setTimeout(() => {
        sureAsildi = true;
        surec.kill("SIGTERM");
        setTimeout(() => surec.kill("SIGKILL"), 10_000).unref();
      }, this.y.enUzunSureDk * 60_000);
      let bitti = false;
      const bitir = (s: SurecSonu) => {
        if (bitti) return;
        bitti = true;
        clearInterval(izle);
        dosyaIzleyici.close();
        clearTimeout(sure);
        coz(s);
      };
      surec.on("error", (hata) => bitir({ kod: null, sinyal: null, baslatmaHatasi: hata.message }));
      surec.on("close", (kod, sinyal) => bitir({ kod, sinyal }));
      this.aktif = { is, durdur: () => surec.kill("SIGTERM") };
    });

    await izleyici.kontrol();
    await this.sonlandir(is, izleyici, { ...sonuc, sureAsildi });
    await new Promise<void>((r) => ham.end(r));
  }

  private async sonlandir(
    is: Is,
    izleyici: DurumIzleyici,
    s: SurecSonu & { sureAsildi?: boolean; neden?: string },
  ): Promise<void> {
    const dosya = join(is.klasor, "durum.json");
    let durum: CalistirmaDurumu;
    try {
      durum = await jsonOku<CalistirmaDurumu>(dosya);
    } catch {
      durum = ilkDurum(is.id, is.istek.tur, is.istek.tur === "yayin" ? is.istek.video_id : undefined);
    }
    const bitis = simdi();

    if (durum.durum === "calisiyor") {
      const mesaj = s.neden
        ?? (s.baslatmaHatasi ? `Claude Code başlatılamadı: ${s.baslatmaHatasi}`
        : s.sureAsildi ? `Çalıştırma ${this.y.enUzunSureDk} dakikalık süre sınırını aştı; süreç durduruldu.`
        : s.sinyal ? `Claude Code süreci sinyalle durdu (${s.sinyal}); çalıştırma yarım kaldı.`
        : `Claude Code süreci çalıştırma bitmeden sonlandı (çıkış kodu ${s.kod}).`);
      const hata: Hata = { kod: s.sureAsildi ? "SURE_ASIMI" : "ORKESTRATOR_DURDU", mesaj };
      durum.durum = "hata";
      durum.hata = hata;
      durum.bitis = bitis;
      for (const a of durum.adimlar) {
        if (a.durum === "calisiyor") Object.assign(a, { durum: "hata", hata, bitis });
      }
      await jsonYaz(dosya, durum);
      await izleyici.kontrol();
      await is.olaylar.yaz({ tur: "hata", mesaj, veri: { ...hata } });
    } else {
      if (!durum.bitis) {
        durum.bitis = bitis;
        await jsonYaz(dosya, durum);
      }
      if (durum.durum === "hata") {
        await is.olaylar.yaz({
          tur: "hata",
          mesaj: durum.hata?.mesaj ?? "Çalıştırma hatayla bitti.",
          veri: durum.hata ? { ...durum.hata } : undefined,
        });
      }
    }

    const semaHatasi = this.dogrulayici.dogrula("calistirma-durumu", durum);
    if (semaHatasi) {
      await is.olaylar.yaz({ tur: "uyari", mesaj: `durum.json şemaya uymuyor: ${semaHatasi}` });
    }
    await is.olaylar.yaz({ tur: "bitis", mesaj: bitisMesaji(durum) });
  }

  /**
   * Çalıştırıcı yeniden başladığında yarım kalmış (durum: calisiyor, olay akışı
   * kapanmamış) çalıştırmaları hata olarak kapatır.
   */
  async kurtar(): Promise<string[]> {
    const kapatilan: string[] = [];
    let adlar: string[] = [];
    try {
      adlar = await readdir(this.calistirmalarKlasoru);
    } catch {
      return kapatilan;
    }
    for (const id of adlar.filter((a) => KIMLIK_DESENI.test(a))) {
      const klasor = this.klasor(id);
      let durum: CalistirmaDurumu;
      try {
        durum = await jsonOku<CalistirmaDurumu>(join(klasor, "durum.json"));
      } catch {
        continue;
      }
      if (durum.durum !== "calisiyor") continue;
      const olaylar = new OlayYazici(join(klasor, "olaylar.jsonl"));
      const son = (await readFile(olaylar.dosya, "utf8").catch(() => "")).trim().split("\n").pop() ?? "";
      if (son.includes('"tur":"bitis"')) continue;
      const is: Is = { id, klasor, istek: { tur: durum.tur, video_id: durum.video_id }, olaylar };
      await this.sonlandir(is, new DurumIzleyici(join(klasor, "durum.json"), olaylar), {
        kod: null,
        sinyal: null,
        neden: "Çalıştırıcı yeniden başlatıldı; yarım kalan çalıştırma hata olarak kapatıldı.",
      });
      kapatilan.push(id);
    }
    return kapatilan;
  }

  /** Kapanırken çalışan süreci durdurur; olay akışı kapandıktan sonra döner. */
  async durdur(): Promise<void> {
    this.kuyruk.length = 0;
    const aktif = this.aktif;
    if (!aktif) return;
    aktif.durdur?.();
    for (let i = 0; i < 100 && this.aktif; i++) await new Promise((r) => setTimeout(r, 100));
  }

  async liste(): Promise<CalistirmaDurumu[]> {
    let adlar: string[] = [];
    try {
      adlar = await readdir(this.calistirmalarKlasoru);
    } catch {
      return [];
    }
    const liste: CalistirmaDurumu[] = [];
    for (const id of adlar.filter((a) => KIMLIK_DESENI.test(a))) {
      const d = await this.durumOku(id);
      if (d) liste.push(d);
    }
    return liste.sort((a, b) => b.baslangic.localeCompare(a.baslangic) || b.calistirma_id.localeCompare(a.calistirma_id, undefined, { numeric: true }));
  }

  async durumOku(id: string): Promise<CalistirmaDurumu | null> {
    if (!KIMLIK_DESENI.test(id)) return null;
    try {
      return await jsonOku<CalistirmaDurumu>(join(this.klasor(id), "durum.json"));
    } catch {
      return null;
    }
  }
}
