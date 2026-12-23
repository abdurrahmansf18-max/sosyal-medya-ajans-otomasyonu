/** Canlı gösterimde sahnenin yakınlığı (z) ve kaydırması (x, y; piksel). */
export interface Bakis {
  z: number;
  x: number;
  y: number;
}
export interface Nokta {
  x: number;
  y: number;
}
export interface Boyut {
  en: number;
  boy: number;
}

export const ILK_BAKIS: Bakis = { z: 1, x: 0, y: 0 };
/** Büyütmenin merkezi, sahnenin oranı olarak (Yorunge.tsx'teki transform-origin ile aynı). */
export const ODAK: Nokta = { x: 0.5, y: 0.48 };
const EN_AZ = 0.6;
const EN_COK = 2.6;

const arasinda = (d: number, alt: number, ust: number) => Math.max(alt, Math.min(ust, d));
const yakinlik = (z: number) => arasinda(+z.toFixed(3), EN_AZ, EN_COK);

/** Düğme ve tekerlek: ortaya doğru yakınlaşır. Tam boy veya daha küçükken sahne ortalanır. */
export function yakinlastir(b: Bakis, oran: number): Bakis {
  const z = yakinlik(b.z * oran);
  return z <= 1 ? { ...ILK_BAKIS, z } : { ...b, z };
}

/** Sahne, yarısından fazlası görünmez olacak kadar sürüklenemez. */
export function kaydir(b: Bakis, dx: number, dy: number, { en, boy }: Boyut): Bakis {
  const sx = (en * b.z) / 2;
  const sy = (boy * b.z) / 2;
  return { z: b.z, x: arasinda(b.x + dx, -sx, sx), y: arasinda(b.y + dy, -sy, sy) };
}

/** İki parmak: parmakların ortasındaki nokta, hareket boyunca parmakların altında kalır. */
export function kiskac(b: Bakis, onceki: Nokta, simdi: Nokta, oran: number, boyut: Boyut): Bakis {
  const z = yakinlik(b.z * oran);
  if (z <= 1) return { ...ILK_BAKIS, z };
  const g = z / b.z;
  const ox = onceki.x - boyut.en * ODAK.x;
  const oy = onceki.y - boyut.boy * ODAK.y;
  const x = ox - g * (ox - b.x);
  const y = oy - g * (oy - b.y);
  return kaydir({ z, x, y }, simdi.x - onceki.x, simdi.y - onceki.y, boyut);
}
