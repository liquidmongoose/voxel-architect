import express from "express";
import path from "path";
import fs from "fs/promises";
import { SCREENSHOTS_DIR, OUTPUTS_DIR, LIVE_SCREENSHOTS_DIR } from "../config/constants.js";
import { openImage } from "../utils/open-image.js";

const VALID_IMAGE_TYPES = new Set(['minecraft', 'live', 'upload']);

function isSafeFilename(name) {
  return typeof name === 'string' && name.length > 0 && name.length < 256
    && !name.includes('/') && !name.includes('\\') && !name.includes('..');
}

export function createCommandsRouter(conceptService, storageService, broadcast, screenCaptureService) {
  const router = express.Router();

  router.post("/", async (req, res) => {
    const { prompt, screenshot, imageType } = req.body;

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: "prompt is required" });
    }
    if (prompt.length > 2000) {
      return res.status(400).json({ error: "prompt must be under 2000 characters" });
    }
    if (screenshot !== undefined && !isSafeFilename(screenshot)) {
      return res.status(400).json({ error: "Invalid screenshot filename" });
    }
    if (imageType !== undefined && !VALID_IMAGE_TYPES.has(imageType)) {
      return res.status(400).json({ error: "imageType must be one of: minecraft, live, upload" });
    }

    const command = prompt;
    console.error(`📱 Mobile command received: ${command} (${imageType})`);
    
    try {
      // Check if style exists before proceeding
      const style = await storageService.getStyle();
      if (!style) {
        return res.status(412).json({ error: "No architectural style defined. Please set a theme first." });
      }

      let targetScreenshot = null;
      
      // Determine if we should use live screen capture
      const isLiveRequested = command.toLowerCase().includes("current screen") || 
                            command.toLowerCase().includes("my screen") ||
                            command.toLowerCase().includes("this screen");

      if (isLiveRequested) {
        // We pass null for targetScreenshot to let conceptService trigger a fresh captureNow()
        targetScreenshot = null;
        console.error("📸 Requesting fresh live capture for context...");
      } else if (screenshot) {
        // Determine the correct directory based on filename and type
        if (screenshot.startsWith("upload_")) {
          targetScreenshot = path.join(OUTPUTS_DIR, screenshot);
        } else if (screenshot.startsWith("captured_") || screenshot.startsWith("mc_")) {
          targetScreenshot = path.join(OUTPUTS_DIR, screenshot);
        } else if (screenshot.startsWith("live_")) {
          // Could be in LIVE_SCREENSHOTS_DIR or OUTPUTS_DIR (if secured)
          // We check LIVE_SCREENSHOTS_DIR first as it's the primary source for "live_" named files
          const livePath = path.join(LIVE_SCREENSHOTS_DIR, screenshot);
          const outputLivePath = path.join(OUTPUTS_DIR, screenshot);
          
          try {
            await fs.access(livePath);
            targetScreenshot = livePath;
          } catch {
            targetScreenshot = outputLivePath;
          }
        } else {
          // Regular Minecraft screenshot
          targetScreenshot = path.join(SCREENSHOTS_DIR, screenshot);
        }
        console.error(`📸 Using selected screenshot (${imageType}): ${targetScreenshot}`);
      } else {
        return res.status(400).json({ error: "Please select a screenshot before generating." });
      }

      if (!targetScreenshot && !isLiveRequested) {
        return res.status(400).json({ error: "Please select a screenshot before generating." });
      }

      // Return immediately so the UI doesn't hang, but start the generation in background
      res.json({ success: true, message: "Generation started" });
      
      console.error(`🚀 Starting generation for: ${command}`);

      const { conceptPath } = await conceptService.generateConcept(command, null, targetScreenshot, imageType);
      console.error(`✅ Concept generated: ${conceptPath}`);

      const config = await storageService.getConfig();
      if (config.autoOpenImages) {
        const displays = config.captureScreen != null ? await screenCaptureService.listDisplays().catch(() => []) : [];
        await openImage(conceptPath, { captureScreen: config.captureScreen, displays });
      }

    } catch (err) {
      console.error(`Failed to process command: ${err.message}`);
      broadcast({ type: "ERROR", message: err.message });
    }
  });

  router.post("/save", async (req, res) => {
    const { image } = req.body;
    if (!image) return res.status(400).json({ error: "Image data is required" });

    try {
      const timestamp = Date.now();
      const name = await storageService.saveUpload(image, timestamp);
      console.error(`📸 Upload saved: ${name}`);
      res.json({ success: true, name, type: "upload" });
    } catch (err) {
      console.error(`Failed to save upload: ${err.message}`);
      res.status(500).json({ error: "Failed to save image" });
    }
  });

  router.post("/upload", async (req, res) => {
    const { prompt, image, imageType, maxOutputTokens } = req.body;
    console.error(`📱 Mobile upload received with prompt: ${prompt} (${imageType})`);

    if (!prompt || typeof prompt !== 'string') return res.status(400).json({ error: "Prompt is required for uploads" });
    if (prompt.length > 2000) return res.status(400).json({ error: "prompt must be under 2000 characters" });
    if (!image || typeof image !== 'string') return res.status(400).json({ error: "Image data is required" });
    if (imageType !== undefined && !VALID_IMAGE_TYPES.has(imageType)) {
      return res.status(400).json({ error: "imageType must be one of: minecraft, live, upload" });
    }
    if (maxOutputTokens !== undefined && (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1)) {
      return res.status(400).json({ error: "maxOutputTokens must be a positive integer" });
    }

    try {
      const style = await storageService.getStyle();
      if (!style) {
        return res.status(412).json({ error: "No architectural style defined. Please set a theme first." });
      }

      res.json({ success: true, message: "Upload received, generation started" });

      const { conceptFileName } = await conceptService.generateConceptFromUpload(prompt, image, imageType, maxOutputTokens);
      console.error(`✅ Concept generated from upload: ${conceptFileName}`);

      const config = await storageService.getConfig();
      if (config.autoOpenImages) {
        const conceptPath = path.join(OUTPUTS_DIR, conceptFileName);
        const displays = config.captureScreen != null ? await screenCaptureService.listDisplays().catch(() => []) : [];
        await openImage(conceptPath, { captureScreen: config.captureScreen, displays });
      }
    } catch (err) {
      console.error(`Failed to process upload: ${err.message}`);
      broadcast({ type: "ERROR", message: err.message });
    }
  });

  return router;
}
