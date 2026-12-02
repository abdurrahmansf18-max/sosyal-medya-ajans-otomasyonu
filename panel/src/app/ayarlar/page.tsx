"use client";

import { useEffect, useState } from "react";
import { api, Baslik, dugme, girdi, ikincilDugme, kart, Uyari } from "@/bilesenler/ortak";
import { Secici } from "@/bilesenler/Secici";
import { Simge } from "@/bilesenler/simgeler";

/** Seçenek açıklamaları (değer veya "bölüm.değer"). */
const DEGER_ACIKLAMA: Record<string, string> = {
  yerel: "Bu bilgisayarın ekran kartı",
  uzak: "Ücretsiz bulut yedeği",
  "wan_uret.sahte": "Test: model çalışmaz, örnek video kopyalanır",
  "gorsel_uret.sahte": "Test: model çalışmaz, örnek görsel kopyalanır",
  "FastWan2.2-TI2V-5B": "Hızlı sürüm (önerilen)",
  "Wan2.2-TI2V-5B": "Tam model, daha yavaş",
  "edge-tts": "Birincil, ücretsiz Türkçe sesler",
  azure: "Azure Speech yedeği (anahtar gerekir)",
  cevrimdisi: "Çevrimdışı ses (V1'de desteklenmiyor)",
  "seslendir.sahte": "Test: örnek ses kopyalanır",
  emel: "Kadın sesi",
  ahmet: "Erkek sesi",
  gercek: "Onaylanan video gerçekten paylaşılır",
  "instagram.sahte": "Test: Instagram'a istek gitmez",
};

interface Secenekler {
  wan_uret_mod: string[];
  wan_uret_yerel_model: string[];
  gorsel_uret_mod: string[];
  seslendir_saglayici: string[];
  seslendir_varsayilan_ses: string[];
  instagram_yayin_modu: string[];
  servisler: string[];
}

/** Ekrandaki seçim alanları: [bölüm, alan, etiket, seçenek anahtarı, açıklama] */
const SECIMLER: [string, string, string, keyof Secenekler, string][] = [
  ["wan_uret", "mod", "Video üretimi (Wan) — mod", "wan_uret_mod", "yerel: bu bilgisayarın ekran kartı · uzak: ücretsiz bulut yedeği · sahte: test"],
  ["wan_uret", "yerel_model", "Video üretimi (Wan) — yerel model", "wan_uret_yerel_model", "Yerel modda kullanılacak model"],
  ["gorsel_uret", "mod", "Görsel üretimi — mod", "gorsel_uret_mod", "yerel · uzak · sahte"],
  ["seslendir", "saglayici", "Seslendirme — sağlayıcı", "seslendir_saglayici", "edge-tts birincil; azure yedek; sahte test için"],
  ["seslendir", "varsayilan_ses", "Seslendirme — varsayılan ses", "seslendir_varsayilan_ses", "emel (kadın) · ahmet (erkek)"],
  ["instagram", "yayin_modu", "Instagram — yayın modu", "instagram_yayin_modu", "gercek: onaylanan video gerçekten paylaşılır · sahte: Instagram'a istek gitmez"],
];

export default function Ayarlar() {
  const [kayitli, setKayitli] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [secenekler, setSecenekler] = useState<Secenekler | null>(null);
  const [durum, setDurum] = useState<{ tur: "basari" | "hata"; m: string } | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);

  async function yukle() {
    try {
      const y = await api<{ ayarlar: any; secenekler: Secenekler }>("/api/ayarlar");
      setKayitli(y.ayarlar);
      setForm(structuredClone(y.ayarlar));
      setSecenekler(y.secenekler);
    } catch (e: any) {
      setDurum({ tur: "hata", m: e.message });
    }
  }

  useEffect(() => {
    yukle();
  }, []);

  function degistir(bolum: string, alan: string, deger: string) {
    setForm((f: any) => ({ ...f, [bolum]: { ...f[bolum], [alan]: deger } }));
    setDurum(null);
  }

  async function kaydet(e: React.FormEvent) {
    e.preventDefault();
    setKaydediliyor(true);
    setDurum(null);
    try {
      const y = await api<{ ayarlar: any }>("/api/ayarlar", { method: "PUT", body: JSON.stringify(form) });
      setKayitli(y.ayarlar);
      setForm(structuredClone(y.ayarlar));
      setDurum({ tur: "basari", m: "Ayarlar kaydedildi. Araçlar yeni değerleri bir sonraki işte okur." });
    } catch (e: any) {
      setDurum({ tur: "hata", m: `Kaydedilmedi: ${e.message}` });
    } finally {
      setKaydediliyor(false);
    }
  }

  const degisti = form && kayitli && JSON.stringify(form) !== JSON.stringify(kayitli);

  return (
    <div>
      <Baslik alt="Model seçimleri, seslendirme, yayın modu ve servis adresleri. Gizli anahtarlar burada değil, .env dosyasındadır.">Ayarlar</Baslik>
      {durum && <Uyari tur={durum.tur}>{durum.m}</Uyari>}
      {form && secenekler && (
        <form onSubmit={kaydet} className="flex flex-col gap-6">
          <section className={kart}>
            <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-800">
              <Simge ad="ayar" className="h-4 w-4 text-amber" /> Model ve yayın seçimleri
            </h2>
            <p className="mb-4 text-sm text-slate-500">Yalnızca şemanın izin verdiği değerler seçilebilir. Araçlar yeni değeri bir sonraki işte okur.</p>
            <div className="grid gap-5 sm:grid-cols-2">
              {SECIMLER.map(([bolum, alan, etiket, s, aciklama]) => (
                <div key={`${bolum}.${alan}`} className="flex flex-col text-sm">
                  <span className="mb-1 font-semibold text-slate-800">{etiket}</span>
                  <Secici
                    name={`${bolum}.${alan}`}
                    deger={form[bolum]?.[alan] ?? ""}
                    degistir={(d) => degistir(bolum, alan, d)}
                    secenekler={secenekler[s].map((d) => ({ deger: d, aciklama: DEGER_ACIKLAMA[`${bolum}.${d}`] ?? DEGER_ACIKLAMA[d] }))}
                    vurgulu={form[bolum]?.[alan] !== kayitli[bolum]?.[alan]}
                  />
                  <span className="mt-1 text-xs text-slate-500">{aciklama}</span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {bolum}.{alan}
                  </span>
                </div>
              ))}
            </div>
          </section>
          <section className={kart}>
            <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-800">
              <Simge ad="sunucu" className="h-4 w-4 text-amber" /> Servis adresleri
            </h2>
            <p className="mb-4 text-sm text-slate-500">Docker ağındaki adresler (ör. http://kurgu:8000). Geçerli bir adres olmalı.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {secenekler.servisler.map((s) => (
                <label key={s} className="flex flex-col text-sm">
                  <span className="mb-1 font-mono text-xs font-semibold text-slate-600">{s}</span>
                  <input
                    name={`servisler.${s}`}
                    value={form.servisler?.[s] ?? ""}
                    onChange={(e) => degistir("servisler", s, e.target.value)}
                    className={`${girdi} font-mono ${form.servisler?.[s] !== kayitli.servisler?.[s] ? "border-amber ring-2 ring-amber/30" : ""}`}
                  />
                </label>
              ))}
            </div>
          </section>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <span className="flex-1 text-sm text-slate-500">{degisti ? "Kaydedilmemiş değişiklikler var (sarı alanlar)." : "Değişiklik yok."}</span>
            <button type="submit" className={dugme} disabled={!degisti || kaydediliyor} data-testid="kaydet">
              <Simge ad="tamam" className="h-4 w-4" />
              {kaydediliyor ? "Kaydediliyor…" : "Kaydet"}
            </button>
            <button
              type="button"
              className={ikincilDugme}
              disabled={!degisti}
              onClick={() => {
                setForm(structuredClone(kayitli));
                setDurum(null);
              }}
            >
              Vazgeç
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
