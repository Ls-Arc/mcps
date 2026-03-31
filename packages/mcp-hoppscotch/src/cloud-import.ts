import type { KeyValuePair, RemoteSourceMetadata, RequestBody, RequestMethod, StoredCollection, StoredRequest } from './types.js';
import { normalizeFolderPath, normalizeOptionalText, nowIso } from './utils.js';

const DEFAULT_SERVER_URL = 'https://api.hoppscotch.io';
const SUPPORTED_METHODS = new Set<RequestMethod>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);

export interface ImportCloudCollectionInput {
  collectionId: string;
  pat?: string;
  serverUrl?: string;
  targetCollectionName?: string;
  replaceExisting?: boolean;
  includeRemoteMetadata?: boolean;
}

export interface ImportedCollectionDraft {
  name: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  remoteSource?: RemoteSourceMetadata;
  requests: Array<{
    folderPath?: string[];
    name: string;
    method: RequestMethod;
    url: string;
    headers: KeyValuePair[];
    queryParams: KeyValuePair[];
    body: RequestBody | null;
    notes?: string;
    createdAt?: string;
    updatedAt?: string;
    remoteSource?: RemoteSourceMetadata;
  }>;
}

export interface ImportCloudCollectionResult {
  draft: ImportedCollectionDraft;
  remoteCollectionId: string;
  requestCount: number;
  serverUrl: string;
}

type JsonRecord = Record<string, unknown>;

export async function importCloudCollection(input: ImportCloudCollectionInput): Promise<ImportCloudCollectionResult> {
  const pat = resolvePat(input.pat);
  const serverUrl = normalizeServerUrl(input.serverUrl);
  const response = await fetch(`${serverUrl}/v1/access-tokens/collection/${encodeURIComponent(input.collectionId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${pat}`,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    const details = await readErrorBody(response);
    throw new Error(`Hoppscotch Cloud import failed with ${response.status} ${response.statusText}${details ? `: ${details}` : ''}`);
  }

  const payload = (await response.json()) as unknown;
  const remoteCollection = unwrapCollectionPayload(payload);
  const importedAt = nowIso();
  const collectionName = normalizeOptionalText(input.targetCollectionName) ?? readString(remoteCollection, ['name', 'title']) ?? `Imported ${input.collectionId}`;
  const collectionRemoteId = readString(remoteCollection, ['id', '_id']) ?? input.collectionId;
  const requestNodes = flattenRequestNodes(remoteCollection, []);
  const includeRemoteMetadata = input.includeRemoteMetadata ?? true;

  const draft: ImportedCollectionDraft = {
    name: collectionName,
    description: readString(remoteCollection, ['description']),
    createdAt: normalizeDate(readString(remoteCollection, ['createdAt', 'created_at'])),
    updatedAt: normalizeDate(readString(remoteCollection, ['updatedAt', 'updated_at'])) ?? importedAt,
    remoteSource: includeRemoteMetadata
      ? createRemoteSource({
          serverUrl,
          resourceType: 'collection',
          remoteId: collectionRemoteId,
          importedAt,
          extra: pickDefined({
            originalName: readString(remoteCollection, ['name', 'title']),
          }),
        })
      : undefined,
    requests: requestNodes.map(({ folderPath, node }) => mapRequestNode(node, folderPath, { includeRemoteMetadata, importedAt, serverUrl })),
  };

  return {
    draft,
    remoteCollectionId: collectionRemoteId,
    requestCount: draft.requests.length,
    serverUrl,
  };
}

function resolvePat(inputPat?: string): string {
  const pat = normalizeOptionalText(inputPat) ?? normalizeOptionalText(process.env.HOPPSCOTCH_PAT);
  if (!pat) {
    throw new Error('Missing Hoppscotch PAT. Pass `pat` or set `HOPPSCOTCH_PAT`.');
  }

  return pat;
}

function normalizeServerUrl(serverUrl?: string): string {
  const normalized = normalizeOptionalText(serverUrl) ?? DEFAULT_SERVER_URL;
  return normalized.replace(/\/+$/, '');
}

async function readErrorBody(response: Response): Promise<string | undefined> {
  const text = normalizeOptionalText(await response.text());
  if (!text) {
    return undefined;
  }

  if (text.length <= 300) {
    return text;
  }

  return `${text.slice(0, 297)}...`;
}

function unwrapCollectionPayload(payload: unknown): JsonRecord {
  const current = unwrapEnvelope(payload);
  if (hasCollectionShape(current)) {
    return current;
  }

  for (const key of ['collection', 'data', 'result']) {
    const candidate = asRecord(current[key]);
    if (candidate && hasCollectionShape(candidate)) {
      return candidate;
    }
  }

  throw new Error('Unsupported Hoppscotch collection payload shape.');
}

function unwrapEnvelope(payload: unknown): JsonRecord {
  const record = asRecord(payload);
  if (!record) {
    throw new Error('Hoppscotch API did not return a JSON object.');
  }

  for (const key of ['data', 'result']) {
    const nested = asRecord(record[key]);
    if (nested) {
      return unwrapEnvelope(nested);
    }
  }

  return record;
}

function hasCollectionShape(value: JsonRecord): boolean {
  const collectionData = readJsonRecord(value, ['data']);
  return Boolean(
    readString(value, ['name', 'title'])
      || Array.isArray(value.requests)
      || Array.isArray(value.folders)
      || readString(collectionData ?? {}, ['description'])
      || Array.isArray(value.children),
  );
}

function flattenRequestNodes(node: JsonRecord, parentFolderPath: string[]): Array<{ folderPath?: string[]; node: JsonRecord }> {
  const requests: Array<{ folderPath?: string[]; node: JsonRecord }> = [];

  const directRequests = [
    ...readRecordArray(node, 'requests'),
    ...readRecordArray(node, 'children').filter(isRequestNode),
  ];

  for (const request of directRequests) {
    requests.push({
      folderPath: normalizeFolderPath(parentFolderPath),
      node: request,
    });
  }

  const folderNodes = [
    ...readRecordArray(node, 'folders'),
    ...readRecordArray(node, 'children').filter((child) => !isRequestNode(child)),
  ];

  for (const folder of folderNodes) {
    const folderName = normalizeOptionalText(readString(folder, ['name', 'title']));
    const nextFolderPath = folderName ? [...parentFolderPath, folderName] : parentFolderPath;
    requests.push(...flattenRequestNodes(folder, nextFolderPath));
  }

  return dedupeRequestNodes(requests);
}

function dedupeRequestNodes(requests: Array<{ folderPath?: string[]; node: JsonRecord }>): Array<{ folderPath?: string[]; node: JsonRecord }> {
  const seen = new Set<string>();
  return requests.filter((entry) => {
    const remoteId = readString(entry.node, ['id', '_id']);
    const requestLike = asRecord(entry.node.request);
    const key = remoteId ?? `${readString(entry.node, ['name', 'title']) ?? 'request'}::${readString(requestLike ?? entry.node, ['method']) ?? 'GET'}::${readString(requestLike ?? entry.node, ['url', 'endpoint']) ?? ''}::${(entry.folderPath ?? []).join('/')}`;
    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function isRequestNode(node: JsonRecord): boolean {
  const requestLike = readJsonRecord(node, ['request']);
  return Boolean(
    readString(requestLike ?? node, ['method'])
      || readString(requestLike ?? node, ['url', 'endpoint']),
  );
}

function mapRequestNode(
  node: JsonRecord,
  folderPath: string[] | undefined,
  options: { includeRemoteMetadata: boolean; importedAt: string; serverUrl: string },
): ImportedCollectionDraft['requests'][number] {
  const requestLike = readJsonRecord(node, ['request']) ?? node;
  const method = normalizeMethod(readString(requestLike, ['method']));
  const url = normalizeOptionalText(readString(requestLike, ['url', 'endpoint']));

  if (!url) {
    throw new Error(`Remote request \`${readString(node, ['name', 'title']) ?? 'unknown'}\` is missing URL/endpoint.`);
  }

  const remoteId = readString(node, ['id', '_id']);
  return {
    folderPath,
    name: readString(node, ['name', 'title']) ?? `${method} ${url}`,
    method,
    url,
    headers: normalizePairs(readUnknownArray(requestLike, ['headers', 'header'])),
    queryParams: normalizePairs(readUnknownArray(requestLike, ['params', 'queryParams', 'query'])),
    body: normalizeBody(asRecord(requestLike.body), readString(requestLike, ['contentType'])),
    notes: readString(node, ['description', 'notes']),
    createdAt: normalizeDate(readString(node, ['createdAt', 'created_at'])),
    updatedAt: normalizeDate(readString(node, ['updatedAt', 'updated_at'])) ?? options.importedAt,
    remoteSource: options.includeRemoteMetadata && remoteId
      ? createRemoteSource({
          serverUrl: options.serverUrl,
          resourceType: 'request',
          remoteId,
          importedAt: options.importedAt,
          extra: pickDefined({
            folderPath: folderPath?.join('/'),
          }),
        })
      : undefined,
  };
}

function normalizeMethod(value: string | undefined): RequestMethod {
  const method = (value ?? 'GET').trim().toUpperCase() as RequestMethod;
  if (!SUPPORTED_METHODS.has(method)) {
    throw new Error(`Unsupported remote method: ${value}`);
  }

  return method;
}

function normalizePairs(items: unknown[]): KeyValuePair[] {
  return items
    .map((item) => asRecord(item))
    .filter((item): item is JsonRecord => Boolean(item))
    .map((item): KeyValuePair | undefined => {
      const name = normalizeOptionalText(readString(item, ['name', 'key']));
      if (!name) {
        return undefined;
      }

      return {
        name,
        value: readString(item, ['value']) ?? '',
        enabled: readBoolean(item, ['enabled', 'active']) ?? true,
      };
    })
    .filter(isDefined);
}

function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined;
}

function normalizeBody(body: JsonRecord | undefined, requestContentType?: string): RequestBody | null {
  if (!body) {
    return null;
  }

  const explicitText = readString(body, ['text', 'content', 'raw']);
  const active = readBoolean(body, ['active', 'enabled']);
  if (active === false && !explicitText) {
    return null;
  }

  const inferredContentType = normalizeOptionalText(readString(body, ['contentType', 'mimeType'])) ?? normalizeOptionalText(requestContentType);
  const mode = normalizeOptionalText(readString(body, ['mode', 'bodyType', 'kind']));

  if (mode === 'json') {
    return {
      mode: 'json',
      contentType: inferredContentType ?? 'application/json',
      text: explicitText ?? stringifyJsonLike(body.content ?? body.value),
    };
  }

  const jsonLike = body.content ?? body.value;
  if (typeof jsonLike === 'object' && jsonLike !== null) {
    return {
      mode: 'json',
      contentType: inferredContentType ?? 'application/json',
      text: JSON.stringify(jsonLike, null, 2),
    };
  }

  if (explicitText) {
    const isJson = (inferredContentType ?? '').toLocaleLowerCase().includes('json') || looksLikeJson(explicitText);
    return {
      mode: isJson ? 'json' : 'raw',
      contentType: inferredContentType,
      text: explicitText,
    };
  }

  return null;
}

function looksLikeJson(value: string): boolean {
  const trimmed = value.trim();
  return (trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'));
}

function stringifyJsonLike(value: unknown): string | undefined {
  if (value == null) {
    return undefined;
  }

  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'object') {
    return JSON.stringify(value, null, 2);
  }

  return String(value);
}

function createRemoteSource(input: {
  serverUrl: string;
  resourceType: RemoteSourceMetadata['resourceType'];
  remoteId: string;
  importedAt: string;
  extra?: Record<string, unknown>;
}): RemoteSourceMetadata {
  return {
    provider: 'hoppscotch',
    serverUrl: input.serverUrl,
    resourceType: input.resourceType,
    remoteId: input.remoteId,
    importedAt: input.importedAt,
    access: 'pat',
    extra: input.extra && Object.keys(input.extra).length > 0 ? input.extra : undefined,
  };
}

function normalizeDate(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function readRecordArray(record: JsonRecord, key: string): JsonRecord[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    return [];
  }

  return value.map((item) => asRecord(item)).filter((item): item is JsonRecord => Boolean(item));
}

function readUnknownArray(record: JsonRecord, keys: string[]): unknown[] {
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value;
    }
  }

  return [];
}

function readString(record: JsonRecord, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string') {
      return value;
    }
  }

  return undefined;
}

function readBoolean(record: JsonRecord, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') {
      return value;
    }
  }

  return undefined;
}

function asRecord(value: unknown): JsonRecord | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  return value as JsonRecord;
}

function readJsonRecord(record: JsonRecord, keys: string[]): JsonRecord | undefined {
  for (const key of keys) {
    const value = record[key];
    const direct = asRecord(value);
    if (direct) {
      return direct;
    }

    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value) as unknown;
        const parsedRecord = asRecord(parsed);
        if (parsedRecord) {
          return parsedRecord;
        }
      } catch {
        // Ignore invalid JSON-like strings and continue.
      }
    }
  }

  return undefined;
}

function pickDefined(value: Record<string, unknown>): Record<string, unknown> | undefined {
  const entries = Object.entries(value).filter(([, entry]) => entry !== undefined);
  if (entries.length === 0) {
    return undefined;
  }

  return Object.fromEntries(entries);
}
