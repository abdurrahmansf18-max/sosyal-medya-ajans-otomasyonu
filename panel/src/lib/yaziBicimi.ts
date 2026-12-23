/**
 * Şefin sohbet yanıtlarındaki sade Markdown: **kalın**, *eğik*, `kod`, [bağlantı](https://…),
 * madde ve numaralı listeler, # başlık. HTML'e çevrilmez: parçalara ayrılır, ekranda React
 * öğeleriyle çizilir (bilesenler/BicimliMetin.tsx). Böylece yanıttaki ham HTML hiçbir zaman çalışmaz.
 */

export type Parca =
  | { tur: "metin"; metin: string }
  | { tur: "kod"; metin: string }
  | { tur: "kalin" | "egik"; ic: Parca[] }
  | { tur: "baglanti"; adres: string; ic: Parca[] };

export type Blok =
  | { tur: "paragraf"; satirlar: Parca[][] }
  | { tur: "liste"; sirali: boolean; ogeler: Parca[][] }
  | { tur: "baslik"; parcalar: Parca[] };

const SATIR_ICI =
  /`([^`\n]+)`|\*\*(?!\s)(.+?)(?<!\s)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(?<![\w*])\*(?![\s*])([^*\n]+?)(?<!\s)\*(?![\w*])/g;

/** Bir satırın içindeki biçimler. Kapanmayan işaret düz yazı kalır. */
export function satirIci(s: string): Parca[] {
  const sonuc: Parca[] = [];
  let son = 0;
  const ekle = (metin: string) => {
    if (!metin) return;
    const onceki = sonuc.at(-1);
    if (onceki?.tur === "metin") onceki.metin += metin;
    else sonuc.push({ tur: "metin", metin });
  };
  for (const m of s.matchAll(SATIR_ICI)) {
    ekle(s.slice(son, m.index));
    if (m[1] !== undefined) sonuc.push({ tur: "kod", metin: m[1] });
    else if (m[2] !== undefined) sonuc.push({ tur: "kalin", ic: satirIci(m[2]) });
    else if (m[3] !== undefined) sonuc.push({ tur: "baglanti", adres: m[4], ic: satirIci(m[3]) });
    else sonuc.push({ tur: "egik", ic: satirIci(m[5]) });
    son = m.index + m[0].length;
  }
  ekle(s.slice(son));
  return sonuc;
}

const MADDE = /^\s{0,3}[-*•]\s+(.*)$/;
const NUMARA = /^\s{0,3}\d{1,3}[.)]\s+(.*)$/;
const BASLIK = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;

export function bloklar(metin: string): Blok[] {
  const sonuc: Blok[] = [];
  let paragraf: Parca[][] = [];
  const paragrafiKapat = () => {
    if (paragraf.length) sonuc.push({ tur: "paragraf", satirlar: paragraf });
    paragraf = [];
  };
  for (const satir of metin.replace(/\r\n?/g, "\n").split("\n")) {
    const madde = MADDE.exec(satir);
    const numara = madde ? null : NUMARA.exec(satir);
    const baslik = BASLIK.exec(satir);
    if (madde || numara) {
      paragrafiKapat();
      const sirali = Boolean(numara);
      const onceki = sonuc.at(-1);
      const oge = satirIci((madde ?? numara)![1]);
      if (onceki?.tur === "liste" && onceki.sirali === sirali) onceki.ogeler.push(oge);
      else sonuc.push({ tur: "liste", sirali, ogeler: [oge] });
    } else if (baslik) {
      paragrafiKapat();
      sonuc.push({ tur: "baslik", parcalar: satirIci(baslik[1]) });
    } else if (!satir.trim()) {
      paragrafiKapat();
    } else {
      paragraf.push(satirIci(satir));
    }
  }
  paragrafiKapat();
  return sonuc;
}
