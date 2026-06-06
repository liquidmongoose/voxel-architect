import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

export function createConfigRouter(storageService, backendService, screenCaptureService) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    try {
      const config = await storageService.getConfig();
      res.json(config);
    } catch (err) {
      console.error("❌ GET /api/config - Error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/screens", async (req, res) => {
    try {
      const displays = await screenCaptureService.listDisplays();
      res.json(displays);
    } catch (err) {
      console.error("❌ GET /api/config/screens - Error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/", async (req, res) => {
    try {
      const { autoOpenImages, enableMemory, captureScreen } = req.body;
      const config = await storageService.getConfig();
      if (autoOpenImages !== undefined) config.autoOpenImages = !!autoOpenImages;
      if (enableMemory !== undefined) config.enableMemory = !!enableMemory;
      if (captureScreen !== undefined) config.captureScreen = captureScreen === '' ? null : captureScreen;
      await storageService.saveConfig(config);
      res.json(config);
    } catch (err) {
      console.error("❌ POST /api/config - Error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/usage", async (req, res) => {
    try {
      const usage = await backendService.getUsage();
      res.json(usage);
    } catch (err) {
      console.error("❌ GET /api/config/usage - Error:", err.message);

      if ((err.status >= 400 && err.status < 500) || err.message.includes("401") || err.message.includes("403") || err.message.toLowerCase().includes("unauthorized")) {
        return res.status(401).json({ error: "UNAUTHORIZED", message: err.message });
      }

      res.status(500).json({ error: err.message });
    }
  });

  router.post("/key", async (req, res) => {
    try {
      const { unlockKey } = req.body;

      if (!unlockKey || typeof unlockKey !== 'string') {
        return res.status(400).json({ error: "Key is required" });
      }
      if (unlockKey.length > 200) {
        return res.status(400).json({ error: "Invalid key" });
      }

      backendService.unlockKey = unlockKey;

      // Write to ~/.voxel-architect/.env as the canonical location
      const homeEnvPath = path.join(os.homedir(), ".voxel-architect", ".env");
      await fs.mkdir(path.dirname(homeEnvPath), { recursive: true });
      let envContent = "";
      try {
        envContent = await fs.readFile(homeEnvPath, "utf8");
      } catch {
        // file may not exist yet
      }

      if (envContent.includes("ARCHITECT_UNLOCK_KEY=")) {
        envContent = envContent.replace(/ARCHITECT_UNLOCK_KEY=.*/, `ARCHITECT_UNLOCK_KEY=${unlockKey}`);
      } else if (envContent.includes("UNLOCK_KEY=")) {
        envContent = envContent.replace(/UNLOCK_KEY=.*/, `ARCHITECT_UNLOCK_KEY=${unlockKey}`);
      } else {
        envContent += `\nARCHITECT_UNLOCK_KEY=${unlockKey}\n`;
      }
      await fs.writeFile(homeEnvPath, envContent.trim() + "\n");

      res.json({ success: true });
    } catch (err) {
      console.error("❌ POST /api/config/key - Error:", err.message);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
