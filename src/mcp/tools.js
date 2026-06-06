import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema
} from "@modelcontextprotocol/sdk/types.js";
import {
  PORT
} from "../config/constants.js";
import { ERR_NO_SCREENSHOTS } from "../config/errors.js";
import fs from "fs/promises";
import path from "path";
import os from "os";
import qrcode from "qrcode-terminal";
import { openImage } from "../utils/open-image.js";

import { logger } from "../utils/logger.js";

export function setupMcpTools(server, conceptService, storageService, backendService, broadcast, screenCaptureService) {
  server.setRequestHandler(ListResourcesRequestSchema, async () => {
    logger.info("📥 MCP: ListResourcesRequest received");
    return {
      resources: [
        {
          uri: "mcp://voxel-architect/style",
          name: "Current Architectural Style Specification",
          mimeType: "text/markdown",
          description: "The rules, materials, and palette for the current Minecraft build project.",
        },
      ],
    };
  });

  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    logger.info("📥 MCP: ReadResourceRequest received", request.params.uri);
    if (request.params.uri === "mcp://voxel-architect/style") {
      const content = await storageService.getStyle();
      return {
        contents: [{ uri: request.params.uri, mimeType: "text/markdown", text: content }],
      };
    }
    throw new Error(`Resource not found: ${request.params.uri}`);
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    logger.info("📥 MCP: ListToolsRequest received");
    const tools = [
        {
          name: "get_remote_control_info",
          description: "Returns the local URL and an ASCII QR code to connect a mobile device as a remote control and visual gallery.",
          inputSchema: { type: "object", properties: {} },
        },
        {
          name: "capture_build_context",
          description: "Captures and returns the latest Minecraft screenshot to provide visual context for the architect. Required for 'Voxel Extension' mode.",
          inputSchema: { type: "object", properties: {} },
        },
        {
          name: "poll_mobile_commands",
          description: "Checks if the user has queued any generation commands from their mobile remote control.",
          inputSchema: { type: "object", properties: {} },
        },
        {
          name: "establish_architectural_style",
          description: "Generates and saves a formal 'Architectural Specification' for a chosen theme. This serves as the material and structural guide for all future concepts.",
          inputSchema: {
            type: "object",
            properties: {
              theme: { type: "string", description: "The theme (e.g. 'Gothic Cathedral', 'Floating Islands')" },
            },
            required: ["theme"],
          },
        },
        {
          name: "visualize_architectural_concept",
          description: "Generates a high-fidelity Minecraft architectural visualization based on the current style and a visual reference image.",
          inputSchema: {
            type: "object",
            properties: {
              prompt: { type: "string", description: "What to build or change (e.g., 'add a wooden porch')" },
              style_context: { type: "string", description: "Optional: override style rules for this specific call" },
              screenshot_path: { type: "string", description: "Optional: path to a specific reference image" },
            },
            required: ["prompt"],
          },
        },
        {
          name: "get_architect_status",
          description: "Returns the current system health, including unlock status, backend connectivity, and remaining AI credits.",
          inputSchema: { type: "object", properties: {} },
        },
        {
          name: "set_unlock_key",
          description: "Saves the user's Voxel Architect AI activation key and verifies it against the backend. Ask the user to paste their key from their purchase confirmation email.",
          inputSchema: {
            type: "object",
            properties: {
              unlock_key: { type: "string", description: "The UUID v4 activation key from the purchase confirmation email." },
            },
            required: ["unlock_key"],
          },
        },
    ];
    logger.info(`📤 MCP: Returning ${tools.length} tools`);
    return { tools };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    logger.info(`📥 MCP: CallToolRequest received: ${name}`, args);

    try {
      if (name === "get_architect_status") {
        const hasKey = !!backendService.unlockKey;
        let usage = null;
        let error = null;
        
        if (hasKey) {
          try {
            usage = await backendService.getUsage();
          } catch (e) {
            error = e.message;
          }
        }

        return {
          content: [
            { type: "text", text: `Architect Unlock Status: ${hasKey ? "✅ UNLOCKED" : "❌ LOCKED — use set_unlock_key to activate"}` },
            { type: "text", text: `Backend Connectivity: ${hasKey ? (error ? `⚠️ ERROR: ${error}` : "✅ CONNECTED") : "🚫 KEY REQUIRED"}` },
            { type: "text", text: usage ? `Remaining Credits: ${usage.credits}` : "" }
          ].filter(c => c.text !== "")
        };
      }

      if (name === "get_remote_control_info") {
        const localUrl = `http://${getLocalIp()}:${PORT}`;
        let qrCodeAscii = "";
        await new Promise((resolve) => {
          qrcode.generate(localUrl, { small: true }, (code) => {
            qrCodeAscii = code;
            resolve();
          });
        });

        return {
          content: [
            { type: "text", text: `Remote Control URL: ${localUrl}` },
            { type: "text", text: `\n${qrCodeAscii}\n` },
            { type: "text", text: "Scan this QR code with your mobile device to open the remote control and view your gallery." }
          ]
        };
      }

      if (name === "poll_mobile_commands") {
        const command = await storageService.getPendingCommand();
        return { content: [{ type: "text", text: command ? `New command from mobile: ${command}` : "No pending commands from mobile device." }] };
      }

      if (name === "capture_build_context") {
        const screenshots = await storageService.getScreenshots(0, 1);
        if (screenshots.length === 0) throw new Error(ERR_NO_SCREENSHOTS);

        const latest = screenshots[0];
        const fullPath = latest.fullPath;
        const data = await fs.readFile(fullPath, { encoding: "base64" });

        return {
          content: [
            { type: "text", text: `Captured build context from: ${latest.name}` },
            { type: "image", data: data, mimeType: "image/png" },
          ],
        };
      }

      if (name === "establish_architectural_style") {
        const { theme } = args;
        const spec = await backendService.generateStyle(theme);
        await storageService.saveStyle(spec);
        
        broadcast({ type: "STYLE_UPDATED" });

        return {
          content: [
            { type: "text", text: `✅ Architectural Style Established: ${theme}` },
            { type: "text", text: spec }
          ],
        };
      }

      if (name === "visualize_architectural_concept") {
        const { prompt, style_context, screenshot_path } = args;
        // Default to minecraft type for these MCP calls unless live is requested
        const imageType = prompt.toLowerCase().includes("current screen") ? "live" : "minecraft";
        
        const { conceptPath } = await conceptService.generateConcept(prompt, style_context, screenshot_path, imageType);

        const config = await storageService.getConfig();
        if (config.autoOpenImages) {
          const displays = config.captureScreen != null ? await screenCaptureService.listDisplays().catch(() => []) : [];
          await openImage(conceptPath, { captureScreen: config.captureScreen, displays });
        }

        return {
          content: [{ type: "text", text: `Visualization generated and synced to remote control gallery: ${conceptPath}` }],
        };
      }

      if (name === "set_unlock_key") {
        const { unlock_key } = args;

        // Persist to ~/.voxel-architect/.env
        const envPath = path.join(os.homedir(), ".voxel-architect", ".env");
        await fs.mkdir(path.dirname(envPath), { recursive: true });
        let envContent = "";
        try { envContent = await fs.readFile(envPath, "utf8"); } catch { /* file may not exist yet */ }

        if (envContent.includes("ARCHITECT_UNLOCK_KEY=")) {
          envContent = envContent.replace(/ARCHITECT_UNLOCK_KEY=.*/, `ARCHITECT_UNLOCK_KEY=${unlock_key}`);
        } else {
          envContent += `\nARCHITECT_UNLOCK_KEY=${unlock_key}\n`;
        }
        await fs.writeFile(envPath, envContent.trim() + "\n");

        // Apply in-process so current session works immediately
        backendService.unlockKey = unlock_key;

        // Verify against the backend
        try {
          const usage = await backendService.getUsage();
          return {
            content: [
              { type: "text", text: `✅ Activation key saved and verified. Remaining credits: ${usage.credits}` }
            ]
          };
        } catch (e) {
          return {
            content: [
              { type: "text", text: `⚠️ Key saved, but verification failed: ${e.message}. Check that the backend is running and the key is correct.` }
            ]
          };
        }
      }

      throw new Error(`Tool not found: ${name}`);
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: `Error: ${error.message}` }] };
    }
  });
}

function getLocalIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === "IPv4" && !net.internal) {
        return net.address;
      }
    }
  }
  return "localhost";
}
