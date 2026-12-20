import { AppError, asyncHandler, validate } from "../http.js";
import { loadInventoryInsightSnapshot } from "../services/inventoryInsightAdapter.js";
import { generateSafeInventoryInsight, getInventoryInsightStatus } from "../services/inventoryInsight.js";

// Register on the existing prediksi router; authentication remains in app.js.
export function registerInventoryInsight(router, { Joi, query, generate = generateSafeInventoryInsight }) {
  router.get("/inventory-insight/status", (_req, res) => {
    res.json({ data: getInventoryInsightStatus() });
  });

  const schema = Joi.object({
    tanggal: Joi.string()
      .pattern(/^\d{4}-\d{2}-\d{2}$/)
      .custom((value, helpers) => {
        const date = new Date(`${value}T00:00:00.000Z`);
        return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
          ? value
          : helpers.error("date.base");
      })
      .required(),
  }).required();
  router.post(
    "/inventory-insight",
    validate(schema),
    asyncHandler(async (req, res) => {
      try {
        const snapshot = await loadInventoryInsightSnapshot({ query }, req.body.tanggal);
        res.json({ data: await generate(snapshot) });
      } catch (e) {
        if (e.code === "INVALID_TARGET_DATE")
          throw new AppError(400, "VALIDASI", "Tanggal insight harus besok menurut waktu Jakarta (WIB). Muat ulang halaman lalu coba lagi.");
        if (e.code === "INVALID_SNAPSHOT")
          throw new AppError(422, "ATURAN_DATA", "Insight belum bisa dibuat karena data stok atau prediksi tidak valid. Minta admin memeriksa data bahan dan prediksi besok.");
        throw e;
      }
    }),
  );
}
