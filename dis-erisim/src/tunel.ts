import { type ChildProcess, spawn } from "node:child_process";
import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { setTimeout as bekle } from "node:timers/promises";

export interface AcikTunel {
  adres: string;
  /** cloudflared kendiliğinden kapanırsa (ör. uzun internet kesintisi) çözülür. */
  koptu: Promise<void>;
  kapat(): Promise<void>;
}

export interface TunelAcici {
  ac(port: number, yoklama: { yol: string; yanit: string }, iptal: AbortSignal): Promise<AcikTunel>;
}

export class TunelHatasi extends Error {}

/**
 * cloudflared çıktısında Quick Tunnel adresini bulur. cloudflared önce kayıt adresini
 * (https://api.trycloudflare.com) yazabilir; o adres tünel değildir ve atlanır.
 */
export function tunelAdresiBul(metin: string): string | null {
  return /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(metin)?.[0] ?? null;
}

export interface QuickTunnelAyari {
  komut: string;
  /** cloudflared ile Cloudflare arasındaki bağlantı: http2 (TCP) veya quic (UDP) */
  protokol: string;
  /** Adres erişilebilir olmazsa kaç ayrı tünel denensin. */
  deneme: number;
  adresSuresiMs: number;
  erisimSuresiMs: number;
  yoklamaAraligiMs: number;
  oku: (url: string) => Promise<string>;
  kayit: (bilgi: object, mesaj: string) => void;
}

/**
 * Cloudflare Quick Tunnel (hesap ve ücret gerektirmez). Adres, dışarıdan gerçekten bu kapıya ulaştığı
 * görülmeden verilmez: Cloudflare bazen adresi üretip DNS kaydını açmıyor (docs/arastirma/instagram-yayinla.md,
 * 2026-12-16). Böyle bir durumda tünel kapatılır ve yeni adres istenir.
 */
export class QuickTunnel implements TunelAcici {
  constructor(private readonly a: QuickTunnelAyari) {}

  async ac(port: number, yoklama: { yol: string; yanit: string }, iptal: AbortSignal): Promise<AcikTunel> {
    let son: unknown;
    for (let i = 1; i <= this.a.deneme; i++) {
      iptal.throwIfAborted();
      const surec = this.baslat(port);
      const bitti = new Promise<void>((tamam) => {
        surec.once("exit", () => tamam());
        surec.once("error", () => tamam());
      });
      const kapat = async () => {
        if (surec.pid !== undefined && surec.exitCode === null && surec.signalCode === null) {
          surec.kill("SIGTERM");
          const zaman = setTimeout(() => surec.kill("SIGKILL"), 5000);
          await bitti;
          clearTimeout(zaman);
        }
      };
      try {
        const adres = await this.adresBekle(surec, iptal);
        await this.erisimBekle(adres, yoklama, bitti, iptal);
        return { adres, koptu: bitti, kapat };
      } catch (e) {
        await kapat();
        iptal.throwIfAborted();
        son = e;
        this.a.kayit({ deneme: i, neden: String((e as Error)?.message ?? e) }, "tünel açılamadı");
      }
    }
    throw son;
  }

  private baslat(port: number): ChildProcess {
    return spawn(
      this.a.komut,
      ["tunnel", "--no-autoupdate", "--protocol", this.a.protokol, "--retries", "10", "--grace-period", "1s", "--metrics", "127.0.0.1:0", "--management-diagnostics=false", "--url", `http://127.0.0.1:${port}`],
      { env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: "/tmp" }, stdio: ["ignore", "pipe", "pipe"] },
    );
  }

  private adresBekle(surec: ChildProcess, iptal: AbortSignal): Promise<string> {
    return new Promise((tamam, hata) => {
      let son = "";
      const bitir = (sonuc: string | Error) => {
        clearTimeout(zaman);
        iptal.removeEventListener("abort", iptalOldu);
        surec.stdout?.off("data", oku).resume(); // cloudflared yazmayı sürdürür; boru dolup takılmasın
        surec.stderr?.off("data", oku).resume();
        typeof sonuc === "string" ? tamam(sonuc) : hata(sonuc);
      };
      const oku = (parca: Buffer) => {
        son = (son + parca.toString()).slice(-4000);
        const adres = tunelAdresiBul(son);
        if (adres) bitir(adres);
      };
      const iptalOldu = () => bitir(new TunelHatasi("iptal edildi"));
      const zaman = setTimeout(() => bitir(new TunelHatasi("Cloudflare zamanında adres vermedi.")), this.a.adresSuresiMs);
      iptal.addEventListener("abort", iptalOldu, { once: true });
      surec.stdout?.on("data", oku);
      surec.stderr?.on("data", oku);
      surec.once("error", (e: any) => bitir(new TunelHatasi(`cloudflared başlatılamadı (${e?.code ?? e}).`)));
      surec.once("exit", (kod) => {
        this.a.kayit({ cikis: kod, cikti: son.trim().split("\n").slice(-2) }, "cloudflared kapandı");
        bitir(new TunelHatasi("Cloudflare'e bağlanılamadı; bilgisayarın internet bağlantısını kontrol edin."));
      });
    });
  }

  private async erisimBekle(adres: string, yoklama: { yol: string; yanit: string }, bitti: Promise<void>, iptal: AbortSignal): Promise<void> {
    const bitis = Date.now() + this.a.erisimSuresiMs;
    let kapandi = false;
    bitti.then(() => (kapandi = true));
    while (Date.now() < bitis && !kapandi) {
      await bekle(this.a.yoklamaAraligiMs, undefined, { signal: iptal });
      if ((await this.a.oku(adres + yoklama.yol).catch(() => "")) === yoklama.yanit) return;
    }
    throw new TunelHatasi("Cloudflare linki verdi ama link dışarıdan açılmadı. Birkaç dakika sonra yeniden deneyin.");
  }
}

/**
 * Adresi genel DNS sunucularıyla çözüp okur. Yeni açılan ad yerel çözücüye erken sorulursa modem
 * "bulunamadı" yanıtını uzun süre saklayabilir; bu yüzden yerel çözücü kullanılmaz.
 */
export function genelDnsIleOku(url: string): Promise<string> {
  const cozucu = new Resolver({ timeout: 5000, tries: 2 });
  cozucu.setServers(["1.1.1.1", "8.8.8.8"]);
  const lookup = (ad: string, secenek: any, geri: (...a: any[]) => void) => {
    cozucu.resolve4(ad).then(
      (ipler) => (secenek?.all ? geri(null, ipler.map((address) => ({ address, family: 4 }))) : geri(null, ipler[0], 4)),
      (e) => geri(e),
    );
  };
  return new Promise((tamam, hata) => {
    const istek = request(url, { timeout: 10_000, lookup: lookup as any }, (y) => {
      let govde = "";
      y.setEncoding("utf8");
      y.on("data", (p) => (govde = (govde + p).slice(0, 1000)));
      y.on("end", () => tamam(y.statusCode === 200 ? govde : ""));
      y.on("error", hata);
    });
    istek.on("timeout", () => istek.destroy(new Error("zaman aşımı")));
    istek.on("error", hata);
    istek.end();
  });
}
