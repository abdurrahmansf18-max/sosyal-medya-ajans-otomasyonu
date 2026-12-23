import { afterEach, describe, expect, it, vi } from "vitest";
import { akisAc, YoklamaAkisi } from "../src/lib/akis";
import { disaridanMi, yerelAdMi, yerelZorunlu } from "../src/lib/yerel";

afterEach(() => vi.unstubAllGlobals());

describe("İstek bu bilgisayardan mı", () => {
  it.each(["localhost", "LOCALHOST.", "app.localhost", "127.0.0.1", "127.5.0.9", "::1", "[::1]", "panel", "10.0.0.4", "172.20.1.1", "192.168.1.20"])(
    "yerel: %s",
    (ad) => expect(yerelAdMi(ad)).toBe(true),
  );

  it.each(["ornek.a.pinggy.link", "abc.lhr.life", "kelime-kelime.trycloudflare.com", "8.8.8.8", "172.32.0.1", "fe80::1"])(
    "dışarıdan: %s",
    (ad) => expect(yerelAdMi(ad)).toBe(false),
  );

  it("Host veya vekilin eklediği ad ya da vekil başlığı dışarıdan olduğunu gösterir", () => {
    const b = (h: Record<string, string>) => disaridanMi(new Headers(h));
    expect(b({})).toBe(false);
    expect(b({ host: "127.0.0.1:3000", "x-forwarded-host": "127.0.0.1:3000", "x-forwarded-for": "172.18.0.1" })).toBe(false);
    expect(b({ host: "[::1]:3000" })).toBe(false);
    expect(b({ host: "ornek.a.pinggy.link" })).toBe(true);
    expect(b({ host: "localhost:3000", "x-forwarded-host": "abc.lhr.life" })).toBe(true);
    expect(b({ host: "localhost:3000", "cf-connecting-ip": "203.0.113.5" })).toBe(true);
    expect(b({ host: "localhost:3000", forwarded: "for=203.0.113.5" })).toBe(true);
    expect(b({ host: "bozuk ad" })).toBe(true);
  });

  it("yerel olmayan istek hesap değiştirme gibi işlemleri yapamaz", () => {
    expect(() => yerelZorunlu(new Request("http://127.0.0.1:3000/", { headers: { host: "127.0.0.1:3000" } }))).not.toThrow();
    expect(() => yerelZorunlu(new Request("http://127.0.0.1:3000/", { headers: { host: "abc.lhr.life" } }))).toThrow(/YALNIZCA_YEREL/);
  });

  it("canlı akış bu bilgisayarda SSE, başka bir adla açılınca uzun yoklama kullanır", () => {
    class SahteEventSource {
      constructor(readonly url: string) {}
      close() {}
    }
    vi.stubGlobal("EventSource", SahteEventSource);
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    vi.stubGlobal("location", { hostname: "127.0.0.1" });
    expect(akisAc("/api/x")).toBeInstanceOf(SahteEventSource);
    vi.stubGlobal("location", { hostname: "abc.lhr.life" });
    const a = akisAc("/api/x");
    expect(a).toBeInstanceOf(YoklamaAkisi);
    a.close();
  });
});
