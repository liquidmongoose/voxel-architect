import express from "express";

export function createStyleRouter(backendService, storageService, broadcast) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    console.error("GET /api/style - Request received");
    try {
      const content = await storageService.getStyle();
      console.error("GET /api/style - Returning spec (length:", content ? content.length : 0, ")");
      res.json({ content });
    } catch (err) {
      console.error("GET /api/style - Error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/", async (req, res) => {
    const { theme, locked } = req.body;
    console.error(`POST /api/style - Theme: "${theme}" locked: ${!!locked}`);
    if (!theme || typeof theme !== 'string') return res.status(400).json({ error: "Theme is required" });
    if (theme.length > 500) return res.status(400).json({ error: "Theme must be under 500 characters" });

    try {
      const cleanedText = await backendService.generateStyle(theme, !!locked);
      await storageService.saveStyle(cleanedText);
      console.error("POST /api/style - Style generated and saved successfully");
      res.json({ content: cleanedText });
      
      broadcast({ type: "STYLE_UPDATED" });
    } catch (err) {
      console.error("POST /api/style - Error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
