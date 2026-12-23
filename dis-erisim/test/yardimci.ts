import { randomBytes, scryptSync } from "node:crypto";
import { type IncomingHttpHeaders, type RequestListener, createServer, request } from "node:http";
import type { AddressInfo } from "node:net";

export const PAROLA = "Çok gizli şifre 42";

export function ozetle(parola: string): string {
  const tuz = randomBytes(16);
  return `scrypt:4096:8:1:${tuz.toString("base64url")}:${scryptSync(parola.normalize("NFC"), tuz, 32, { N: 4096, r: 8, p: 1 }).toString("base64url")}`;
}

export interface Yanit {
  durum: number;
  basliklar: IncomingHttpHeaders;
  govde: string;
}

/** fetch bazı başlıkları (Host, Origin, Sec-Fetch-Site) değiştirmeye izin vermediği için ham istek. */
export function iste(port: number, yol: string, s: { yontem?: string; basliklar?: Record<string, string>; govde?: string } = {}): Promise<Yanit> {
  return new Promise((tamam, hata) => {
    const i = request({ host: "127.0.0.1", port, path: yol, method: s.yontem ?? "GET", headers: { host: "deneme.trycloudflare.com", ...s.basliklar } }, (y) => {
      let govde = "";
      y.setEncoding("utf8").on("data", (p) => (govde += p));
      y.on("end", () => tamam({ durum: y.statusCode!, basliklar: y.headers, govde }));
      y.on("error", hata);
    });
    i.on("error", hata);
    i.end(s.govde);
  });
}

export async function sahteSunucu(isle: RequestListener): Promise<{ adres: string; port: number; kapat(): void }> {
  const s = createServer(isle);
  await new Promise<void>((t) => s.listen(0, "127.0.0.1", t));
  const { port } = s.address() as AddressInfo;
  return { port, adres: `http://127.0.0.1:${port}`, kapat: () => (s.close(), s.closeAllConnections()) };
}

export const bekleKadar = async (kosul: () => boolean | Promise<boolean>, ms = 5000) => {
  const bitis = Date.now() + ms;
  while (!(await kosul())) {
    if (Date.now() > bitis) throw new Error("koşul zamanında sağlanmadı");
    await new Promise((r) => setTimeout(r, 15));
  }
};
