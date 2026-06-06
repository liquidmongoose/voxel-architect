import express from "express";
import path from "path";

export function createScreenshotsRouter(storageService, screenCaptureService, broadcast) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    try {
      const page = Math.max(0, parseInt(req.query.page) || 0);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
      const VALID_TYPES = new Set(['minecraft', 'live', 'upload']);
      const type = VALID_TYPES.has(req.query.type) ? req.query.type : null;

      const paginated = await storageService.getScreenshots(page, limit, type);
      res.json(paginated.map(f => ({ name: f.name, timestamp: f.mtime, type: f.type })));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/capture", async (req, res) => {
    try {
      const config = await storageService.getConfig();
      const filePath = await screenCaptureService.captureNow(config.captureScreen ?? null);
      const name = path.basename(filePath);
      broadcast({ type: "NEW_SCREENSHOT" });
      res.json({ name });
    } catch (err) {
      console.error("❌ POST /api/screenshots/capture - Error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
