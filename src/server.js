import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import express from "express";
import path from "path";
import fs from "node:fs/promises";
import os from "node:os";
import { fileURLToPath } from "url";
import "dotenv/config";
import { exec } from "child_process";

import { PORT, OUTPUTS_DIR, SCREENSHOTS_DIR, LIVE_SCREENSHOTS_DIR } from "./config/constants.js";
import { BackendService } from "./services/backend.service.js";
import { StorageService } from "./services/storage.service.js";
import { ConceptService } from "./services/concept.service.js";
import { ScreenCaptureService } from "./services/screen-capture.service.js";
import { createStyleRouter } from "./routes/style.js";
import { createScreenshotsRouter } from "./routes/screenshots.js";
import { createCommandsRouter } from "./routes/commands.js";
import { createConceptsRouter } from "./routes/concepts.js";
import { createConfigRouter } from "./routes/config.js";
import { setupMcpTools } from "./mcp/tools.js";
import { logger } from "./utils/logger.js";

const getAppDir = () => {
  try {
    const __filename = fileURLToPath(import.meta.url);
    return path.dirname(__filename);
  } catch {
    return __dirname;
  }
};

const APP_DIR = getAppDir();

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? `start "" "${url}"`
      : process.platform === 'darwin' ? `open "${url}"`
          : `xdg-open "${url}"`;
  exec(cmd, (err) => {
    if (err) logger.warn(`⚠️ Could not open browser automatically: ${err.message}`);
  });
}
const assetRoot = path.join(APP_DIR, "..");
const PUBLIC_DIR = path.join(assetRoot, "public");

process.on('unhandledRejection', (reason, promise) => {
  logger.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err) => {
  logger.error('❌ Uncaught Exception:', err);
});

// Strict stdout protection
console.log = (...args) => {
  logger.warn("STDOUT POLLUTION PREVENTED:", ...args);
};

async function start() {
  logger.info("🚀 INITIALIZING VOXEL ARCHITECT...");

  // Load .env explicitly — check the documented user config location first so
  // a dev-workspace .env in cwd/APP_DIR never shadows ~/.voxel-architect/.env.
  const potentialEnvPaths = [
    path.join(os.homedir(), ".voxel-architect", ".env"),
    path.join(process.cwd(), ".env"),
    path.join(APP_DIR, "..", ".env"),
  ];

  let envConfig = {};
  for (const envPath of potentialEnvPaths) {
    try {
      const content = await fs.readFile(envPath, "utf8");
      const lines = content.split("\n");
      for (const line of lines) {
        const [key, ...valueParts] = line.split("=");
        if (key && valueParts.length > 0) {
          envConfig[key.trim()] = valueParts.join("=").trim();
        }
      }
      logger.info(`📝 Found and parsing .env at: ${envPath}`);
      break; // Stop at first found .env
    } catch {
      // Continue searching
    }
  }

  if (envConfig.ARCHITECT_UNLOCK_KEY && !process.env.ARCHITECT_UNLOCK_KEY) {
    process.env.ARCHITECT_UNLOCK_KEY = envConfig.ARCHITECT_UNLOCK_KEY;
    logger.info("✅ Set ARCHITECT_UNLOCK_KEY from .env");
  } else if (process.env.ARCHITECT_UNLOCK_KEY) {
    logger.info("✅ ARCHITECT_UNLOCK_KEY already set via environment");
  }

  if (envConfig.BACKEND_URL && !process.env.BACKEND_URL) {
    process.env.BACKEND_URL = envConfig.BACKEND_URL;
    logger.info(`✅ Set BACKEND_URL from .env: ${process.env.BACKEND_URL}`);
  } else if (process.env.BACKEND_URL) {
    logger.info(`✅ BACKEND_URL already set via environment: ${process.env.BACKEND_URL}`);
  }

  if (envConfig.EXTRA_API_HEADERS && !process.env.EXTRA_API_HEADERS) {
    process.env.EXTRA_API_HEADERS = envConfig.EXTRA_API_HEADERS;
    logger.info("✅ Set EXTRA_API_HEADERS from .env");
  }

  const UNLOCK_KEY = process.env.ARCHITECT_UNLOCK_KEY;
  const BACKEND_URL = process.env.BACKEND_URL || "https://api.voxelarchitect.ai";

  if (!UNLOCK_KEY) {
    logger.warn("⚠️  ARCHITECT_UNLOCK_KEY is NOT set. Most tools will fail until a key is provided via the mobile app.");
  }

  try {
    logger.info("📂 Setting up storage...");
    const storageService = new StorageService();
    await storageService.ensureDirs();
    logger.info("✅ Storage ready.");

    const screenCaptureService = new ScreenCaptureService();
    const backendService = new BackendService(UNLOCK_KEY, BACKEND_URL);

    let sseClients = [];
    const broadcast = (data) => {
      logger.debug("📡 Broadcasting SSE event:", data.type);
      sseClients.forEach((c) => {
        try {
          c.res.write(`data: ${JSON.stringify(data)}\n\n`);
        } catch (e) {
          logger.debug("SSE broadcast failed for client:", e.message);
        }
      });
    };

    const conceptService = new ConceptService(backendService, storageService, broadcast, screenCaptureService);

    /**
     * WEB SERVER SETUP (app configured here; listen happens after MCP connects)
     */
    logger.info(`🌐 Configuring Gallery Server...`);
    const app = express();
    app.use(express.json({ limit: '50mb' }));
    app.use(express.static(PUBLIC_DIR));
    app.use("/outputs", express.static(OUTPUTS_DIR));
    app.use("/screenshots", express.static(SCREENSHOTS_DIR));
    app.use("/live_screenshots", express.static(LIVE_SCREENSHOTS_DIR));

    app.use("/api/style", createStyleRouter(backendService, storageService, broadcast));
    app.use("/api/screenshots", createScreenshotsRouter(storageService, screenCaptureService, broadcast));
    app.use("/api/command", createCommandsRouter(conceptService, storageService, broadcast, screenCaptureService));
    app.use("/api/concepts", createConceptsRouter(storageService));
    app.use("/api/config", createConfigRouter(storageService, backendService, screenCaptureService));

    app.get("/events", (req, res) => {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders();
      const clientId = Date.now();
      sseClients.push({ id: clientId, res });
      req.on("close", () => {
        sseClients = sseClients.filter((c) => c.id !== clientId);
      });
    });

    app.get("/", (req, res) => {
      res.sendFile(path.join(PUBLIC_DIR, "index.html"));
    });

    /**
     * MCP SERVER SETUP (before Express — must complete handshake before any timeout)
     */
    logger.info("🛠️  Configuring MCP Server...");
    const server = new Server(
        {
          name: "voxel-architect",
          version: "3.2.0",
        },
        {
          capabilities: {
            tools: {},
            resources: {},
            logging: {},
          },
        }
    );

    logger.info("🛠️  Registering Tools & Resources...");
    setupMcpTools(server, conceptService, storageService, backendService, broadcast, screenCaptureService);
    logger.info("✅ Tools registered.");

    // Detect whether an MCP client is driving the process.
    // Primary signal: an MCP client pipes stdin (not a TTY); a human running
    // standalone in a terminal has process.stdin.isTTY === true. This is
    // deterministic at startup, with no dependency on listener-vs-transport
    // timing. Secondary guard: if any stdin data arrives (e.g. piped from a
    // non-MCP context), treat it as client-driven too.
    let mcpClientDetected = process.stdin.isTTY !== true;
    process.stdin.on('data', () => { mcpClientDetected = true; });

    const transport = new StdioServerTransport();

    logger.info("🔌 Connecting MCP Transport (Handshake Start)...");
    await server.connect(transport);
    logger.info("✅ MCP TRANSPORT CONNECTED SUCCESSFULLY.");

    /**
     * WEB SERVER SETUP (after MCP — non-blocking so extension-mode timeouts don't kill startup)
     */
    logger.info(`🌐 Starting Gallery Server on port ${PORT}...`);
    {
      const httpServer = app.listen(PORT, () => {
        logger.info(`✅ GALLERY SERVER LISTENING ON PORT ${PORT}`);
        // Open the browser automatically when running standalone (no MCP client).
        // Always opens to bare "/" — the SPA decides what to show: if there's no
        // valid key, its boot-time usage check (401/403) surfaces the key-entry
        // overlay on its own, so no special onboarding URL is needed here.
        //
        // Decision: skip if an MCP client is driving the process. Otherwise open
        // when autoOpenBrowser isn't disabled. The one override — open even when
        // autoOpenBrowser is disabled if no unlock key is set — exists so a
        // keyless user is never left with a running server and no window to
        // enter their key into.
        //
        // The short delay lets the "listening" log land first and gives a piped
        // non-MCP stdin a moment to flip mcpClientDetected.
        setTimeout(async () => {
          if (mcpClientDetected) {
            logger.info("🔌 MCP client detected — leaving browser to the client.");
            return;
          }
          const hasKey = !!UNLOCK_KEY;
          let autoOpen = true;
          try {
            autoOpen = (await storageService.getConfig()).autoOpenBrowser !== false;
          } catch (e) {
            logger.warn(`⚠️ Could not read config for browser-open decision: ${e.message}. Defaulting to open.`);
          }

          if (autoOpen) {
            logger.info("🌐 Opening Voxel Architect AI in your browser...");
            openBrowser(`http://localhost:${PORT}`);
          } else if (!hasKey) {
            logger.info("🌐 autoOpenBrowser is off, but no key is set — opening so you can enter one...");
            openBrowser(`http://localhost:${PORT}`);
          } else {
            logger.info("🌐 autoOpenBrowser is disabled — skipping. Visit http://localhost:" + PORT + " manually.");
          }

          // Persist config so a fresh install gets a config.json the gallery UI
          // can write toggles into. Idempotent and best-effort — never block or
          // crash startup over it.
          try {
            await storageService.markFirstRunComplete();
          } catch (e) {
            logger.warn(`⚠️ Could not persist first-run state: ${e.message}`);
          }
        }, 1500);
      });
      // If the port is unavailable (e.g. extension sandbox, prior instance), log and continue.
      httpServer.on('error', (err) => {
        logger.warn(`⚠️ Gallery server failed on port ${PORT}: ${err.message}. Mobile gallery unavailable.`);
      });
      // 6 minutes — slightly longer than the backend's 5-minute abort, so hung
      // upstream calls time out before the HTTP connection hangs indefinitely.
      httpServer.setTimeout(360000);
    }

    logger.info("📸 Initializing screen capture (async)...");
    screenCaptureService.init().then(() => {
      logger.info("✅ Screen capture running.");
    }).catch(err => {
      logger.error("⚠️ Screen capture error:", err.message);
    });

    logger.info("🚀 STARTUP COMPLETE.");
  } catch (err) {
    logger.error("FATAL ERROR DURING STARTUP:", err);
    process.exit(1);
  }
}

start().catch(error => {
  logger.error("Fatal error in start execution:", error);
  process.exit(1);
});