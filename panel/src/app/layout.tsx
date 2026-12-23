import type { Metadata, Viewport } from "next";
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
import { GORUNUM_CEREZI, gorunumCoz, kokSinifi, TEMA_CEREZI, zeminRengi } from "@/lib/gorunum";

export const metadata: Metadata = {
  title: "Bilim Ajansı — Kontrol Merkezi",
  description: "Ajan orkestrasyonu, 9:16 Reels onay stüdyosu, n8n akışları ve şefle sohbet",
};

async function secimOku() {
  const cerezler = await cookies();
  return gorunumCoz(cerezler.get(GORUNUM_CEREZI)?.value, cerezler.get(TEMA_CEREZI)?.value);
}

/** Telefon: ekranın tamamı kullanılır (çentik payını globals.css bırakır), tarayıcı çubuğu panelin rengini alır. */
export async function generateViewport(): Promise<Viewport> {
  return { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: zeminRengi(await secimOku()) };
}

export default async function KokDuzen({ children }: { children: React.ReactNode }) {
  const secim = await secimOku();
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
