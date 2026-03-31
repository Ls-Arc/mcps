import fs from 'node:fs';
import path from 'node:path';
import { getRuntimeConfig } from './config.js';
import { createServer, startStdioServer } from './server.js';
import { JsonHoppscotchStore } from './storage/json-store.js';

function loadProjectEnvFile(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) {
    return;
  }

  if (typeof process.loadEnvFile !== 'function') {
    throw new Error('This runtime does not support process.loadEnvFile(). Use Node.js 20.12+ or export env vars manually.');
  }

  process.loadEnvFile(envPath);
}

async function main(): Promise<void> {
  loadProjectEnvFile();
  const config = getRuntimeConfig();
  const store = new JsonHoppscotchStore(config.dataFilePath, config.exportDirectory);
  const server = createServer(store, config.dataFilePath);

  await startStdioServer(server);
  console.error(`mcp-hoppscotch listening on stdio using ${config.dataFilePath}`);
}

main().catch((error) => {
  console.error('Fatal error while starting mcp-hoppscotch:', error);
  process.exit(1);
});
