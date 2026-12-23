/**
 * Ajanların kullandığı Claude aboneliği. Kurulumda anahtar kökteki `.env` dosyasındaki `CLAUDE_CODE_OAUTH_TOKEN` ile
 * gelir. Kullanıcı panelden (Ayarlar → Hesap Bağlantıları) başka bir hesabın anahtarını girerse çalıştırıcı anahtarı
 * önce küçük bir Claude isteğiyle dener; çalışırsa `gizli/claude/hesap.json`'a yazar (klasör yalnızca bu konteynere
 * bağlıdır) ve bundan sonra başlayan her Claude süreci onu kullanır. Süren süreç eski anahtarla biter. Çalışmayan
 * anahtar kaydedilmez, çalışan hesap bozulmaz. Anahtar hiçbir yanıtta, olayda veya günlükte yer almaz.
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { claudeKotasi, kotaOlayi, type ClaudeKota } from "./claude-kota.js";
import { saatte, sinirBirlestir, sinirOlayi, type ClaudeSiniri } from "./claude-siniri.js";
import type { Yapilandirma } from "./yapilandirma.js";

export const HESAP_DOSYASI = "hesap.json";
/** Denemenin istemi; sahte Claude komutu bu başlangıçla deneme olduğunu anlar. */
export const DENEME_ISTEMI = "Hesap denemesi: yalnızca TAMAM yaz.";
const DENEME_SURESI_MS = 90_000;

interface KayitliHesap {
  anahtar: string;
  /** Kaydedildiği an (ISO). */
  degistirilme: string;
}

/** `GET /claude-hesap` yanıtı (şema `claude-hesap`). Anahtarın kendisi ya da bir parçası hiç yer almaz. */
export interface ClaudeHesapDurumu {
  kimlik_modu: "abonelik" | "api";
  /** Kullanılan abonelik anahtarı: panel (panelden girildi), kurulum (.env), yok. */
  kaynak: "panel" | "kurulum" | "yok";
  /** Panelden girilen anahtarın kaydedildiği an. */
  degistirilme?: string;
  /** Bir anahtar şu an deneniyor. */
  deneniyor: boolean;
}

/** `PUT /claude-hesap` yanıtı: yeni durum ve sade Türkçe sonuç. */
export interface HesapDegisimi extends ClaudeHesapDurumu {
  mesaj: string;
  /** Yeni hesabın kullanım sınırı şu an dolu: bu anda açılır. */
  sinir_acilis?: string;
}

export class HesapHatasi extends Error {
  constructor(readonly kod: string, mesaj: string, readonly http: number) {
    super(mesaj);
  }
}

/** Hesap değişince çalıştırıcının yapacakları (eski hesabın sınır beklemesini kaldırmak). */
export interface HesapDinleyicisi {
  hesapDegisti(yeniSinir?: ClaudeSiniri): Promise<{ surenUretim: boolean; beklemeKaldirildi: boolean }>;
}

/** Panelden girilmiş anahtar; yoksa veya okunamazsa null. Her Claude süreci başlarken okunur (önbellek yok). */
export function kayitliHesap(klasor: string | undefined): KayitliHesap | null {
  if (!klasor) return null;
  try {
    const k = JSON.parse(readFileSync(join(klasor, HESAP_DOSYASI), "utf8"));
    return typeof k?.anahtar === "string" && k.anahtar && typeof k.degistirilme === "string" ? k : null;
  } catch {
    return null;
  }
}

/** Kopyalarken araya giren boşluk ve satır sonları atılır (terminalde uzun anahtar satıra sığmayıp bölünebilir). */
export function anahtarTemizle(ham: string): string {
  return ham.replace(/\s+/g, "");
}

/** Biçim denetimi; deneme yapılmadan reddedilecek durumlar. */
function bicimDenetle(anahtar: string): void {
  if (/^sk-ant-api/i.test(anahtar)) {
    throw new HesapHatasi(
      "API_ANAHTARI",
      "Bu bir API anahtarı (sk-ant-api…). Burada Claude aboneliğinin anahtarı gerekir: claude setup-token komutunun verdiği, sk-ant-oat ile başlayan anahtar.",
      422,
    );
  }
  if (!/^[A-Za-z0-9._~+/=-]{20,512}$/.test(anahtar)) {
    throw new HesapHatasi("GECERSIZ_ANAHTAR", "Anahtar eksik veya biçimi geçersiz. claude setup-token komutunun verdiği anahtarı eksiksiz yapıştırın.", 422);
  }
}

interface DenemeSonucu {
  basarili: boolean;
  sinir?: ClaudeSiniri;
  kota?: ClaudeKota["pencereler"];
  /** Başarısızsa kullanıcıya gösterilecek neden. */
  neden?: string;
}

/** Claude Code'un hata metnini sade nedene çevirir; metindeki anahtar her durumda silinir. */
export function hataNedeni(metin: string, anahtar: string, zamanAsimi = false): string {
  if (zamanAsimi) return "Claude 90 saniye içinde yanıt vermedi. Anahtar kaydedilmedi; biraz sonra yeniden deneyin.";
  const temiz = (anahtar ? metin.split(anahtar).join("…") : metin).replace(/\s+/g, " ").trim();
  if (/\b401\b|authenticat|invalid (api key|bearer|token|x-api-key)|unauthori[sz]ed|expired|revoked|\/login|log ?in again/i.test(temiz)) {
    return "Anahtar geçersiz, süresi dolmuş veya iptal edilmiş. claude setup-token komutuyla yeni bir anahtar alıp yeniden deneyin.";
  }
  if (/\b403\b|forbidden|not (allowed|authorized|permitted)|subscription|no access/i.test(temiz)) {
    return "Bu hesap Claude Code'u kullanamıyor. Hesapta Claude Pro veya Max aboneliği olmalı.";
  }
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|connection error|network|fetch failed|getaddrinfo|socket hang up/i.test(temiz)) {
    return "Claude'a ulaşılamadı; internet bağlantısını kontrol edin. Anahtar denenemedi, kaydedilmedi.";
  }
  const kisa = temiz.length > 200 ? `${temiz.slice(0, 199)}…` : temiz;
  return `Anahtar denendi ama Claude çalışmadı${kisa ? `: ${kisa}` : ""}. Anahtar kaydedilmedi.`;
}

export class ClaudeHesabi {
  private deneniyor = false;

  constructor(
    private readonly y: Pick<Yapilandirma, "claudeKomutu" | "claudeKimlikModu" | "claudeHesapKlasoru" | "veriKlasoru">,
    private readonly dinleyici?: HesapDinleyicisi,
    private readonly gunluk: Pick<Console, "log" | "warn"> = console,
  ) {}

  durum(): ClaudeHesapDurumu {
    const kayitli = kayitliHesap(this.y.claudeHesapKlasoru);
    const kimlik_modu = this.y.claudeKimlikModu ?? "abonelik";
    const kaynak = kayitli ? "panel" : process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim() ? "kurulum" : "yok";
    return { kimlik_modu, kaynak, ...(kayitli ? { degistirilme: kayitli.degistirilme } : {}), deneniyor: this.deneniyor };
  }

  /** Anahtarı dener; çalışırsa kaydeder ve bundan sonraki Claude süreçleri onu kullanır. */
  async degistir(ham: unknown): Promise<HesapDegisimi> {
    if (typeof ham !== "string") throw new HesapHatasi("GECERSIZ_ISTEK", "İstek gövdesi {\"anahtar\": \"...\"} olmalı.", 422);
    if ((this.y.claudeKimlikModu ?? "abonelik") === "api") {
      throw new HesapHatasi(
        "API_MODU",
        "Sistem şu an API anahtarıyla çalışıyor (.env: CLAUDE_KIMLIK_MODU=api); abonelik anahtarı kullanılmaz. Abonelikle çalışmak için bu satırı abonelik yapıp orkestratörü yeniden başlatın.",
        409,
      );
    }
    if (!this.y.claudeHesapKlasoru) throw new HesapHatasi("HESAP_KLASORU_YOK", "Anahtarın kaydedileceği klasör tanımlı değil (CLAUDE_HESAP_KLASORU).", 500);
    const anahtar = anahtarTemizle(ham);
    bicimDenetle(anahtar);
    if (this.deneniyor) throw new HesapHatasi("DENEME_SURUYOR", "Bir anahtar zaten deneniyor; bitmesini bekleyin.", 409);
    this.deneniyor = true;
    let mesaj: string;
    let sinir: ClaudeSiniri | undefined;
    try {
      const sonuc = await this.dene(anahtar);
      if (!sonuc.basarili) throw new HesapHatasi("ANAHTAR_CALISMADI", sonuc.neden ?? "Anahtar çalışmadı; kaydedilmedi.", 422);
      sinir = sonuc.sinir;
      const onceki = kayitliHesap(this.y.claudeHesapKlasoru)?.anahtar ?? process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim();
      const ayni = onceki === anahtar;
      const an = new Date();
      await this.kaydet({ anahtar, degistirilme: an.toISOString().replace(/\.\d{3}Z$/, "Z") });
      // Kota kartı eski hesabın kullanımını yeni hesabınmış gibi göstermesin: kayıt sıfırlanır, denemenin okuduğu yazılır.
      if (!ayni) await claudeKotasi(this.y.veriKlasoru).hesapDegisti(an, sonuc.kota);
      else if (sonuc.kota) await claudeKotasi(this.y.veriKlasoru).kaydet(sonuc.kota);
      const etki = (!ayni && (await this.dinleyici?.hesapDegisti(sinir))) || { surenUretim: false, beklemeKaldirildi: false };
      this.gunluk.log(ayni ? "Claude anahtarı yeniden denendi; aynı hesap kullanılmaya devam ediyor." : "Claude hesabı panelden değiştirildi.");
      mesaj = this.sonucMesaji(ayni, etki, sinir);
    } finally {
      this.deneniyor = false;
    }
    return { ...this.durum(), mesaj, ...(sinir?.acilis ? { sinir_acilis: sinir.acilis } : {}) };
  }

  private sonucMesaji(ayni: boolean, etki: { surenUretim: boolean; beklemeKaldirildi: boolean }, sinir?: ClaudeSiniri): string {
    const parcalar = [ayni ? "Anahtar çalışıyor; bu hesap zaten kullanılıyordu." : "Yeni Claude hesabı kaydedildi. Bundan sonraki işler bu hesapla yapılır."];
    if (etki.surenUretim) parcalar.push("Şu an süren üretim eski hesapla bitecek.");
    if (etki.beklemeKaldirildi) parcalar.push("Eski hesabın kullanım sınırını bekleyen iş artık beklemeden başlayacak.");
    if (sinir) parcalar.push(`Bu hesabın kullanım sınırı şu an dolu${sinir.acilis ? `; ${saatte(sinir.acilis)} açılıyor` : ""}. Üretim sınır açılınca başlar.`);
    return parcalar.join(" ");
  }

  private async kaydet(k: KayitliHesap): Promise<void> {
    const klasor = this.y.claudeHesapKlasoru!;
    const gecici = join(klasor, `.${HESAP_DOSYASI}.${process.pid}.tmp`);
    try {
      await writeFile(gecici, `${JSON.stringify(k)}\n`, { mode: 0o600 });
      await rename(gecici, join(klasor, HESAP_DOSYASI));
    } catch (hata) {
      await rm(gecici, { force: true }).catch(() => undefined);
      const kod = (hata as NodeJS.ErrnoException).code;
      throw new HesapHatasi(
        "HESAP_YAZILAMADI",
        `Anahtar çalışıyor ama kaydedilemedi (${kod ?? "yazma hatası"}): gizli/claude klasörüne yazılamıyor. Proje klasöründe mkdir -p gizli/claude && sudo chown "$(id -u):$(id -g)" gizli/claude çalıştırıp orkestratörü yeniden başlatın: docker compose up -d --force-recreate orkestrator`,
        500,
      );
    }
  }

  /**
   * Anahtarla en küçük Claude isteği: Haiku, araçsız, tek tur, boş bir klasörde (CLAUDE.md yüklenmez), oturum
   * saklanmadan. Kullanım sınırı dolu hesap da geçerli sayılır (sınır yalnızca giriş yapılmış hesaba döner).
   */
  private async dene(anahtar: string): Promise<DenemeSonucu> {
    const klasor = await mkdtemp(join(tmpdir(), "claude-hesap-"));
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      CLAUDE_CODE_OAUTH_TOKEN: anahtar,
      CLAUDE_CONFIG_DIR: join(klasor, "ayar"),
      CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1",
    };
    delete env.ANTHROPIC_API_KEY;
    const arg = ["-p", DENEME_ISTEMI, "--output-format", "stream-json", "--verbose", "--model", "haiku", "--max-turns", "1", "--tools", "", "--strict-mcp-config", "--no-session-persistence"];
    try {
      return await new Promise<DenemeSonucu>((coz) => {
        let basarili = false;
        let sinir: ClaudeSiniri | undefined;
        let kota: ClaudeKota["pencereler"] | undefined;
        let metin = "";
        let hataMetni = "";
        let zamanAsimi = false;
        const surec = spawn(this.y.claudeKomutu, arg, { cwd: klasor, env, stdio: ["ignore", "pipe", "pipe"] });
        const z = setTimeout(() => {
          zamanAsimi = true;
          surec.kill("SIGKILL");
        }, DENEME_SURESI_MS);
        surec.stderr.on("data", (p) => (hataMetni = (hataMetni + p).slice(-2000)));
        createInterface({ input: surec.stdout }).on("line", (satir) => {
          let o: any;
          try {
            o = JSON.parse(satir);
          } catch {
            return;
          }
          const s = sinirOlayi(o);
          if (s) sinir = sinirBirlestir(sinir, s);
          const k = kotaOlayi(o);
          if (k) kota = { ...kota, ...k };
          if (o.type === "assistant") {
            for (const p of o.message?.content ?? []) if (p?.type === "text" && p.text) metin = String(p.text);
          }
          if (o.type === "result") {
            if (o.is_error === false) basarili = true;
            else metin = [o.result, ...(Array.isArray(o.errors) ? o.errors : []), o.api_error_status ? `HTTP ${o.api_error_status}` : ""].filter(Boolean).join(" ") || metin;
          }
        });
        surec.on("error", (e) => {
          clearTimeout(z);
          coz({ basarili: false, neden: `Claude Code başlatılamadı (${e.message}). Anahtar kaydedilmedi.` });
        });
        surec.on("close", () => {
          clearTimeout(z);
          if (basarili || sinir) coz({ basarili: true, ...(sinir ? { sinir } : {}), ...(kota ? { kota } : {}) });
          else coz({ basarili: false, neden: hataNedeni(`${metin} ${hataMetni}`, anahtar, zamanAsimi) });
        });
      });
    } finally {
      await rm(klasor, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
