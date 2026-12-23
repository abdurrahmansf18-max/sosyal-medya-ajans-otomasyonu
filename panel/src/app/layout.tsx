import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource/noto-sans/400.css";
import "@fontsource/noto-sans/600.css";
import "@fontsource/noto-sans/700.css";
import "./globals.css";
import { Gezinti } from "@/bilesenler/Gezinti";
import { PanelSaglayici } from "@/bilesenler/TemaSaglayici";
import { YayinUyarisi } from "@/bilesenler/YayinUyarisi";
import { disaridanMi } from "@/lib/dis-erisim";
import { GORUNUM_CEREZI, gorunumCoz, kokSinifi, TEMA_CEREZI } from "@/lib/gorunum";

export const metadata: Metadata = {
  title: "Bilim Ajansı — Kontrol Merkezi",
  description: "Ajan orkestrasyonu, 9:16 Reels onay stüdyosu, n8n akışları ve şefle sohbet",
};

export default async function KokDuzen({ children }: { children: React.ReactNode }) {
  const cerezler = await cookies();
  const secim = gorunumCoz(cerezler.get(GORUNUM_CEREZI)?.value, cerezler.get(TEMA_CEREZI)?.value);
  return (
    <html lang="tr" className={kokSinifi(secim)} data-disaridan={disaridanMi(await headers()) || undefined} suppressHydrationWarning>
      <body className="font-sans">
        <PanelSaglayici baslangic={secim}>
          <Gezinti>
            <YayinUyarisi />
            {children}
          </Gezinti>
        </PanelSaglayici>
      </body>
    </html>
  );
}
