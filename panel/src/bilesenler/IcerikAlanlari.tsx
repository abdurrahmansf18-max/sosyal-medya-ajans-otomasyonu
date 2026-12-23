"use client";

import { useCallback, useEffect, useState } from "react";
import type { AlanKarti, AlanKaydi, AlanlarGorunumu, AlanTaslagi } from "@/lib/alanlar";
import type { KullaniciKaynagi } from "@/lib/kaynaklar";
import { AlanKaynaklari, KAYNAK_KULLANIMI } from "./AlanKaynaklari";
import { api, basariDugme, Bilgi, dugme, ikincilDugme, kart, KartBasligi, Uyari, zaman } from "./ortak";
import { Simge, type SimgeAdi } from "./simgeler";

const AJAN_ADI: Record<string, string> = {
  sef: "Şef",
  konu: "Konu",
  senaryo: "Senaryo",
  dogrulama: "Doğrulama",
  "video-yonetmeni": "Video yönetmeni",
  threejs: "Three.js animasyon",
  yayin: "Paylaşım metni",
  analiz: "Analiz",
};

/** Kartın alanları, ekranda gösterilme sırasıyla: [anahtar, ad, maddeler, maddeleri birleştiren ayraç]. */
const ALANLAR: [string, string, (k: AlanKarti) => string[], string?][] = [
  ["ad", "Ad", (k) => [k.ad]],
  ["aciklama", "Ne üretilir", (k) => [k.aciklama]],
  ["amac", "Amaç", (k) => [k.amac]],
  ["hedef_kitle", "Kime", (k) => (k.hedef_kitle ? [k.hedef_kitle] : [])],
  ["konu_alanlari", "Konu alanları", (k) => k.konu_alanlari.map((a) => (a.aciklama ? `${a.baslik}: ${a.aciklama}` : a.baslik))],
  ["kapsam_disi", "Kapsam dışı", (k) => k.kapsam_disi ?? []],
  ["dogruluk", "Doğruluk ölçütü", (k) => [k.dogruluk]],
  ["gorsel_uslup", "Görsel üslup", (k) => [k.gorsel_uslup]],
  ["anlatim_uslubu", "Anlatım üslubu", (k) => [k.anlatim_uslubu]],
  ["kaynak_kullanimi", "Bilgilerin kaynağı", (k) => [KAYNAK_KULLANIMI[k.kaynak_kullanimi ?? "ikisi"]]],
  ["kaynak_siteleri", "Güvenilir siteler", (k) => k.kaynak_siteleri ?? [], ", "],
  ["kapali", "Kapalı ajanlar", (k) => (k.ekip?.kapali ?? []).map((a) => AJAN_ADI[a] ?? a), ", "],
  ["ek_talimat", "Ajanlara ek talimat", (k) => Object.entries(k.ekip?.ek_talimat ?? {}).map(([a, t]) => `${AJAN_ADI[a] ?? a}: ${t}`)],
  ["yardimci", "Yardımcı ajanlar", (k) => (k.ekip?.yardimci ?? []).map((y) => `${y.aciklama} ${y.talimat}`)],
];

/** Taslağın mevcut karttan farkı (çıkan ve eklenen maddeler); mevcut yoksa (yeni alan) dolu her alan. */
function farklar(t: AlanTaslagi): { ad: string; cikan: string[]; eklenen: string[]; ayrac: string }[] {
  return ALANLAR.flatMap(([, ad, maddeler, ayrac = "\n"]) => {
    const yeni = maddeler(t.kart);
    const eski = t.mevcut ? maddeler(t.mevcut) : [];
    const cikan = eski.filter((m) => !yeni.includes(m));
    const eklenen = yeni.filter((m) => !eski.includes(m));
    return cikan.length || eklenen.length ? [{ ad, cikan, eklenen, ayrac }] : [];
  });
}

function ekipOzeti(k: AlanKarti): string[] {
  const s: string[] = [];
  const kapali = k.ekip?.kapali ?? [];
  if (kapali.length) s.push(`${kapali.map((a) => AJAN_ADI[a] ?? a).join(", ")} kapalı`);
  const ek = Object.keys(k.ekip?.ek_talimat ?? {}).length;
  if (ek) s.push(`${ek} ajana ek talimat`);
  const yardimci = k.ekip?.yardimci?.length ?? 0;
  if (yardimci) s.push(`${yardimci} yardımcı ajan`);
  return s;
}

function Rozet({ simge, children, vurgu = false }: { simge: SimgeAdi; children: React.ReactNode; vurgu?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${vurgu ? "bg-ana text-ana-metin" : "bg-sirada text-metin"}`}
    >
      <Simge ad={simge} className="h-3.5 w-3.5" />
      {children}
    </span>
  );
}

function HesapBilgisi({ kart }: { kart: AlanKarti }) {
  return kart.hesap ? (
    <Bilgi simge="yayin">Onaylanan videolar asıl hesapta paylaşılır.</Bilgi>
  ) : (
    <Bilgi simge="kalkan">Bağlı hesap yok: videolar onaya sunulur ve indirilebilir, paylaşılmaz.</Bilgi>
  );
}

function Taslak({ t, islenen, karar }: { t: AlanTaslagi; islenen: string | null; karar: (k: "onay" | "ret") => void }) {
  const f = farklar(t);
  return (
    <li className="rounded-xl border border-vurgu/40 bg-yuzey-alt p-4" data-testid="alan-taslagi">
      <div className="flex flex-wrap items-center gap-2">
        <Rozet simge="kivilcim" vurgu>
          {t.mevcut ? "Değişiklik" : "Yeni alan"}
        </Rozet>
        <h3 className="font-bold text-metin">{t.kart.ad}</h3>
        {t.mevcut && (
          <span className="text-sm text-metin-soluk">
            sürüm {t.mevcut.surum} → {t.kart.surum}
          </span>
        )}
      </div>
      <p className="mt-2 flex items-start gap-1.5 break-words text-sm text-metin-ikincil">
        <Simge ad="sohbet" className="mt-0.5 h-4 w-4 shrink-0 text-vurgu" />
        <span className="min-w-0">{t.gerekce}</span>
      </p>
      <Bilgi simge="takvim" className="mt-1">
        {zaman(t.zaman)}
      </Bilgi>
      <dl className="mt-3 space-y-2.5">
        {f.map((d) => (
          <div key={d.ad} className="text-sm">
            <dt className="font-semibold text-metin">{d.ad}</dt>
            {d.cikan.length > 0 && (
              <dd className="whitespace-pre-line break-words text-metin-soluk line-through">
                <span className="sr-only">Çıkan: </span>
                {d.cikan.join(d.ayrac)}
              </dd>
            )}
            {d.eklenen.length > 0 && (
              <dd className="whitespace-pre-line break-words text-metin-ikincil">
                {t.mevcut && (
                  <span className="mr-1 font-semibold text-vurgu" aria-label="Eklenen">
                    +
                  </span>
                )}
                {d.eklenen.join(d.ayrac)}
              </dd>
            )}
          </div>
        ))}
      </dl>
      {!(t.kart.hesap ?? t.mevcut?.hesap) && (
        <p className="mt-3 text-sm text-metin-ikincil">
          <Bilgi simge="kalkan">Bu alanın videoları onaya sunulur ama asıl hesapta paylaşılmaz.</Bilgi>
        </p>
      )}
      <p className="mt-3 text-sm text-metin-soluk">Onaylarsanız ajanlar bu kartla çalışır; istediğiniz zaman önceki sürüme dönebilir veya alanı kapatabilirsiniz.</p>
      <div className="mt-3 flex gap-2 max-sm:*:flex-1">
        <button type="button" className={ikincilDugme} disabled={islenen !== null} onClick={() => karar("ret")}>
          <Simge ad="carpi" className="h-4 w-4" />
          Reddet
        </button>
        <button type="button" className={basariDugme} disabled={islenen !== null} onClick={() => karar("onay")}>
          <Simge ad="tamam" className="h-4 w-4" />
          {islenen === t.taslak_id ? "İşleniyor…" : "Onayla"}
        </button>
      </div>
    </li>
  );
}

function Alan({
  a,
  secili,
  islenen,
  islem,
  kaynaklar,
  yukle,
}: {
  a: AlanKaydi;
  secili: boolean;
  islenen: string | null;
  islem: (tur: "sec" | "kapat" | "ac" | "geri") => void;
  kaynaklar: KullaniciKaynagi[] | null;
  yukle: () => Promise<void>;
}) {
  const k = a.kart;
  const acik = a.durum === "acik";
  const ekip = ekipOzeti(k);
  return (
    <li className={`rounded-xl p-4 ${secili ? "bg-vurgu/10 ring-2 ring-vurgu/50" : "bg-yuzey-alt"} ${acik ? "" : "opacity-75"}`} data-testid={`alan-${k.alan_id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold text-metin">{k.ad}</h3>
        {secili && (
          <Rozet simge="tamam" vurgu>
            Şu an bu alanda üretiliyor
          </Rozet>
        )}
        {!acik && <Rozet simge="duraklat">Kapalı</Rozet>}
        {a.ekip_yonetir && <Rozet simge="kalkan">Ekip yönetir</Rozet>}
        <span className="text-xs text-metin-soluk">sürüm {k.surum}</span>
      </div>
      <p className="mt-1.5 break-words text-sm text-metin-ikincil">{k.aciklama}</p>
      <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Konu alanları">
        {k.konu_alanlari.map((ka) => (
          <li key={ka.ad} className="rounded-full bg-sirada px-2.5 py-0.5 text-xs font-semibold text-metin">
            {ka.baslik}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-col gap-1">
        <HesapBilgisi kart={k} />
        {ekip.length > 0 && <Bilgi simge="kisi">{ekip.join(" · ")}</Bilgi>}
      </div>
      <details className="mt-2 text-sm">
        <summary className="dokun cursor-pointer font-semibold text-vurgu">Kartın tamamı</summary>
        <dl className="mt-2 space-y-2">
          {ALANLAR.slice(1).map(([anahtar, ad, maddeler, ayrac = "\n"]) => {
            const d = maddeler(k).join(ayrac);
            return d ? (
              <div key={anahtar}>
                <dt className="font-semibold text-metin">{ad}</dt>
                <dd className="whitespace-pre-line break-words text-metin-ikincil">{d}</dd>
              </div>
            ) : null;
          })}
        </dl>
      </details>
      {kaynaklar && <AlanKaynaklari kart={k} kaynaklar={kaynaklar} degisti={yukle} />}
      {(acik && !secili) || !a.ekip_yonetir || a.onceki_surum ? (
        <div className="mt-3 flex flex-wrap gap-2 max-sm:flex-col">
          {acik && !secili && (
            <button type="button" className={dugme} disabled={islenen !== null} onClick={() => islem("sec")}>
              <Simge ad="klaket" className="h-4 w-4" />
              Bu alanda üret
            </button>
          )}
          {a.onceki_surum && (
            <button type="button" className={ikincilDugme} disabled={islenen !== null} onClick={() => islem("geri")}>
              <Simge ad="yenile" className="h-4 w-4" />
              Önceki sürüme dön ({a.onceki_surum})
            </button>
          )}
          {!a.ekip_yonetir && (
            <button type="button" className={ikincilDugme} disabled={islenen !== null} onClick={() => islem(acik ? "kapat" : "ac")}>
              <Simge ad={acik ? "duraklat" : "calistir"} className="h-4 w-4" />
              {acik ? "Kapat" : "Aç"}
            </button>
          )}
        </div>
      ) : null}
    </li>
  );
}

/**
 * Ayarlar → İçerik alanları: ajansın hangi konuda ürettiği. Yeni alanı şef konuşmada hazırlar; kart kullanıcı burada
 * onaylayınca geçerli olur (sözleşme → "İçerik alanları").
 */
export function IcerikAlanlari({ degisti }: { degisti: () => void }) {
  const [veri, setVeri] = useState<AlanlarGorunumu | null>(null);
  const [kaynaklar, setKaynaklar] = useState<KullaniciKaynagi[] | null>(null);
  const [islenen, setIslenen] = useState<string | null>(null);
  const [durum, setDurum] = useState<{ tur: "basari" | "hata"; m: string } | null>(null);

  const yukle = useCallback(async () => {
    try {
      const [v, k] = await Promise.all([
        api<AlanlarGorunumu>("/api/alanlar"),
        api<{ kaynaklar: KullaniciKaynagi[] }>("/api/kaynaklar").catch(() => null),
      ]);
      setVeri(v);
      setKaynaklar(k?.kaynaklar ?? null);
    } catch (e: any) {
      setDurum({ tur: "hata", m: e.message });
    }
  }, []);

  useEffect(() => {
    yukle();
    window.addEventListener("focus", yukle);
    return () => window.removeEventListener("focus", yukle);
  }, [yukle]);

  async function yap(anahtar: string, yol: string, govde: unknown, basari: string) {
    setIslenen(anahtar);
    setDurum(null);
    try {
      await api(yol, { method: "POST", body: JSON.stringify(govde) });
      setDurum({ tur: "basari", m: basari });
      degisti();
      await yukle();
    } catch (e: any) {
      setDurum({ tur: "hata", m: e.message });
    } finally {
      setIslenen(null);
    }
  }

  const id = (s: string) => encodeURIComponent(s);
  return (
    <section className={kart} aria-labelledby="icerik-alanlari" data-testid="icerik-alanlari">
      <KartBasligi
        simge="katman"
        id="icerik-alanlari"
        alt="Ajansın hangi konuda video ürettiği. Başka bir konu için Sohbet'te şefe ne istediğinizi anlatın; şef kartı hazırlar, siz burada onaylarsınız."
      >
        İçerik alanları
      </KartBasligi>
      {durum && <Uyari tur={durum.tur}>{durum.m}</Uyari>}
      {veri && veri.taslaklar.length > 0 && (
        <ul className="mt-4 space-y-3" aria-label="Onayınızı bekleyen kartlar">
          {veri.taslaklar.map((t) => (
            <Taslak
              key={t.taslak_id}
              t={t}
              islenen={islenen}
              karar={(k) =>
                yap(
                  t.taslak_id,
                  `/api/alanlar/taslaklar/${id(t.taslak_id)}`,
                  { karar: k },
                  k === "onay" ? `${t.kart.ad} kartı onaylandı. Bu alanda üretmek için "Bu alanda üret"e basın veya şefe söyleyin.` : `${t.kart.ad} kartı reddedildi.`,
                )
              }
            />
          ))}
        </ul>
      )}
      {veri && (
        <ul className="mt-4 space-y-3" aria-label="İçerik alanları">
          {veri.alanlar.map((a) => (
            <Alan
              key={a.kart.alan_id}
              a={a}
              secili={veri.secili === a.kart.alan_id}
              islenen={islenen}
              kaynaklar={kaynaklar && kaynaklar.filter((x) => x.icerik_alani === a.kart.alan_id)}
              yukle={yukle}
              islem={(tur) => {
                const k = a.kart;
                if (tur === "sec") yap(k.alan_id, "/api/alanlar/secili", { alan_id: k.alan_id }, `Bundan sonraki videolar ${k.ad} alanında üretilecek.`);
                else if (tur === "geri") yap(k.alan_id, `/api/alanlar/${id(k.alan_id)}/geri-al`, {}, `${k.ad} önceki sürümüne döndü.`);
                else
                  yap(
                    k.alan_id,
                    `/api/alanlar/${id(k.alan_id)}/durum`,
                    { durum: tur === "kapat" ? "kapali" : "acik" },
                    tur === "kapat" ? `${k.ad} kapatıldı.${veri.secili === k.alan_id ? " Videolar yeniden Bilim alanında üretilecek." : ""}` : `${k.ad} açıldı.`,
                  );
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
