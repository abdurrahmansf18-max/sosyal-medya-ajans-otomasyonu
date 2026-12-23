"use client";

import { useState } from "react";
import type { AlanKarti } from "@/lib/alanlar";
import type { KaynakTuru, KullaniciKaynagi } from "@/lib/kaynaklar";
import { api, Bilgi, dugme, girdi, ikincilDugme, Uyari, zaman } from "./ortak";
import { Simge, type SimgeAdi } from "./simgeler";

export const KAYNAK_KULLANIMI: Record<NonNullable<AlanKarti["kaynak_kullanimi"]>, string> = {
  ikisi: "Önce sizin verdiğiniz kaynaklar; yetmezse ajanlar güvenilir sitelerden toplar.",
  kullanici: "Yalnızca sizin verdiğiniz kaynaklar; ajanlar web'den bilgi toplamaz.",
  ajanlar: "Ajanlar güvenilir sitelerden toplar; buradaki kaynaklar kullanılmaz.",
};

const TUR: Record<KaynakTuru, { ad: string; simge: SimgeAdi }> = {
  metin: { ad: "Metin", simge: "not" },
  pdf: { ad: "PDF", simge: "dosya" },
  baglanti: { ad: "Bağlantı", simge: "baglanti" },
};

function ayrinti(k: KullaniciKaynagi): string {
  if (k.tur === "baglanti" && k.url) {
    try {
      return new URL(k.url).hostname.replace(/^www\./, "");
    } catch {
      return k.url;
    }
  }
  const s: string[] = [];
  if (k.tur === "pdf" && k.sayfa) s.push(`${k.sayfa} sayfa`);
  if (k.karakter) s.push(`${k.karakter.toLocaleString("tr-TR")} karakter${k.kirpildi ? ", baş kısmı alındı" : ""}`);
  return s.join(" · ");
}

function KaynakSatiri({ k, islenen, kaldir }: { k: KullaniciKaynagi; islenen: string | null; kaldir: () => void }) {
  const t = TUR[k.tur];
  const ek = ayrinti(k);
  return (
    <li className="flex items-start gap-3 rounded-xl bg-yuzey p-3" data-testid="kaynak">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-vurgu/15 text-vurgu" title={t.ad}>
        <Simge ad={t.simge} className="h-4.5 w-4.5" />
        <span className="sr-only">{t.ad}</span>
      </span>
      <div className="min-w-0 flex-1">
        <div className="break-words font-semibold text-metin">
          {k.tur === "baglanti" && k.url ? (
            <a href={k.url} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-vurgu/50 underline-offset-2 hover:text-vurgu">
              {k.baslik}
            </a>
          ) : (
            k.baslik
          )}
        </div>
        {k.not && <p className="break-words text-sm text-metin-ikincil">{k.not}</p>}
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {ek && <span className="break-all text-xs text-metin-soluk">{ek}</span>}
          <span className="text-xs text-metin-soluk">{zaman(k.eklenme_zamani)}</span>
          {k.ekleyen === "sef" && <span className="text-xs text-metin-soluk">şefe verdiniz</span>}
          <span className={`text-xs font-semibold ${k.kullanim.sayi ? "text-vurgu" : "text-metin-soluk"}`}>
            {k.kullanim.sayi ? `${k.kullanim.sayi} videoda kullanıldı` : "Henüz kullanılmadı"}
          </span>
        </div>
      </div>
      <button
        type="button"
        className="dokun grid h-9 w-9 shrink-0 place-items-center rounded-lg text-metin-soluk transition hover:bg-yuzey-uzeri hover:text-metin disabled:opacity-50"
        aria-label={`${k.baslik} kaynağını kaldır`}
        title="Kaldır"
        disabled={islenen !== null}
        onClick={kaldir}
      >
        <Simge ad="carpi" className="h-4 w-4" />
      </button>
    </li>
  );
}

/**
 * Bir içerik alanına kullanıcının verdiği kaynaklar (metin, PDF, bağlantı). Konu ajanı bilgileri buradan toplar;
 * dosyanın kendisi saklanmaz, yalnızca metni (sözleşme → "Kaynaklar ve kaynak notu").
 */
export function AlanKaynaklari({ kart, kaynaklar, degisti }: { kart: AlanKarti; kaynaklar: KullaniciKaynagi[]; degisti: () => Promise<void> }) {
  const kullanim = kart.kaynak_kullanimi ?? "ikisi";
  const [form, setForm] = useState(false);
  const [tur, setTur] = useState<KaynakTuru>("metin");
  const [baslik, setBaslik] = useState("");
  const [not, setNot] = useState("");
  const [metin, setMetin] = useState("");
  const [url, setUrl] = useState("");
  const [dosya, setDosya] = useState<File | null>(null);
  const [islenen, setIslenen] = useState<string | null>(null);
  const [durum, setDurum] = useState<{ tur: "basari" | "hata"; m: string } | null>(null);
  const on = `kaynak-${kart.alan_id}`;

  function temizle() {
    setBaslik("");
    setNot("");
    setMetin("");
    setUrl("");
    setDosya(null);
  }

  async function ekle(e: React.FormEvent) {
    e.preventDefault();
    setIslenen("ekle");
    setDurum(null);
    try {
      if (tur === "pdf") {
        if (!dosya) throw new Error("PDF dosyası seçin.");
        const f = new FormData();
        f.set("alan_id", kart.alan_id);
        f.set("baslik", baslik);
        f.set("not", not);
        f.set("dosya", dosya);
        const y = await fetch("/api/kaynaklar", { method: "POST", body: f, cache: "no-store" });
        const g = await y.json().catch(() => ({}));
        if (!y.ok) throw new Error(g?.mesaj ?? `HTTP ${y.status}`);
      } else {
        await api("/api/kaynaklar", {
          method: "POST",
          body: JSON.stringify({ alan_id: kart.alan_id, baslik, not, ...(tur === "baglanti" ? { url: url.trim() } : { metin }) }),
        });
      }
      temizle();
      setForm(false);
      await degisti();
      setDurum({ tur: "basari", m: `Kaynak eklendi. Konu ajanı ${kart.ad} alanındaki sonraki videolarda bilgileri buradan da toplar.` });
    } catch (h: any) {
      setDurum({ tur: "hata", m: h.message });
    } finally {
      setIslenen(null);
    }
  }

  async function kaldir(k: KullaniciKaynagi) {
    if (!window.confirm(`"${k.baslik}" kaynağı kaldırılsın mı? Metni silinir; daha önce üretilen videolar etkilenmez.`)) return;
    setIslenen(k.kaynak_id);
    setDurum(null);
    try {
      await api(`/api/kaynaklar/${encodeURIComponent(k.kaynak_id)}`, { method: "DELETE" });
      await degisti();
      setDurum({ tur: "basari", m: "Kaynak kaldırıldı." });
    } catch (h: any) {
      setDurum({ tur: "hata", m: h.message });
    } finally {
      setIslenen(null);
    }
  }

  return (
    <details className="mt-2 text-sm" open={kullanim === "kullanici" && kaynaklar.length === 0 ? true : undefined} data-testid={`kaynaklar-${kart.alan_id}`}>
      <summary className="dokun cursor-pointer font-semibold text-vurgu">Kaynaklar ({kaynaklar.length})</summary>
      <div className="mt-2 space-y-3">
        <Bilgi simge="ampul" className="items-start">
          {KAYNAK_KULLANIMI[kullanim]}
        </Bilgi>
        {kullanim === "kullanici" && kaynaklar.length === 0 && (
          <Uyari tur="uyari">Bu alanda kaynak yok; kaynak ekleyene kadar bu alanda video üretilemez.</Uyari>
        )}
        {durum && <Uyari tur={durum.tur}>{durum.m}</Uyari>}
        {kaynaklar.length > 0 && (
          <ul className="space-y-2" aria-label={`${kart.ad} kaynakları`}>
            {kaynaklar.map((k) => (
              <KaynakSatiri key={k.kaynak_id} k={k} islenen={islenen} kaldir={() => kaldir(k)} />
            ))}
          </ul>
        )}
        {!form ? (
          <button type="button" className={`${ikincilDugme} max-sm:w-full`} onClick={() => setForm(true)} disabled={islenen !== null}>
            <Simge ad="arti" className="h-4 w-4" />
            Kaynak ekle
          </button>
        ) : (
          <form onSubmit={ekle} className="space-y-3 rounded-xl border border-cizgi-koyu bg-yuzey p-3" aria-label="Kaynak ekle">
            <div className="grid grid-cols-3 gap-1.5 sm:max-w-sm" role="group" aria-label="Kaynak türü">
              {(Object.keys(TUR) as KaynakTuru[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tur === t}
                  onClick={() => setTur(t)}
                  className={`inline-flex min-h-10 items-center justify-center gap-1 rounded-full border px-1 text-sm font-semibold transition sm:gap-1.5 sm:px-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan ${
                    tur === t ? "border-transparent bg-one-cikan text-one-cikan-metin" : "border-cizgi-koyu bg-yuzey text-metin hover:bg-yuzey-uzeri"
                  }`}
                >
                  <Simge ad={TUR[t].simge} className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                  {TUR[t].ad}
                </button>
              ))}
            </div>
            {tur === "metin" && (
              <label className="flex flex-col gap-1.5">
                <span className="font-semibold text-metin">Metin</span>
                <textarea
                  className={`${girdi} min-h-32`}
                  value={metin}
                  onChange={(e) => setMetin(e.target.value)}
                  required
                  maxLength={200_000}
                  placeholder="Ders notu, makale, kendi yazdığınız bilgiler…"
                  name={`${on}-metin`}
                />
              </label>
            )}
            {tur === "pdf" && (
              <label className="flex flex-col gap-1.5">
                <span className="font-semibold text-metin">PDF dosyası</span>
                <span className={`${girdi} flex cursor-pointer items-center gap-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-vurgu`}>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-vurgu/15 px-3 py-1.5 font-semibold text-vurgu">
                    <Simge ad="dosya" className="h-4 w-4" />
                    PDF seç
                  </span>
                  <span className="min-w-0 truncate text-metin-ikincil">{dosya ? dosya.name : "Dosya seçilmedi"}</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    required
                    onChange={(e) => setDosya(e.target.files?.[0] ?? null)}
                    className="sr-only"
                    name={`${on}-dosya`}
                  />
                </span>
                <span className="text-xs text-metin-soluk">En çok 20 MB. Yalnızca metni alınır, dosya saklanmaz; taranmış sayfaların metni okunamaz.</span>
              </label>
            )}
            {tur === "baglanti" && (
              <label className="flex flex-col gap-1.5">
                <span className="font-semibold text-metin">Bağlantı</span>
                <input
                  type="url"
                  className={girdi}
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  required
                  maxLength={500}
                  placeholder="https://…"
                  inputMode="url"
                  name={`${on}-url`}
                />
                <span className="text-xs text-metin-soluk">Ajanlar yalnızca bu sayfanın bulunduğu siteden bilgi okur; görsel veya video indirmez.</span>
              </label>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="font-semibold text-metin">Başlık{tur === "pdf" ? " (isteğe bağlı)" : ""}</span>
                <input
                  className={girdi}
                  value={baslik}
                  onChange={(e) => setBaslik(e.target.value)}
                  required={tur !== "pdf"}
                  maxLength={120}
                  placeholder={tur === "pdf" ? "Boş bırakılırsa dosya adı" : "Kısa bir ad"}
                  name={`${on}-baslik`}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-semibold text-metin">Not (isteğe bağlı)</span>
                <input
                  className={girdi}
                  value={not}
                  onChange={(e) => setNot(e.target.value)}
                  maxLength={300}
                  placeholder="Ajanlar neye dikkat etsin?"
                  name={`${on}-not`}
                />
              </label>
            </div>
            <div className="flex gap-2 max-sm:*:flex-1">
              <button
                type="button"
                className={ikincilDugme}
                disabled={islenen !== null}
                onClick={() => {
                  setForm(false);
                  temizle();
                }}
              >
                Vazgeç
              </button>
              <button type="submit" className={dugme} disabled={islenen !== null}>
                <Simge ad="tamam" className="h-4 w-4" />
                {islenen === "ekle" ? (tur === "pdf" ? "PDF okunuyor…" : "Ekleniyor…") : "Ekle"}
              </button>
            </div>
          </form>
        )}
      </div>
    </details>
  );
}
