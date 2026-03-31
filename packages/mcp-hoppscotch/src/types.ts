export type RequestMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS';

export interface KeyValuePair {
  name: string;
  value: string;
  enabled?: boolean;
}

export interface RequestBody {
  mode: 'none' | 'raw' | 'json';
  contentType?: string;
  text?: string;
}

export interface RemoteSourceMetadata {
  provider: 'hoppscotch';
  serverUrl: string;
  resourceType: 'collection' | 'request' | 'environment';
  remoteId: string;
  importedAt: string;
  access: 'pat';
  extra?: Record<string, unknown>;
}

export interface RequestPublishTarget {
  targetCollectionName?: string;
  targetFolderPath?: string[];
}

export interface RequestWorkflowMetadata {
  draft?: {
    enabled: boolean;
    notes?: string;
    updatedAt: string;
  };
  publish?: RequestPublishTarget & {
    updatedAt: string;
  };
}

export interface StoredRequest {
  id: string;
  collectionId: string;
  folderPath?: string[];
  name: string;
  method: RequestMethod;
  url: string;
  headers: KeyValuePair[];
  queryParams: KeyValuePair[];
  body: RequestBody | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  remoteSource?: RemoteSourceMetadata;
  workflow?: RequestWorkflowMetadata;
}

export interface StoredCollection {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  remoteSource?: RemoteSourceMetadata;
  requests: StoredRequest[];
}

export interface HoppscotchDataFile {
  version: 1;
  generatedBy: 'mcp-hoppscotch';
  collections: StoredCollection[];
}
