"use client";

import { useCallback, useEffect, useState } from "react";
import { ClaudeHesabi } from "./ClaudeHesabi";
import { AcilirKart, api, girdi, ikincilDugme, Uyari } from "./ortak";
import { Simge } from "./simgeler";
import { Secici, type Secenek } from "./Secici";

type SaglayiciAdi = "elevenlabs" | "higgsfield";

interface Durum {
  bagli: boolean;
  kaynak: "panel" | "env" | null;
  ipucu: string | null;
  hata?: string;
}

interface Test {
  basarili: boolean;
  mesaj: string;
  tahmini_ucret_usd?: string;
  sesler?: { id: string; ad: string; cinsiyet: "kadin" | "erkek" | null; turkce: boolean }[];
  modeller?: { id: string; ad: string }[];
}

interface Props {
  /** Ayarlar formunun tamamı; ses, model ve "kullan" seçimleri formla birlikte kaydedilir. */
  form: any;
  degistir: (bolum: string, alan: string, deger: unknown) => void;
}

const HESAPLAR = {
  elevenlabs: {
    ad: "ElevenLabs",
    alt: "Ses",
    alanlar: [["anahtar", "API anahtarı"]],
    adres: "https://elevenlabs.io/app/settings/api-keys",
    bolum: "seslendir",
    alan: "saglayici",
    ucretsiz: "edge-tts",
    aciklama: "Kendi ElevenLabs aboneliğinizin karakter kredisini kullanır.",
    donus: "Bağlantı yoksa veya hata olursa ücretsiz sesle devam edilir.",
  },
  higgsfield: {
    ad: "Higgsfield",
    alt: "Video",
    alanlar: [
      ["anahtar_id", "Anahtar kimliği (Key ID)"],
      ["anahtar_gizli", "Gizli anahtar (Key Secret)"],
    ],
    adres: "https://console.higgsfield.ai",
    bolum: "wan_uret",
    alan: "mod",
    ucretsiz: "yerel",
    aciklama: "Higgsfield API bakiyesini kullanır. Higgsfield web sitesi aboneliği API'yi kapsamaz; bakiye konsoldan ayrıca yüklenir.",
    donus: "Bağlantı yoksa veya hata olursa yerel modelle devam edilir.",
  },
} as const;

const HIGGSFIELD_MODELLERI: Secenek[] = [
  { deger: "happy-wan", etiket: "Happy Wan", aciklama: "720p" },
  { deger: "kling-4.5-preview", etiket: "Kling 4.5 Preview", aciklama: "1080p" },
  { deger: "seedance-2.5", etiket: "Seedance 2.5", aciklama: "720p" },
];
const VARSAYILAN_SES_MODELI = "eleven_multilingual_v2";

const etiketSinifi = "mb-1.5 text-sm font-semibold text-slate-800";

function Rozet({ durum, test }: { durum?: Durum; test?: Test }) {
  const [ad, renk] = !durum
    ? ["Denetleniyor…", "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"]
    : durum.hata
      ? ["Servis kapalı", "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30"]
      : !durum.bagli
        ? ["Bağlı değil", "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"]
        : test?.basarili
          ? ["Bağlı", "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30"]
          : test
            ? ["Çalışmıyor", "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30"]
            : ["Anahtar kayıtlı", "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30"];
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${renk}`}>{ad}</span>;
}

function SesSecimleri({ form, degistir, test }: Props & { test?: Test }) {
  const secim = form.seslendir?.elevenlabs ?? {};
  const ata = (alan: string, deger: string) => degistir("seslendir", "elevenlabs", { ...secim, [alan]: deger });
  const sesler = (cinsiyet: "kadin" | "erkek", secili?: string): Secenek[] => {
    const liste = [...(test?.sesler ?? [])].sort((a, b) => Number(b.cinsiyet === cinsiyet) - Number(a.cinsiyet === cinsiyet));
    const s = liste.map((v) => ({
      deger: v.id,
      etiket: v.ad,
      aciklama: [v.cinsiyet === "kadin" ? "Kadın" : v.cinsiyet === "erkek" ? "Erkek" : null, v.turkce ? "Türkçe" : null].filter(Boolean).join(" · ") || undefined,
    }));
    if (secili && !s.some((v) => v.deger === secili)) s.unshift({ deger: secili, etiket: `Kayıtlı ses (${secili})`, aciklama: "Hesaptaki listede yok" });
    return s;
  };
  const model = secim.model ?? VARSAYILAN_SES_MODELI;
  const modeller: Secenek[] = (test?.modeller ?? []).map((m) => ({ deger: m.id, etiket: m.ad }));
  if (!modeller.some((m) => m.deger === model)) modeller.unshift({ deger: model });

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {(
        [
          ["emel_ses_id", "Kadın sesi (Yazgı, Emma, Ava, Emel yerine)", "kadin"],
          ["ahmet_ses_id", "Erkek sesi (Ahmet yerine)", "erkek"],
        ] as const
      ).map(([alan, etiket, cinsiyet]) => (
        <div key={alan} className="flex flex-col">
          <span className={etiketSinifi}>{etiket}</span>
          <Secici
            name={`elevenlabs.${alan}`}
            etiket={etiket}
            deger={secim[alan] ?? ""}
            degistir={(d) => ata(alan, d)}
            secenekler={secim[alan] ? sesler(cinsiyet, secim[alan]) : [{ deger: "", etiket: "Ses seçin" }, ...sesler(cinsiyet)]}
          />
        </div>
      ))}
      <div className="flex flex-col sm:col-span-2">
        <span className={etiketSinifi}>Ses modeli</span>
        <Secici name="elevenlabs.model" etiket="Ses modeli" deger={model} degistir={(d) => ata("model", d)} secenekler={modeller} />
      </div>
    </div>
  );
}

function Hesap({ saglayici, form, degistir }: Props & { saglayici: SaglayiciAdi }) {
  const h = HESAPLAR[saglayici];
  const [durum, setDurum] = useState<Durum>();
  const [test, setTest] = useState<Test>();
  const [girilen, setGirilen] = useState<Record<string, string>>({});
  const [mesgul, setMesgul] = useState<"kaydet" | "test" | "sil" | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [yenile, setYenile] = useState(false);

  const kullaniliyor = form[h.bolum]?.[h.alan] === saglayici;
  const formAcik = durum && !durum.hata && (!durum.bagli || yenile);
  const dolu = h.alanlar.every(([alan]) => girilen[alan]?.trim());

  const dene = useCallback(async () => {
    setMesgul("test");
    setHata(null);
    try {
      setTest(await api<Test>(`/api/baglantilar/${saglayici}/test`, { method: "POST" }));
    } catch (e: any) {
      setTest(undefined);
      setHata(e.message);
    } finally {
      setMesgul(null);
    }
  }, [saglayici]);

  useEffect(() => {
    api<Record<SaglayiciAdi, Durum>>("/api/baglantilar")
      .then((y) => {
        setDurum(y[saglayici]);
        if (y[saglayici].bagli) void dene(); // ses listesi ve güncel durum; üretim yapılmaz
      })
      .catch((e: any) => setHata(e.message));
  }, [saglayici, dene]);

  async function kaydet() {
    if (!dolu || mesgul) return;
    setMesgul("kaydet");
    setHata(null);
    try {
      setDurum(await api<Durum>(`/api/baglantilar/${saglayici}`, { method: "PUT", body: JSON.stringify(girilen) }));
      setGirilen({});
      setYenile(false);
      await dene();
    } catch (e: any) {
      setHata(e.message);
      setMesgul(null);
    }
  }

  async function sil() {
    setMesgul("sil");
    setHata(null);
    try {
      setDurum(await api<Durum>(`/api/baglantilar/${saglayici}`, { method: "DELETE" }));
      setTest(undefined);
      if (kullaniliyor) degistir(h.bolum, h.alan, h.ucretsiz);
    } catch (e: any) {
      setHata(e.message);
    } finally {
      setMesgul(null);
    }
  }

  return (
    <section className="yuzey-alt flex min-w-0 flex-col gap-4 rounded-xl border p-4" data-testid={`hesap-${saglayici}`}>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h3 className="flex min-w-0 items-center gap-2.5 font-bold">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-vurgu/15 text-vurgu">
              <Simge ad={saglayici === "elevenlabs" ? "ses" : "video"} className="h-5 w-5" />
            </span>
            {h.ad} <span className="font-medium text-metin-soluk">· {h.alt}</span>
          </h3>
          <Rozet durum={durum} test={test} />
        </div>
        <p className="mt-1 text-sm text-slate-500">
          {h.aciklama} {h.donus}
        </p>
      </div>

      {(hata || durum?.hata) && <Uyari tur="hata">{hata ?? durum?.hata}</Uyari>}
      {test && mesgul !== "test" && <Uyari tur={test.basarili ? "basari" : "hata"}>{test.mesaj}</Uyari>}

      {formAcik && (
        <div className="grid gap-3">
          {h.alanlar.map(([alan, etiket]) => (
            <label key={alan} className="flex flex-col">
              <span className={etiketSinifi}>{etiket}</span>
              <input
                type="password"
                name={`${saglayici}.${alan}`}
                autoComplete="off"
                spellCheck={false}
                value={girilen[alan] ?? ""}
                onChange={(e) => setGirilen((g) => ({ ...g, [alan]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault(); // dıştaki ayar formu gönderilmesin
                  void kaydet();
                }}
                className={`${girdi} font-mono`}
              />
            </label>
          ))}
          <p className="text-xs text-slate-500">
            Anahtarı{" "}
            <a href={h.adres} target="_blank" rel="noreferrer" className="font-semibold text-lacivert underline">
              {h.ad} hesabınızdan
            </a>{" "}
            alın. Yalnızca bu bilgisayarda saklanır.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2 max-sm:*:flex-1">
        {formAcik && (
          <button type="button" className={ikincilDugme} disabled={!dolu || mesgul !== null} onClick={kaydet}>
            {mesgul === "kaydet" ? "Kaydediliyor…" : "Anahtarı kaydet"}
          </button>
        )}
        {durum?.bagli && (
          <button type="button" className={ikincilDugme} disabled={mesgul !== null} onClick={dene}>
            {mesgul === "test" ? "Deneniyor…" : "Bağlantıyı test et"}
          </button>
        )}
        {durum?.bagli && (
          <button type="button" className={ikincilDugme} disabled={mesgul !== null} onClick={() => setYenile((y) => !y)}>
            {yenile ? "Vazgeç" : "Anahtarı değiştir"}
          </button>
        )}
        {durum?.kaynak === "panel" && (
          <button type="button" className={ikincilDugme} disabled={mesgul !== null} onClick={sil}>
            {mesgul === "sil" ? "Kaldırılıyor…" : "Bağlantıyı kaldır"}
          </button>
        )}
      </div>
      {durum?.bagli && (
        <p className="text-xs text-slate-500">
          Kayıtlı anahtar: <span className="font-mono">{durum.ipucu ?? "gizli"}</span>
          {durum.kaynak === "env" && " (kökteki .env dosyasından; kaldırmak için o dosyayı düzenleyin)"}
        </p>
      )}

      {(durum?.bagli || kullaniliyor) && (
        <div className="grid gap-4 border-t border-slate-200 pt-4 dark:border-slate-700">
          <label className="dokun flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800">
            <input
              type="checkbox"
              name={`${saglayici}.kullan`}
              checked={kullaniliyor}
              onChange={(e) => degistir(h.bolum, h.alan, e.target.checked ? saglayici : h.ucretsiz)}
              className="h-4 w-4 accent-(--ana)"
            />
            Üretimde {h.ad} kullan
          </label>
          {saglayici === "elevenlabs" ? (
            <SesSecimleri form={form} degistir={degistir} test={test} />
          ) : (
            <div className="flex flex-col">
              <span className={etiketSinifi}>Video modeli</span>
              <Secici
                name="higgsfield.model"
                etiket="Video modeli"
                deger={form.wan_uret?.higgsfield?.model ?? "happy-wan"}
                degistir={(d) => degistir("wan_uret", "higgsfield", { model: d })}
                secenekler={HIGGSFIELD_MODELLERI}
              />
              {test?.tahmini_ucret_usd && (
                <p className="mt-1.5 text-xs text-slate-500">Kayıtlı modelde 5 saniyelik sahne: yaklaşık {test.tahmini_ucret_usd.replace(".", ",")} USD.</p>
              )}
            </div>
          )}
          <p className="text-xs text-slate-500">Seçimler sayfanın altındaki Kaydet düğmesiyle kaydedilir.</p>
        </div>
      )}
    </section>
  );
}

/**
 * Ayarlar ekranındaki "Hesap Bağlantıları" bölümü; ayar formunun içinde kullanılır. En üstte ajanların Claude
 * aboneliği (değiştirilebilir), altında isteğe bağlı ElevenLabs ve Higgsfield. Kapalı gelir; ücretli bir hesap
 * kullanılıyorsa açık başlar.
 */
export function HesapBaglantilari({ form, degistir }: Props) {
  const kullanilan = (Object.keys(HESAPLAR) as SaglayiciAdi[]).filter((s) => form[HESAPLAR[s].bolum]?.[HESAPLAR[s].alan] === s);
  return (
    <AcilirKart
      simge="baglanti"
      baslik="Hesap Bağlantıları"
      alt={
        kullanilan.length
          ? `Kullanılan: ${kullanilan.map((s) => HESAPLAR[s].ad).join(", ")}`
          : "Claude aboneliği ve isteğe bağlı ElevenLabs, Higgsfield hesapları. Bağlamazsanız ses ve video ücretsiz seçeneklerle üretilir."
      }
      testid="hesap-baglantilari"
      acik={kullanilan.length > 0}
    >
      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <ClaudeHesabi />
        <Hesap saglayici="elevenlabs" form={form} degistir={degistir} />
        <Hesap saglayici="higgsfield" form={form} degistir={degistir} />
      </div>
    </AcilirKart>
  );
}
