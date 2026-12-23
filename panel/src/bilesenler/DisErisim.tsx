"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { encode } from "uqr";
import type { DisErisimYaniti } from "@/lib/dis-erisim";
import { api, dugme, girdi, ikincilDugme, kart, tehlikeDugme, Uyari } from "./ortak";
import { Simge } from "./simgeler";
import { gunSaat } from "./YayinTakvimi";

const SURELER: [string, number | null][] = [
  ["8 saat", 8],
  ["1 gün", 24],
  ["1 hafta", 168],
  ["Ben kapatana kadar", null],
];
const EN_KISA = 10;

/** Panelin telefondan veya başka yerden açılması: parola, linki açma/kapatma, kare kod (Ayarlar sayfasında). */
export function DisErisim() {
  const [veri, setVeri] = useState<DisErisimYaniti | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [sure, setSure] = useState(1);
  const [parolaAcik, setParolaAcik] = useState(false);

  const yukle = useCallback(
    () =>
      api<DisErisimYaniti>("/api/dis-erisim")
        .then((v) => {
          setVeri(v);
          setHata(null);
        })
        .catch((e: any) => setHata(e.message)),
    [],
  );
  const aciliyor = veri?.durum === "aciliyor";
  useEffect(() => {
    yukle();
    const t = setInterval(yukle, aciliyor ? 2000 : 15_000);
    return () => clearInterval(t);
  }, [yukle, aciliyor]);

  async function yap(yontem: string, yol: string, govde: unknown, tamam?: string): Promise<boolean> {
    setMesgul(true);
    setHata(null);
    setBilgi(null);
    try {
      setVeri(await api<DisErisimYaniti>(yol, { method: yontem, body: JSON.stringify(govde) }));
      if (tamam) setBilgi(tamam);
      return true;
    } catch (e: any) {
      setHata(e.message);
      return false;
    } finally {
      setMesgul(false);
    }
  }

  const kapat = () => {
    if (veri?.disaridan && !window.confirm("Link kapanınca bu cihazın bağlantısı kesilir. Yeniden açmak için bilgisayarın başında olmanız gerekir. Kapatılsın mı?")) return;
    void yap("DELETE", "/api/dis-erisim", {}, "Link kapatıldı.");
  };
  const parolaSor = veri && !veri.disaridan && veri.durum === "kapali" && (!veri.parola_var || parolaAcik);

  return (
    <section className={kart} aria-labelledby="dis-erisim-baslik" data-testid="dis-erisim">
      <h2 id="dis-erisim-baslik" className="flex items-center gap-2 font-semibold text-metin">
        <Simge ad="telefon" className="h-4 w-4 text-vurgu" />
        Dışarıdan Erişim
      </h2>
      <p className="mt-1 text-sm text-metin-ikincil">
        {veri?.disaridan
          ? "Panele şu an dış linkten bağlısınız."
          : veri?.durum === "acik"
            ? "Panel bu linkle her yerden açılır. Açan kişi parolayı girmek zorundadır."
            : "Paneli telefondan veya başka bir yerden açmak için parolalı bir link oluşturur. Siz açana kadar kapalıdır."}
      </p>

      {hata && <Uyari tur="hata">{hata}</Uyari>}
      {veri?.durum === "kapali" && veri.hata && !hata && <Uyari tur="uyari">{veri.hata}</Uyari>}
      {bilgi && !hata && <Uyari tur="basari">{bilgi}</Uyari>}

      {parolaSor && (
        <ParolaFormu
          degistir={veri.parola_var}
          mesgul={mesgul}
          vazgec={() => setParolaAcik(false)}
          kaydet={async (parola) => {
            if (await yap("PUT", "/api/dis-erisim/parola", { parola }, "Parola kaydedildi.")) setParolaAcik(false);
          }}
        />
      )}

      {veri?.durum === "kapali" && !veri.disaridan && veri.parola_var && !parolaAcik && (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex flex-col text-sm">
            <span className="mb-1.5 font-semibold text-metin">Ne kadar açık kalsın?</span>
            <select name="dis_erisim_sure" value={sure} onChange={(e) => setSure(Number(e.target.value))} className={`${girdi} min-h-11`}>
              {SURELER.map(([ad], i) => (
                <option key={ad} value={i}>
                  {ad}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className={`${dugme} min-h-11`} disabled={mesgul} onClick={() => yap("POST", "/api/dis-erisim", { sure_saat: SURELER[sure][1] })} data-testid="link-ac">
            Linki aç
          </button>
          <button type="button" className={`${ikincilDugme} min-h-11`} disabled={mesgul} onClick={() => setParolaAcik(true)}>
            Parolayı değiştir
          </button>
        </div>
      )}

      {aciliyor && (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-metin" role="status">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-canli" aria-hidden />
          Link hazırlanıyor. Bu işlem bir iki dakika sürebilir.
          <button type="button" className={`${ikincilDugme} min-h-11`} disabled={mesgul} onClick={() => yap("DELETE", "/api/dis-erisim", {})}>
            Vazgeç
          </button>
        </div>
      )}

      {veri?.durum === "acik" && veri.adres && (
        <AcikLink adres={veri.adres} kapanis={veri.kapanis} disaridan={veri.disaridan} mesgul={mesgul} kapat={kapat} />
      )}
    </section>
  );
}

function ParolaFormu({ degistir, mesgul, vazgec, kaydet }: { degistir: boolean; mesgul: boolean; vazgec: () => void; kaydet: (p: string) => void }) {
  const [parola, setParola] = useState("");
  const [goster, setGoster] = useState(false);
  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        kaydet(parola);
      }}
    >
      <label htmlFor="dis-erisim-parola" className="mb-1.5 block text-sm font-semibold text-metin">
        {degistir ? "Yeni parola" : "Linki açanların gireceği parola"}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="dis-erisim-parola"
          type={goster ? "text" : "password"}
          autoComplete="new-password"
          minLength={EN_KISA}
          maxLength={128}
          required
          value={parola}
          onChange={(e) => setParola(e.target.value)}
          aria-describedby="dis-erisim-parola-not"
          className={`${girdi} min-h-11 w-full sm:max-w-xs`}
        />
        <button type="button" className={`${ikincilDugme} min-h-11`} aria-pressed={goster} onClick={() => setGoster(!goster)}>
          {goster ? "Gizle" : "Göster"}
        </button>
        <button type="submit" className={`${dugme} min-h-11`} disabled={mesgul || parola.trim().length < EN_KISA} data-testid="parola-kaydet">
          Parolayı kaydet
        </button>
        {degistir && (
          <button type="button" className={`${ikincilDugme} min-h-11`} onClick={vazgec}>
            Vazgeç
          </button>
        )}
      </div>
      <p id="dis-erisim-parola-not" className="mt-2 text-xs text-metin-ikincil">
        En az {EN_KISA} karakter. Bu parolayı bilen kişi video onaylayıp paylaşabilir, bu yüzden başka yerde kullanmadığınız bir parola seçin.
      </p>
    </form>
  );
}

function AcikLink({ adres, kapanis, disaridan, mesgul, kapat }: { adres: string; kapanis?: string; disaridan: boolean; mesgul: boolean; kapat: () => void }) {
  const [kopyalandi, setKopyalandi] = useState(false);
  const paylasilir = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-start">
      {!disaridan && <KareKod metin={adres} />}
      <div className="min-w-0 flex-1 space-y-3">
        <a href={adres} target="_blank" rel="noreferrer" className="block break-all text-base font-semibold text-vurgu underline underline-offset-4" data-testid="dis-link">
          {adres}
        </a>
        <p className="text-sm text-metin-ikincil">
          {kapanis ? `${gunSaat(kapanis)} kendiliğinden kapanır.` : "Siz kapatana kadar açık kalır."} Bilgisayar kapanırsa link de kapanır; yeniden açınca adres değişir.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`${dugme} min-h-11`}
            onClick={async () => {
              await navigator.clipboard.writeText(adres);
              setKopyalandi(true);
              setTimeout(() => setKopyalandi(false), 2000);
            }}
          >
            <Simge ad={kopyalandi ? "tamam" : "kopyala"} className="h-4 w-4" />
            {kopyalandi ? "Kopyalandı" : "Linki kopyala"}
          </button>
          {paylasilir && (
            <button type="button" className={`${ikincilDugme} min-h-11`} onClick={() => navigator.share({ url: adres }).catch(() => {})}>
              Paylaş
            </button>
          )}
          {disaridan && (
            <form method="post" action="/__kapi/cikis">
              <button type="submit" className={`${ikincilDugme} min-h-11`}>
                Bu cihazdan çık
              </button>
            </form>
          )}
          <button type="button" className={`${tehlikeDugme} min-h-11`} disabled={mesgul} onClick={kapat} data-testid="link-kapat">
            Linki kapat
          </button>
        </div>
      </div>
    </div>
  );
}

/** Telefon kamerasıyla okutulur. Okunabilsin diye her temada beyaz zemine siyahtır. */
function KareKod({ metin }: { metin: string }) {
  const { boyut, yol } = useMemo(() => {
    const { size, data } = encode(metin, { border: 3 });
    return { boyut: size, yol: data.flatMap((satir, y) => satir.map((dolu, x) => (dolu ? `M${x} ${y}h1v1h-1z` : ""))).join("") };
  }, [metin]);
  return (
    <svg viewBox={`0 0 ${boyut} ${boyut}`} className="h-44 w-44 shrink-0 rounded-xl" role="img" aria-label="Linkin kare kodu; telefonun kamerasıyla okutun" shapeRendering="crispEdges">
      <path fill="#fff" d={`M0 0h${boyut}v${boyut}H0z`} />
      <path fill="#000" d={yol} />
    </svg>
  );
}
