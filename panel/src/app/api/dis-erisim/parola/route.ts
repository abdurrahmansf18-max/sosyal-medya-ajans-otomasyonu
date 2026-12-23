import { ayniKokenZorunlu } from "@/lib/baglantilar";
import { parolaKaydet, yerelZorunlu } from "@/lib/dis-erisim";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

/** Dış linkin parolasını belirler: {parola}. Yanıtta parola veya özeti bulunmaz. */
export async function PUT(istek: Request) {
  try {
    ayniKokenZorunlu(istek);
    yerelZorunlu(istek);
    const g: any = await istek.json().catch(() => null);
    return Response.json(await parolaKaydet(istek, g?.parola));
  } catch (e) {
    return hataYaniti(e);
  }
}
