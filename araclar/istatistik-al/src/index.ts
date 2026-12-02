import { uygulamaOlustur } from "./app.js";

// Kayıtlarda istek başlıkları (Authorization dahil) ve ortam değişkenleri yazılmaz.
const app = uygulamaOlustur({ logger: true });

app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 8000) }).catch((hata) => {
  app.log.error(hata);
  process.exit(1);
});
