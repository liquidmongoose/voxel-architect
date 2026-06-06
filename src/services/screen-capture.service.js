import screenshot from "screenshot-desktop";
import path from "path";
import fs from "fs/promises";
import { LIVE_SCREENSHOTS_DIR } from "../config/constants.js";
import { ERR_SCREEN_CAPTURE_PERMISSION } from "../config/errors.js";

export class ScreenCaptureService {
  constructor() {
    this.latestScreenshot = null;
  }

  async init() {
    await fs.mkdir(LIVE_SCREENSHOTS_DIR, { recursive: true });
    // Clear any old captures from previous sessions
    try {
      const files = await fs.readdir(LIVE_SCREENSHOTS_DIR);
      for (const file of files) {
        await fs.unlink(path.join(LIVE_SCREENSHOTS_DIR, file)).catch(() => {});
      }
    } catch {
      // Ignore if dir doesn't exist yet
    }
  }

  async listDisplays() {
    return screenshot.listDisplays();
  }

  async captureNow(screenId = null) {
    const timestamp = Date.now();
    const fileName = `live_${timestamp}.png`;
    const filePath = path.join(LIVE_SCREENSHOTS_DIR, fileName);

    const opts = { filename: filePath };
    if (screenId !== null && screenId !== undefined) opts.screen = screenId;
    try {
      await screenshot(opts);
    } catch (err) {
      if (
        err.code === 'EPERM' || err.code === 'EACCES' ||
        /permission|denied|not permitted/i.test(err.message)
      ) {
        throw new Error(ERR_SCREEN_CAPTURE_PERMISSION, { cause: err });
      }
      throw err;
    }
    this.latestScreenshot = filePath;
    return filePath;
  }

  getLatestLiveScreenshot() {
    return this.latestScreenshot;
  }
}
