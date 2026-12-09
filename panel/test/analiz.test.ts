import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { analizVerisi } from "../src/lib/analiz";
import { ortamKur } from "./yardimci";

let o: ReturnType<typeof ortamKur>;
beforeEach(() => {
  o = ortamKur("http://127.0.0.1:1");
});

describe("Analiz veri katmanı", () => {
  it("henüz rapor ve istatistik yokken güvenli boş yapı döner", async () => {
    const v = await analizVerisi();
    expect(v.son_rapor).toBeNull();
    expect(v.gonderiler).toEqual([]);
    expect(v.raporlar).toEqual([]);
    expect(v.toplam).toMatchObject({ gonderi_sayisi: 0, izlenme: 0, erisim: 0, etkilesim: 0, etkilesim_orani: 0 });
    expect(v.alan_ozeti.map((a) => a.alan)).toEqual(["matematik", "robotik", "bilim"]);
  });

  it("en yeni analiz raporu, istatistikler, onay listesi ve konu geçmişini doğru birleştirir", async () => {
    mkdirSync(join(o.dizin, "veri", "analiz"), { recursive: true });
    mkdirSync(join(o.dizin, "veri", "istatistik"), { recursive: true });
    mkdirSync(join(o.dizin, "veri", "hafiza"), { recursive: true });

    writeFileSync(
      join(o.dizin, "veri", "onay-listesi.json"),
      JSON.stringify({
        videolar: [
          {
            video_id: "v-1",
            calistirma_klasoru: "veri/calistirmalar/2026-12-03-1",
            video_dosyasi: "son-video.mp4",
            baslik: "Robot kollar dişlileri nasıl yerleştirir?",
            aciklama_metni: "Dişli oranı",
            etiketler: ["#robotik"],
            durum: "yayinlandi",
            olusturma_zamani: "2026-12-03T15:00:00Z",
            yayin: { medya_id: "m-1", permalink: "https://instagram.com/reel/1/", zaman: "2026-12-07T07:13:00Z" },
          },
          {
            video_id: "v-2",
            calistirma_klasoru: "veri/calistirmalar/2026-12-07-2",
            video_dosyasi: "son-video.mp4",
            baslik: "Fibonacci spirali hangi sayılarla büyür?",
            aciklama_metni: "Altın oran",
            etiketler: ["#matematik"],
            durum: "yayinlandi",
            olusturma_zamani: "2026-12-07T07:59:00Z",
            yayin: { medya_id: "m-2", permalink: "https://instagram.com/reel/2/", zaman: "2026-12-07T08:02:00Z" },
          },
        ],
      }),
    );

    writeFileSync(
      join(o.dizin, "veri", "hafiza", "konu-gecmisi.json"),
      JSON.stringify({
        konular: [
          { konu_id: "k-1", alan: "robotik", baslik: "Robot kollar dişlileri nasıl yerleştirir?", tarih: "2026-12-03", video_id: "v-1" },
          { konu_id: "k-2", alan: "matematik", baslik: "Fibonacci spirali hangi sayılarla büyür?", tarih: "2026-12-07", video_id: "v-2" },
        ],
      }),
    );

    writeFileSync(
      join(o.dizin, "veri", "istatistik", "2026-12-09.json"),
      JSON.stringify({
        toplama_zamani: "2026-12-09T16:20:01Z",
        gonderiler: [
          { medya_id: "m-1", izlenme: 176, erisim: 153, begeni: 0, yorum: 0, kaydetme: 0, paylasim: 0 },
          { medya_id: "m-2", izlenme: 206, erisim: 163, begeni: 1, yorum: 0, kaydetme: 1, paylasim: 0 },
        ],
      }),
    );

    writeFileSync(
      join(o.dizin, "veri", "analiz", "2026-12-08.json"),
      JSON.stringify({
        rapor_zamani: "2026-12-08T09:30:00Z",
        donem: "2026-12-07 / 2026-12-08",
        ozet: "Eski rapor.",
        one_cikanlar: [],
        konu_onerileri: [{ alan: "bilim", oneri: "Eski", gerekce: "Eski" }],
      }),
    );
    writeFileSync(
      join(o.dizin, "veri", "analiz", "2026-12-09.json"),
      JSON.stringify({
        rapor_zamani: "2026-12-09T16:20:09Z",
        donem: "2026-12-07 / 2026-12-09",
        ozet: "Fibonacci öne çıktı.",
        one_cikanlar: [{ medya_id: "m-2", neden: "En yüksek izlenme ve etkileşim." }],
        konu_onerileri: [
          { alan: "bilim", oneri: "Mıknatıs kutupları neden iter?", gerekce: "Bilim eksik." },
          { alan: "matematik", oneri: "Pi sayısı nasıl çıkar?", gerekce: "Matematik iyi gitti." },
        ],
      }),
    );

    const v = await analizVerisi();
    expect(v.istatistik_dosyasi).toBe("veri/istatistik/2026-12-09.json");
    expect(v.toplam).toEqual({
      gonderi_sayisi: 2,
      izlenme: 382,
      erisim: 316,
      begeni: 1,
      yorum: 0,
      kaydetme: 1,
      paylasim: 0,
      etkilesim: 2,
      etkilesim_orani: 0.63,
    });
    expect(v.gonderiler[0]).toMatchObject({
      medya_id: "m-2",
      baslik: "Fibonacci spirali hangi sayılarla büyür?",
      alan: "matematik",
      izlenme: 206,
      etkilesim: 2,
      etkilesim_orani: 1.23,
      one_cikan: "En yüksek izlenme ve etkileşim.",
    });
    expect(v.son_rapor?.dosya).toBe("veri/analiz/2026-12-09.json");
    expect(v.son_rapor?.one_cikanlar[0]).toMatchObject({ medya_id: "m-2", baslik: "Fibonacci spirali hangi sayılarla büyür?", izlenme: 206 });
    expect(v.raporlar.map((r) => r.tarih)).toEqual(["2026-12-09", "2026-12-08"]);
    expect(v.alan_ozeti.find((a) => a.alan === "matematik")).toMatchObject({ gonderi_sayisi: 1, ort_izlenme: 206 });
    expect(v.alan_ozeti.find((a) => a.alan === "bilim")).toMatchObject({ gonderi_sayisi: 0, ort_izlenme: 0 });
  });
});
