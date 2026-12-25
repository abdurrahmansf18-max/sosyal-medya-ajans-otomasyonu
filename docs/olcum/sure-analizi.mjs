// Video üretiminin nerede zaman harcadığını eski çalıştırmaların kayıtlarından ölçer. Yalnızca okur.
// Kullanım (orkestrator konteynerinde): node sure-analizi.mjs /app/veri/calistirmalar [son_n]
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const kok = process.argv[2] ?? "/app/veri/calistirmalar";
const sonN = Number(process.argv[3] ?? 15);
const KIMLIK = /^\d{4}-\d{2}-\d{2}-\d+$/;

const oku = async (y) => JSON.parse(await readFile(y, "utf8"));
const sn = (a, b) => (Date.parse(b) - Date.parse(a)) / 1000;
const ortanca = (d) => {
  const s = d.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r0 = (x) => (x == null ? "-" : Math.round(x));

// Aralıkların birleşiminin süresi (çakışan alt ajanlar iki kez sayılmasın).
function kapsam(araliklar) {
  const s = araliklar.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let top = 0, bas = null, son = null;
  for (const [a, b] of s) {
    if (son == null || a > son) { if (son != null) top += son - bas; bas = a; son = b; }
    else son = Math.max(son, b);
  }
  if (son != null) top += son - bas;
  return top / 1000;
}

async function analiz(id) {
  const k = join(kok, id);
  const satirlar = (await readFile(join(k, "olaylar.jsonl"), "utf8").catch(() => "")).split("\n").filter(Boolean);
  const olaylar = satirlar.map((s) => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean);
  if (!olaylar.length) return null;
  const durum = await oku(join(k, "durum.json")).catch(() => ({}));
  if (durum.tur && durum.tur !== "icerik") return null;

  const sira = olaylar.find((o) => /^Sıra geldi/.test(o.mesaj));
  const bas = sira?.zaman ?? olaylar[0].zaman;
  const bitis = [...olaylar].reverse().find((o) => o.tur === "bitis")?.zaman ?? olaylar.at(-1).zaman;

  // Alt ajanlar: "X ajanı çağrıldı" → "X ajanı bitirdi/hata verdi" (aynı addaki çağrılar sırayla eşleşir).
  const acik = new Map();
  const ajan = {}; // ad -> {sn, adet}
  const ajanAralik = [];
  for (const o of olaylar) {
    const ad = o.veri?.alt_ajan;
    if (!ad) continue;
    if (/ajanı çağrıldı/.test(o.mesaj)) (acik.get(ad) ?? acik.set(ad, []).get(ad)).push(o.zaman);
    else if (/ajanı (bitirdi|hata verdi)/.test(o.mesaj)) {
      const z = acik.get(ad)?.shift();
      if (!z) continue;
      const a = (ajan[ad] ??= { sn: 0, adet: 0 });
      a.sn += sn(z, o.zaman); a.adet++;
      ajanAralik.push([Date.parse(z), Date.parse(o.zaman)]);
    }
  }

  // n8n akışları: şefin "ajans akis ..." çağrısı → sonucu.
  const akis = {}; const akisAralik = [];
  let acikAkis = null;
  for (const o of olaylar) {
    if (o.tur === "arac_cagrisi" && o.veri?.arac === "n8n") acikAkis = { z: o.zaman, ad: o.veri.akis ?? "devam" };
    else if (o.tur === "arac_sonucu" && o.veri?.arac === "n8n" && acikAkis) {
      const a = (akis[acikAkis.ad] ??= { sn: 0, adet: 0 });
      a.sn += sn(acikAkis.z, o.zaman); a.adet++;
      akisAralik.push([Date.parse(acikAkis.z), Date.parse(o.zaman)]);
      acikAkis = null;
    }
  }

  // n8n içindeki araç işleri: "...: <arac> işi başladı" → "... hazır (<arac>)" (yoklama gecikmesi dahil).
  const arac = {}; const aracAc = new Map();
  for (const o of olaylar) {
    const ad = o.veri?.arac;
    if (!ad || ad === "n8n" || ad === "bash") continue;
    const anahtar = `${ad}#${o.veri?.sahne_no ?? ""}`;
    if (o.tur === "arac_cagrisi" && /işi başladı/.test(o.mesaj)) aracAc.set(anahtar, o.zaman);
    else if (o.tur === "arac_sonucu" && / hazır \(/.test(o.mesaj) && aracAc.has(anahtar)) {
      const a = (arac[ad] ??= { sn: 0, adet: 0 });
      a.sn += sn(aracAc.get(anahtar), o.zaman); a.adet++;
      aracAc.delete(anahtar);
    }
  }

  // Araçların kendi ölçtüğü süre (sonuç dosyaları).
  const olculen = {};
  const sahneler = await readdir(join(k, "sahneler")).catch(() => []);
  for (const d of sahneler.filter((d) => d.endsWith(".json"))) {
    const j = await oku(join(k, "sahneler", d)).catch(() => null);
    if (!j?.uretim_suresi_sn) continue;
    const ad = j.tur === "gorsel" ? "gorsel-uret" : String(j.uretici ?? "").includes("threejs") ? "threejs-render" : "wan-uret";
    const a = (olculen[ad] ??= { sn: 0, adet: 0 });
    a.sn += j.uretim_suresi_sn; a.adet++;
  }

  // Sahne planı: araç başına sahne sayısı; Three.js'te kare başına çizim süresi.
  const plan = await oku(join(k, "sahne-plani.json")).catch(() => null);
  const sahneTurleri = {};
  for (const sh of plan?.sahneler ?? []) sahneTurleri[sh.arac] = (sahneTurleri[sh.arac] ?? 0) + 1;
  const kareMs = [];
  for (const d of sahneler.filter((d) => d.endsWith(".mp4.json"))) {
    const j = await oku(join(k, "sahneler", d)).catch(() => null);
    if (j?.uretici === "threejs-render" && j.sure && j.fps) kareMs.push((j.uretim_suresi_sn * 1000) / (j.sure * j.fps));
    if (j?.uretici === "threejs-render" && j.genislik) sahneTurleri.cozunurluk = `${j.genislik}x${j.yukseklik}@${j.fps}`;
  }

  // Adımlar: ilk "calisiyor" → son "tamamlandi".
  const adim = {};
  for (const o of olaylar.filter((o) => o.tur === "adim")) {
    const a = (adim[o.adim] ??= {});
    if (o.veri?.durum === "calisiyor" && !a.bas) a.bas = o.zaman;
    if (["tamamlandi", "hata", "atlandi"].includes(o.veri?.durum)) a.son = o.zaman;
  }
  const adimSn = Object.fromEntries(Object.entries(adim).filter(([, a]) => a.bas && a.son).map(([n, a]) => [n, sn(a.bas, a.son)]));

  const oturum = [...olaylar].reverse().find((o) => o.veri?.sure_sn != null && o.veri?.tur_sayisi != null);
  const toplam = sn(bas, bitis);
  const ajanKapsam = kapsam(ajanAralik);
  const akisKapsam = kapsam(akisAralik);
  const ikisi = kapsam([...ajanAralik, ...akisAralik]);
  const kararlar = olaylar.filter((o) => /^Karar \(/.test(o.mesaj)).map((o) => o.veri?.karar);
  return {
    id, durum: durum.durum, hata: durum.hata?.kod, toplam, ajan, akis, arac, olculen, adimSn,
    ajanKapsam, akisKapsam, sefKendi: toplam - ikisi, sahneTurleri, kareMs: ortanca(kareMs),
    tur: oturum?.veri?.tur_sayisi, oturumSn: oturum?.veri?.sure_sn,
    geriGonder: kararlar.filter((k) => k === "geri-gonder").length,
    yenidenDene: kararlar.filter((k) => k === "yeniden-dene").length,
  };
}

const adlar = (await readdir(kok)).filter((a) => KIMLIK.test(a))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
const sonuclar = [];
for (const id of adlar) {
  const s = await analiz(id).catch(() => null);
  if (s && s.toplam > 60) sonuclar.push(s);
}
const biten = sonuclar.filter((s) => ["onay_bekliyor", "tamamlandi"].includes(s.durum)).slice(-sonN);

console.log(`# ${biten.length} başarılı içerik çalıştırması (son ${sonN}); süreler saniye\n`);
console.log("id | toplam | şef kendi | alt ajanlar | n8n akış | tur | geri-gönder | ajanlar (sn/adet) | araçlar n8n (sn/adet) | araç ölçümü | sahneler | Three.js kare");
for (const s of biten) {
  const f = (o) => Object.entries(o).map(([n, a]) => `${n} ${r0(a.sn)}/${a.adet}`).join(", ");
  console.log([s.id, r0(s.toplam), r0(s.sefKendi), r0(s.ajanKapsam), r0(s.akisKapsam), s.tur ?? "-", s.geriGonder,
    f(s.ajan), f(s.arac), f(s.olculen), JSON.stringify(s.sahneTurleri), s.kareMs ? `kare ${r0(s.kareMs)} ms` : ""].join(" | "));
}

const topla = (alan) => {
  const adlar = new Set(biten.flatMap((s) => Object.keys(s[alan])));
  return [...adlar].map((ad) => {
    const d = biten.map((s) => s[alan][ad]).filter(Boolean);
    return `${ad}: ortanca ${r0(ortanca(d.map((a) => a.sn)))} sn, iş başına ${r0(ortanca(d.map((a) => a.sn / a.adet)))} sn, ${d.length} çalıştırmada (adet ortanca ${ortanca(d.map((a) => a.adet))})`;
  });
};
console.log("\n## Ortancalar");
console.log(`toplam ${r0(ortanca(biten.map((s) => s.toplam)))} | şef kendi ${r0(ortanca(biten.map((s) => s.sefKendi)))} | alt ajanlar ${r0(ortanca(biten.map((s) => s.ajanKapsam)))} | n8n akış ${r0(ortanca(biten.map((s) => s.akisKapsam)))} | tur ${ortanca(biten.map((s) => s.tur))}`);
console.log("\nAlt ajanlar:"); topla("ajan").forEach((x) => console.log("  " + x));
console.log("n8n akışları:"); topla("akis").forEach((x) => console.log("  " + x));
console.log("Araç işleri (n8n, yoklama dahil):"); topla("arac").forEach((x) => console.log("  " + x));
console.log("Araç işleri (aracın ölçtüğü):"); topla("olculen").forEach((x) => console.log("  " + x));
const adimlar = new Set(biten.flatMap((s) => Object.keys(s.adimSn)));
console.log("Adımlar (ilk çalışıyor → bitiş):");
for (const a of adimlar) console.log(`  ${a}: ortanca ${r0(ortanca(biten.map((s) => s.adimSn[a])))} sn`);
const hatali = sonuclar.filter((s) => s.durum === "hata").slice(-10);
console.log(`\nSon hatalı çalıştırmalar: ${hatali.map((s) => `${s.id} ${s.hata ?? "?"} ${r0(s.toplam)} sn`).join("; ") || "yok"}`);

// En son başarılı çalıştırmanın zaman çizelgesi (sıra ve eşzamanlılık görülsün diye).
const son = biten.at(-1);
if (son) {
  const satirlar = (await readFile(join(kok, son.id, "olaylar.jsonl"), "utf8")).split("\n").filter(Boolean).map((x) => JSON.parse(x));
  const t0 = Date.parse(satirlar[0].zaman);
  console.log(`\n## Zaman çizelgesi: ${son.id}`);
  for (const o of satirlar) {
    const onemli = o.tur === "adim" || o.veri?.alt_ajan || o.veri?.karar || o.tur === "arac_cagrisi" || o.tur === "arac_sonucu" || o.tur === "bitis" || o.tur === "baslangic" || o.tur === "uyari";
    if (!onemli) continue;
    if (o.tur === "arac_cagrisi" && !o.veri?.arac) continue;
    const ne = o.tur === "adim" ? `adım ${o.adim} → ${o.veri?.durum}` : o.mesaj;
    console.log(`${String(Math.round((Date.parse(o.zaman) - t0) / 1000)).padStart(5)} sn  ${(o.ajan ?? "").padEnd(14)} ${o.tur.padEnd(12)} ${ne.replace(/\s+/g, " ").slice(0, 110)}`);
  }
}
