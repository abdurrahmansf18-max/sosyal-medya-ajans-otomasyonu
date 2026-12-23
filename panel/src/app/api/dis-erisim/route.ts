import { ayniKokenZorunlu } from "@/lib/baglantilar";
import { disErisimOku, linkiAc, linkiKapat, yerelZorunlu } from "@/lib/dis-erisim";
import { hataYaniti } from "@/lib/hata";

export const dynamic = "force-dynamic";

export async function GET(istek: Request) {
  try {
    return Response.json(await disErisimOku(istek));
  } catch (e) {
    return hataYaniti(e);
  }
}

/** Linki açmaya başlar: {sure_saat: 1–168 | null}. Sonuç GET ile sorulur. */
export async function POST(istek: Request) {
  try {
    ayniKokenZorunlu(istek);
    yerelZorunlu(istek);
    const g: any = await istek.json().catch(() => null);
    return Response.json(await linkiAc(istek, g?.sure_saat), { status: 202 });
  } catch (e) {
    return hataYaniti(e);
  }
}

/** Linki kapatır; dış linkten de yapılabilir. */
export async function DELETE(istek: Request) {
  try {
    ayniKokenZorunlu(istek);
    return Response.json(await linkiKapat(istek));
  } catch (e) {
    return hataYaniti(e);
  }
}
