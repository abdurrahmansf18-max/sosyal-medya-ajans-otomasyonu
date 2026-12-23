"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Gun, GunSaatleri, YayinTakvimiYaniti } from "@/lib/yayin-takvimi";
import { api, dugme, girdi, ikincilDugme, kart, KartBasligi, Uyari } from "./ortak";
import { Simge } from "./simgeler";

const GUNLER: [Gun, string, string][] = [
  ["pazartesi", "Pazartesi", "Pzt"],
  ["sali", "Salı", "Sal"],
  ["carsamba", "Çarşamba", "Çar"],
  ["persembe", "Perşembe", "Per"],
  ["cuma", "Cuma", "Cum"],
  ["cumartesi", "Cumartesi", "Cmt"],
  ["pazar", "Pazar", "Paz"],
];
const HEPSI = GUNLER.map(([g]) => g);
const iki = (n: number) => String(n).padStart(2, "0");
const SAATLER = Array.from({ length: 24 }, (_, i) => iki(i));
const DAKIKALAR = Array.from({ length: 12 }, (_, i) => iki(i * 5));
const KISAYOLLAR: [string, Gun[]][] = [
  ["Her gün", HEPSI],
  ["Hafta içi", HEPSI.slice(0, 5)],
  ["Hafta sonu", HEPSI.slice(5)],
];

/** "23 Aralık Çarşamba 18:30" (İstanbul saati). */
export function gunSaat(iso: string): string {
  const d = new Date(iso);
  const gun = d.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", weekday: "long" });
  return `${gun} ${d.toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" })}`;
}

interface Taslak {
  etkin: boolean;
  gunler: GunSaatleri;
}

/**
 * Otomatik paylaşımın gün ve saatleri (Ayarlar sayfasında; ayarlar.json'dan bağımsız kaydedilir).
 * Kullanıcı şefe söyleyerek de değiştirebilir: pencereye dönünce ve `surum` değişince yeniden okunur
 * (kaydedilmemiş seçimin üstüne yazılmaz).
 */
export function YayinTakvimi({ surum = 0 }: { surum?: number }) {
  const [yanit, setYanit] = useState<YayinTakvimiYaniti | null>(null);
  const [taslak, setTaslak] = useState<Taslak | null>(null);
  const [saat, setSaat] = useState("18:30");
  const [secili, setSecili] = useState<Gun[]>([]);
  const [durum, setDurum] = useState<{ tur: "basari" | "hata"; m: string } | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);

  const kirli = useRef(false);

  const yerlestir = useCallback((y: YayinTakvimiYaniti) => {
    setYanit(y);
    setTaslak({ etkin: y.takvim.etkin, gunler: structuredClone(y.takvim.gunler) });
  }, []);

  useEffect(() => {
    const yukle = () => {
      if (kirli.current) return;
      api<YayinTakvimiYaniti>("/api/yayin-takvimi")
        .then((y) => !kirli.current && yerlestir(y))
        .catch((e: any) => setDurum({ tur: "hata", m: e.message }));
    };
    yukle();
    window.addEventListener("focus", yukle);
    return () => window.removeEventListener("focus", yukle);
  }, [yerlestir, surum]);

  useEffect(() => {
    kirli.current = Boolean(yanit && taslak && JSON.stringify(taslak) !== JSON.stringify({ etkin: yanit.takvim.etkin, gunler: yanit.takvim.gunler }));
  }, [yanit, taslak]);

  if (!yanit || !taslak) return durum ? <Uyari tur="hata">{durum.m}</Uyari> : null;

  const degistir = (t: Taslak) => {
    setTaslak(t);
    setDurum(null);
  };
  const ekle = () => {
    const gunler = { ...taslak.gunler };
    for (const g of secili) gunler[g] = [...new Set([...gunler[g], saat])].sort();
    degistir({ ...taslak, gunler });
    setSecili([]);
  };
  const cikar = (g: Gun, s: string) => degistir({ ...taslak, gunler: { ...taslak.gunler, [g]: taslak.gunler[g].filter((x) => x !== s) } });
  const kaydet = async () => {
    setKaydediliyor(true);
    setDurum(null);
    try {
      const temel = { etkin: yanit.takvim.etkin, gunler: yanit.takvim.gunler };
      kirli.current = false;
      yerlestir(await api<YayinTakvimiYaniti>("/api/yayin-takvimi", { method: "PUT", body: JSON.stringify({ ...taslak, temel }) }));
      setDurum({ tur: "basari", m: "Paylaşım zamanlaması kaydedildi." });
    } catch (e: any) {
      setDurum({ tur: "hata", m: e.message });
    } finally {
      setKaydediliyor(false);
    }
  };

  const { takvim, plan } = yanit;
  const degisti = JSON.stringify(taslak) !== JSON.stringify({ etkin: takvim.etkin, gunler: takvim.gunler });
  const saatSayisi = HEPSI.reduce((n, g) => n + taslak.gunler[g].length, 0);
  const sira = plan?.sira ?? [];

  return (
    <section className={kart} aria-labelledby="takvim-baslik" data-testid="yayin-takvimi">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <KartBasligi
            id="takvim-baslik"
            simge="takvim"
            alt={taslak.etkin ? "Onaylanan videolar seçtiğiniz gün ve saatlerde, her saatte bir tane paylaşılır." : "Kapalı: onaylanan video hemen paylaşılır."}
          >
            Paylaşım Zamanlaması
          </KartBasligi>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={taslak.etkin}
          aria-label="Zamanlanmış paylaşım"
          onClick={() => degistir({ ...taslak, etkin: !taslak.etkin })}
          className="group grid h-11 w-14 shrink-0 place-items-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan"
        >
          {/* Görünen anahtar küçük; dokunulan alan 44 px. */}
          <span className={`relative h-7 w-12 rounded-full transition ${taslak.etkin ? "bg-tamam" : "bg-cizgi-koyu"}`}>
            <span className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-[#fff] shadow transition-transform ${taslak.etkin ? "translate-x-5" : ""}`} />
          </span>
        </button>
      </div>

      {(taslak.etkin || saatSayisi > 0) && (
        <>
          <div className="yuzey-alt mt-4 rounded-xl border p-3">
            <div className="flex flex-wrap items-center gap-2">
              {/* type="time" tarayıcı diline göre 06:30 PM gösterebilir; burada saat hep 24 saatlik biçimdedir. */}
              <span className="flex items-center gap-1 font-semibold">
                <select value={saat.slice(0, 2)} onChange={(e) => setSaat(`${e.target.value}:${saat.slice(3)}`)} aria-label="Saat" name="takvim_saat" className={`${girdi} tabular-nums`}>
                  {SAATLER.map((s) => <option key={s}>{s}</option>)}
                </select>
                :
                <select value={saat.slice(3)} onChange={(e) => setSaat(`${saat.slice(0, 2)}:${e.target.value}`)} aria-label="Dakika" name="takvim_dakika" className={`${girdi} tabular-nums`}>
                  {DAKIKALAR.map((d) => <option key={d}>{d}</option>)}
                </select>
              </span>
              <div className="flex gap-1.5 max-sm:w-full max-sm:gap-1 max-sm:*:min-w-0 max-sm:*:flex-1 max-sm:*:px-0" role="group" aria-label="Günler">
                {GUNLER.map(([g, ad, kisa]) => {
                  const isaretli = secili.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={isaretli}
                      aria-label={ad}
                      onClick={() => setSecili(isaretli ? secili.filter((x) => x !== g) : [...secili, g])}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 ring-inset transition ${
                        isaretli ? "bg-ana text-ana-metin ring-transparent" : "text-metin-ikincil ring-cizgi-koyu hover:bg-yuzey-uzeri"
                      }`}
                    >
                      {kisa}
                    </button>
                  );
                })}
              </div>
              <button type="button" className={`${ikincilDugme} max-sm:w-full sm:ml-auto`} disabled={!secili.length} onClick={ekle}>
                <Simge ad="arti" className="h-4 w-4" />
                Saat ekle
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="text-slate-500">Hızlı seçim:</span>
              {KISAYOLLAR.map(([ad, gunler]) => (
                <button key={ad} type="button" className="font-semibold text-lacivert hover:underline" onClick={() => setSecili(gunler)}>
                  {ad}
                </button>
              ))}
            </div>
          </div>

          <ul className={`mt-4 grid gap-2 lg:grid-cols-7 ${taslak.etkin ? "" : "opacity-50"}`} aria-label="Haftalık paylaşım saatleri">
            {GUNLER.map(([g, ad]) => (
              <li key={g} className="flex items-center gap-2 rounded-xl border border-slate-200 p-2 max-lg:min-h-15 lg:min-h-20 lg:flex-col lg:items-stretch dark:border-slate-700" data-testid={`takvim-${g}`}>
                <span className="w-24 shrink-0 text-xs font-semibold text-slate-500 lg:w-auto lg:text-center">{ad}</span>
                <span className="flex flex-wrap gap-1 lg:flex-col">
                  {taslak.gunler[g].map((s) => (
                    <span key={s} className="flex items-center justify-between gap-1 rounded-lg bg-lacivert/10 px-2 py-1 text-xs font-semibold tabular-nums text-lacivert max-lg:py-0 max-lg:pl-3 max-lg:pr-0 max-lg:text-sm">
                      {s}
                      <button type="button" onClick={() => cikar(g, s)} aria-label={`${ad} ${s} saatini kaldır`} className="grid place-items-center rounded p-0.5 hover:bg-lacivert/15 max-lg:min-w-11">
                        <Simge ad="carpi" className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {!taslak.gunler[g].length && <span className="text-center text-xs text-slate-400">—</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {!taslak.etkin && takvim.etkin && sira.length > 0 && (
        <Uyari tur="uyari">Kapatırsanız sıradaki {sira.length} onaylı video kendiliğinden paylaşılmaz; Videolar ekranından paylaşabilirsiniz.</Uyari>
      )}
      {durum && <Uyari tur={durum.tur}>{durum.m}</Uyari>}

      {degisti && (
        <div className="mt-4 flex items-center justify-end gap-2 max-sm:*:flex-1">
          <button type="button" className={ikincilDugme} onClick={() => { yerlestir(yanit); setDurum(null); }}>
            Vazgeç
          </button>
          <button type="button" className={dugme} disabled={kaydediliyor} onClick={kaydet} data-testid="takvim-kaydet">
            <Simge ad="tamam" className="h-4 w-4" />
            {kaydediliyor ? "Kaydediliyor…" : "Zamanlamayı kaydet"}
          </button>
        </div>
      )}

      {takvim.etkin && !degisti && (
        <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700" data-testid="yayin-sirasi">
          <h3 className="flex items-center gap-2 font-semibold">
            <Simge ad="yayin" className="h-4 w-4 text-vurgu" />
            Sıradaki paylaşımlar
          </h3>
          {!plan ? (
            <p className="mt-1 text-sm text-slate-500">Sıra şu an okunamıyor: {yanit.plan_hatasi}</p>
          ) : sira.length === 0 ? (
            <p className="mt-1 text-sm text-slate-500">
              Sırada onaylı video yok.{plan.sonraki_saat && ` Bir sonraki paylaşım saati: ${gunSaat(plan.sonraki_saat)}.`}
            </p>
          ) : (
            <ol className="mt-2 space-y-1.5 text-sm">
              {sira.slice(0, 5).map((v) => (
                <li key={v.video_id} className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="min-w-0 truncate font-medium text-slate-800">{v.baslik}</span>
                  <span className="text-xs tabular-nums text-slate-500">{v.zaman ? gunSaat(v.zaman) : "—"}</span>
                </li>
              ))}
              {sira.length > 5 && <li className="text-xs text-slate-500">ve {sira.length - 5} video daha</li>}
            </ol>
          )}
        </div>
      )}

      <BildirimIzni />
    </section>
  );
}

/** Paylaşım hatası için tarayıcı bildirimi (panel açıkken); uyarının kendisi her sayfada zaten görünür. */
function BildirimIzni() {
  const [izin, setIzin] = useState<string | null>(null);
  useEffect(() => setIzin("Notification" in window ? Notification.permission : null), []);
  if (izin !== "default") return null;
  return (
    <p className="mt-4 text-xs text-slate-500">
      Bir video paylaşılamazsa panelin üstünde uyarı çıkar.{" "}
      <button type="button" className="font-semibold text-lacivert hover:underline" onClick={async () => setIzin(await Notification.requestPermission())}>
        Masaüstü bildirimi de gönder
      </button>{" "}
      (panel açıkken çalışır).
    </p>
  );
}
