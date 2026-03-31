import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import * as z from 'zod/v4';
import { importCloudCollection } from './cloud-import.js';
import {
  DEFAULT_NATIVE_HOPPSCOTCH_COLLECTION_NAME,
  DEFAULT_NATIVE_HOPPSCOTCH_FLATTEN_FOLDERS,
} from './hoppscotch-native-export.js';
import type { JsonHoppscotchStore } from './storage/json-store.js';
import { textResult } from './utils.js';

const keyValueSchema = z.object({
  name: z.string().min(1),
  value: z.string(),
  enabled: z.boolean().optional(),
});

const requestBodySchema = z.object({
  mode: z.enum(['none', 'raw', 'json']),
  contentType: z.string().optional(),
  text: z.string().optional(),
});

const methodSchema = z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const createCollectionInputSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
});
const createRequestInputSchema = z.object({
  collectionId: z.string().min(1),
  folderPath: z.array(z.string().min(1)).optional(),
  name: z.string().min(1),
  method: methodSchema,
  url: z.string().url(),
  headers: z.array(keyValueSchema).optional(),
  queryParams: z.array(keyValueSchema).optional(),
  body: requestBodySchema.nullable().optional(),
  notes: z.string().optional(),
});
const updateRequestInputSchema = z.object({
  requestId: z.string().min(1),
  folderPath: z.array(z.string().min(1)).nullable().optional(),
  name: z.string().min(1).optional(),
  method: methodSchema.optional(),
  url: z.string().url().optional(),
  headers: z.array(keyValueSchema).optional(),
  queryParams: z.array(keyValueSchema).optional(),
  body: requestBodySchema.nullable().optional(),
  notes: z.string().nullable().optional(),
});
const getRequestInputSchema = z.object({
  requestId: z.string().min(1),
});
const listRequestsInputSchema = z.object({
  collectionId: z.string().optional(),
  folderPath: z.array(z.string().min(1)).optional(),
});
const searchRequestsInputSchema = z.object({
  query: z.string().min(1),
  collectionId: z.string().optional(),
});
const exportCollectionInputSchema = z.object({
  collectionId: z.string().min(1),
  outputPath: z.string().optional(),
});
const markRequestAsDraftInputSchema = z.object({
  requestId: z.string().min(1),
  draft: z.boolean().optional(),
  notes: z.string().nullable().optional(),
});
const listDraftRequestsInputSchema = z.object({
  collectionId: z.string().optional(),
  onlyReadyForPublish: z.boolean().optional(),
});
const setRequestPublishTargetInputSchema = z.object({
  requestId: z.string().min(1),
  targetCollectionName: z.string().nullable().optional(),
  targetFolderPath: z.array(z.string().min(1)).nullable().optional(),
});
const exportRequestInputSchema = z.object({
  requestId: z.string().min(1),
  outputPath: z.string().optional(),
});
const exportDraftBundleInputSchema = z.object({
  collectionId: z.string().optional(),
  requestIds: z.array(z.string().min(1)).optional(),
  onlyReadyForPublish: z.boolean().optional(),
  outputPath: z.string().optional(),
});
const exportRequestHoppscotchInputSchema = z.object({
  requestId: z.string().min(1),
  outputPath: z.string().optional(),
  collectionName: z.string().min(1).default(DEFAULT_NATIVE_HOPPSCOTCH_COLLECTION_NAME),
  flattenFolders: z.boolean().default(DEFAULT_NATIVE_HOPPSCOTCH_FLATTEN_FOLDERS),
});
const exportDraftBundleHoppscotchInputSchema = z.object({
  collectionId: z.string().optional(),
  requestIds: z.array(z.string().min(1)).optional(),
  onlyReadyForPublish: z.boolean().optional(),
  outputPath: z.string().optional(),
  collectionName: z.string().min(1).default(DEFAULT_NATIVE_HOPPSCOTCH_COLLECTION_NAME),
  flattenFolders: z.boolean().default(DEFAULT_NATIVE_HOPPSCOTCH_FLATTEN_FOLDERS),
});
const importCloudCollectionInputSchema = z.object({
  collectionId: z.string().min(1),
  pat: z.string().min(1).optional(),
  serverUrl: z.string().url().optional(),
  targetCollectionName: z.string().min(1).optional(),
  replaceExisting: z.boolean().optional(),
  includeRemoteMetadata: z.boolean().optional(),
});

export function createServer(store: JsonHoppscotchStore, dataFilePath: string): McpServer {
  const server = new McpServer(
    {
      name: 'mcp-hoppscotch',
      version: '0.1.0',
    },
    {
      capabilities: {
        logging: {},
      },
    },
  );

  server.registerTool(
    'create_collection',
    {
      title: 'Create collection',
      description: 'Create a new local Hoppscotch-style collection in the JSON datastore.',
      inputSchema: createCollectionInputSchema,
    },
    async ({ name, description }: z.infer<typeof createCollectionInputSchema>) => {
      const collection = await store.createCollection({ name, description });
      return textResult({ collection, dataFilePath });
    },
  );

  server.registerTool(
    'list_collections',
    {
      title: 'List collections',
      description: 'List available collections stored in the local JSON file.',
      inputSchema: z.object({}),
    },
    async () => {
      const collections = await store.listCollections();
      return textResult({ dataFilePath, collections });
    },
  );

  server.registerTool(
    'create_request',
    {
      title: 'Create request',
      description: 'Create a request inside a collection using a simple file-first structure.',
      inputSchema: createRequestInputSchema,
    },
    async (input: z.infer<typeof createRequestInputSchema>) => {
      const request = await store.createRequest(input);
      return textResult({ request, dataFilePath });
    },
  );

  server.registerTool(
    'update_request',
    {
      title: 'Update request',
      description: 'Update a stored request by id.',
      inputSchema: updateRequestInputSchema,
    },
    async (input: z.infer<typeof updateRequestInputSchema>) => {
      const request = await store.updateRequest(input);
      return textResult({ request, dataFilePath });
    },
  );

  server.registerTool(
    'get_request',
    {
      title: 'Get request',
      description: 'Fetch a single request by id from the local JSON datastore.',
      inputSchema: getRequestInputSchema,
    },
    async ({ requestId }: z.infer<typeof getRequestInputSchema>) => {
      const request = await store.getRequest(requestId);
      return textResult({ request, dataFilePath });
    },
  );

  server.registerTool(
    'list_requests',
    {
      title: 'List requests',
      description: 'List requests, optionally filtered by collection or folder path.',
      inputSchema: listRequestsInputSchema,
    },
    async ({ collectionId, folderPath }: z.infer<typeof listRequestsInputSchema>) => {
      const requests = await store.listRequests(collectionId, folderPath);
      return textResult({ dataFilePath, count: requests.length, requests });
    },
  );

  server.registerTool(
    'search_requests',
    {
      title: 'Search requests',
      description: 'Search requests by name, method, URL, notes, headers, query params, or folder path.',
      inputSchema: searchRequestsInputSchema,
    },
    async ({ query, collectionId }: z.infer<typeof searchRequestsInputSchema>) => {
      const requests = await store.searchRequests(query, collectionId);
      return textResult({ dataFilePath, count: requests.length, requests });
    },
  );

  server.registerTool(
    'mark_request_as_draft',
    {
      title: 'Mark request as draft',
      description: 'Mark or unmark a request as local draft and optionally store draft notes.',
      inputSchema: markRequestAsDraftInputSchema,
    },
    async (input: z.infer<typeof markRequestAsDraftInputSchema>) => {
      const request = await store.markRequestAsDraft(input);
      return textResult({ request, dataFilePath });
    },
  );

  server.registerTool(
    'list_draft_requests',
    {
      title: 'List draft requests',
      description: 'List local draft requests, optionally filtered by collection or publish readiness.',
      inputSchema: listDraftRequestsInputSchema,
    },
    async (input: z.infer<typeof listDraftRequestsInputSchema>) => {
      const requests = await store.listDraftRequests(input);
      return textResult({ dataFilePath, count: requests.length, requests });
    },
  );

  server.registerTool(
    'set_request_publish_target',
    {
      title: 'Set request publish target',
      description: 'Set manual publish target metadata for a request without performing any remote write.',
      inputSchema: setRequestPublishTargetInputSchema,
    },
    async (input: z.infer<typeof setRequestPublishTargetInputSchema>) => {
      const request = await store.setRequestPublishTarget(input);
      return textResult({ request, dataFilePath });
    },
  );

  server.registerTool(
    'export_request',
    {
      title: 'Export request',
      description: 'Export a single request to a standalone JSON file for manual Hoppscotch import or structured copy/paste.',
      inputSchema: exportRequestInputSchema,
    },
    async ({ requestId, outputPath }: z.infer<typeof exportRequestInputSchema>) => {
      const exported = await store.exportRequest(requestId, outputPath);
      return textResult(exported);
    },
  );

  server.registerTool(
    'export_draft_bundle',
    {
      title: 'Export draft bundle',
      description: 'Export multiple draft requests to a single local JSON bundle for later manual publication in Hoppscotch.',
      inputSchema: exportDraftBundleInputSchema,
    },
    async (input: z.infer<typeof exportDraftBundleInputSchema>) => {
      const exported = await store.exportDraftBundle(input);
      return textResult(exported);
    },
  );

  server.registerTool(
    'export_request_hoppscotch',
    {
      title: 'Export request as native Hoppscotch collection',
      description: 'Export a single request to native Hoppscotch manual-import JSON using a temporary collection that defaults to manual-import and a flat root structure.',
      inputSchema: exportRequestHoppscotchInputSchema,
    },
    async ({ requestId, outputPath, collectionName, flattenFolders }: z.infer<typeof exportRequestHoppscotchInputSchema>) => {
      const exported = await store.exportRequestHoppscotch(requestId, {
        outputPath,
        collectionName,
        flattenFolders,
      });
      return textResult(exported);
    },
  );

  server.registerTool(
    'export_draft_bundle_hoppscotch',
    {
      title: 'Export draft bundle as native Hoppscotch collections',
      description: 'Export draft requests to native Hoppscotch manual-import JSON using a temporary collection that defaults to manual-import and a flat root structure.',
      inputSchema: exportDraftBundleHoppscotchInputSchema,
    },
    async (input: z.infer<typeof exportDraftBundleHoppscotchInputSchema>) => {
      const exported = await store.exportDraftBundleHoppscotch(input);
      return textResult(exported);
    },
  );

  server.registerTool(
    'import_cloud_collection',
    {
      title: 'Import cloud collection',
      description: 'Import a shared Hoppscotch Cloud collection by explicit id into the local JSON datastore using PAT auth.',
      inputSchema: importCloudCollectionInputSchema,
    },
    async (input: z.infer<typeof importCloudCollectionInputSchema>) => {
      const imported = await importCloudCollection(input);
      const saved = await store.importCollection({
        collection: imported.draft,
        replaceExisting: input.replaceExisting ?? false,
      });

      return textResult({
        collection: saved.collection,
        importedRequests: imported.requestCount,
        replacedExisting: saved.replacedExisting,
        remoteCollectionId: imported.remoteCollectionId,
        remoteServerUrl: imported.serverUrl,
        dataFilePath,
      });
    },
  );

  server.registerTool(
    'export_collection',
    {
      title: 'Export collection',
      description: 'Write a single collection to a local JSON file for versioning or sharing.',
      inputSchema: exportCollectionInputSchema,
    },
    async ({ collectionId, outputPath }: z.infer<typeof exportCollectionInputSchema>) => {
      const exported = await store.exportCollection(collectionId, outputPath);
      return textResult(exported);
    },
  );

  return server;
}

export async function startStdioServer(server: McpServer): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
