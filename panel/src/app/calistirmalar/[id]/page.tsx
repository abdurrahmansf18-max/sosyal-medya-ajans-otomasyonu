"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ADIM_ADI, api, Baslik, DurumRozeti, girdi, Ilerleme, kart, sure, sureSn, TUR_ADI, TurEtiketi, Uyari, zaman } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";
import { akisAc } from "@/lib/akis";
import { adimKaynaklari, kaynak, KAYNAK_RENGI, KAYNAK_TURU_ADI, type Kaynak, type KaynakTuru } from "@/lib/kaynak";
import { gorunurCalistirmaDurumu, type CalistirmaDurumu, type Olay } from "@/lib/tipler";

function KaynakRozeti({ k }: { k: Kaynak }) {
  return (
    <span className={`h-fit w-fit shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${KAYNAK_RENGI[k.tur]}`}>
      {k.ad}
    </span>
  );
}

const OLAY_NOKTASI: Record<string, string> = {
  baslangic: "bg-sky-500",
  adim: "bg-indigo-500",
  ajan_mesaji: "bg-slate-400",
  arac_cagrisi: "bg-amber",
  arac_sonucu: "bg-emerald-500",
  uyari: "bg-orange-500",
  hata: "bg-rose-500",
  bitis: "bg-lacivert",
};

const OLAY_RENGI: Record<string, string> = {
  baslangic: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300",
  adim: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300",
  ajan_mesaji: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  arac_cagrisi: "bg-amber/25 text-amber-900 dark:bg-amber/20 dark:text-amber",
  arac_sonucu: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  uyari: "bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300",
  hata: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300",
  bitis: "bg-lacivert text-white",
};

type TurFiltresi = "hepsi" | "karar" | "hata" | "arac" | "mesaj";

function kararOlayiMi(o: Olay): boolean {
  if (o.veri && typeof o.veri.karar === "string") return true;
  return /karar|TALEP/i.test(o.mesaj);
}

export default function CalistirmaAyrintisi() {
  const { id } = useParams<{ id: string }>();
  const [durum, setDurum] = useState<CalistirmaDurumu | null>(null);
  const [durumHata, setDurumHata] = useState<string | null>(null);
  const [olaylar, setOlaylar] = useState<Olay[]>([]);
  const [akis, setAkis] = useState<"baglaniyor" | "canli" | "bitti" | "kopuk">("baglaniyor");
  const [sonGuncelleme, setSonGuncelleme] = useState<string>("");
  const [suzgec, setSuzgec] = useState<KaynakTuru | "hepsi">("hepsi");
  const [turSuzgec, setTurSuzgec] = useState<TurFiltresi>("hepsi");
  const [seciliAdim, setSeciliAdim] = useState<string | null>(null);
  const [arama, setArama] = useState("");
  const [otoKaydir, setOtoKaydir] = useState(true);
  const [acikVeri, setAcikVeri] = useState<Record<number, boolean>>({});
  const [durduruluyor, setDurduruluyor] = useState(false);
  const [iptalHata, setIptalHata] = useState<string | null>(null);
  const listeRef = useRef<HTMLOListElement>(null);

  async function durdur() {
    setDurduruluyor(true);
    setIptalHata(null);
    try {
      const guncel = await api<CalistirmaDurumu>(`/api/calistirmalar/${encodeURIComponent(id)}/iptal`, { method: "POST" });
      setDurum(guncel);
    } catch (e: any) {
      setIptalHata(e.message);
    } finally {
      setDurduruluyor(false);
    }
  }

  useEffect(() => {
    let iptal = false;
    async function yukle() {
      try {
        const d = await api<CalistirmaDurumu>(`/api/calistirmalar/${encodeURIComponent(id)}`);
        if (!iptal) {
          setDurum(d);
          setDurumHata(null);
          setSonGuncelleme(new Date().toLocaleTimeString("tr-TR"));
        }
      } catch (e: any) {
        if (!iptal) setDurumHata(e.message);
      }
    }
    yukle();
    const t = setInterval(yukle, 2000);
    return () => {
      iptal = true;
      clearInterval(t);
    };
  }, [id]);

  useEffect(() => {
    const es = akisAc(`/api/calistirmalar/${encodeURIComponent(id)}/olaylar`);
    let bitti = false;
    es.onopen = () => {
      setOlaylar([]);
      setAkis("canli");
    };
    es.onmessage = (m) => {
      try {
        const o = JSON.parse(m.data) as Olay;
        setOlaylar((onceki) => [...onceki, o]);
        if (o.tur === "bitis") {
          bitti = true;
          setAkis("bitti");
          es.close();
        }
      } catch {}
    };
    es.onerror = () => {
      if (!bitti) setAkis("kopuk");
    };
    return () => es.close();
  }, [id]);

  useEffect(() => {
    if (!otoKaydir) return;
    const l = listeRef.current;
    if (l) l.scrollTop = l.scrollHeight;
  }, [olaylar.length, otoKaydir]);

  const yurutenler = useMemo(() => adimKaynaklari(olaylar), [olaylar]);
  const sayilar = useMemo(
    () => olaylar.reduce<Record<string, number>>((s, o) => ((s[kaynak(o).tur] = (s[kaynak(o).tur] ?? 0) + 1), s), {}),
    [olaylar],
  );
  const kararSayisi = useMemo(() => olaylar.filter(kararOlayiMi).length, [olaylar]);
  const hataSayisi = useMemo(() => olaylar.filter((o) => o.tur === "hata" || o.tur === "uyari").length, [olaylar]);

  const gorunen = useMemo(() => {
    const q = arama.trim().toLowerCase();
    return olaylar.filter((o) => {
      if (suzgec !== "hepsi" && kaynak(o).tur !== suzgec) return false;
      if (seciliAdim && o.adim !== seciliAdim) return false;
      if (turSuzgec === "karar" && !kararOlayiMi(o)) return false;
      if (turSuzgec === "hata" && o.tur !== "hata" && o.tur !== "uyari") return false;
      if (turSuzgec === "arac" && o.tur !== "arac_cagrisi" && o.tur !== "arac_sonucu") return false;
      if (turSuzgec === "mesaj" && o.tur !== "ajan_mesaji" && o.tur !== "adim") return false;
      if (q) {
        const metin = `${o.mesaj} ${o.tur} ${o.adim ?? ""} ${o.ajan ?? ""} ${o.veri ? JSON.stringify(o.veri) : ""}`.toLowerCase();
        if (!metin.includes(q)) return false;
      }
      return true;
    });
  }, [olaylar, suzgec, seciliAdim, turSuzgec, arama]);

  // Adım süresi şelale grafiği (waterfall) için en uzun adım
  const enUzunAdimSn = useMemo(() => {
    const sureler = (durum?.adimlar ?? []).map((a) => sureSn(a.baslangic, a.bitis) ?? 0);
    return Math.max(1, ...sureler);
  }, [durum]);

  if (durumHata && !durum) {
    return (
      <div>
        <Baslik simge="klaket">Çalıştırma {id}</Baslik>
        <Uyari tur="hata">{durumHata}</Uyari>
        <Link className="dokun text-lacivert underline" href="/calistirmalar">
          ← Çalıştırmalar
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link className="dokun inline-flex items-center gap-1 text-xs font-semibold text-lacivert hover:underline" href="/calistirmalar">
          <Simge ad="ok" className="h-3.5 w-3.5" />
          Çalıştırmalar
        </Link>
        <div className="mt-2">
          <Baslik simge="klaket"
            alt={durum ? `${TUR_ADI[durum.tur] ?? durum.tur} çalıştırması · son güncelleme ${sonGuncelleme}` : "Yükleniyor…"}
            sag={
              <div className="flex flex-wrap items-center gap-2">
                {durum?.durum === "calisiyor" && (
                  <button
                    type="button"
                    onClick={durdur}
                    disabled={durduruluyor}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Simge ad="carpi" className="h-3.5 w-3.5" />
                    {durduruluyor ? "Durduruluyor…" : "Durdur"}
                  </button>
                )}
                {durum?.video_id && (() => {
                  const gorunur = gorunurCalistirmaDurumu(durum);
                  const onayBekliyor = gorunur === "onay_bekliyor";
                  return (
                    <Link
                      className="dokun inline-flex items-center gap-2 rounded-xl border bg-white px-3.5 py-2 text-xs font-semibold text-lacivert shadow-xs transition hover:bg-slate-50"
                      href={onayBekliyor ? "/onay" : `/gecmis?video=${durum.video_id}`}
                    >
                      <Simge ad="video" className="h-4 w-4 text-amber" />
                      {onayBekliyor ? `Onay Ekranında Aç (${durum.video_id})` : `Videolarda Gör (${durum.video_id})`}
                    </Link>
                  );
                })()}
              </div>
            }
          >
            Çalıştırma <span className="font-mono">{id}</span>
          </Baslik>
        </div>
      </div>

      {iptalHata && <Uyari tur="hata">{iptalHata}</Uyari>}

      {durum && (
        <>
          {/* Özet meta bandı */}
          <div className={kart}>
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Durum</div>
                <div className="mt-1.5" data-testid="calistirma-durumu">
                  <DurumRozeti durum={gorunurCalistirmaDurumu(durum)} />
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Tür</div>
                <div className="mt-1.5">
                  <TurEtiketi tur={durum.tur} />
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Başlangıç</div>
                <div className="mt-1.5 text-xs tabular-nums">{zaman(durum.baslangic)}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Bitiş</div>
                <div className="mt-1.5 text-xs tabular-nums">{zaman(durum.bitis)}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Toplam süre</div>
                <div className="mt-1.5 font-mono text-xs font-semibold tabular-nums">{sure(durum.baslangic, durum.bitis)}</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Karar / Uyarı</div>
                <div className="mt-1.5 flex items-center gap-2 text-xs">
                  <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 font-mono font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                    {kararSayisi} karar
                  </span>
                  {hataSayisi > 0 && (
                    <span className="rounded-md bg-rose-50 px-1.5 py-0.5 font-mono font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                      {hataSayisi} uyarı
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <span>Boru Hattı İlerlemesi (Tıklayarak adım olaylarını süzün)</span>
                {seciliAdim && (
                  <button type="button" onClick={() => setSeciliAdim(null)} className="text-lacivert hover:underline">
                    Adım filtresini temizle ({ADIM_ADI[seciliAdim] ?? seciliAdim})
                  </button>
                )}
              </div>
              <Ilerleme adimlar={durum.adimlar} genis />

              {/* Yatay Pipeline Akış Görselleştirici (Temporal / Prefect tarzı) */}
              <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
                {durum.adimlar.map((a, i) => {
                  const k = yurutenler[a.ad];
                  const secili = seciliAdim === a.ad;
                  const n8nMi = k?.tur === "n8n" || ["uretim", "seslendirme", "kurgu", "yayin"].includes(a.ad);
                  return (
                    <button
                      key={`${a.ad}-${i}`}
                      type="button"
                      onClick={() => setSeciliAdim(secili ? null : a.ad)}
                      className={`group flex min-w-[128px] flex-1 flex-col rounded-xl border p-2.5 text-left transition ${
                        secili
                          ? "border-lacivert bg-lacivert/8 ring-2 ring-lacivert/25"
                          : a.durum === "calisiyor"
                            ? "border-amber bg-amber-50/50 dark:bg-amber-500/10"
                            : a.durum === "hata"
                              ? "border-rose-300 bg-rose-50/50 dark:border-rose-500/40 dark:bg-rose-500/10"
                              : "yuzey-alt hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold ${
                            a.durum === "tamamlandi"
                              ? "bg-emerald-500 text-white"
                              : a.durum === "hata"
                                ? "bg-rose-500 text-white"
                                : a.durum === "calisiyor"
                                  ? "animate-pulse bg-amber text-slate-950"
                                  : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-300"
                          }`}
                        >
                          {a.durum === "tamamlandi" ? "✓" : i + 1}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            n8nMi
                              ? "bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-300"
                              : "bg-lacivert/10 text-lacivert"
                          }`}
                        >
                          {n8nMi ? "n8n" : "Claude"}
                        </span>
                      </div>
                      <span className="mt-2 truncate text-xs font-bold text-slate-800">{ADIM_ADI[a.ad] ?? a.ad}</span>
                      <span className="mt-0.5 font-mono text-[10px] text-slate-500">
                        {a.durum === "calisiyor" ? "sürüyor…" : sure(a.baslangic, a.bitis)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {durum.hata && (
            <Uyari tur="hata">
              <strong>Çalıştırma hata ile bitti — {durum.hata.kod}:</strong> {durum.hata.mesaj}
            </Uyari>
          )}

          {/* Adım Ayrıntıları + Süre Şelalesi (Waterfall) */}
          <div className="kart overflow-hidden">
            <div className="flex items-center justify-between border-b px-5 py-3.5">
              <h2 className="font-bold text-slate-900">Adım Ayrıntıları ve Süre Dağılımı</h2>
              <span className="text-xs text-slate-500">{durum.adimlar.length} adım</span>
            </div>
            <div className="overflow-x-auto">
              {/* Telefonda her adım kendi bloğudur: ad ve durum üstte, ayrıntılar altta. */}
              <table className="w-full text-left text-sm max-md:block md:min-w-[780px]">
                <thead className="yuzey-alt border-b max-md:hidden text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="w-12 px-5 py-2.5">#</th>
                    <th className="px-3 py-2.5">Adım</th>
                    <th className="px-3 py-2.5">Durum</th>
                    <th className="px-3 py-2.5">Yürüten</th>
                    <th className="px-3 py-2.5">Başlangıç</th>
                    <th className="w-40 px-3 py-2.5">Süre</th>
                    <th className="px-5 py-2.5">Çıktı / hata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 max-md:block">
                  {durum.adimlar.map((a, i) => {
                    const s = sureSn(a.baslangic, a.bitis);
                    const yuzde = s !== null ? Math.max(6, Math.round((s / enUzunAdimSn) * 100)) : 0;
                    return (
                      <tr
                        key={`${a.ad}-${i}`}
                        className={`align-top max-md:grid max-md:grid-cols-[1.5rem_minmax(0,1fr)_auto] max-md:items-center max-md:gap-x-3 max-md:gap-y-2 max-md:p-4 ${a.durum === "calisiyor" ? "bg-amber-50/40 dark:bg-amber-500/10" : a.durum === "hata" ? "bg-rose-50/40 dark:bg-rose-500/10" : ""}`}
                        data-testid={`adim-${a.ad}`}
                      >
                        <td className="px-5 py-3 max-md:p-0">
                          <span
                            className={`grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${
                              a.durum === "tamamlandi"
                                ? "bg-emerald-500 text-white"
                                : a.durum === "hata"
                                  ? "bg-rose-500 text-white"
                                  : a.durum === "calisiyor"
                                    ? "bg-amber text-slate-950"
                                    : "bg-slate-100 text-slate-400"
                            }`}
                          >
                            {i + 1}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-semibold text-slate-800 max-md:p-0">{ADIM_ADI[a.ad] ?? a.ad}</td>
                        <td className="px-3 py-3 max-md:p-0">
                          <DurumRozeti durum={a.durum} />
                        </td>
                        <td className={`px-3 py-3 max-md:col-span-2 max-md:col-start-2 max-md:p-0 ${yurutenler[a.ad] ? "" : "max-md:hidden"}`} data-testid={`yuruten-${a.ad}`}>
                          {yurutenler[a.ad] ? <KaynakRozeti k={yurutenler[a.ad]} /> : <span className="text-slate-400">—</span>}
                        </td>
                        <td className="px-3 py-3 text-xs tabular-nums text-slate-600 max-md:col-span-2 max-md:col-start-2 max-md:p-0">{zaman(a.baslangic)}</td>
                        <td className="px-3 py-3 max-md:col-span-2 max-md:col-start-2 max-md:p-0">
                          <div className="flex items-center gap-2">
                            <span className="w-16 shrink-0 font-mono text-xs tabular-nums text-slate-600">
                              {a.durum === "calisiyor" ? "sürüyor…" : sure(a.baslangic, a.bitis)}
                            </span>
                            {s !== null && (
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className={`h-full rounded-full ${a.durum === "hata" ? "bg-rose-500" : "bg-lacivert/70 dark:bg-sky-400"}`}
                                  style={{ width: `${yuzde}%` }}
                                />
                              </div>
                            )}
                          </div>
                        </td>
                        <td className={`px-5 py-3 max-md:col-span-2 max-md:col-start-2 max-md:p-0 ${a.cikti || a.hata ? "" : "max-md:hidden"}`}>
                          {a.cikti && <span className="break-all rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">{a.cikti}</span>}
                          {a.hata && (
                            <div className="text-xs text-rose-700 dark:text-rose-300">
                              <strong>{a.hata.kod}:</strong> {a.hata.mesaj}
                            </div>
                          )}
                          {!a.cikti && !a.hata && "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Langfuse / LangSmith tarzı Canlı İzleme & Trace Denetçisi */}
      <div className={kart}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Simge ad="katman" className="h-4 w-4 text-lacivert" />
            Canlı Olay ve İzleme Akışı
          </h2>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              akis === "canli"
                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                : akis === "kopuk"
                  ? "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                  : "bg-slate-100 text-slate-500"
            }`}
            data-testid="akis-durumu"
          >
            {{ baglaniyor: "bağlanıyor…", canli: "● canlı", bitti: "akış bitti", kopuk: "bağlantı koptu, yeniden deneniyor…" }[akis]}
          </span>
          <label className="dokun ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-slate-500">
            <input type="checkbox" checked={otoKaydir} onChange={(e) => setOtoKaydir(e.target.checked)} className="accent-lacivert" />
            Otomatik takip
          </label>
          <span className="font-mono text-xs text-slate-500" data-testid="olay-sayisi">
            {olaylar.length} olay
          </span>
        </div>

        {/* Kaynak & tür süzgeçleri + metin araması */}
        <div className="mb-4 flex flex-col gap-2.5 border-b pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="serit flex flex-wrap gap-1.5 text-xs" role="group" aria-label="Olay kaynağı">
              {(["hepsi", "sef", "alt_ajan", "n8n", "calistirici"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSuzgec(t)}
                  aria-pressed={suzgec === t}
                  data-testid={`suzgec-${t}`}
                  className={`rounded-full px-2.5 py-1 font-semibold ring-1 ring-inset transition ${
                    suzgec === t
                      ? "bg-lacivert text-white ring-lacivert"
                      : "yuzey text-slate-600 ring-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {t === "hepsi" ? "Hepsi" : KAYNAK_TURU_ADI[t]} ({t === "hepsi" ? olaylar.length : (sayilar[t] ?? 0)})
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-60">
              <Simge ad="ara" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={arama}
                onChange={(e) => setArama(e.target.value)}
                placeholder="Olaylarda ara…"
                className={`${girdi} w-full py-1.5 pl-8 text-xs`}
              />
            </div>
          </div>

          <div className="serit flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-semibold text-slate-400">Tür:</span>
            {(
              [
                ["hepsi", "Tümü"],
                ["karar", `Kararlar / Talepler (${kararSayisi})`],
                ["hata", `Hata & Uyarı (${hataSayisi})`],
                ["arac", "Araç çağrıları"],
                ["mesaj", "Ajan & Adım"],
              ] as [TurFiltresi, string][]
            ).map(([k, etiket]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTurSuzgec(k)}
                className={`rounded-lg px-2 py-0.5 font-semibold transition ${
                  turSuzgec === k ? "bg-amber/25 text-amber-900 dark:text-amber" : "text-slate-500 hover:bg-slate-100"
                }`}
              >
                {etiket}
              </button>
            ))}
          </div>
        </div>

        <ol ref={listeRef} className="relative max-h-[34rem] space-y-1 overflow-y-auto pl-7 text-sm">
          {gorunen.map((o, i) => {
            const kararMi = kararOlayiMi(o);
            const veriVar = Boolean(o.veri && Object.keys(o.veri).length > 0);
            const acik = Boolean(acikVeri[i]);
            return (
              <li
                key={i}
                className={`relative rounded-xl px-2.5 py-2 before:absolute before:-left-[1.1rem] before:top-0 before:bottom-0 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700 ${
                  kararMi ? "border border-indigo-200 bg-indigo-50/50 dark:border-indigo-500/30 dark:bg-indigo-500/10" : "hover:bg-slate-50/70"
                }`}
                data-testid="olay"
              >
                <span
                  className={`absolute -left-[1.42rem] top-3.5 z-10 h-3 w-3 rounded-full ring-2 ring-white dark:ring-slate-900 ${OLAY_NOKTASI[o.tur] ?? "bg-slate-400"}`}
                  aria-hidden
                />
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-2.5">
                  <span className="shrink-0 font-mono text-[11px] leading-6 text-slate-400 sm:w-36">{zaman(o.zaman)}</span>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <span className={`h-fit w-fit rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold ${OLAY_RENGI[o.tur] ?? "bg-slate-100"}`}>
                      {o.tur}
                    </span>
                    <span data-testid="olay-kaynagi" className="contents">
                      <KaynakRozeti k={kaynak(o)} />
                    </span>
                    {kararMi && (
                      <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">Karar</span>
                    )}
                    {o.adim && <span className="text-xs font-medium text-slate-500">[{ADIM_ADI[o.adim] ?? o.adim}]</span>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800 sm:text-sm">{o.mesaj}</p>
                    {veriVar && (
                      <div className="mt-1">
                        <button
                          type="button"
                          onClick={() => setAcikVeri((p) => ({ ...p, [i]: !p[i] }))}
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-lacivert hover:underline"
                        >
                          <Simge ad={acik ? "asagi" : "sag"} className="h-3 w-3" />
                          {acik ? "Veriyi gizle" : "JSON detayı"}
                        </button>
                        {acik && (
                          <pre className="mt-1.5 max-h-56 overflow-auto rounded-lg border bg-slate-950 p-2.5 font-mono text-[11px] text-slate-200">
                            {JSON.stringify(o.veri, null, 2)}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
          {gorunen.length === 0 && (
            <li className="py-6 text-center text-slate-500">{olaylar.length ? "Bu filtrelere uyan olay yok." : "Henüz olay yok."}</li>
          )}
        </ol>
      </div>
    </div>
  );
}
