/**
 * Ayar anahtarlarının ve değerlerinin ekranda okunur adları; istemci bileşenlerinde de kullanılır
 * (sunucu modülü içe aktarmaz). Çalıştırıcıdaki src/ayar-yonetimi.ts → AYAR_ADLARI ile aynıdır.
 */

const AYAR_ADLARI: Record<string, string> = {
  video_turu: "Video türü", "wan_uret.mod": "Video üretimi", "wan_uret.yerel_model": "Yerel video modeli",
  "wan_uret.higgsfield.model": "Higgsfield modeli", "gorsel_uret.mod": "Görsel üretimi", "seslendir.saglayici": "Seslendirme",
  "seslendir.varsayilan_ses": "Ses", "seslendir.elevenlabs.model": "ElevenLabs ses modeli", "kurgu.fon_muzigi": "Fon müziği",
  "kurgu.ses_efektleri": "Ses efektleri", "ajan_modelleri.mimari": "Ajan modelleri",
  "ajan_modelleri.opus_effort": "Opus effort", "ajan_modelleri.sonnet_effort": "Sonnet effort", icerik_alani: "İçerik alanı",
};
const DEGER_ADLARI: Record<string, string> = {
  otomatik: "Otomatik", gercek: "Gerçek (insanlı)", animasyon: "Animasyon (3B)", yerel: "Bu bilgisayar", uzak: "Bulut yedeği",
  higgsfield: "Higgsfield", "edge-tts": "Ücretsiz Türkçe ses", elevenlabs: "ElevenLabs", yazgi: "Yazgı", emma: "Emma", ava: "Ava", emel: "Emel",
  ahmet: "Ahmet", kapali: "Kapalı", acik: "Açık", az: "Az", orta: "Orta", cok: "Çok", karma: "Karma", tam_opus: "Tam Opus",
  low: "Düşük", medium: "Orta", high: "Yüksek", xhigh: "Çok yüksek", max: "En yüksek", bilim: "Bilim",
};

/** "Ses: Ava · Fon müziği: Az" */
export function ayarOzeti(ayarlar?: Record<string, string>): string {
  return Object.entries(ayarlar ?? {})
    .map(([k, d]) => `${AYAR_ADLARI[k] ?? k}: ${DEGER_ADLARI[d] ?? d}`)
    .join(" · ");
}
