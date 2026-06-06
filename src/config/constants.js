import os from "os";
import path from "path";

export const PORT = 8383;
export const getScreenshotsDir = () => {
  if (os.platform() === "win32") {
    return path.join(process.env.APPDATA, ".minecraft", "screenshots");
  }
  return path.join(os.homedir(), "Library", "Application Support", "minecraft", "screenshots");
};

export const APP_DATA_DIR = path.join(os.homedir(), ".voxel-architect");
export const OUTPUTS_DIR = path.join(APP_DATA_DIR, "outputs");
export const LIVE_SCREENSHOTS_DIR = path.join(APP_DATA_DIR, "live_screenshots");
export const SCREENSHOTS_DIR = getScreenshotsDir();
export const STYLE_SPEC_FILE = path.join(APP_DATA_DIR, "theme.md");
export const MANIFEST_FILE = path.join(OUTPUTS_DIR, "manifest.json");
export const CONFIG_FILE = path.join(APP_DATA_DIR, "config.json");
export const PENDING_COMMAND_FILE = path.join(APP_DATA_DIR, "pending_command.txt");
