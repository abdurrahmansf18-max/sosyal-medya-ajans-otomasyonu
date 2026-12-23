import { describe, expect, it } from "vitest";
import { AkisCevirici } from "../src/akis.js";
import { acilisAni, metindenAcilis, saatte, sinirOlayi } from "../src/claude-siniri.js";

// 2026-12-23 14:30 üretiminin gerçek satırları (kimlikler çıkarıldı). Testler TZ=Europe/Istanbul ile çalışır.
const OLAY = {
  type: "rate_limit_event",
  rate_limit_info: {
    status: "rejected", resetsAt: 1798026600, rateLimitType: "five_hour", overageStatus: "rejected",
    overageDisabledReason: "out_of_credits", isUsingOverage: false,
  },
};
const SONUC = {
  type: "result", subtype: "success", is_error: true, api_error_status: 429, api_error_origin: "first_party",
  api_error: "usage_limit_reached", terminal_reason: "api_error", num_turns: 1, duration_ms: 755, total_cost_usd: 0,
  result: "You've hit your 5-hour limit · resets 2:50pm (Europe/Istanbul)",
};

describe("Claude kullanım sınırı", () => {
  it("gerçek stream-json satırlarından sınır ve açılış anı okunur (resetsAt saniye)", () => {
    expect(sinirOlayi(OLAY)).toEqual({ acilis: "2026-12-23T11:50:00.000Z", tur: "five_hour" });
    expect(sinirOlayi(SONUC, new Date("2026-12-23T11:30:02Z"))).toEqual({ acilis: "2026-12-23T11:50:00.000Z" });
    const c = new AkisCevirici();
    [OLAY, SONUC].forEach((o) => c.cevir(o));
    expect(c.claudeSiniri).toEqual({ acilis: "2026-12-23T11:50:00.000Z", tur: "five_hour" });
  });

  it("sınır olmayan satırlar sınır sayılmaz", () => {
    expect(sinirOlayi({ type: "rate_limit_event", rate_limit_info: { status: "allowed", resetsAt: 1798026600 } })).toBeNull();
    expect(sinirOlayi({ type: "rate_limit_event", rate_limit_info: { status: "allowed_warning" } })).toBeNull();
    expect(sinirOlayi({ type: "result", subtype: "success", is_error: false, result: "Bitti." })).toBeNull();
    expect(sinirOlayi({ type: "result", subtype: "error_max_turns", is_error: true, result: "Tur sınırı aşıldı." })).toBeNull();
    const c = new AkisCevirici();
    c.cevir({ type: "result", subtype: "success", is_error: false, result: "Bitti." });
    expect(c.claudeSiniri).toBeUndefined();
  });

  it("açılış metni: 12 saatlik, 24 saatlik, eski '|<saniye>' biçimi; geçmişte kalan saat ertesi gündür", () => {
    const an = new Date("2026-12-23T11:30:00Z"); // İstanbul 14:30
    expect(metindenAcilis("resets 2:50pm (Europe/Istanbul)", an)).toBe("2026-12-23T11:50:00.000Z");
    expect(metindenAcilis("limit reached, resets at 15:05", an)).toBe("2026-12-23T12:05:00.000Z");
    expect(metindenAcilis("resets 9am", an)).toBe("2026-12-24T06:00:00.000Z");
    expect(metindenAcilis("Claude AI usage limit reached|1798026600", an)).toBe("2026-12-23T11:50:00.000Z");
    expect(metindenAcilis("limit reached", an)).toBeUndefined();
    expect(acilisAni("2026-12-23T11:50:00Z")).toBe("2026-12-23T11:50:00.000Z");
    expect(acilisAni(1798026600000)).toBe("2026-12-23T11:50:00.000Z");
  });

  it("saat Türkçe ekiyle yazılır; bugün değilse günü de", () => {
    const an = new Date("2026-12-23T08:00:00Z");
    const s = (yerel: string) => saatte(new Date(`2026-12-23T${yerel}:00+03:00`).toISOString(), an);
    expect([s("14:50"), s("15:00"), s("09:30"), s("10:00"), s("12:00"), s("13:40"), s("20:00"), s("16:03"), s("00:00")])
      .toEqual(["14:50'de", "15:00'te", "09:30'da", "10:00'da", "12:00'de", "13:40'ta", "20:00'de", "16:03'te", "00:00'da"]);
    expect(saatte("2026-12-24T06:00:00Z", an)).toBe("yarın 09:00'da");
    expect(saatte("2026-12-27T06:00:00Z", an)).toBe("27 Aralık 09:00'da");
  });
});
