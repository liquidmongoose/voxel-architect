import fs from "fs/promises";
import path from "path";
import os from "os";
import {
  MANIFEST_FILE,
  STYLE_SPEC_FILE,
  OUTPUTS_DIR,
  SCREENSHOTS_DIR,
  LIVE_SCREENSHOTS_DIR,
  PENDING_COMMAND_FILE,
  CONFIG_FILE
} from "../config/constants.js";

export class StorageService {
  constructor() {
    this._manifestQueue = Promise.resolve();
  }

  async ensureDirs() {
    await fs.mkdir(OUTPUTS_DIR, { recursive: true });
    await fs.mkdir(LIVE_SCREENSHOTS_DIR, { recursive: true });
  }

  async getStyle() {
    try {
      return await fs.readFile(STYLE_SPEC_FILE, "utf8");
    } catch {
      return null;
    }
  }

  async saveStyle(content) {
    await fs.writeFile(STYLE_SPEC_FILE, content);
  }

  async getManifest() {
    try {
      const data = await fs.readFile(MANIFEST_FILE, "utf8");
      return JSON.parse(data);
    } catch {
      return [];
    }
  }

  async updateManifest(newEntry) {
    this._manifestQueue = this._manifestQueue.then(async () => {
      const manifest = await this.getManifest();
      manifest.unshift(newEntry);
      await fs.writeFile(MANIFEST_FILE, JSON.stringify(manifest, null, 2));
    });
    return this._manifestQueue;
  }

  async getScreenshots(page = 0, limit = 20, type = null) {
    // 1. Get Minecraft screenshots
    const mcFiles = await fs.readdir(SCREENSHOTS_DIR).catch(() => []);
    const mcPngs = mcFiles.filter((f) => f.endsWith(".png"));

    const mcStats = await Promise.all(
        mcPngs.map(async (f) => {
          const filePath = path.join(SCREENSHOTS_DIR, f);
          const stats = await fs.stat(filePath);
          return { name: f, mtime: stats.mtime, timestamp: stats.mtime.getTime(), type: "minecraft", fullPath: filePath };
        })
    );

    // 2. Get live screenshots (temporary/on-demand)
    const liveFiles = await fs.readdir(LIVE_SCREENSHOTS_DIR).catch(() => []);
    const liveStats = await Promise.all(
        liveFiles.filter(f => f.endsWith(".png")).map(async (f) => {
          const filePath = path.join(LIVE_SCREENSHOTS_DIR, f);
          const stats = await fs.stat(filePath);
          return { name: f, mtime: stats.mtime, timestamp: stats.mtime.getTime(), type: "live", fullPath: filePath };
        })
    );

    // 3. Get used/secured images and uploads from outputs
    const outputFiles = await fs.readdir(OUTPUTS_DIR).catch(() => []);

    // Only include secured images if they are referenced in the manifest (prevents stale ghosts)
    const manifest = await this.getManifest();
    const manifestFiles = new Set(manifest.map(e => e.screenshotFile));

    const securedStats = [];
    const uploadStats = [];

    for (const f of outputFiles) {
      if (!f.endsWith(".png")) continue;

      const isUpload = f.startsWith("upload_");
      // mc_ and captured_ are internal pipeline copies — never shown as screenshot cards
      const isSecured = f.startsWith("live_") || f.startsWith("input_");

      if (isUpload || (isSecured && manifestFiles.has(f))) {
        const filePath = path.join(OUTPUTS_DIR, f);
        const stats = await fs.stat(filePath);

        const entry = {
          name: f,
          mtime: stats.mtime,
          timestamp: stats.mtime.getTime(),
          type: isUpload ? "upload" : "live",
          fullPath: filePath
        };

        if (isUpload) uploadStats.push(entry);
        else securedStats.push(entry);
      }
    }

    // Filter by type before paginating
    let combined;
    if (type === 'minecraft') combined = mcStats;
    else if (type === 'live') combined = [...liveStats, ...securedStats];
    else if (type === 'upload') combined = uploadStats;
    else combined = [...mcStats, ...liveStats, ...securedStats, ...uploadStats];

    // De-duplicate by name
    const unique = Array.from(new Map(combined.map(item => [item.name, item])).values());

    return unique.sort((a, b) => b.timestamp - a.timestamp).slice(page * limit, (page + 1) * limit);
  }

  async saveConcept(imageData, timestamp) {
    const fileName = `concept_${timestamp}.png`;
    const filePath = path.join(OUTPUTS_DIR, fileName);
    await fs.writeFile(filePath, imageData, "base64");
    return fileName;
  }

  async copyScreenshot(screenshotPath, timestamp, type = "live") {
    let prefix = "captured";
    if (type === "upload") prefix = "upload";
    if (type === "minecraft") prefix = "mc";

    const fileName = `${prefix}_${timestamp}.png`;
    const destPath = path.join(OUTPUTS_DIR, fileName);
    await fs.copyFile(screenshotPath, destPath);
    return fileName;
  }

  async saveToPictures(fileName) {
    const safeName = path.basename(fileName);
    const sourcePath = path.join(OUTPUTS_DIR, safeName);
    const resolved = path.resolve(sourcePath);
    if (!resolved.startsWith(path.resolve(OUTPUTS_DIR) + path.sep)) {
      throw new Error("Invalid file path");
    }
    const picturesDir = path.join(os.homedir(), "Pictures");
    await fs.mkdir(picturesDir, { recursive: true });

    let destName = safeName;
    let destPath = path.join(picturesDir, destName);
    let counter = 1;

    const ext = path.extname(safeName);
    const base = path.basename(safeName, ext);

    while (true) {
      try {
        await fs.access(destPath);
        destName = `${base}_${counter}${ext}`;
        destPath = path.join(picturesDir, destName);
        counter++;
      } catch {
        break;
      }
    }

    await fs.copyFile(sourcePath, destPath);
    return destPath;
  }

  async saveUpload(imageData, timestamp) {
    const fileName = `upload_${timestamp}.png`;
    const filePath = path.join(OUTPUTS_DIR, fileName);
    // Remove data:image/png;base64, prefix if present
    const base64Data = imageData.replace(/^data:image\/\w+;base64,/, "");
    await fs.writeFile(filePath, base64Data, "base64");
    return fileName;
  }

  async getPendingCommand() {
    try {
      const command = await fs.readFile(PENDING_COMMAND_FILE, "utf8");
      await fs.unlink(PENDING_COMMAND_FILE);
      return command;
    } catch {
      return null;
    }
  }

  async getConfig() {
    const defaults = {
      autoOpenImages: false,
      enableMemory: false,
      captureScreen: null,
      autoOpenBrowser: true,
    };
    try {
      const data = await fs.readFile(CONFIG_FILE, "utf8");
      // Merge over defaults so configs written before autoOpenBrowser existed
      // still get the field (and any future fields) without losing user values.
      return { ...defaults, ...JSON.parse(data) };
    } catch {
      return defaults;
    }
  }

  async saveConfig(config) {
    await fs.writeFile(CONFIG_FILE, JSON.stringify(config, null, 2));
  }

  /**
   * First run = no config file has ever been written. ensureDirs() creates the
   * data directories but never the config file, so its absence is a reliable
   * signal that the user has not completed onboarding.
   */
  async isFirstRun() {
    try {
      await fs.access(CONFIG_FILE);
      return false;
    } catch {
      return true;
    }
  }

  /**
   * Persist the current config (creating the file) so subsequent launches are
   * no longer treated as first run. Idempotent — safe to call every startup.
   */
  async markFirstRunComplete() {
    if (await this.isFirstRun()) {
      await this.saveConfig(await this.getConfig());
    }
  }

  async readFileAsBase64(filePath) {
    return await fs.readFile(filePath, "base64");
  }
}