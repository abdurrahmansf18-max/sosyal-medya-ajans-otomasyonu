"use client";

import { useEffect, useState } from "react";
import { api, Baslik, dugme, girdi, ikincilDugme, kart, Uyari } from "@/bilesenler/ortak";
import { Secici } from "@/bilesenler/Secici";
import { Simge } from "@/bilesenler/simgeler";
import type { ServisSaglik, SistemOzeti } from "@/lib/sistem";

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

const URETIM_SECIMLERI: [string, string, string, keyof Secenekler, string][] = [
  ["wan_uret", "mod", "Video üretimi (Wan) — mod", "wan_uret_mod", "yerel: ekran kartı · uzak: bulut yedeği · sahte: test"],
  ["wan_uret", "yerel_model", "Video üretimi (Wan) — yerel model", "wan_uret_yerel_model", "Yerel modda kullanılacak model"],
  ["gorsel_uret", "mod", "Görsel üretimi — mod", "gorsel_uret_mod", "yerel · uzak · sahte"],
  ["seslendir", "saglayici", "Seslendirme — sağlayıcı", "seslendir_saglayici", "edge-tts birincil; azure yedek; sahte test için"],
  ["seslendir", "varsayilan_ses", "Seslendirme — varsayılan ses", "seslendir_varsayilan_ses", "emel (kadın) · ahmet (erkek)"],
];

const YAYIN_SECIMLERI: [string, string, string, keyof Secenekler, string][] = [
  ["instagram", "yayin_modu", "Instagram — yayın modu", "instagram_yayin_modu", "gercek: onaylanan video gerçekten paylaşılır · sahte: istek gitmez"],
];

export default function Ayarlar() {
  const [kayitli, setKayitli] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [secenekler, setSecenekler] = useState<Secenekler | null>(null);
  const [saglikMap, setSaglikMap] = useState<Record<string, ServisSaglik>>({});
  const [durum, setDurum] = useState<{ tur: "basari" | "hata"; m: string } | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);

  async function yukle() {
    try {
      const [y, s] = await Promise.all([
        api<{ ayarlar: any; secenekler: Secenekler }>("/api/ayarlar"),
        api<SistemOzeti>("/api/sistem").catch(() => null),
      ]);
      setKayitli(y.ayarlar);
      setForm(structuredClone(y.ayarlar));
      setSecenekler(y.secenekler);
      if (s) setSaglikMap(Object.fromEntries(s.servisler.map((x) => [x.anahtar, x])));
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
  const gercekSecili = form?.instagram?.yayin_modu === "gercek";

  const secimAlani = ([bolum, alan, etiket, s, aciklama]: [string, string, string, keyof Secenekler, string]) => (
    <div key={`${bolum}.${alan}`} className="flex flex-col text-sm">
      <span className="mb-1.5 font-semibold text-slate-800">{etiket}</span>
      <Secici
        name={`${bolum}.${alan}`}
        deger={form[bolum]?.[alan] ?? ""}
        degistir={(d) => degistir(bolum, alan, d)}
        secenekler={secenekler![s].map((d) => ({ deger: d, aciklama: DEGER_ACIKLAMA[`${bolum}.${d}`] ?? DEGER_ACIKLAMA[d] }))}
        vurgulu={form[bolum]?.[alan] !== kayitli[bolum]?.[alan]}
      />
      <span className="mt-1 text-xs text-slate-500">{aciklama}</span>
      <span className="font-mono text-[11px] text-slate-400">
        {bolum}.{alan}
      </span>
    </div>
  );

  return (
    <div className="space-y-6">
      <Baslik alt="Model seçimleri, seslendirme, Instagram yayın modu ve Docker servis adresleri. Gizli anahtarlar burada değil, .env dosyasındadır.">
        Ayarlar
      </Baslik>

      {durum && <Uyari tur={durum.tur}>{durum.m}</Uyari>}

      {form && secenekler && (
        <form onSubmit={kaydet} className="space-y-6">
          {/* Yayın Modu (Kritik güvenlik kontrolü) */}
          <section className={`${kart} ${gercekSecili ? "border-emerald-300 dark:border-emerald-500/40" : ""}`}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Simge ad="kalkan" className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Yayın Güvenliği ve Instagram Modu
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">Onaylanmayan hiçbir video paylaşılmaz; mod değişimi bir sonraki yayın işinde geçerli olur.</p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  gercekSecili
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {gercekSecili ? "CANLI YAYIN AKTİF" : "TEST / SAHTE MOD"}
              </span>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">{YAYIN_SECIMLERI.map(secimAlani)}</div>
          </section>

          {/* Üretim motorları */}
          <section className={kart}>
            <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-slate-900">
              <Simge ad="ayar" className="h-4 w-4 text-amber" />
              Üretim Motorları (Video, Görsel ve Ses)
            </h2>
            <p className="mb-4 text-xs text-slate-500">Yalnızca sözleşme şemasının izin verdiği değerler seçilebilir. Araçlar yeni değeri bir sonraki işte okur.</p>
            <div className="grid gap-5 sm:grid-cols-2">{URETIM_SECIMLERI.map(secimAlani)}</div>
          </section>

          {/* Servis adresleri + anlık sağlık durumu */}
          <section className={kart}>
            <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-slate-900">
              <Simge ad="sunucu" className="h-4 w-4 text-lacivert" />
              Docker Servis Adresleri
            </h2>
            <p className="mb-4 text-xs text-slate-500">Docker ağındaki iç adresler (ör. http://kurgu:8000). Yanındaki nokta servisin anlık erişim durumunu gösterir.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {secenekler.servisler.map((s) => {
                const sag = saglikMap[s];
                return (
                  <label key={s} className="flex flex-col text-sm">
                    <span className="mb-1 flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-slate-600">{s}</span>
                      {sag && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            sag.durum === "ok" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${sag.durum === "ok" ? "bg-emerald-500" : "bg-rose-500"}`} />
                          {sag.durum === "ok" ? `${sag.gecikme_ms}ms` : sag.hata}
                        </span>
                      )}
                    </span>
                    <input
                      name={`servisler.${s}`}
                      value={form.servisler?.[s] ?? ""}
                      onChange={(e) => degistir("servisler", s, e.target.value)}
                      className={`${girdi} font-mono text-xs ${form.servisler?.[s] !== kayitli.servisler?.[s] ? "border-amber ring-2 ring-amber/30" : ""}`}
                    />
                  </label>
                );
              })}
            </div>
          </section>

          {/* Kaydetme çubuğu (yalnızca değişiklik varken sabitlenir) */}
          <div
            className={`yuzey flex flex-wrap items-center gap-3 rounded-2xl border p-3.5 transition ${
              degisti ? "sticky bottom-16 z-10 border-amber/60 shadow-lg lg:bottom-4" : "shadow-xs"
            }`}
          >
            <span className="flex-1 text-xs font-medium text-slate-600">
              {degisti ? "Kaydedilmemiş değişiklikler var (sarı çerçeveli alanlar)." : "Bütün ayarlar güncel."}
            </span>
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
