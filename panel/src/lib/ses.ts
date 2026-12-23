/** Mikrofonla yazmanın tarayıcıda da testte de çalışan parçaları. */
export const YAZI_HIZI = 16_000;

export function birlestir(parcalar: Float32Array[]): Float32Array {
  const hepsi = new Float32Array(parcalar.reduce((t, p) => t + p.length, 0));
  let i = 0;
  for (const p of parcalar) {
    hepsi.set(p, i);
    i += p.length;
  }
  return hepsi;
}

/** [-1, 1] örnekler → tek kanal, 16 bit WAV. */
export function wavYap(ornekler: Float32Array, hiz = YAZI_HIZI): ArrayBuffer {
  const v = new DataView(new ArrayBuffer(44 + ornekler.length * 2));
  const yaz = (i: number, s: string) => [...s].forEach((c, k) => v.setUint8(i + k, c.charCodeAt(0)));
  yaz(0, "RIFF");
  v.setUint32(4, 36 + ornekler.length * 2, true);
  yaz(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, hiz, true);
  v.setUint32(28, hiz * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  yaz(36, "data");
  v.setUint32(40, ornekler.length * 2, true);
  ornekler.forEach((o, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, o)) * 32767, true));
  return v.buffer as ArrayBuffer;
}

/** İki yazıyı araya tek boşluk koyarak ekler. */
export function ekle(a: string, b: string): string {
  if (!a || !b) return a + b;
  return /\s$/.test(a) || /^\s/.test(b) ? a + b : `${a} ${b}`;
}

/** Söylenen yazıyı imlecin olduğu yere yerleştirir; `imlec`, eklenen yazının sonudur. */
export function yerlestir(once: string, yazi: string, sonra: string): { metin: string; imlec: number } {
  const bas = ekle(once, yazi);
  return { metin: ekle(bas, sonra), imlec: bas.length };
}
