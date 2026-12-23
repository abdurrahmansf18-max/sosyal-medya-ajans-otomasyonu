import type { Metadata } from "next";
import Link from "next/link";
import { BosKart, dugme } from "@/bilesenler/ortak";
import { Simge } from "@/bilesenler/simgeler";

export const metadata: Metadata = { title: "Sayfa bulunamadı — Bilim Ajansı" };

/**
 * Olmayan bir adres. Next'in kendi 404 sayfası gövdeye beyaz zemin ve siyah yazı verir; koyu modda panelin
 * uyarıları bu zeminde okunmaz. Bu sayfa panelin renkleriyle, Türkçe gösterilir.
 */
export default function SayfaYok() {
  return (
    <div className="mx-auto max-w-xl py-10" data-testid="sayfa-yok">
      <BosKart simge="ara" alt="Adres yanlış yazılmış ya da bu sayfa kaldırılmış olabilir.">
        Bu sayfa bulunamadı
      </BosKart>
      <div className="mt-5 flex justify-center">
        <Link href="/" className={dugme}>
          <Simge ad="panel" className="h-4 w-4" />
          Özet&apos;e dön
        </Link>
      </div>
    </div>
  );
}
