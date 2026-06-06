import os from "os";
import { exec } from "child_process";
import { promisify } from "util";
import { writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const execAsync = promisify(exec);

/**
 * Opens an image file using the platform's default viewer.
 * When captureScreen and displays are provided on macOS, moves the Preview
 * window to whichever screen is NOT being used for capture.
 */
export async function openImage(filePath, { captureScreen = null, displays = [] } = {}) {
  const platform = os.platform();

  try {
    if (platform === "darwin") {
      await execAsync(`open -g -a Preview "${filePath}"`);
      console.error(`🖼️ Image opened in Preview: ${filePath}`);

      if (captureScreen !== null && displays.length > 1) {
        const captureDisplay = displays.find(d => String(d.id) === String(captureScreen));
        const captureIsPrimary = !captureDisplay || captureDisplay.primary;
        // NSScreen.screens() item 1 is always main (primary); item 2 is first secondary
        const targetNSIndex = captureIsPrimary ? 1 : 0;
        _movePreviewToNSScreen(targetNSIndex).catch(() => {});
      }
    } else if (platform === "win32") {
      await execAsync(`start "" "${filePath}"`);
      console.error(`🖼️ Image opened in default viewer: ${filePath}`);
    } else {
      console.error(`🖼️ Open command skipped on unsupported platform: ${platform}. Concept at: ${filePath}`);
    }
  } catch (err) {
    console.error(`❌ Failed to open image: ${err.message}`);
  }
}

async function _movePreviewToNSScreen(nsScreenIndex) {
  const script = `
use framework "AppKit"
use scripting additions

set allScreens to (current application's NSScreen's screens()) as list
if (count of allScreens) <= ${nsScreenIndex} then return

set mainScreen to current application's NSScreen's mainScreen()
set mainH to ((mainScreen's frame())'s |size|'s height) as integer

set targetScreen to item ${nsScreenIndex + 1} of allScreens
set f to targetScreen's visibleFrame()

set nsX to (f's origin's x) as integer
set nsY to (f's origin's y) as integer
set nsW to (f's |size|'s width) as integer
set nsH to (f's |size|'s height) as integer

-- Convert NSScreen bottom-left coords to Quartz top-left coords
set bLeft to nsX + 50
set bTop to mainH - nsY - nsH + 50
set bRight to nsX + nsW - 50
set bBottom to mainH - nsY - 50

delay 1
tell application "Preview"
  if (count of windows) > 0 then
    set bounds of front window to {bLeft, bTop, bRight, bBottom}
  end if
end tell
`;

  const tmpFile = join(tmpdir(), `architect_${Date.now()}.applescript`);
  await writeFile(tmpFile, script);
  try {
    await execAsync(`osascript "${tmpFile}"`);
    console.error(`🖥️ Preview moved to screen index ${nsScreenIndex}`);
  } finally {
    unlink(tmpFile).catch(() => {});
  }
}
