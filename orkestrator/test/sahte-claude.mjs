#!/usr/bin/env node
// Testler için Claude Code yerine geçen sahte komut. Abonelik kullanmadan çalıştırıcının
// davranışını (olay akışı, durum.json, çökme, zorla durdurma) sınamaya yarar.
// SAHTE_SENARYO: basarili (varsayılan) | hata | cokme | asili | rapor-yok (analiz ajanı raporu yazmaz)
//   | sinir: Claude kullanım sınırı doldu (gerçek Claude Code'un çıktısıyla aynı satırlar, çıkış kodu 1). SAHTE_SINIR_DOSYASI
//     verilirse sınır yalnızca dosya yokken dolar ve dosya yazılır (ikinci çağrı başarılı: yeniden deneme).
//     SAHTE_SINIR_ACILIS: sınırın açılacağı an (saniye, varsayılan şimdi + 1 sn). SAHTE_SINIR_BEKLEME_MS: sınıra
//     takılmadan önce bu kadar çalışır (sürerken hesap değiştirme denemesi için).
// Her oturum init'ten sonra gerçek Claude Code gibi bir kota olayı yazar (rate_limit_event, unifiedWindows; 2.1.314'ün
//   satırıyla aynı alanlar). SAHTE_KOTA: "<5 saatlik oran>,<haftalık oran>" (varsayılan "0.54,0.24").
// SAHTE_ARG_DOSYASI: verilirse aldığı argümanları (ve hangi Claude anahtarıyla başladığını) bu dosyaya JSON olarak yazar.
// SAHTE_KOMUT: verilirse (JSON dizi: ["<ajans-cli.js>", "ayar-degistir", ...]) şefin Bash'te çalıştıracağı `ajans`
// komutu gibi, bu sürecin ortamıyla çalıştırılır; çıktısı metin olarak yazılır.
// --agent verilirse (analiz çalıştırması) yalnızca o ajan gibi davranır: örnek analiz raporunu
// istemdeki "Çıktı yolu"na yazar, durum.json'a dokunmaz.
// İstem "Sohbet modu:" ile başlarsa şefle konuşma gibi davranır: oturumu CLAUDE_CONFIG_DIR altında
// tutar (--resume ile sürer) ve önceki mesajları sayarak bağlamın korunduğunu gösterir. Bilinmeyen
// oturum --resume edilirse gerçek Claude Code gibi stderr'e yazıp 1 ile çıkar.
// SAHTE_HAFIZA: verilirse (JSON: {"yol": "<dosya>", "ek": "<satır>"}) şef bu satırı Edit aracıyla
// dosyanın sonuna ekler (hafızaya kayıt). SAHTE_SEF_METNI: şefin yanıtı yerine yazılacak metin.
// İstem "Kayıt turu:" ile başlarsa sessiz konuşmanın kayıt turudur: --resume ve --fork-session
// ister, SAHTE_HAFIZA'yı uygular ve son yanıt olarak konuşmanın özetini döndürür.
// İstem "Hesap denemesi:" ile başlarsa panelden girilen Claude anahtarının denemesidir; sonuç
// CLAUDE_CODE_OAUTH_TOKEN'a göre: "gecersiz" içeriyorsa 401, "sinirli" içeriyorsa kullanım sınırı dolu,
// "agsiz" içeriyorsa bağlantı hatası, "yavas" içeriyorsa SAHTE_BEKLEME_MS kadar bekler; değilse "TAMAM".
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const argv = process.argv.slice(2);
const deger = (ad) => (argv.includes(ad) ? argv[argv.indexOf(ad) + 1] : undefined);
const istem = deger("-p") ?? "";
const klasor = /çalıştırma klasörü=([^\s,]+?)\.?(\s|$)/.exec(istem)?.[1];
const id = /calistirma_id=([^,\s]+)/.exec(istem)?.[1];
const senaryo = process.env.SAHTE_SENARYO ?? "basarili";
const bekleme = Number(process.env.SAHTE_BEKLEME_MS ?? 30);
if (process.env.SAHTE_ARG_DOSYASI) {
  writeFileSync(process.env.SAHTE_ARG_DOSYASI, JSON.stringify({ argv, cwd: process.cwd(), pid: process.pid, anahtar: process.env.CLAUDE_CODE_OAUTH_TOKEN ?? null }));
}

const durumDosyasi = join(klasor ?? ".", "durum.json"); // sohbet modunda klasör yoktur
const yaz = (o) => process.stdout.write(JSON.stringify(o) + "\n");
const uyu = (ms) => new Promise((r) => setTimeout(r, ms));
const zaman = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const durumOku = () => JSON.parse(readFileSync(durumDosyasi, "utf8"));
const durumYaz = (d) => {
  writeFileSync(durumDosyasi + ".tmp", JSON.stringify(d, null, 2));
  renameSync(durumDosyasi + ".tmp", durumDosyasi);
};
const modeller = { opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" };

/** Gerçek Claude Code'un kota olayı (2026-12-23, 2.1.314): sınır dolmadan da gelir; oran 0-1, resetsAt saniye. */
const kotaOlayi = (status = "allowed", resetsAt = Math.floor(Date.now() / 1000) + 3 * 3600) => {
  const [bes, hafta] = (process.env.SAHTE_KOTA ?? "0.54,0.24").split(",").map(Number);
  const haftaSonu = Math.floor(Date.now() / 1000) + 4 * 86400;
  return {
    type: "rate_limit_event",
    rate_limit_info: {
      status, resetsAt, rateLimitType: "five_hour", overageStatus: "rejected", overageDisabledReason: "out_of_credits", isUsingOverage: false,
      unifiedWindows: { five_hour: { utilization: status === "rejected" ? 1 : bes, resetsAt, status }, seven_day: { utilization: hafta, resetsAt: haftaSonu, status: "allowed" } },
    },
    uuid: "00000000-0000-4000-8000-000000000000",
    session_id: "sahte",
  };
};

/** SAHTE_KOMUT'u çalıştırır ve çıktısını şefin sözü olarak yazar. */
const komutCalistir = () => {
  if (!process.env.SAHTE_KOMUT) return;
  const s = spawnSync(process.execPath, JSON.parse(process.env.SAHTE_KOMUT), { env: process.env, encoding: "utf8" });
  yaz({ type: "assistant", message: { content: [{ type: "text", text: `KOMUT ${(s.stdout || s.stderr).trim()}` }] } });
};

/** SAHTE_HAFIZA'daki satırı hafıza dosyasına "Edit" ile ekler. */
const hafizayaYaz = () => {
  if (!process.env.SAHTE_HAFIZA) return;
  const { yol, ek } = JSON.parse(process.env.SAHTE_HAFIZA);
  yaz({ type: "assistant", message: { content: [{ type: "tool_use", id: "t-hafiza", name: "Edit", input: { file_path: yol, old_string: "", new_string: ek } }] } });
  writeFileSync(yol, `${readFileSync(yol, "utf8").trimEnd()}\n${ek}\n`);
  yaz({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-hafiza", content: "ok" }] } });
};

/** --resume ile verilen oturumun geçmişi; oturum yoksa gerçek Claude Code gibi hata verip çıkar. */
const oturumGecmisi = (oturum, dosya) => {
  try {
    return JSON.parse(readFileSync(dosya, "utf8"));
  } catch {
    if (!deger("--resume")) return [];
    process.stderr.write(`No conversation found with session ID: ${oturum}\n`);
    process.exit(1);
  }
};

if (istem.startsWith("Hesap denemesi:")) {
  const anahtar = process.env.CLAUDE_CODE_OAUTH_TOKEN ?? "";
  yaz({ type: "system", subtype: "init", session_id: "sahte-deneme", model: modeller[deger("--model")] ?? deger("--model"), tools: [], claude_code_version: "sahte" });
  if (anahtar.includes("gecersiz")) {
    // 401'de Claude Code'un yazdığına benzer satırlar (gerçek çıktı denenmedi).
    const metin = 'Failed to authenticate. API Error: 401 {"type":"error","error":{"type":"authentication_error","message":"Invalid bearer token"}}';
    yaz({ type: "assistant", message: { content: [{ type: "text", text: metin }] }, error: "authentication_failed" });
    yaz({ type: "result", subtype: "success", is_error: true, api_error_status: 401, result: metin, num_turns: 1, duration_ms: 300, total_cost_usd: 0 });
    process.exit(1);
  }
  if (anahtar.includes("agsiz")) {
    yaz({ type: "result", subtype: "success", is_error: true, result: "API Error: Connection error.", num_turns: 1, duration_ms: 300, total_cost_usd: 0 });
    process.exit(1);
  }
  if (anahtar.includes("sinirli")) {
    const resetsAt = Number(process.env.SAHTE_SINIR_ACILIS ?? Math.floor(Date.now() / 1000) + 3600);
    const metin = "You've hit your 5-hour limit · resets 9:40pm (Europe/Istanbul)";
    yaz(kotaOlayi("rejected", resetsAt));
    yaz({ type: "result", subtype: "success", is_error: true, api_error_status: 429, api_error: "usage_limit_reached", num_turns: 1, duration_ms: 400, total_cost_usd: 0, result: metin });
    process.exit(1);
  }
  if (anahtar.includes("yavas")) await uyu(bekleme);
  yaz(kotaOlayi());
  yaz({ type: "assistant", message: { content: [{ type: "text", text: "TAMAM" }] } });
  yaz({ type: "result", subtype: "success", is_error: false, result: "TAMAM", num_turns: 1, duration_ms: 500, total_cost_usd: 0 });
  process.exit(0);
}

if (istem.startsWith("Kayıt turu:")) {
  const { randomUUID } = await import("node:crypto");
  const kaynak = deger("--resume");
  const oturumlar = join(process.env.CLAUDE_CONFIG_DIR ?? "/tmp", "sahte-oturumlar");
  const gecmis = oturumGecmisi(kaynak, join(oturumlar, `${kaynak}.json`));
  if (!argv.includes("--fork-session")) {
    process.stderr.write("kayıt turu --fork-session olmadan çalışmamalı\n");
    process.exit(2);
  }
  const yeni = randomUUID();
  yaz({ type: "system", subtype: "init", session_id: yeni, model: modeller[deger("--model")] ?? deger("--model"), permissionMode: deger("--permission-mode"), claude_code_version: "sahte" });
  await uyu(bekleme);
  hafizayaYaz();
  writeFileSync(join(oturumlar, `${yeni}.json`), JSON.stringify([...gecmis, "(kayıt turu)"]));
  yaz({ type: "assistant", message: { content: [{ type: "text", text: "Özet hazır." }] } });
  const ozet = senaryo === "kayit-hata" ? undefined : `Sahte özet: ${gecmis.length} mesaj konuşuldu; ilk: "${gecmis[0] ?? ""}".`;
  yaz({ type: "result", subtype: ozet ? "success" : "error_during_execution", is_error: !ozet, result: ozet ?? "Sahte hata.", num_turns: 3, duration_ms: 500, permission_denials: [] });
  process.exit(ozet ? 0 : 1);
}

if (istem.startsWith("Sohbet modu:")) {
  const { randomUUID } = await import("node:crypto");
  const oturum = deger("--resume") ?? randomUUID();
  const dosya = join(process.env.CLAUDE_CONFIG_DIR ?? "/tmp", "sahte-oturumlar", `${oturum}.json`);
  const gecmis = oturumGecmisi(oturum, dosya);
  const mesaj = /Mesaj: ([\s\S]*)$/.exec(istem)?.[1] ?? "";
  yaz({ type: "system", subtype: "init", session_id: oturum, model: modeller[deger("--model")] ?? deger("--model"), permissionMode: deger("--permission-mode"), claude_code_version: "sahte" });
  yaz(kotaOlayi());
  await uyu(bekleme);
  yaz({ type: "assistant", message: { content: [{ type: "tool_use", id: "t-oku", name: "Read", input: { file_path: "/app/veri/onay-listesi.json" } }] } });
  yaz({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-oku", content: "{}" }] } });
  if (senaryo === "sohbet-hata") {
    yaz({ type: "result", subtype: "error_during_execution", is_error: true, result: "Sahte hata.", num_turns: 1, duration_ms: 100, permission_denials: [] });
    process.exit(1);
  }
  komutCalistir();
  hafizayaYaz();
  const varsayilan = `Sahte şef: "${mesaj}" aldım. Bu oturumda önceki mesaj sayısı: ${gecmis.length}${gecmis.length ? ` (ilk: "${gecmis[0]}")` : ""}.${istem.includes("--- Hazır bağlam") ? " Hazır bağlam geldi." : ""}`;
  yaz({ type: "assistant", message: { content: [{ type: "text", text: process.env.SAHTE_SEF_METNI ?? varsayilan }] } });
  mkdirSync(dirname(dosya), { recursive: true });
  writeFileSync(dosya, JSON.stringify([...gecmis, mesaj]));
  yaz({ type: "result", subtype: "success", is_error: false, result: "tamam", num_turns: 2, duration_ms: 1200, permission_denials: [] });
  process.exit(0);
}

// Gerçek çıktı (2026-12-23, 5 saatlik sınır): rate_limit_event "rejected", sınır metni, is_error sonucu, çıkış 1.
if (senaryo === "sinir" && !(process.env.SAHTE_SINIR_DOSYASI && existsSync(process.env.SAHTE_SINIR_DOSYASI))) {
  if (process.env.SAHTE_SINIR_DOSYASI) writeFileSync(process.env.SAHTE_SINIR_DOSYASI, "doldu\n");
  if (process.env.SAHTE_SINIR_BEKLEME_MS) await uyu(Number(process.env.SAHTE_SINIR_BEKLEME_MS));
  const resetsAt = Number(process.env.SAHTE_SINIR_ACILIS ?? Math.floor(Date.now() / 1000) + 1);
  const metin = "You've hit your 5-hour limit · resets 2:50pm (Europe/Istanbul)";
  yaz(kotaOlayi("rejected", resetsAt));
  yaz({ type: "assistant", message: { content: [{ type: "text", text: metin }] } });
  yaz({ type: "result", subtype: "success", is_error: true, api_error_status: 429, api_error: "usage_limit_reached", terminal_reason: "api_error", num_turns: 1, duration_ms: 755, total_cost_usd: 0, result: metin });
  process.exit(1);
}

const anaAjan = deger("--agent");
if (argv.includes("--agent")) {
  const tanim = JSON.parse(deger("--agents") ?? "{}")[anaAjan] ?? {};
  yaz({ type: "system", subtype: "init", model: modeller[tanim.model] ?? tanim.model, permissionMode: deger("--permission-mode"), agents: [anaAjan, "claude", "general-purpose"], claude_code_version: "sahte" });
  yaz(kotaOlayi());
  const cikti = /Çıktı yolu: (\S+)/.exec(istem)?.[1];
  if (senaryo !== "rapor-yok" && cikti) {
    const ornek = JSON.parse(readFileSync(join(process.env.SOZLESME_KLASORU ?? join(process.cwd(), "sozlesme"), "ornekler", "analiz-raporu.json"), "utf8"));
    mkdirSync(dirname(cikti), { recursive: true });
    writeFileSync(cikti, JSON.stringify({ ...ornek, rapor_zamani: zaman() }, null, 2));
    yaz({ type: "assistant", message: { content: [{ type: "tool_use", id: "t-yaz", name: "Write", input: { file_path: `/app/${cikti}`, content: "{}" } }] } });
    yaz({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-yaz", content: "ok" }] } });
  }
  yaz({ type: "result", subtype: "success", is_error: false, result: "Analiz: 2 gönderi.", duration_ms: 500, num_turns: 3, permission_denials: [] });
  process.exit(0);
}

yaz({
  type: "system",
  subtype: "init",
  model: modeller[deger("--model")] ?? deger("--model"),
  permissionMode: deger("--permission-mode"),
  agents: ["claude", "general-purpose", "konu", "senaryo"],
  claude_code_version: "sahte",
});
yaz(kotaOlayi());

komutCalistir();
let d = durumOku();
d.adimlar[0].durum = "calisiyor";
d.adimlar[0].baslangic = zaman();
durumYaz(d);

if (senaryo === "asili") {
  setInterval(() => {}, 1000);
} else if (senaryo === "cokme") {
  await uyu(bekleme);
  process.exit(3);
} else {
  let n = 0;
  for (const adim of d.adimlar) {
    n++;
    adim.durum = "calisiyor";
    adim.baslangic ??= zaman();
    durumYaz(d);
    yaz({ type: "assistant", message: { content: [{ type: "text", text: `${adim.ad} adımı yürütülüyor.` }] } });
    if (n === 1) {
      yaz({ type: "assistant", message: { content: [{ type: "tool_use", id: "t-ajan", name: "Agent", input: { subagent_type: "konu", description: "Konu seç" } }] } });
      yaz({ type: "assistant", parent_tool_use_id: "t-ajan", message: { content: [{ type: "text", text: "Konu seçildi." }] } });
      yaz({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-ajan", content: [{ type: "text", text: "Konu seçildi: dişliler." }] }] } });
      yaz({ type: "assistant", message: { content: [{ type: "tool_use", id: "t-wan", name: "Bash", input: { command: "curl -s -X POST http://wan-uret:8000/isler -d @istekler/sahne-1.json", description: "wan-uret işini başlat" } }] } });
      yaz({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-wan", content: '{"is_id": "is-7f3a", "durum": "bekliyor"}' }] } });
      yaz({ type: "assistant", message: { content: [{ type: "tool_use", id: "t-ls", name: "Bash", input: { command: "ls /" } }] } });
      yaz({ type: "system", subtype: "permission_denied", tool_name: "Bash", tool_use_id: "t-ls", message: "Permission to use Bash has been denied" });
      yaz({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-ls", is_error: true, content: "Permission denied" }] } });
    }
    await uyu(bekleme);
    if (senaryo === "hata" && n === 2) {
      Object.assign(adim, { durum: "hata", bitis: zaman(), hata: { kod: "DOGRULAMA_RED", mesaj: "Senaryo üç turda onaylanmadı." } });
      Object.assign(d, { durum: "hata", bitis: zaman(), hata: { kod: "DOGRULAMA_RED", mesaj: "Senaryo üç turda onaylanmadı." } });
      durumYaz(d);
      yaz({ type: "result", subtype: "success", is_error: false, result: "Hata yazıldı.", duration_ms: 10, num_turns: 2 });
      process.exit(0);
    }
    Object.assign(adim, { durum: "tamamlandi", bitis: zaman() });
    durumYaz(d);
  }
  d.durum = d.tur === "icerik" ? "onay_bekliyor" : "tamamlandi";
  if (d.tur === "icerik") d.video_id = `v-${id}`;
  d.bitis = zaman();
  durumYaz(d);
  yaz({ type: "rate_limit_event", rate_limit_info: { status: "allowed" } });
  yaz({ type: "result", subtype: "success", is_error: false, result: "Bitti.", duration_ms: 1000, num_turns: 5, permission_denials: [{}] });
}
