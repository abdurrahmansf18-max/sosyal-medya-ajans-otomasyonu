import { randomBytes } from "node:crypto";
import { type IncomingMessage, type Server, type ServerResponse, createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { DenemeSiniri } from "./deneme-siniri.js";
import { girisSayfasi } from "./giris-sayfasi.js";
import { parolaDogru } from "./parola.js";

/**
 * İnternete açılan tek parça: parola kapısı ve arkasındaki vekil sunucu. Yalnızca 127.0.0.1'i dinler,
 * ona yalnızca aynı konteynerdeki cloudflared bağlanır. Oturumu olmayan hiçbir istek panele gitmez.
 * Her link açılışında yeni bir kapı kurulur; link kapanınca bütün oturumlar da biter.
 */
export interface KapiAyari {
  panelAdresi: string;
  parolaOzeti: string;
  sinir?: DenemeSiniri;
  simdi?: () => number;
  kayit?: (bilgi: object, mesaj: string) => void;
}

export interface Kapi {
  port: number;
  /** Tünelin gerçekten bu kapıya geldiğini doğrulamak için yol ve beklenen yanıt. */
  yoklama: { yol: string; yanit: string };
  kapat(): Promise<void>;
}

export const CEREZ = "__Host-panel-oturumu";
/** Panele eklenen işaret: istek dışarıdan geliyor. Dışarıdan gelen aynı adlı başlık silinir. */
export const DISARIDAN_BASLIGI = "x-dis-erisim";
const OTURUM_MS = 7 * 24 * 3600_000;
const AZAMI_GOVDE = 4096;

/** Bağlantıya özel başlıklar vekilden geçmez (RFC 9110 → 7.6.1). */
const ATLA = new Set(["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "proxy-connection", "te", "trailer", "transfer-encoding", "upgrade"]);
/** İstemcinin uyduramaması gereken başlıklar. */
const GUVENILMEZ = /^(x-forwarded-|x-middleware-|x-real-ip$|forwarded$|x-dis-erisim$)/;

const GUVENLIK = {
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "same-origin",
};
const SAYFA_POLITIKASI = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

function cerezler(istek: IncomingMessage): [string, string][] {
  return (istek.headers.cookie ?? "").split(";").flatMap((c) => {
    const i = c.indexOf("=");
    return i < 0 ? [] : [[c.slice(0, i).trim(), c.slice(i + 1).trim()] as [string, string]];
  });
}

/** Girişten sonra dönülecek yol; yalnızca bu sitenin içi. */
export function yerelYol(deger: string | null | undefined): string {
  try {
    const u = new URL(deger || "/", "http://kapi.invalid");
    return u.origin === "http://kapi.invalid" && !u.pathname.startsWith("//") && !u.pathname.startsWith("/__kapi/") ? u.pathname + u.search : "/";
  } catch {
    return "/";
  }
}

/** Veri değiştiren istek panelin kendi sayfasından mı geliyor (başka bir site tarayıcıyı kullanamasın). */
function ayniSite(istek: IncomingMessage): boolean {
  const site = istek.headers["sec-fetch-site"];
  if (site !== undefined) return site === "same-origin";
  try {
    return new URL(istek.headers.origin ?? "").host === istek.headers.host;
  } catch {
    return false;
  }
}

async function govdeOku(istek: IncomingMessage): Promise<string | null> {
  const parcalar: Buffer[] = [];
  let boyut = 0;
  for await (const p of istek) {
    boyut += p.length;
    if (boyut > AZAMI_GOVDE) return null;
    parcalar.push(p);
  }
  return Buffer.concat(parcalar).toString("utf8");
}

export async function kapiAc(a: KapiAyari): Promise<Kapi> {
  const simdi = a.simdi ?? Date.now;
  const sinir = a.sinir ?? new DenemeSiniri(simdi);
  const kayit = a.kayit ?? (() => {});
  const panel = new URL(a.panelAdresi);
  const yoklama = { yol: "/__kapi/yokla", yanit: randomBytes(16).toString("hex") };
  const oturumlar = new Map<string, number>();

  const oturum = (istek: IncomingMessage): string | null => {
    const deger = cerezler(istek).find(([ad]) => ad === CEREZ)?.[1];
    const bitis = deger === undefined ? undefined : oturumlar.get(deger);
    if (deger === undefined || bitis === undefined) return null;
    if (bitis > simdi()) return deger;
    oturumlar.delete(deger);
    return null;
  };

  const sayfa = (cevap: ServerResponse, durum: number, sonra: string, hata?: string, ek: Record<string, string> = {}) =>
    void cevap
      .writeHead(durum, { ...GUVENLIK, "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": SAYFA_POLITIKASI, ...ek })
      .end(girisSayfasi({ sonra, hata }));
  const json = (cevap: ServerResponse, durum: number, kod: string, mesaj: string) =>
    void cevap.writeHead(durum, { ...GUVENLIK, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }).end(JSON.stringify({ kod, mesaj }));
  const yonlendir = (cevap: ServerResponse, yol: string, cerez: string) =>
    void cevap.writeHead(303, { ...GUVENLIK, location: yol, "set-cookie": cerez, "cache-control": "no-store" }).end();
  const cerezYaz = (deger: string, saniye: number) => `${CEREZ}=${deger}; Path=/; Max-Age=${saniye}; HttpOnly; Secure; SameSite=Lax`;

  async function giris(istek: IncomingMessage, cevap: ServerResponse) {
    const govde = await govdeOku(istek);
    if (govde === null) {
      cevap.setHeader("connection", "close");
      return json(cevap, 413, "GOVDE_BUYUK", "İstek çok büyük.");
    }
    const form = new URLSearchParams(govde);
    const sonra = yerelYol(form.get("sonra"));
    // Cloudflare'in eklediği gerçek ziyaretçi adresi; kapıya yalnızca cloudflared bağlandığı için uydurulamaz.
    const adres = String(istek.headers["cf-connecting-ip"] ?? "bilinmiyor");
    const bekleme = sinir.bekleme(adres);
    if (bekleme > 0) {
      const dk = Math.ceil(bekleme / 60_000);
      return sayfa(cevap, 429, sonra, `Çok fazla yanlış deneme yapıldı. ${dk} dakika sonra yeniden deneyin.`, { "retry-after": String(Math.ceil(bekleme / 1000)) });
    }
    sinir.say(adres);
    if (!(await parolaDogru(form.get("parola") ?? "", a.parolaOzeti))) {
      kayit({}, "yanlış parola denendi");
      return sayfa(cevap, 401, sonra, "Parola yanlış.");
    }
    sinir.basarili(adres);
    const deger = randomBytes(32).toString("base64url");
    oturumlar.set(deger, simdi() + OTURUM_MS);
    kayit({ oturum: oturumlar.size }, "dışarıdan giriş yapıldı");
    yonlendir(cevap, sonra, cerezYaz(deger, OTURUM_MS / 1000));
  }

  function panele(istek: IncomingMessage, cevap: ServerResponse) {
    const basliklar: Record<string, string | string[]> = {};
    for (const [ad, deger] of Object.entries(istek.headers)) {
      if (deger !== undefined && ad !== "cookie" && !ATLA.has(ad) && !GUVENILMEZ.test(ad)) basliklar[ad] = deger;
    }
    // Oturum anahtarı panele gitmez; panelin kendi çerezleri (görünüm, tema) gider.
    const kalan = cerezler(istek).filter(([ad]) => ad !== CEREZ).map(([ad, d]) => `${ad}=${d}`);
    if (kalan.length) basliklar.cookie = kalan.join("; ");
    basliklar["x-forwarded-host"] = istek.headers.host ?? "";
    basliklar["x-forwarded-proto"] = "https";
    basliklar[DISARIDAN_BASLIGI] = "1";

    const ileri = request(
      { protocol: panel.protocol, hostname: panel.hostname, port: panel.port || 80, method: istek.method, path: istek.url, headers: basliklar },
      (y) => {
        const donen: Record<string, string | string[]> = { ...GUVENLIK };
        for (const [ad, deger] of Object.entries(y.headers)) if (deger !== undefined && !ATLA.has(ad)) donen[ad] = deger;
        // Aradaki sunucular (Cloudflare) panelin hiçbir dosyasını saklamasın; tarayıcı saklayabilir.
        const onbellek = String(y.headers["cache-control"] ?? "").replace(/\bpublic\b\s*,?\s*|\bs-maxage=\d+\s*,?\s*/g, "").trim();
        donen["cache-control"] = /\b(private|no-store)\b/.test(onbellek) ? onbellek : ["private", onbellek].filter(Boolean).join(", ");
        cevap.writeHead(y.statusCode ?? 502, donen);
        y.on("error", () => cevap.destroy()).pipe(cevap);
      },
    );
    ileri.on("error", () => {
      if (cevap.headersSent) cevap.destroy();
      else json(cevap, 502, "PANEL_ERISILEMIYOR", "Panel şu an yanıt vermiyor. Biraz sonra yeniden deneyin.");
    });
    cevap.on("close", () => ileri.destroy());
    istek.pipe(ileri);
  }

  async function yanitla(istek: IncomingMessage, cevap: ServerResponse) {
    const adres = istek.url ?? "";
    if (!adres.startsWith("/")) return json(cevap, 400, "GECERSIZ_ISTEK", "Geçersiz adres.");
    const yol = adres.split("?")[0];
    const okuma = istek.method === "GET" || istek.method === "HEAD";

    if (yol === yoklama.yol && okuma) return void cevap.writeHead(200, { ...GUVENLIK, "content-type": "text/plain", "cache-control": "no-store" }).end(yoklama.yanit);
    if (!okuma && !ayniSite(istek)) return json(cevap, 403, "KOKEN_REDDEDILDI", "Bu işlem yalnızca panelin kendi sayfasından yapılabilir.");
    if (yol === "/__kapi/giris" && istek.method === "POST") return giris(istek, cevap);

    const o = oturum(istek);
    if (yol === "/__kapi/cikis" && istek.method === "POST") {
      if (o) oturumlar.delete(o);
      return yonlendir(cevap, "/", cerezYaz("", 0));
    }
    if (!o) {
      const sayfaIstegi = okuma && String(istek.headers.accept ?? "").includes("text/html");
      if (sayfaIstegi) return sayfa(cevap, 401, yerelYol(adres));
      return json(cevap, 401, "OTURUM_YOK", "Oturum kapalı. Sayfayı yenileyip parolayla giriş yapın.");
    }
    if (yol.startsWith("/__kapi/")) return yonlendir(cevap, "/", cerezYaz(o, OTURUM_MS / 1000));
    panele(istek, cevap);
  }

  const sunucu: Server = createServer((istek, cevap) => {
    yanitla(istek, cevap).catch(() => (cevap.headersSent ? cevap.destroy() : json(cevap, 500, "KAPI_HATASI", "Beklenmeyen bir hata oluştu.")));
  });
  await new Promise<void>((tamam, hata) => {
    sunucu.once("error", hata);
    sunucu.listen(0, "127.0.0.1", () => tamam());
  });
  return {
    port: (sunucu.address() as AddressInfo).port,
    yoklama,
    kapat: () =>
      new Promise<void>((tamam) => {
        oturumlar.clear();
        sunucu.close(() => tamam());
        sunucu.closeAllConnections();
      }),
  };
}
