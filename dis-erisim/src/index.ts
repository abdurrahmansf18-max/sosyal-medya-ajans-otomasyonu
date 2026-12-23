import { uygulamaOlustur } from "./app.js";

const app = uygulamaOlustur({ logger: true });

for (const sinyal of ["SIGTERM", "SIGINT"] as const) process.once(sinyal, () => void app.close().then(() => process.exit(0)));

app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 8000) }).catch((hata) => {
  app.log.error(hata);
  process.exit(1);
});
