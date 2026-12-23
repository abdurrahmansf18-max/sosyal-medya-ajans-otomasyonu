import { birlestir, wavYap, YAZI_HIZI } from "@/lib/ses";

/** Mikrofonun ham sesini ana sayfaya taşıyan küçük ses işleyicisi (~85 ms'lik parçalarla). */
const ISLEYICI = `registerProcessor("yakala", class extends AudioWorkletProcessor {
  t = new Float32Array(4096); n = 0;
  process([giris]) {
    const k = giris[0];
    if (k) for (let i = 0; i < k.length; i++) {
      this.t[this.n++] = k[i];
      if (this.n === this.t.length) { this.port.postMessage(this.t); this.t = new Float32Array(4096); this.n = 0; }
    }
    return true;
  }
});`;

/** Açık mikrofon. Söylenenler bellekte tutulur; `kes` ile baştan alınan bölüm bellekten düşer. */
export class Kayit {
  private parcalar: Float32Array[] = [];
  private uzunluk = 0;

  private constructor(
    private readonly akis: MediaStream,
    private readonly ortam: AudioContext,
  ) {}

  /** Tıklama anında çağrılmalı: Safari ses ortamını yalnızca kullanıcının dokunuşuyla açar. */
  static async ac(seviye: (deger: number) => void, koptu: () => void): Promise<Kayit> {
    const ortam = new AudioContext();
    let akis: MediaStream | undefined;
    try {
      void ortam.resume();
      // Gürültü bastırma kapalı: insan kulağı için yapılmış süzgeç konuşmayı da bozar, tanıma modelleri ham seste daha az yanılır.
      akis = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
      });
      const adres = URL.createObjectURL(new Blob([ISLEYICI], { type: "text/javascript" }));
      await ortam.audioWorklet.addModule(adres).finally(() => URL.revokeObjectURL(adres));
      const kayit = new Kayit(akis, ortam);
      const dugum = new AudioWorkletNode(ortam, "yakala", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
      dugum.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        kayit.parcalar.push(data);
        kayit.uzunluk += data.length;
        seviye(Math.sqrt(data.reduce((t, o) => t + o * o, 0) / data.length));
      };
      ortam.createMediaStreamSource(akis).connect(dugum);
      akis.getAudioTracks()[0].addEventListener("ended", koptu);
      return kayit;
    } catch (e) {
      akis?.getTracks().forEach((t) => t.stop());
      void ortam.close();
      throw e;
    }
  }

  get sureSn(): number {
    return this.uzunluk / this.ortam.sampleRate;
  }

  /** İlk `saniye` kadarı (verilmezse hepsi), 16 kHz WAV olarak. */
  async wav(saniye?: number): Promise<Blob> {
    const hepsi = birlestir(this.parcalar);
    const ses = saniye === undefined ? hepsi : hepsi.subarray(0, Math.round(saniye * this.ortam.sampleRate));
    return new Blob([wavYap(await this.hizla(ses))], { type: "audio/wav" });
  }

  kes(saniye: number): void {
    const kalan = birlestir(this.parcalar).slice(Math.round(saniye * this.ortam.sampleRate));
    this.parcalar = [kalan];
    this.uzunluk = kalan.length;
  }

  /** Mikrofonu bırakır; o ana kadarki ses `wav` ile alınabilir. */
  birak(): void {
    this.akis.getTracks().forEach((t) => t.stop());
    if (this.ortam.state !== "closed") void this.ortam.close();
  }

  /** Mikrofonun hızından (çoğunlukla 48 kHz) modelin hızına, tarayıcının kendi süzgeciyle. */
  private async hizla(ses: Float32Array): Promise<Float32Array> {
    const hiz = this.ortam.sampleRate;
    if (hiz === YAZI_HIZI || !ses.length) return ses;
    const cevirici = new OfflineAudioContext(1, Math.ceil((ses.length * YAZI_HIZI) / hiz), YAZI_HIZI);
    const tampon = cevirici.createBuffer(1, ses.length, hiz);
    tampon.getChannelData(0).set(ses);
    const kaynak = cevirici.createBufferSource();
    kaynak.buffer = tampon;
    kaynak.connect(cevirici.destination);
    kaynak.start();
    return (await cevirici.startRendering()).getChannelData(0);
  }
}
