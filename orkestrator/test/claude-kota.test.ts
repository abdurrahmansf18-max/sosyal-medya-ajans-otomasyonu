import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ClaudeKotasi, gecmistenBul, kotaBirlestir, kotaOlayi } from "../src/claude-kota.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
const PYTHON = process.env.PYTHON ?? "python3";
const sessiz = { warn: () => {} };

function semayaUygun(dosya: string): void {
  execFileSync(PYTHON, [join(SOZLESME, "dogrula.py"), "claude-kota", dosya], { stdio: "pipe" });
}

/** Kişinin bilgisayarındaki gerçek satır (2026-12-23, Claude Code 2.1.314, üretim sürerken; kimlikler gizlendi). */
const SURERKEN =
  '{"type":"rate_limit_event","rate_limit_info":{"status":"allowed","resetsAt":1798044600,"rateLimitType":"five_hour","overageStatus":"rejected","overageDisabledReason":"out_of_credits","isUsingOverage":false,"unifiedWindows":{"five_hour":{"utilization":0.54,"resetsAt":1798044600,"status":"allowed"},"seven_day":{"utilization":0.24,"resetsAt":1798365600,"status":"allowed"}}},"uuid":"***","session_id":"***"}';

/** 14:30'daki sınır satırı; alanlar aynı, beş saatlik pencere dolu. */
const DOLU = {
  type: "rate_limit_event",
  rate_limit_info: {
    status: "rejected", resetsAt: 1798026600, rateLimitType: "five_hour", overageStatus: "rejected", isUsingOverage: false,
    unifiedWindows: {
      five_hour: { utilization: 1, resetsAt: 1798026600, status: "rejected", surpassedThreshold: 1 },
      seven_day: { utilization: 0.21, resetsAt: 1798365600, status: "allowed" },
    },
  },
};

const AN = new Date("2026-12-23T12:41:07.420Z");

describe("Claude kotası: rate_limit_event okuma", () => {
  it("gerçek satırdan iki pencereyi yüzde, yenilenme ve okunma anıyla okur", () => {
    expect(kotaOlayi(JSON.parse(SURERKEN), AN)).toEqual({
      bes_saat: { kullanim_yuzde: 54, yenilenme: "2026-12-23T16:50:00Z", durum: "normal", okunma: "2026-12-23T12:41:07Z" },
      haftalik: { kullanim_yuzde: 24, yenilenme: "2026-12-27T10:00:00Z", durum: "normal", okunma: "2026-12-23T12:41:07Z" },
    });
  });

  it("dolu pencere 'dolu', uyarı 'yaklasti'; unifiedWindows yoksa yalnızca adı geçen pencere", () => {
    const k = kotaOlayi(DOLU, AN)!;
    expect(k.bes_saat).toMatchObject({ kullanim_yuzde: 100, durum: "dolu", yenilenme: "2026-12-23T11:50:00Z" });
    expect(k.haftalik).toMatchObject({ kullanim_yuzde: 21, durum: "normal" });

    const uyari = { type: "rate_limit_event", rate_limit_info: { status: "allowed_warning", rateLimitType: "seven_day", resetsAt: 1798365600, utilization: 0.81 } };
    expect(kotaOlayi(uyari, AN)).toEqual({ haftalik: { kullanim_yuzde: 81, yenilenme: "2026-12-27T10:00:00Z", durum: "yaklasti", okunma: "2026-12-23T12:41:07Z" } });
    const eskiSinir = { type: "rate_limit_event", rate_limit_info: { status: "rejected", rateLimitType: "five_hour", resetsAt: 1798026600 } };
    expect(kotaOlayi(eskiSinir, AN)).toEqual({ bes_saat: { kullanim_yuzde: 100, yenilenme: "2026-12-23T11:50:00Z", durum: "dolu", okunma: "2026-12-23T12:41:07Z" } });
  });

  it("kota bilgisi olmayan satırlar yok sayılır; hesap bilgisi hiç alınmaz", () => {
    expect(kotaOlayi({ type: "system", subtype: "init" })).toBeNull();
    expect(kotaOlayi({ type: "rate_limit_event", rate_limit_info: { status: "allowed" } })).toBeNull();
    expect(kotaOlayi({ type: "rate_limit_event", rate_limit_info: { status: "allowed", unifiedWindows: { five_hour: { utilization: "?", resetsAt: 1 } } } })).toBeNull();
    expect(kotaOlayi(null)).toBeNull();
    expect(JSON.stringify(kotaOlayi(JSON.parse(SURERKEN), AN))).not.toMatch(/session|uuid|\*\*\*/);
  });

  it("birleştirme her pencerede daha yeni okunanı tutar", () => {
    const eski = kotaBirlestir(null, kotaOlayi(JSON.parse(SURERKEN), new Date("2026-12-23T12:00:00Z"))!);
    const yeni = kotaOlayi({ type: "rate_limit_event", rate_limit_info: { status: "allowed", rateLimitType: "five_hour", resetsAt: 1798044600, utilization: 0.6 } }, new Date("2026-12-23T12:30:00Z"))!;
    const k = kotaBirlestir(eski, yeni);
    expect(k.pencereler.bes_saat).toMatchObject({ kullanim_yuzde: 60, okunma: "2026-12-23T12:30:00Z" });
    expect(k.pencereler.haftalik).toMatchObject({ kullanim_yuzde: 24, okunma: "2026-12-23T12:00:00Z" });
    expect(k.son_okuma).toBe("2026-12-23T12:30:00Z");
    // Sırası karışık gelen eski bilgi yenisini ezmez.
    expect(kotaBirlestir(k, eski.pencereler).pencereler.bes_saat?.kullanim_yuzde).toBe(60);
  });
});

describe("Claude kotası: kayıt", () => {
  it("gözlenen olay veri/claude-kota.json'a şemaya uygun yazılır; olmayan kayıt boş döner", async () => {
    const veri = mkdtempSync(join(tmpdir(), "kota-"));
    const k = new ClaudeKotasi(veri, sessiz);
    expect(await k.oku()).toEqual({ pencereler: {} });
    await k.gozle(JSON.parse(SURERKEN), AN);
    await k.gozle({ type: "assistant", message: { content: [] } });
    const dosya = join(veri, "claude-kota.json");
    semayaUygun(dosya);
    expect(JSON.parse(readFileSync(dosya, "utf8"))).toEqual(await k.oku());
    expect((await k.oku()).son_okuma).toBe("2026-12-23T12:41:07Z");
  });

  it("kayıt yoksa son akışlardan bulur; okunma anı olaydan önceki satırın zamanıdır", async () => {
    const veri = mkdtempSync(join(tmpdir(), "kota-gecmis-"));
    const eski = join(veri, "calistirmalar", "2026-12-23-4");
    const sohbet = join(veri, "sohbetler", "s-1");
    mkdirSync(eski, { recursive: true });
    mkdirSync(sohbet, { recursive: true });
    writeFileSync(join(eski, "claude-akisi.jsonl"), [JSON.stringify(DOLU), "bozuk satır", '{"type":"result"}'].join("\n") + "\n");
    utimesSync(join(eski, "claude-akisi.jsonl"), new Date("2026-12-23T11:31:00Z"), new Date("2026-12-23T11:31:00Z"));
    writeFileSync(
      join(sohbet, "claude-akisi.jsonl"),
      ['{"type":"system","subtype":"init"}', '{"type":"assistant","timestamp":"2026-12-23T12:40:59.000Z","message":{}}', SURERKEN, '{"type":"assistant","timestamp":"2026-12-23T12:41:30.000Z"}'].join("\n") + "\n",
    );
    const k = await gecmistenBul(veri);
    expect(k?.pencereler.bes_saat).toMatchObject({ kullanim_yuzde: 54, okunma: "2026-12-23T12:40:59Z" });
    expect(k?.son_okuma).toBe("2026-12-23T12:40:59Z");

    // Kayıtçı bunu bir kez yapar ve dosyaya yazar.
    const kayit = new ClaudeKotasi(veri, sessiz);
    expect((await kayit.oku()).pencereler.haftalik?.kullanim_yuzde).toBe(24);
    semayaUygun(join(veri, "claude-kota.json"));
  });
});

describe("Claude kotası: hesap değişimi", () => {
  it("hesap değişince eski kullanım silinir; değişimden önce başlamış sürecin satırı yazılmaz, sonrakininki yazılır", async () => {
    const veri = mkdtempSync(join(tmpdir(), "kota-hesap-"));
    // Geçmiş akışta eski hesabın kullanımı var; değişimden sonra ona da bakılmamalı.
    const eskiAkis = join(veri, "calistirmalar", "2026-12-23-4");
    mkdirSync(eskiAkis, { recursive: true });
    writeFileSync(join(eskiAkis, "claude-akisi.jsonl"), `${SURERKEN}\n`);
    const k = new ClaudeKotasi(veri, sessiz);
    await k.gozle(JSON.parse(SURERKEN), AN, new Date(AN.getTime() - 60_000));

    const degisim = new Date(AN.getTime() + 60_000);
    const yeniHesap = { bes_saat: { kullanim_yuzde: 3, yenilenme: "2026-12-23T18:00:00Z", durum: "normal" as const, okunma: "2026-12-23T12:41:50Z" } };
    await k.hesapDegisti(degisim, yeniHesap);
    let kayit = await k.oku();
    expect(kayit).toEqual({ pencereler: yeniHesap, son_okuma: "2026-12-23T12:41:50Z", hesap_degisimi: degisim.toISOString() });
    semayaUygun(join(veri, "claude-kota.json"));

    // Değişimden önce başlamış (eski hesapla süren) üretimin satırı.
    await k.gozle(JSON.parse(SURERKEN), new Date(AN.getTime() + 120_000), new Date(AN.getTime() - 30_000));
    expect((await k.oku()).pencereler.bes_saat?.kullanim_yuzde).toBe(3);
    // Değişimden sonra başlamış sürecin satırı yazılır; değişim anı korunur.
    await k.gozle(DOLU, new Date(AN.getTime() + 180_000), new Date(AN.getTime() + 90_000));
    kayit = await k.oku();
    expect(kayit.pencereler.bes_saat).toMatchObject({ kullanim_yuzde: 100, durum: "dolu" });
    expect(kayit.hesap_degisimi).toBe(degisim.toISOString());
    semayaUygun(join(veri, "claude-kota.json"));

    // Kaydı olmayan yeni kayıtçı da geçmiş akışlara bakmaz: dosya var.
    expect((await new ClaudeKotasi(veri, sessiz).oku()).pencereler.haftalik?.kullanim_yuzde).toBe(21);
  });

  it("hiç okunmadan hesap değişirse kayıt boş kalır ve geçmiş akışlardan doldurulmaz", async () => {
    const veri = mkdtempSync(join(tmpdir(), "kota-hesap-bos-"));
    const eskiAkis = join(veri, "calistirmalar", "2026-12-23-4");
    mkdirSync(eskiAkis, { recursive: true });
    writeFileSync(join(eskiAkis, "claude-akisi.jsonl"), `${SURERKEN}\n`);
    const k = new ClaudeKotasi(veri, sessiz);
    await k.hesapDegisti(AN);
    expect(await k.oku()).toEqual({ pencereler: {}, hesap_degisimi: AN.toISOString() });
    semayaUygun(join(veri, "claude-kota.json"));
  });
});
