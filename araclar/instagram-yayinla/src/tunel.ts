import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Resolver } from "node:dns/promises";
import { type Server, createServer } from "node:http";
import { request } from "node:https";
import type { AddressInfo } from "node:net";
import { AracHatasi } from "./hatalar.js";

/** Yayın süresince açık olan herkese açık video adresi. */
export interface AcikTunel {
  videoUrl: string;
  kapat(): Promise<void>;
}

export interface TunelAcici {
  ac(videoYolu: string): Promise<AcikTunel>;
}

export interface VideoSunucusu {
  port: number;
  /** Rastgele, tahmin edilemeyen tek yol: /<rastgele>/video.mp4 */
  yol: string;
  kapat(): Promise<void>;
}

/**
 * Yalnızca TEK bir video dosyasını sunan küçük HTTP sunucusu. Yalnızca 127.0.0.1'i dinler
 * (Docker ağından bile erişilemez); tünel bu sunucuya yönlenir. Rastgele yol dışındaki her
 * istek (/, /saglik, /isler, başka dosyalar) 404 alır. Aracın API'si (8000) tünele bağlı değildir.
 */
export async function videoSunucusuBaslat(videoYolu: string): Promise<VideoSunucusu> {
  const { size: boyut } = await stat(videoYolu);
  const yol = `/${randomBytes(16).toString("hex")}/video.mp4`;

  const sunucu: Server = createServer((istek, cevap) => {
    const adres = (istek.url ?? "").split("?")[0];
    if (adres !== yol || (istek.method !== "GET" && istek.method !== "HEAD")) {
      cevap.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("bulunamadı\n");
      return;
    }
    let bas = 0;
    let son = boyut - 1;
    let durum = 200;
    const aralik = /^bytes=(\d*)-(\d*)$/.exec(String(istek.headers.range ?? ""));
    if (aralik && (aralik[1] || aralik[2])) {
      if (aralik[1]) {
        bas = Number(aralik[1]);
        if (aralik[2]) son = Math.min(Number(aralik[2]), boyut - 1);
      } else {
        bas = Math.max(0, boyut - Number(aralik[2]));
      }
      if (bas > son || bas >= boyut) {
        cevap.writeHead(416, { "content-range": `bytes */${boyut}` }).end();
        return;
      }
      durum = 206;
    }
    const basliklar: Record<string, string | number> = {
      "content-type": "video/mp4",
      "content-length": son - bas + 1,
      "accept-ranges": "bytes",
      "cache-control": "no-store",
    };
    if (durum === 206) basliklar["content-range"] = `bytes ${bas}-${son}/${boyut}`;
    cevap.writeHead(durum, basliklar);
    if (istek.method === "HEAD") return void cevap.end();
    createReadStream(videoYolu, { start: bas, end: son }).on("error", () => cevap.destroy()).pipe(cevap);
  });

  await new Promise<void>((tamam, hata) => {
    sunucu.once("error", hata);
    sunucu.listen(0, "127.0.0.1", () => tamam());
  });
  return {
    port: (sunucu.address() as AddressInfo).port,
    yol,
    kapat: () =>
      new Promise<void>((tamam) => {
        sunucu.closeAllConnections();
        sunucu.close(() => tamam());
      }),
  };
}

/**
 * cloudflared çıktısında Quick Tunnel adresini bulur. cloudflared önce kayıt adresini
 * (https://api.trycloudflare.com) yazar; o adres tünel değildir ve atlanır.
 */
export function tunelAdresiBul(metin: string): string | null {
  return /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(metin)?.[0] ?? null;
}

export interface CloudflaredAyari {
  /** cloudflared ile Cloudflare arasındaki bağlantı: http2 (TCP) veya quic (UDP) */
  protokol: string;
  /** Adres gelene ve video tünelden erişilebilir olana kadar en fazla bekleme */
  acilmaSuresiMs: number;
  /** Tünel adresine HEAD isteği (testte değiştirilebilir); varsayılan genelDnsIleHead */
  headIstegi: (url: string) => Promise<{ durum: number; tur: string }>;
  bekle: (ms: number) => Promise<void>;
  kayit: (bilgi: object, mesaj: string) => void;
}

/**
 * Cloudflare Quick Tunnel (hesap gerektirmez; trycloudflare.com). cloudflared aynı konteynerde,
 * yalnızca video sunucusuna yönlenecek şekilde başlatılır ve yayın bitince durdurulur.
 */
export class CloudflaredTunel implements TunelAcici {
  constructor(private readonly a: CloudflaredAyari) {}

  async ac(videoYolu: string): Promise<AcikTunel> {
    const sunucu = await videoSunucusuBaslat(videoYolu);
    // Alt sürece aracın ortam değişkenleri (Instagram anahtarı dahil) verilmez.
    const surec: ChildProcess = spawn(
      "cloudflared",
      ["tunnel", "--no-autoupdate", "--protocol", this.a.protokol, "--url", `http://127.0.0.1:${sunucu.port}`],
      { env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: "/tmp" }, stdio: ["ignore", "pipe", "pipe"] },
    );
    surec.on("error", () => {}); // başlatma hatası adresBekle içinde ele alınır; sonraki hatalar servisi çökertmez
    const kapat = async () => {
      await sunucu.kapat(); // önce video sunumu durur; tünel bir an açık kalsa bile video sunulmaz
      if (surec.pid !== undefined && surec.exitCode === null && surec.signalCode === null) {
        const bitti = new Promise<void>((tamam) => surec.once("exit", () => tamam()));
        surec.kill("SIGTERM");
        const zaman = setTimeout(() => surec.kill("SIGKILL"), 5000);
        await bitti;
        clearTimeout(zaman);
      }
      this.a.kayit({}, "tünel kapatıldı");
    };

    try {
      const adres = await this.adresBekle(surec);
      const videoUrl = adres + sunucu.yol;
      this.a.kayit({ tunel: adres, video_url: videoUrl }, "tünel açıldı"); // geçici adres; yayın bitince kapanır
      await this.erisimBekle(videoUrl);
      return { videoUrl, kapat };
    } catch (e) {
      await kapat();
      throw e;
    }
  }

  private adresBekle(surec: ChildProcess): Promise<string> {
    return new Promise((tamam, hata) => {
      let son = "";
      const zaman = setTimeout(() => bitir(new AracHatasi("TUNEL_ACILAMADI", "Tünel adresi zamanında alınamadı.")), this.a.acilmaSuresiMs);
      const bitir = (sonuc: string | Error) => {
        clearTimeout(zaman);
        surec.stdout?.removeListener("data", oku);
        surec.stderr?.removeListener("data", oku);
        surec.removeListener("error", hataOldu);
        surec.removeListener("exit", cikti);
        // cloudflared kayıt yazmaya devam eder; boru dolup süreç takılmasın diye çıktı akmaya devam eder.
        surec.stdout?.resume();
        surec.stderr?.resume();
        typeof sonuc === "string" ? tamam(sonuc) : hata(sonuc);
      };
      const oku = (parca: Buffer) => {
        son = (son + parca.toString()).slice(-4000);
        const adres = tunelAdresiBul(son);
        if (adres) bitir(adres);
      };
      const hataOldu = (e: any) => bitir(new AracHatasi("TUNEL_ACILAMADI", `cloudflared başlatılamadı: ${e?.code ?? e}`));
      const cikti = (kod: number | null) =>
        bitir(new AracHatasi("TUNEL_ACILAMADI", `cloudflared kapandı (çıkış ${kod}): ${son.trim().split("\n").slice(-2).join(" | ")}`));
      surec.stdout?.on("data", oku);
      surec.stderr?.on("data", oku);
      surec.once("error", hataOldu);
      surec.once("exit", cikti);
    });
  }

  /**
   * Video tünelden gelene kadar bekler. Yeni Quick Tunnel adının DNS kaydı birkaç saniye sürer;
   * ad erken sorulursa yerel çözücü (modem, systemd-resolved) "bulunamadı" yanıtını önbelleğe alıp
   * uzun süre tekrarlayabilir. Bu yüzden kontrol, yerel önbellek yerine doğrudan genel DNS
   * sunucularıyla (DNS_SUNUCULARI) çözer. Instagram adı kendi sunucularından çözer; etkilenmez.
   */
  private async erisimBekle(videoUrl: string): Promise<void> {
    const bitis = Date.now() + this.a.acilmaSuresiMs;
    let son = "";
    await this.a.bekle(3000);
    while (Date.now() < bitis) {
      try {
        const y = await this.a.headIstegi(videoUrl);
        if (y.durum === 200 && y.tur.startsWith("video/mp4")) return;
        son = `HTTP ${y.durum}`;
      } catch (e: any) {
        son = e?.code ?? e?.message ?? String(e);
      }
      await this.a.bekle(3000);
    }
    throw new AracHatasi("TUNEL_ACILAMADI", `Video tünel adresinden erişilemedi (${son}).`);
  }

}

/** Tünel kontrolünde kullanılan genel DNS sunucuları (yerel "bulunamadı" önbelleğini atlamak için). */
export const DNS_SUNUCULARI = ["1.1.1.1", "8.8.8.8"];

/** HEAD isteği; adı yerel çözücü yerine genel DNS sunucularıyla çözer. */
export function genelDnsIleHead(url: string): Promise<{ durum: number; tur: string }> {
  const cozucu = new Resolver({ timeout: 5000, tries: 2 });
  cozucu.setServers(DNS_SUNUCULARI);
  const lookup = (ad: string, secenek: any, geri: (...a: any[]) => void) => {
    cozucu.resolve4(ad).then(
      (adresler) =>
        secenek?.all ? geri(null, adresler.map((address) => ({ address, family: 4 }))) : geri(null, adresler[0], 4),
      (e) => geri(e),
    );
  };
  return new Promise((tamam, hata) => {
    const istek = request(url, { method: "HEAD", timeout: 10_000, lookup: lookup as any }, (y) => {
      y.resume();
      tamam({ durum: y.statusCode ?? 0, tur: String(y.headers["content-type"] ?? "") });
    });
    istek.on("timeout", () => istek.destroy(Object.assign(new Error("zaman aşımı"), { code: "ZAMAN_ASIMI" })));
    istek.on("error", hata);
    istek.end();
  });
}
