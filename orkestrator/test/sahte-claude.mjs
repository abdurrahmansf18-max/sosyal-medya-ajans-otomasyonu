#!/usr/bin/env node
// Testler için Claude Code yerine geçen sahte komut. Abonelik kullanmadan çalıştırıcının
// davranışını (olay akışı, durum.json, çökme, zorla durdurma) sınamaya yarar.
// SAHTE_SENARYO: basarili (varsayılan) | hata | cokme | asili | rapor-yok (analiz ajanı raporu yazmaz)
// SAHTE_ARG_DOSYASI: verilirse aldığı argümanları bu dosyaya JSON olarak yazar.
// SAHTE_KOMUT: verilirse (JSON dizi: ["<ajans-cli.js>", "ayar-degistir", ...]) şefin Bash'te çalıştıracağı `ajans`
// komutu gibi, bu sürecin ortamıyla çalıştırılır; çıktısı metin olarak yazılır.
// --agent verilirse (analiz çalıştırması) yalnızca o ajan gibi davranır: örnek analiz raporunu
// istemdeki "Çıktı yolu"na yazar, durum.json'a dokunmaz.
// İstem "Sohbet modu:" ile başlarsa şefle konuşma gibi davranır: oturumu CLAUDE_CONFIG_DIR altında
// tutar (--resume ile sürer) ve önceki mesajları sayarak bağlamın korunduğunu gösterir.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const argv = process.argv.slice(2);
const deger = (ad) => argv[argv.indexOf(ad) + 1];
const istem = deger("-p") ?? "";
const klasor = /çalıştırma klasörü=([^\s,]+?)\.?(\s|$)/.exec(istem)?.[1];
const id = /calistirma_id=([^,\s]+)/.exec(istem)?.[1];
const senaryo = process.env.SAHTE_SENARYO ?? "basarili";
const bekleme = Number(process.env.SAHTE_BEKLEME_MS ?? 30);
if (process.env.SAHTE_ARG_DOSYASI) writeFileSync(process.env.SAHTE_ARG_DOSYASI, JSON.stringify({ argv, cwd: process.cwd(), pid: process.pid }));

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

/** SAHTE_KOMUT'u çalıştırır ve çıktısını şefin sözü olarak yazar. */
const komutCalistir = () => {
  if (!process.env.SAHTE_KOMUT) return;
  const s = spawnSync(process.execPath, JSON.parse(process.env.SAHTE_KOMUT), { env: process.env, encoding: "utf8" });
  yaz({ type: "assistant", message: { content: [{ type: "text", text: `KOMUT ${(s.stdout || s.stderr).trim()}` }] } });
};

if (istem.startsWith("Sohbet modu:")) {
  const { randomUUID } = await import("node:crypto");
  const oturum = deger("--resume") ?? randomUUID();
  const dosya = join(process.env.CLAUDE_CONFIG_DIR ?? "/tmp", "sahte-oturumlar", `${oturum}.json`);
  let gecmis = [];
  try {
    gecmis = JSON.parse(readFileSync(dosya, "utf8"));
  } catch {}
  const mesaj = /Mesaj: ([\s\S]*)$/.exec(istem)?.[1] ?? "";
  yaz({ type: "system", subtype: "init", session_id: oturum, model: modeller[deger("--model")] ?? deger("--model"), permissionMode: deger("--permission-mode"), claude_code_version: "sahte" });
  await uyu(bekleme);
  yaz({ type: "assistant", message: { content: [{ type: "tool_use", id: "t-oku", name: "Read", input: { file_path: "/app/veri/onay-listesi.json" } }] } });
  yaz({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t-oku", content: "{}" }] } });
  if (senaryo === "sohbet-hata") {
    yaz({ type: "result", subtype: "error_during_execution", is_error: true, result: "Sahte hata.", num_turns: 1, duration_ms: 100, permission_denials: [] });
    process.exit(1);
  }
  komutCalistir();
  yaz({ type: "assistant", message: { content: [{ type: "text", text: `Sahte şef: "${mesaj}" aldım. Bu oturumda önceki mesaj sayısı: ${gecmis.length}${gecmis.length ? ` (ilk: "${gecmis[0]}")` : ""}.` }] } });
  mkdirSync(dirname(dosya), { recursive: true });
  writeFileSync(dosya, JSON.stringify([...gecmis, mesaj]));
  yaz({ type: "result", subtype: "success", is_error: false, result: "tamam", num_turns: 2, duration_ms: 1200, permission_denials: [] });
  process.exit(0);
}

const anaAjan = deger("--agent");
if (argv.includes("--agent")) {
  const tanim = JSON.parse(deger("--agents") ?? "{}")[anaAjan] ?? {};
  yaz({ type: "system", subtype: "init", model: modeller[tanim.model] ?? tanim.model, permissionMode: deger("--permission-mode"), agents: [anaAjan, "claude", "general-purpose"], claude_code_version: "sahte" });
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
