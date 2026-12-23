import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/sora";
import "./globals.css";
import { Gezinti } from "@/bilesenler/Gezinti";
import { PanelSaglayici } from "@/bilesenler/TemaSaglayici";
import { YayinUyarisi } from "@/bilesenler/YayinUyarisi";
import { disaridanMi } from "@/lib/dis-erisim";
import { kokSinifi, OTOMATIK_MOD_KODU, secimCoz, zeminRengi } from "@/lib/gorunum";

export const metadata: Metadata = {
  title: "Bilim Ajansı — Kontrol Merkezi",
  description: "Ajan orkestrasyonu, 9:16 Reels onay stüdyosu, n8n akışları ve şefle sohbet",
};

async function secimOku() {
  const cerezler = await cookies();
  return secimCoz((ad) => cerezler.get(ad)?.value);
}

/** Telefon: ekranın tamamı kullanılır (çentik payını globals.css bırakır), tarayıcı çubuğu panelin rengini alır. */
export async function generateViewport(): Promise<Viewport> {
  const secim = await secimOku();
  return { viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: zeminRengi(secim, secim.mod === "dark" ? "dark" : "light") };
}

export default async function KokDuzen({ children }: { children: React.ReactNode }) {
  const secim = await secimOku();
  return (
    <html lang="tr" className={kokSinifi(secim)} data-disaridan={disaridanMi(await headers()) || undefined} suppressHydrationWarning>
      <body className="font-sans">
        {secim.mod === "otomatik" && <script dangerouslySetInnerHTML={{ __html: OTOMATIK_MOD_KODU }} />}
        <div aria-hidden className="isik arka-isik" />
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
