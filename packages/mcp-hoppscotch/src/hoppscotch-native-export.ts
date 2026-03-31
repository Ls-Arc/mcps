import type { KeyValuePair, RequestMethod, StoredCollection, StoredRequest } from './types.js';
import { normalizeOptionalText, slugifySegment } from './utils.js';

export interface HoppNativeAuth {
  authType: 'inherit';
  authActive: true;
}

export interface HoppNativeKeyValuePair {
  key: string;
  value: string;
  active: boolean;
  description: string;
}

export interface HoppNativeRequestBody {
  contentType: string | null;
  body: string | null;
}

export interface HoppNativeRequest {
  v: '17';
  id: string;
  name: string;
  method: RequestMethod;
  endpoint: string;
  params: HoppNativeKeyValuePair[];
  headers: HoppNativeKeyValuePair[];
  auth: HoppNativeAuth;
  preRequestScript: string;
  testScript: string;
  body: HoppNativeRequestBody;
  requestVariables: Array<Record<string, never>>;
  responses: Record<string, never>;
  description: string | null;
}

export interface HoppNativeFolder {
  v: 2;
  id: string;
  name: string;
  folders: HoppNativeFolder[];
  requests: HoppNativeRequest[];
  auth: HoppNativeAuth;
  headers: HoppNativeKeyValuePair[];
}

export interface HoppNativeCollection {
  v: 11;
  id: string;
  name: string;
  folders: HoppNativeFolder[];
  requests: HoppNativeRequest[];
  auth: HoppNativeAuth;
  headers: HoppNativeKeyValuePair[];
  variables: Array<Record<string, never>>;
  description: string | null;
}

export interface NativeHoppscotchExportInput {
  collection: StoredCollection;
  request: StoredRequest;
}

export interface NativeHoppscotchExportOptions {
  collectionName?: string;
  flattenFolders?: boolean;
}

export const DEFAULT_NATIVE_HOPPSCOTCH_COLLECTION_NAME = 'manual-import';
export const DEFAULT_NATIVE_HOPPSCOTCH_FLATTEN_FOLDERS = true;

const DEFAULT_AUTH: HoppNativeAuth = {
  authType: 'inherit',
  authActive: true,
};

export function buildNativeHoppscotchCollections(
  entries: NativeHoppscotchExportInput[],
  options: NativeHoppscotchExportOptions = {},
): HoppNativeCollection[] {
  const collections = new Map<string, HoppNativeCollection>();
  const collectionNameOverride = normalizeOptionalText(options.collectionName);
  const flattenFolders = options.flattenFolders ?? false;

  for (const entry of entries) {
    const targetCollectionName = normalizeOptionalText(entry.request.workflow?.publish?.targetCollectionName);
    const groupKey = collectionNameOverride
      ? `override:${collectionNameOverride}`
      : targetCollectionName
        ? `target:${targetCollectionName}`
        : `source:${entry.collection.id}`;
    const groupName = collectionNameOverride ?? targetCollectionName ?? entry.collection.name;
    const groupDescription = collectionNameOverride || targetCollectionName ? null : entry.collection.description ?? null;

    let collection = collections.get(groupKey);
    if (!collection) {
      collection = {
        v: 11,
        id: collectionNameOverride || targetCollectionName ? `hopp_${slugifySegment(groupName, 'collection')}` : entry.collection.id,
        name: groupName,
        folders: [],
        requests: [],
        auth: cloneDefaultAuth(),
        headers: [],
        variables: [],
        description: groupDescription,
      };
      collections.set(groupKey, collection);
    }

    const requestPath = flattenFolders ? [] : entry.request.workflow?.publish?.targetFolderPath ?? entry.request.folderPath ?? [];
    insertRequestIntoTree(collection, requestPath, mapRequest(entry.request));
  }

  return [...collections.values()];
}

function insertRequestIntoTree(collection: HoppNativeCollection, folderPath: string[], request: HoppNativeRequest): void {
  let parent: Pick<HoppNativeCollection, 'folders' | 'requests'> | HoppNativeFolder = collection;
  const accumulatedPath: string[] = [];

  for (const segment of folderPath) {
    accumulatedPath.push(segment);
    let folder: HoppNativeFolder | undefined = parent.folders.find((item) => item.name === segment);
    if (!folder) {
      folder = createFolder(accumulatedPath);
      parent.folders.push(folder);
    }

    parent = folder;
  }

  parent.requests.push(request);
}

function createFolder(pathSegments: string[]): HoppNativeFolder {
  const folderSlug = pathSegments.map((segment) => slugifySegment(segment, 'folder')).join('--') || 'folder';
  return {
    v: 2,
    id: `fld_${folderSlug}`,
    name: pathSegments[pathSegments.length - 1] ?? 'Folder',
    folders: [],
    requests: [],
    auth: cloneDefaultAuth(),
    headers: [],
  };
}

function mapRequest(request: StoredRequest): HoppNativeRequest {
  const { endpoint, params } = extractEndpointAndParams(request);

  return {
    v: '17',
    id: request.id,
    name: request.name,
    method: request.method,
    endpoint,
    params,
    headers: request.headers.map(mapKeyValuePair),
    auth: cloneDefaultAuth(),
    preRequestScript: '',
    testScript: '',
    body: mapBody(request),
    requestVariables: [],
    responses: {},
    description: request.notes ?? null,
  };
}

function extractEndpointAndParams(request: StoredRequest): { endpoint: string; params: HoppNativeKeyValuePair[] } {
  const { endpoint, searchParams } = splitUrlAndQueryString(request.url);

  const params = [
    ...searchParams.map(([key, value]) => mapKeyValuePair({ name: key, value, enabled: true })),
    ...request.queryParams.map(mapKeyValuePair),
  ];

  return {
    endpoint,
    params: dedupePairs(params),
  };
}

function splitUrlAndQueryString(url: string): { endpoint: string; searchParams: Array<[string, string]> } {
  try {
    const parsedUrl = new URL(url);
    const endpointUrl = new URL(url);
    endpointUrl.search = '';

    return {
      endpoint: endpointUrl.toString(),
      searchParams: [...parsedUrl.searchParams.entries()],
    };
  } catch {
    const hashIndex = url.indexOf('#');
    const queryIndex = url.indexOf('?');
    if (queryIndex === -1) {
      return {
        endpoint: url,
        searchParams: [],
      };
    }

    const queryEnd = hashIndex >= 0 ? hashIndex : url.length;
    const endpoint = `${url.slice(0, queryIndex)}${hashIndex >= 0 ? url.slice(hashIndex) : ''}`;
    const rawQuery = url.slice(queryIndex + 1, queryEnd);

    return {
      endpoint,
      searchParams: [...new URLSearchParams(rawQuery).entries()],
    };
  }
}

function dedupePairs(pairs: HoppNativeKeyValuePair[]): HoppNativeKeyValuePair[] {
  const seen = new Set<string>();
  return pairs.filter((pair) => {
    const key = `${pair.key}::${pair.value}::${pair.active}`;
    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function mapKeyValuePair(pair: KeyValuePair): HoppNativeKeyValuePair {
  return {
    key: pair.name,
    value: pair.value,
    active: pair.enabled ?? true,
    description: '',
  };
}

function mapBody(request: StoredRequest): HoppNativeRequestBody {
  if (!request.body) {
    return {
      contentType: null,
      body: null,
    };
  }

  if (request.body.mode === 'json') {
    return {
      contentType: request.body.contentType ?? 'application/json',
      body: request.body.text ?? '',
    };
  }

  return {
    contentType: request.body.contentType ?? 'text/plain',
    body: request.body.text ?? '',
  };
}

function cloneDefaultAuth(): HoppNativeAuth {
  return {
    authType: DEFAULT_AUTH.authType,
    authActive: DEFAULT_AUTH.authActive,
  };
}
