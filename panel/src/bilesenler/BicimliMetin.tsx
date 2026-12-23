import { Fragment } from "react";
import { bloklar, satirIci, type Parca } from "@/lib/yaziBicimi";

/** Satır içi parçalar; HTML üretilmez, her parça React öğesidir. */
function Parcalar({ parcalar }: { parcalar: Parca[] }) {
  return parcalar.map((p, i) => {
    switch (p.tur) {
      case "metin":
        return <Fragment key={i}>{p.metin}</Fragment>;
      case "kod":
        return (
          <code key={i} className="rounded bg-yuzey-uzeri px-1 py-0.5 font-mono text-[0.92em]">
            {p.metin}
          </code>
        );
      case "kalin":
        return (
          <strong key={i} className="font-bold">
            <Parcalar parcalar={p.ic} />
          </strong>
        );
      case "egik":
        return (
          <em key={i}>
            <Parcalar parcalar={p.ic} />
          </em>
        );
      case "baglanti":
        return (
          <a key={i} href={p.adres} target="_blank" rel="noreferrer noopener" className="font-semibold underline">
            <Parcalar parcalar={p.ic} />
          </a>
        );
    }
  });
}

/** Şefin yanıtı: paragraflar, listeler ve başlıklar (sade Markdown, lib/yaziBicimi.ts). */
export function BicimliMetin({ metin }: { metin: string }) {
  return (
    <div className="space-y-2 leading-relaxed" data-testid="bicimli-metin">
      {bloklar(metin).map((b, i) => {
        if (b.tur === "baslik")
          return (
            <p key={i} className="font-bold">
              <Parcalar parcalar={b.parcalar} />
            </p>
          );
        if (b.tur === "liste") {
          const Liste = b.sirali ? "ol" : "ul";
          return (
            <Liste key={i} className={`space-y-1 pl-5 ${b.sirali ? "list-decimal" : "list-disc"}`}>
              {b.ogeler.map((o, j) => (
                <li key={j}>
                  <Parcalar parcalar={o} />
                </li>
              ))}
            </Liste>
          );
        }
        return (
          <p key={i} className="break-words">
            {b.satirlar.map((s, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                <Parcalar parcalar={s} />
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

/** Tek satırlık bildirimler için yalnızca satır içi biçim. */
export function BicimliSatir({ metin }: { metin: string }) {
  return <Parcalar parcalar={satirIci(metin)} />;
}
