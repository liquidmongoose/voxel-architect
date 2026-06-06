import express from "express";

export function createConceptsRouter(storageService) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    try {
      const manifest = await storageService.getManifest();
      const { page, limit } = req.query;
      if (page !== undefined) {
        const p = parseInt(page, 10);
        const l = parseInt(limit ?? '20', 10);
        return res.json(manifest.slice(p * l, (p + 1) * l));
      }
      res.json(manifest);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/:id/save-computer", async (req, res) => {
    try {
      const { fileName } = req.body;
      if (!fileName || typeof fileName !== 'string') return res.status(400).json({ error: "fileName is required" });
      if (fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
        return res.status(400).json({ error: "Invalid fileName" });
      }

      const savedPath = await storageService.saveToPictures(fileName);
      res.json({ success: true, path: savedPath });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
