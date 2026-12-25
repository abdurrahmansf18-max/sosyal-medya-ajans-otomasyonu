"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Simge, type SimgeAdi } from "./simgeler";

export interface Secenek {
  deger: string;
  etiket?: string;
  aciklama?: string;
  /** Sağda küçük bilgi, ör. "2 video". */
  rozet?: string;
  /** Aynı grubu taşıyan ardışık seçenekler bir başlığın altında durur. */
  grup?: string;
}

const iki = (n: number) => String(n).padStart(2, "0");
export const SAATLER = Array.from({ length: 24 }, (_, i) => iki(i));
export const DAKIKALAR = Array.from({ length: 12 }, (_, i) => iki(i * 5));

/** Arama ve harfle atlama için: büyük/küçük harf ve Türkçe işaretler fark etmez ("carsamba" = "Çarşamba"). */
export const sade = (s: string) =>
  s.toLocaleLowerCase("tr-TR").replaceAll("ı", "i").normalize("NFD").replace(/\p{M}/gu, "");

const yazi = (s: Secenek) => s.etiket ?? s.deger;

const tetikSinifi = (acik: boolean, vurgulu: boolean) =>
  `group/tetik flex items-center justify-between gap-2 rounded-xl border bg-yuzey px-3 py-2 text-left text-sm text-metin shadow-xs transition hover:bg-yuzey-uzeri focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-one-cikan sahne:bg-yuzey/70 ${
    vurgulu ? "border-ana ring-2 ring-ana/30" : acik ? "border-vurgu ring-2 ring-vurgu/25" : "border-cizgi-koyu"
  }`;

function Ok({ acik }: { acik: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 text-metin-soluk transition group-hover/tetik:text-metin ${acik ? "rotate-180" : ""}`} aria-hidden>
      <path d="M5 7l5 6 5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Açılan pano: geniş ekranda düğmenin altında (altta yer yoksa üstünde), telefonda alttan açılan sayfa.
 * Sayfanın gövdesine taşınır; kart, katlanan bölüm veya kayan liste onu kesmez, ekranın kenarından taşmaz.
 * ---------------------------------------------------------------------------------------------- */

function AcilirPano({
  tetik,
  etiket,
  enAz,
  kapat,
  diyalog = false,
  children,
}: {
  tetik: RefObject<HTMLButtonElement | null>;
  etiket: string;
  enAz: number;
  kapat: (odakGeri: boolean) => void;
  /** İçinde birden çok liste varsa (saat ve dakika) pano bir iletişim penceresidir. */
  diyalog?: boolean;
  children: ReactNode;
}) {
  const pano = useRef<HTMLDivElement>(null);
  const [telefon] = useState(() => window.matchMedia("(max-width: 639px)").matches);
  const [stil, setStil] = useState<CSSProperties>({ position: "fixed", top: 0, left: 0, visibility: "hidden" });
  const [yon, setYon] = useState<"asagi" | "yukari">("asagi");

  useLayoutEffect(() => {
    if (telefon) return;
    const yerlestir = (e?: Event) => {
      const t = tetik.current;
      const p = pano.current;
      if (!t || !p || (e?.target instanceof Node && p.contains(e.target))) return;
      const r = t.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      if (r.bottom < 0 || r.top > vh) return kapat(false);
      const en = Math.min(Math.max(r.width, enAz), vw - 16);
      const sol = Math.min(Math.max(8, r.left), vw - 8 - en);
      const alt = vh - r.bottom - 14;
      const ust = r.top - 14;
      const dogal = p.scrollHeight;
      const asagi = alt >= Math.min(dogal, 288) || alt >= ust;
      const boy = Math.max(120, Math.min(dogal, asagi ? alt : ust, 416));
      setYon(asagi ? "asagi" : "yukari");
      setStil({ position: "fixed", left: sol, width: en, maxHeight: boy, ...(asagi ? { top: r.bottom + 6 } : { bottom: vh - r.top + 6 }) });
    };
    yerlestir();
    window.addEventListener("resize", yerlestir);
    window.addEventListener("scroll", yerlestir, true);
    return () => {
      window.removeEventListener("resize", yerlestir);
      window.removeEventListener("scroll", yerlestir, true);
    };
  }, [telefon, tetik, enAz, kapat]);

  // İlk odak: arama kutusu ya da seçili satırın olduğu liste. Telefonda klavye açılmasın diye pano.
  // Bir sonraki karede, çünkü yerleşene kadar pano gizlidir ve gizli öğe odak almaz.
  useEffect(() => {
    const r = requestAnimationFrame(() => {
      const p = pano.current;
      (telefon ? p : p?.querySelector<HTMLElement>("[data-ilk-odak]"))?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(r);
  }, [telefon]);

  useEffect(() => {
    const disari = (e: PointerEvent) => {
      const h = e.target as Node;
      if (!pano.current?.contains(h) && !tetik.current?.contains(h)) kapat(false);
    };
    document.addEventListener("pointerdown", disari, true);
    return () => document.removeEventListener("pointerdown", disari, true);
  }, [tetik, kapat]);

  // Tab panonun içinde dolaşır; son öğeden ileri (ilkinden geri) gidince pano kapanır, odak düğmeye döner.
  const tus = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      kapat(true);
      return;
    }
    if (e.key !== "Tab") return;
    const odaklar = [...(pano.current?.querySelectorAll<HTMLElement>("[data-odak]") ?? [])];
    const i = odaklar.indexOf(document.activeElement as HTMLElement);
    const sonraki = i < 0 ? 0 : i + (e.shiftKey ? -1 : 1);
    e.preventDefault();
    if (sonraki < 0 || sonraki >= odaklar.length) kapat(true);
    else odaklar[sonraki].focus({ preventScroll: true });
  };

  if (telefon) {
    return createPortal(
      <div className="fixed inset-0 z-50 flex flex-col justify-end" onKeyDown={tus}>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Kapat"
          className="acilir-perde absolute inset-0 touch-none bg-slate-950/55 backdrop-blur-[2px]"
          onClick={() => kapat(true)}
        />
        <div
          ref={pano}
          role="dialog"
          aria-modal="true"
          aria-label={etiket}
          tabIndex={-1}
          className="acilir-sayfa relative flex max-h-[min(36rem,82svh)] flex-col rounded-t-3xl border-t border-cizgi bg-yuzey pb-[max(0.75rem,env(safe-area-inset-bottom))] text-metin shadow-[0_-20px_50px_-20px_var(--golge)] outline-none"
        >
          <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-cizgi-koyu" aria-hidden />
          <div className="flex shrink-0 items-center justify-between gap-3 py-1 pl-5 pr-2">
            <span className="font-baslik text-base font-semibold">{etiket}</span>
            <button type="button" data-odak onClick={() => kapat(true)} aria-label="Kapat" className="grid min-w-11 place-items-center rounded-full text-metin-ikincil hover:bg-yuzey-uzeri">
              <Simge ad="carpi" className="h-4 w-4" />
            </button>
          </div>
          <div data-kaydir className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-1">
            {children}
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      ref={pano}
      data-kaydir
      data-yon={yon}
      role={diyalog ? "dialog" : undefined}
      aria-label={diyalog ? etiket : undefined}
      style={stil}
      onKeyDown={tus}
      className="acilir-pano z-50 overflow-y-auto overscroll-contain rounded-2xl border border-cizgi bg-yuzey p-1.5 text-metin shadow-[0_22px_50px_-18px_var(--golge),0_2px_6px_-2px_rgb(0_0_0/0.12)] [scrollbar-width:thin] sahne:border-(--kart-kenar) sahne:bg-yuzey/90 sahne:backdrop-blur-xl"
    >
      {children}
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------------------------------------
 * Klavye: oklar, Home/End, PageUp/PageDown, Enter/Boşluk, harf yazınca o harfle başlayan seçenek.
 * sutun > 1 ise ızgara: sağ/sol yan yana, yukarı/aşağı satır satır.
 * ---------------------------------------------------------------------------------------------- */

function useHarfleAtla(metinler: string[]) {
  const tampon = useRef({ metin: "", zaman: 0 });
  return {
    taze: () => Date.now() - tampon.current.zaman < 700,
    /** Yazılan harfe uyan seçeneğin sırası; yoksa -1. Aynı harfe tekrar basmak sıradakine geçer. */
    bul: (harf: string, imlec: number) => {
      const b = tampon.current;
      b.metin = (Date.now() - b.zaman < 700 ? b.metin : "") + sade(harf);
      b.zaman = Date.now();
      const ara = (bas: number) => metinler.findIndex((m, i) => i >= bas && m.startsWith(b.metin));
      const i = ara(b.metin.length === 1 ? imlec + 1 : imlec);
      return i >= 0 ? i : ara(0);
    },
  };
}

const harfMi = (e: KeyboardEvent) => e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;

function useGezinme(metinler: string[], sutun: number, sec: (i: number) => void, baslangic: number) {
  const n = metinler.length;
  const [imlec, setImlec] = useState(baslangic);
  const harf = useHarfleAtla(metinler);
  /** `liste`: odak listedeyse true; arama kutusundaysa false (harfler kutuya yazılır). */
  const tus = (e: KeyboardEvent, liste = true) => {
    const git = (i: number) => {
      e.preventDefault();
      setImlec(Math.max(0, Math.min(n - 1, i)));
    };
    switch (e.key) {
      case "ArrowDown": return git(imlec + sutun);
      case "ArrowUp": return git(imlec - sutun);
      case "ArrowRight": return sutun > 1 ? git(imlec + 1) : undefined;
      case "ArrowLeft": return sutun > 1 ? git(imlec - 1) : undefined;
      case "PageDown": return git(imlec + sutun * 5);
      case "PageUp": return git(imlec - sutun * 5);
      case "Home": return liste ? git(0) : undefined;
      case "End": return liste ? git(n - 1) : undefined;
      case "Enter":
        e.preventDefault();
        if (n) sec(imlec);
        return;
      case " ":
        if (!liste) return;
        e.preventDefault();
        if (harf.taze()) {
          const i = harf.bul(" ", imlec);
          if (i >= 0) setImlec(i);
        } else if (n) sec(imlec);
        return;
    }
    if (!liste || !harfMi(e)) return;
    e.preventDefault();
    const i = harf.bul(e.key, imlec);
    if (i >= 0) setImlec(i);
  };
  return { imlec, setImlec, tus };
}

/** Açık listede seçili/gezilen satırı görünür tut (sayfayı kaydırmadan, yalnızca panonun içini). */
function gorunurYap(oge: HTMLElement | null) {
  const kutu = oge?.closest<HTMLElement>("[data-kaydir]");
  if (!oge || !kutu) return;
  const a = oge.getBoundingClientRect();
  const k = kutu.getBoundingClientRect();
  const ust = k.top + (kutu.querySelector<HTMLElement>("[data-yapiskan]")?.offsetHeight ?? 0) + 4;
  if (a.top < ust) kutu.scrollTop -= ust - a.top;
  else if (a.bottom > k.bottom - 4) kutu.scrollTop += a.bottom - k.bottom + 4;
}

function SecenekListesi({
  id,
  etiket,
  secenekler,
  deger,
  imlec,
  setImlec,
  sec,
  sutun = 1,
  tus,
  isaretli,
  ilkOdak = false,
}: {
  id: string;
  etiket: string;
  secenekler: Secenek[];
  deger: string;
  imlec: number;
  setImlec: (i: number) => void;
  sec: (i: number) => void;
  sutun?: number;
  /** Liste odak alacaksa klavye olayları; arama kutusu varsa verilmez (olayları kutu alır). */
  tus?: (e: KeyboardEvent) => void;
  /** Küçük noktayla işaretlenecek seçenekler; dönen metin ekran okuyucuya da söylenir. */
  isaretli?: (s: Secenek) => string | undefined;
  ilkOdak?: boolean;
}) {
  // Bir sonraki karede: pano yerine oturup yüksekliği belli olduktan sonra.
  useEffect(() => {
    const r = requestAnimationFrame(() => gorunurYap(document.getElementById(`${id}-${imlec}`)));
    return () => cancelAnimationFrame(r);
  }, [id, imlec]);

  const izgara = sutun > 1;
  const secenek = (s: Secenek, i: number) => {
    const seciliMi = s.deger === deger;
    const not = isaretli?.(s);
    return (
      <div
        key={s.deger}
        id={`${id}-${i}`}
        role="option"
        aria-selected={seciliMi}
        aria-label={not ? `${yazi(s)}, ${not}` : undefined}
        title={not}
        onPointerMove={() => imlec !== i && setImlec(i)}
        onClick={() => sec(i)}
        className={
          izgara
            ? `relative flex cursor-pointer select-none items-center justify-center rounded-lg px-1 py-2 text-sm font-semibold tabular-nums transition ${
                seciliMi ? "parlak" : i === imlec ? "bg-yuzey-uzeri text-metin ring-1 ring-cizgi-koyu" : "text-metin-ikincil"
              }`
            : `flex cursor-pointer select-none items-start gap-2.5 rounded-xl px-3 py-2 text-sm transition ${i === imlec ? "bg-yuzey-uzeri" : ""} ${
                seciliMi ? "font-semibold text-vurgu" : "text-metin"
              }`
        }
      >
        {izgara ? (
          <>
            {yazi(s)}
            {not && <span className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${seciliMi ? "bg-ana-metin" : "bg-vurgu"}`} aria-hidden />}
          </>
        ) : (
          <>
            <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center ${seciliMi ? "text-vurgu" : "text-transparent"}`}>
              <Simge ad="tamam" className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{yazi(s)}</span>
              {s.aciklama && <span className="block text-xs font-normal text-metin-soluk">{s.aciklama}</span>}
            </span>
            {s.rozet && (
              <span className="mt-0.5 shrink-0 rounded-full bg-yuzey-alt px-2 py-0.5 text-xs font-medium tabular-nums text-metin-ikincil ring-1 ring-cizgi">{s.rozet}</span>
            )}
          </>
        )}
      </div>
    );
  };

  // Ardışık aynı grup adları tek başlığın altında toplanır.
  const parcalar: { grup?: string; ogeler: [Secenek, number][] }[] = [];
  secenekler.forEach((s, i) => {
    const son = parcalar.at(-1);
    if (son && son.grup === s.grup) son.ogeler.push([s, i]);
    else parcalar.push({ grup: s.grup, ogeler: [[s, i]] });
  });

  return (
    <div
      role="listbox"
      id={id}
      aria-label={etiket}
      tabIndex={tus ? 0 : -1}
      data-odak={tus ? "" : undefined}
      data-ilk-odak={ilkOdak && tus ? "" : undefined}
      aria-activedescendant={secenekler.length ? `${id}-${imlec}` : undefined}
      onKeyDown={tus}
      className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-vurgu/40"
    >
      {parcalar.map((p, k) =>
        p.grup ? (
          <div key={k} role="group" aria-labelledby={`${id}-g${k}`} className={k ? "mt-1 border-t border-cizgi pt-1" : ""}>
            <div id={`${id}-g${k}`} className="px-3 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-metin-soluk">
              {p.grup}
            </div>
            {p.ogeler.map(([s, i]) => secenek(s, i))}
          </div>
        ) : (
          <div key={k} role="presentation" className={izgara ? "grid gap-1" : ""} style={izgara ? { gridTemplateColumns: `repeat(${sutun}, minmax(0, 1fr))` } : undefined}>
            {p.ogeler.map(([s, i]) => secenek(s, i))}
          </div>
        ),
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Secici: tarayıcının kendi açılır listesi yerine, panelin tasarımına uyan seçim kutusu.
 * Aynı değer gizli bir <select name=...> ile de tutulur (form adı ve otomatik testler).
 * Değer seçeneklerde yoksa "Seçim yapın" görünür; kullanıcı seçene kadar değer değişmez.
 * 8'den çok seçenekte üstte arama kutusu çıkar. Kapalıyken harf yazmak da o seçeneğe geçer.
 * ---------------------------------------------------------------------------------------------- */

export function Secici({
  name,
  deger,
  secenekler,
  degistir,
  vurgulu = false,
  etiket,
  simge,
  sutun = 1,
  ara,
  className = "w-full",
}: {
  name: string;
  deger: string;
  secenekler: Secenek[];
  degistir: (yeni: string) => void;
  /** Kaydedilmemiş değişiklik: kenar ana renkte. */
  vurgulu?: boolean;
  /** Ekran okuyucu ve telefonda açılan sayfanın başlığı (ör. "Analiz sıklığı"). */
  etiket?: string;
  simge?: SimgeAdi;
  /** 1'den büyükse seçenekler yan yana ızgara olur (kısa seçenekler için). */
  sutun?: number;
  /** Arama kutusu; verilmezse 8'den çok seçenekte kendiliğinden çıkar. */
  ara?: boolean;
  /** Kutunun eni; varsayılan tam en. */
  className?: string;
}) {
  const [acik, setAcik] = useState(false);
  const tetik = useRef<HTMLButtonElement>(null);
  const listeId = useId();
  const secili = secenekler.find((s) => s.deger === deger);
  const harf = useHarfleAtla(secenekler.map((s) => sade(yazi(s))));

  const kapat = useCallback((odakGeri: boolean) => {
    setAcik(false);
    if (odakGeri) tetik.current?.focus({ preventScroll: true });
  }, []);

  const tusKapali = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || (e.key === " " && !harf.taze())) {
      e.preventDefault();
      setAcik(true);
    } else if (harfMi(e) || e.key === " ") {
      e.preventDefault();
      const i = harf.bul(e.key, secenekler.findIndex((s) => s.deger === deger));
      if (i >= 0) degistir(secenekler[i].deger);
    }
  };

  return (
    <div className={`relative ${className}`}>
      <select name={name} value={deger} onChange={(e) => degistir(e.target.value)} className="sr-only" tabIndex={-1} aria-hidden>
        {!secili && <option value={deger}>Seçim yapın</option>}
        {secenekler.map((s) => (
          <option key={s.deger} value={s.deger}>
            {yazi(s)}
          </option>
        ))}
      </select>
      <button
        ref={tetik}
        type="button"
        onClick={() => setAcik(!acik)}
        onKeyDown={tusKapali}
        aria-haspopup="listbox"
        aria-expanded={acik}
        aria-controls={acik ? listeId : undefined}
        aria-label={etiket ? `${etiket}: ${secili ? yazi(secili) : "seçim yapın"}` : undefined}
        data-testid={`secici-${name}`}
        className={`w-full ${tetikSinifi(acik, vurgulu)}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {simge && <Simge ad={simge} className="h-4 w-4 shrink-0 text-vurgu" />}
          <span className={`truncate font-medium ${secili ? "" : "text-metin-soluk"}`}>{secili ? yazi(secili) : "Seçim yapın"}</span>
        </span>
        <Ok acik={acik} />
      </button>
      {acik && (
        <SeciciPanosu
          id={listeId}
          ad={etiket ?? "Seçim"}
          tetik={tetik}
          secenekler={secenekler}
          deger={deger}
          sutun={sutun}
          ara={ara ?? (secenekler.length > 8 && sutun === 1)}
          sec={(d) => {
            degistir(d);
            kapat(true);
          }}
          kapat={kapat}
        />
      )}
    </div>
  );
}

function SeciciPanosu({
  id,
  ad,
  tetik,
  secenekler,
  deger,
  sutun,
  ara,
  sec,
  kapat,
}: {
  id: string;
  ad: string;
  tetik: RefObject<HTMLButtonElement | null>;
  secenekler: Secenek[];
  deger: string;
  sutun: number;
  ara: boolean;
  sec: (d: string) => void;
  kapat: (odakGeri: boolean) => void;
}) {
  const [sorgu, setSorgu] = useState("");
  const gorunen = sorgu ? secenekler.filter((s) => sade(`${yazi(s)} ${s.aciklama ?? ""} ${s.grup ?? ""}`).includes(sade(sorgu.trim()))) : secenekler;
  const g = useGezinme(
    gorunen.map((s) => sade(yazi(s))),
    sutun,
    (i) => sec(gorunen[i].deger),
    Math.max(0, secenekler.findIndex((s) => s.deger === deger)),
  );

  return (
    <AcilirPano tetik={tetik} etiket={ad} enAz={(sutun > 1 ? 17 : secenekler.some((s) => s.aciklama || s.rozet) ? 21 : 15) * 16} kapat={kapat}>
      {ara && (
        <label
          data-yapiskan
          className="sticky top-0 z-10 -mx-1.5 -mt-1.5 mb-1.5 flex items-center gap-2 border-b border-cizgi bg-yuzey px-3.5 py-2.5 max-sm:mx-0 max-sm:mt-0 max-sm:rounded-xl max-sm:border max-sm:py-0"
        >
          <Simge ad="ara" className="h-4 w-4 shrink-0 text-metin-soluk" />
          <input
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={id}
            aria-autocomplete="list"
            aria-activedescendant={gorunen.length ? `${id}-${g.imlec}` : undefined}
            aria-label={`${ad} içinde ara`}
            placeholder="Ara…"
            value={sorgu}
            onChange={(e) => {
              setSorgu(e.target.value);
              g.setImlec(0);
            }}
            onKeyDown={(e) => g.tus(e, false)}
            data-odak
            data-ilk-odak
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-sm text-metin outline-none placeholder:text-metin-soluk"
          />
        </label>
      )}
      <SecenekListesi
        id={id}
        etiket={ad}
        secenekler={gorunen}
        deger={deger}
        imlec={g.imlec}
        setImlec={g.setImlec}
        sec={(i) => sec(gorunen[i].deger)}
        sutun={sutun}
        tus={ara ? undefined : (e) => g.tus(e)}
        ilkOdak={!ara}
      />
      {!gorunen.length && <p className="px-3 py-4 text-center text-sm text-metin-soluk">“{sorgu.trim()}” ile eşleşen seçenek yok.</p>}
    </AcilirPano>
  );
}

/* ------------------------------------------------------------------------------------------------
 * SaatSecici: "12:00" gibi tek bir düğme. Açılınca üstte 24 saatlik ızgara, altta dakikalar.
 * Saat seçilince dakikaya geçer, dakika seçilince kapanır. Listede zaten olan saatler noktayla işaretlidir.
 * ---------------------------------------------------------------------------------------------- */

export function SaatSecici({
  name,
  deger,
  degistir,
  etiket = "Saat",
  dolu = [],
  vurgulu = false,
}: {
  name: string;
  /** "SS:DD" */
  deger: string;
  degistir: (yeni: string) => void;
  etiket?: string;
  /** Listede zaten olan saatler ("SS:DD"). */
  dolu?: string[];
  vurgulu?: boolean;
}) {
  const [acik, setAcik] = useState(false);
  const tetik = useRef<HTMLButtonElement>(null);
  const id = useId();
  const kapat = useCallback((odakGeri: boolean) => {
    setAcik(false);
    if (odakGeri) tetik.current?.focus({ preventScroll: true });
  }, []);
  const ekli = dolu.includes(deger);

  return (
    <div className="relative">
      <input type="hidden" name={name} value={deger} />
      <button
        ref={tetik}
        type="button"
        onClick={() => setAcik(!acik)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setAcik(true);
          }
        }}
        aria-haspopup="dialog"
        aria-expanded={acik}
        aria-label={`${etiket}: ${deger}${ekli ? ", listede var" : ""}`}
        data-testid={`saat-${name}`}
        className={`min-w-[6.75rem] ${tetikSinifi(acik, vurgulu)}`}
      >
        <span className="flex items-center gap-2">
          <Simge ad="saat" className="h-4 w-4 shrink-0 text-vurgu" />
          <span className="font-baslik text-base font-semibold tabular-nums tracking-wide">{deger}</span>
        </span>
        <Ok acik={acik} />
      </button>
      {acik && <SaatPanosu id={id} etiket={etiket} tetik={tetik} deger={deger} dolu={dolu} degistir={degistir} kapat={kapat} />}
    </div>
  );
}

function SaatPanosu({
  id,
  etiket,
  tetik,
  deger,
  dolu,
  degistir,
  kapat,
}: {
  id: string;
  etiket: string;
  tetik: RefObject<HTMLButtonElement | null>;
  deger: string;
  dolu: string[];
  degistir: (yeni: string) => void;
  kapat: (odakGeri: boolean) => void;
}) {
  const [s, d] = deger.split(":");
  // Kayıtta beşin katı olmayan bir dakika varsa (ör. şefin koyduğu 09:32) o da listede durur.
  const dakikalar = DAKIKALAR.includes(d) ? DAKIKALAR : [...DAKIKALAR, d].sort();
  const dakikaKutusu = useRef<HTMLDivElement>(null);

  const saatSec = (i: number) => {
    saat.setImlec(i);
    degistir(`${SAATLER[i]}:${d}`);
    dakikaKutusu.current?.querySelector<HTMLElement>("[role=listbox]")?.focus({ preventScroll: true });
  };
  const dakikaSec = (i: number) => {
    degistir(`${s}:${dakikalar[i]}`);
    kapat(true);
  };
  const saat = useGezinme(SAATLER, 6, saatSec, Math.max(0, SAATLER.indexOf(s)));
  const dakika = useGezinme(dakikalar, 6, dakikaSec, Math.max(0, dakikalar.indexOf(d)));

  const baslik = "px-1.5 pb-1.5 pt-1 text-xs font-semibold uppercase tracking-wide text-metin-soluk";
  return (
    <AcilirPano tetik={tetik} etiket={etiket} enAz={19 * 16} kapat={kapat} diyalog>
      <div className="p-1">
        <div className={baslik} aria-hidden>
          Saat
        </div>
        <SecenekListesi
          id={`${id}-s`}
          etiket={`${etiket}, saat`}
          secenekler={SAATLER.map((x) => ({ deger: x }))}
          deger={s}
          imlec={saat.imlec}
          setImlec={saat.setImlec}
          sec={saatSec}
          sutun={6}
          tus={(e) => saat.tus(e)}
          isaretli={(x) => (dolu.some((v) => v.startsWith(`${x.deger}:`)) ? "bu saatte listede kayıt var" : undefined)}
          ilkOdak
        />
        <div ref={dakikaKutusu} className="mt-2.5 border-t border-cizgi pt-1.5">
          <div className={baslik} aria-hidden>
            Dakika
          </div>
          <SecenekListesi
            id={`${id}-d`}
            etiket={`${etiket}, dakika`}
            secenekler={dakikalar.map((x) => ({ deger: x, etiket: `:${x}` }))}
            deger={d}
            imlec={dakika.imlec}
            setImlec={dakika.setImlec}
            sec={dakikaSec}
            sutun={6}
            tus={(e) => dakika.tus(e)}
            isaretli={(x) => (dolu.includes(`${s}:${x.deger}`) ? "listede var" : undefined)}
          />
        </div>
      </div>
    </AcilirPano>
  );
}
