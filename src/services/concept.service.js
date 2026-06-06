import path from "path";
import { OUTPUTS_DIR } from "../config/constants.js";
import { ERR_NO_SCREENSHOTS } from "../config/errors.js";

export class ConceptService {
  constructor(backendService, storageService, broadcast, screenCaptureService) {
    this.backendService = backendService;
    this.storageService = storageService;
    this.broadcast = broadcast;
    this.screenCaptureService = screenCaptureService;
  }

  async generateConcept(prompt, style_context, screenshot_path, imageType, maxOutputTokens = null) {
    await this.storageService.ensureDirs();
    const config = await this.storageService.getConfig();

    // Enforce reference image requirement
    let targetScreenshot = screenshot_path;

    // If live is requested, trigger a fresh on-demand capture
    if (imageType === "live" && !targetScreenshot) {
      console.error("📸 Prompt-triggered live capture starting...");
      targetScreenshot = await this.screenCaptureService.captureNow(config.captureScreen);
      console.error(`📸 Captured fresh build context: ${targetScreenshot}`);
    }

    if (!targetScreenshot) {
      throw new Error(ERR_NO_SCREENSHOTS);
    }

    // CRITICAL: Secure the screenshot IMMEDIATELY before it gets deleted by ScreenCaptureService
    const timestamp = Date.now();
    const originalScreenshotName = path.basename(targetScreenshot);
    
    let screenshotFileName;
    let screenshotReadPath;

    if (targetScreenshot.includes(OUTPUTS_DIR) && originalScreenshotName.startsWith("upload_")) {
      // Already in outputs (upload) — use as-is
      screenshotFileName = originalScreenshotName;
      screenshotReadPath = targetScreenshot;
      console.error(`📸 Using existing upload for context: ${screenshotFileName}`);
    } else if (imageType === "minecraft") {
      // Minecraft screenshots live in the game's own dir and are never deleted by ScreenCaptureService
      screenshotFileName = originalScreenshotName;
      screenshotReadPath = targetScreenshot;
      console.error(`📸 Using Minecraft screenshot directly: ${screenshotFileName}`);
    } else {
      // Live screenshots must be copied before ScreenCaptureService deletes them mid-pipeline
      screenshotFileName = await this.storageService.copyScreenshot(targetScreenshot, timestamp, imageType);
      screenshotReadPath = path.join(OUTPUTS_DIR, screenshotFileName);
      console.error(`📸 Reference image secured as: ${screenshotFileName} (Type: ${imageType})`);
    }

    this.broadcast({ type: "NEW_SCREENSHOT" });

    // Read the screenshot as base64 for the backend
    const imageBase64 = await this.storageService.readFileAsBase64(screenshotReadPath);

    let effectiveStyle = style_context;

    // If no specific style context, try to load from the local theme.md
    if (!effectiveStyle) {
      effectiveStyle = await this.storageService.getStyle();
    }

    if (!effectiveStyle || effectiveStyle.trim().length < 10) {
      throw new Error("No architectural style defined. Please set a theme first.");
    }

    // Optional: Fetch history from manifest if memory is enabled
    let history = null;
    if (config.enableMemory) {
      const manifest = await this.storageService.getManifest();
      if (manifest && manifest.length > 0) {
        // Take up to the last 3 entries for context
        const recent = manifest.slice(0, 3).reverse();
        history = recent.map(entry => {
          let h = `User: ${entry.prompt}`;
          if (entry.text) h += `\nArchitect: ${entry.text}`;
          return h;
        }).join("\n\n");
        console.error(`🧠 Memory enabled. Passing history (${recent.length} entries)`);
      }
    }

    // Now do the slow Gemini call
    const { imageBytes, text } = await this.backendService.generateConcept(
      prompt, effectiveStyle, history, imageBase64, imageType,
      (msg) => this.broadcast({ type: 'GENERATION_STATUS', message: msg }),
      maxOutputTokens
    );
    
    const conceptFileName = await this.storageService.saveConcept(imageBytes, timestamp);

    const newEntry = {
      id: timestamp,
      timestamp: new Date().toISOString(),
      prompt: prompt,
      theme: extractTheme(effectiveStyle),
      conceptFile: conceptFileName,
      screenshotFile: originalScreenshotName,
      text: text
    };

    await this.storageService.updateManifest(newEntry);
    this.broadcast({ type: "NEW_CONCEPT" });

    const conceptPath = path.join(OUTPUTS_DIR, conceptFileName);
    
    return { conceptPath, conceptFileName, timestamp, newEntry };
  }

  async generateConceptFromUpload(prompt, imageData, imageType, maxOutputTokens) {
    await this.storageService.ensureDirs();

    if (!prompt) {
      throw new Error("A prompt is required when uploading an image.");
    }

    // Save the upload file first so subsequent generations from the same image
    // share one upload card in the gallery (same screenshotFile in the manifest).
    const timestamp = Date.now();
    const uploadFileName = await this.storageService.saveUpload(imageData, timestamp);
    console.error(`📸 Image upload secured as: ${uploadFileName}`);

    // Delegate to generateConcept — it detects upload_* files already in OUTPUTS_DIR
    // and reuses them, ensuring the upload card groups all its renderings together.
    const uploadPath = path.join(OUTPUTS_DIR, uploadFileName);
    return this.generateConcept(prompt, null, uploadPath, imageType, maxOutputTokens);
  }
}

function extractTheme(styleContent) {
  if (!styleContent) return null;
  const h1 = styleContent.split('\n').find(l => l.startsWith('# '));
  if (h1) return h1.replace(/^#\s+/,'').replace(/^architectural specification:\s*/i, '').trim();
  return null;
}
