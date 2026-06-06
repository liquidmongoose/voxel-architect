import fs from 'node:fs';
import path from 'node:path';
import { APP_DATA_DIR } from '../config/constants.js';

// Ensure the directory exists
if (!fs.existsSync(APP_DATA_DIR)) {
  fs.mkdirSync(APP_DATA_DIR, { recursive: true });
}

const LOG_FILE = path.join(APP_DATA_DIR, 'architect-debug.log');

export const logger = {
  _write: (level, message, ...args) => {
    const timestamp = new Date().toISOString();
    let formattedArgs = args.map(arg => 
      typeof arg === 'object' ? JSON.stringify(arg, null, 2) : arg
    ).join(' ');
    
    const logLine = `[${timestamp}] [${level}] ${message} ${formattedArgs}\n`;
    
    // Always write to file
    fs.appendFileSync(LOG_FILE, logLine);
    
    // Always write to stderr (safe for MCP)
    process.stderr.write(logLine);
  },

  info: (msg, ...args) => logger._write('INFO', msg, ...args),
  error: (msg, ...args) => logger._write('ERROR', msg, ...args),
  warn: (msg, ...args) => logger._write('WARN', msg, ...args),
  debug: (msg, ...args) => logger._write('DEBUG', msg, ...args)
};

// Initial log entry
logger.info('--- LOGGER INITIALIZED ---');
