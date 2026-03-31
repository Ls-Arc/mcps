import path from 'node:path';

export interface RuntimeConfig {
  dataFilePath: string;
  exportDirectory: string;
}

export function getRuntimeConfig(): RuntimeConfig {
  const projectRoot = process.cwd();
  const dataFilePath = process.env.HOPPSCOTCH_MCP_DATA_FILE
    ? path.resolve(process.env.HOPPSCOTCH_MCP_DATA_FILE)
    : path.join(projectRoot, 'data', 'hoppscotch-data.json');

  const exportDirectory = process.env.HOPPSCOTCH_MCP_EXPORT_DIR
    ? path.resolve(process.env.HOPPSCOTCH_MCP_EXPORT_DIR)
    : path.join(projectRoot, 'exports');

  return {
    dataFilePath,
    exportDirectory,
  };
}
