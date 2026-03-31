import fs from 'node:fs/promises';
import path from 'node:path';
import {
  buildNativeHoppscotchCollections,
  DEFAULT_NATIVE_HOPPSCOTCH_COLLECTION_NAME,
  DEFAULT_NATIVE_HOPPSCOTCH_FLATTEN_FOLDERS,
  type HoppNativeCollection,
  type NativeHoppscotchExportOptions,
} from '../hoppscotch-native-export.js';
import type {
  HoppscotchDataFile,
  KeyValuePair,
  RequestPublishTarget,
  RequestBody,
  RequestMethod,
  StoredCollection,
  StoredRequest,
} from '../types.js';
import { newId, normalizeFolderPath, normalizeOptionalText, nowIso, slugifySegment } from '../utils.js';

interface CreateCollectionInput {
  name: string;
  description?: string;
}

interface CreateRequestInput {
  collectionId: string;
  folderPath?: string[];
  name: string;
  method: RequestMethod;
  url: string;
  headers?: KeyValuePair[];
  queryParams?: KeyValuePair[];
  body?: RequestBody | null;
  notes?: string;
}

interface UpdateRequestInput {
  requestId: string;
  folderPath?: string[] | null;
  name?: string;
  method?: RequestMethod;
  url?: string;
  headers?: KeyValuePair[];
  queryParams?: KeyValuePair[];
  body?: RequestBody | null;
  notes?: string | null;
}

interface ListDraftRequestsInput {
  collectionId?: string;
  onlyReadyForPublish?: boolean;
}

interface ExportDraftBundleInput {
  collectionId?: string;
  requestIds?: string[];
  onlyReadyForPublish?: boolean;
  outputPath?: string;
  collectionName?: string;
  flattenFolders?: boolean;
}

interface ExportRequestHoppscotchInput extends NativeHoppscotchExportOptions {
  outputPath?: string;
}

interface ImportCollectionInput {
  collection: Omit<StoredCollection, 'id' | 'requests' | 'createdAt' | 'updatedAt'> & {
    createdAt?: string;
    updatedAt?: string;
    requests: Array<Omit<StoredRequest, 'id' | 'collectionId' | 'createdAt' | 'updatedAt'> & {
      createdAt?: string;
      updatedAt?: string;
    }>;
  };
  replaceExisting?: boolean;
}

const EMPTY_DATA: HoppscotchDataFile = {
  version: 1,
  generatedBy: 'mcp-hoppscotch',
  collections: [],
};

export class JsonHoppscotchStore {
  private writeQueue: Promise<unknown> = Promise.resolve();

  constructor(private readonly dataFilePath: string, private readonly exportDirectory: string) {}

  async createCollection(input: CreateCollectionInput): Promise<StoredCollection> {
    return this.withWriteLock(async () => {
      const data = await this.loadData();
      const timestamp = nowIso();
      const collection: StoredCollection = {
        id: newId('col'),
        name: input.name.trim(),
        description: normalizeOptionalText(input.description),
        createdAt: timestamp,
        updatedAt: timestamp,
        requests: [],
      };

      data.collections.push(collection);
      await this.saveData(data);
      return collection;
    });
  }

  async listCollections(): Promise<Array<StoredCollection & { requestCount: number }>> {
    const data = await this.loadData();
    return data.collections.map((collection) => ({
      ...collection,
      requestCount: collection.requests.length,
    }));
  }

  async createRequest(input: CreateRequestInput): Promise<StoredRequest> {
    return this.withWriteLock(async () => {
      const data = await this.loadData();
      const collection = data.collections.find((item) => item.id === input.collectionId);

      if (!collection) {
        throw new Error(`Collection not found: ${input.collectionId}`);
      }

      const timestamp = nowIso();
      const request: StoredRequest = {
        id: newId('req'),
        collectionId: collection.id,
        folderPath: normalizeFolderPath(input.folderPath),
        name: input.name.trim(),
        method: input.method,
        url: input.url.trim(),
        headers: this.normalizePairs(input.headers),
        queryParams: this.normalizePairs(input.queryParams),
        body: this.normalizeBody(input.body),
        notes: normalizeOptionalText(input.notes),
        createdAt: timestamp,
        updatedAt: timestamp,
      };

      collection.requests.push(request);
      collection.updatedAt = timestamp;
      await this.saveData(data);
      return request;
    });
  }

  async updateRequest(input: UpdateRequestInput): Promise<StoredRequest> {
    return this.withWriteLock(async () => {
      const data = await this.loadData();
      const located = this.findRequest(data, input.requestId);

      if (!located) {
        throw new Error(`Request not found: ${input.requestId}`);
      }

      const { collection, request } = located;
      if (input.name !== undefined) request.name = input.name.trim();
      if (input.method !== undefined) request.method = input.method;
      if (input.url !== undefined) request.url = input.url.trim();
      if (input.headers !== undefined) request.headers = this.normalizePairs(input.headers);
      if (input.queryParams !== undefined) request.queryParams = this.normalizePairs(input.queryParams);
      if (input.body !== undefined) request.body = this.normalizeBody(input.body);
      if (input.notes !== undefined) request.notes = normalizeOptionalText(input.notes);
      if (input.folderPath !== undefined) request.folderPath = normalizeFolderPath(input.folderPath);

      request.updatedAt = nowIso();
      collection.updatedAt = request.updatedAt;

      await this.saveData(data);
      return request;
    });
  }

  async getRequest(requestId: string): Promise<StoredRequest> {
    const data = await this.loadData();
    const located = this.findRequest(data, requestId);

    if (!located) {
      throw new Error(`Request not found: ${requestId}`);
    }

    return located.request;
  }

  async listRequests(collectionId?: string, folderPath?: string[]): Promise<StoredRequest[]> {
    const data = await this.loadData();
    const normalizedFolder = normalizeFolderPath(folderPath);

    return data.collections.flatMap((collection) => {
      if (collectionId && collection.id !== collectionId) {
        return [];
      }

      return collection.requests.filter((request) => {
        if (!normalizedFolder) {
          return true;
        }

        return JSON.stringify(request.folderPath ?? []) === JSON.stringify(normalizedFolder);
      });
    });
  }

  async searchRequests(query: string, collectionId?: string): Promise<StoredRequest[]> {
    const data = await this.loadData();
    const normalizedQuery = query.trim().toLocaleLowerCase();

    return data.collections.flatMap((collection) => {
      if (collectionId && collection.id !== collectionId) {
        return [];
      }

      return collection.requests.filter((request) => {
        const haystack = [
          request.name,
          request.method,
          request.url,
          request.notes,
          request.folderPath?.join('/'),
          ...request.headers.flatMap((item) => [item.name, item.value]),
          ...request.queryParams.flatMap((item) => [item.name, item.value]),
        ]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase();

        return haystack.includes(normalizedQuery);
      });
    });
  }

  async markRequestAsDraft(input: { requestId: string; draft?: boolean; notes?: string | null }): Promise<StoredRequest> {
    return this.withWriteLock(async () => {
      const data = await this.loadData();
      const located = this.findRequest(data, input.requestId);

      if (!located) {
        throw new Error(`Request not found: ${input.requestId}`);
      }

      const timestamp = nowIso();
      const { collection, request } = located;
      request.workflow ??= {};
      request.workflow.draft = {
        enabled: input.draft ?? true,
        notes: normalizeOptionalText(input.notes),
        updatedAt: timestamp,
      };

      request.updatedAt = timestamp;
      collection.updatedAt = timestamp;

      await this.saveData(data);
      return request;
    });
  }

  async listDraftRequests(input: ListDraftRequestsInput = {}): Promise<Array<StoredRequest & { readyForPublish: boolean }>> {
    const data = await this.loadData();

    return data.collections
      .flatMap((collection) => {
        if (input.collectionId && collection.id !== input.collectionId) {
          return [];
        }

        return collection.requests;
      })
      .filter((request) => request.workflow?.draft?.enabled === true)
      .map((request) => ({
        ...request,
        readyForPublish: this.isReadyForPublish(request),
      }))
      .filter((request) => !input.onlyReadyForPublish || request.readyForPublish);
  }

  async setRequestPublishTarget(input: {
    requestId: string;
    targetCollectionName?: string | null;
    targetFolderPath?: string[] | null;
  }): Promise<StoredRequest> {
    return this.withWriteLock(async () => {
      const data = await this.loadData();
      const located = this.findRequest(data, input.requestId);

      if (!located) {
        throw new Error(`Request not found: ${input.requestId}`);
      }

      const timestamp = nowIso();
      const { collection, request } = located;
      request.workflow ??= {};
      request.workflow.publish = {
        targetCollectionName: normalizeOptionalText(input.targetCollectionName),
        targetFolderPath: normalizeFolderPath(input.targetFolderPath),
        updatedAt: timestamp,
      };

      request.updatedAt = timestamp;
      collection.updatedAt = timestamp;

      await this.saveData(data);
      return request;
    });
  }

  async exportRequest(requestId: string, outputPath?: string): Promise<{ outputPath: string; exported: Record<string, unknown> }> {
    const data = await this.loadData();
    const located = this.findRequest(data, requestId);

    if (!located) {
      throw new Error(`Request not found: ${requestId}`);
    }

    const exportedAt = nowIso();
    const exported = this.buildExportedRequestDocument({
      collection: located.collection,
      request: located.request,
      exportedAt,
    });
    const resolvedOutputPath = outputPath
      ? path.resolve(outputPath)
      : path.join(
          this.exportDirectory,
          `${slugifySegment(located.collection.name, 'collection')}--${slugifySegment(located.request.name, 'request')}--${located.request.id}.json`,
        );

    await this.writeExportFile(resolvedOutputPath, exported);
    return { outputPath: resolvedOutputPath, exported };
  }

  async exportDraftBundle(input: ExportDraftBundleInput = {}): Promise<{ outputPath: string; exported: Record<string, unknown> }> {
    const data = await this.loadData();
    const requestIds = input.requestIds ? new Set(input.requestIds) : undefined;
    const exportedAt = nowIso();
    const drafts = data.collections.flatMap((collection) => {
      if (input.collectionId && collection.id !== input.collectionId) {
        return [];
      }

      return collection.requests
        .filter((request) => request.workflow?.draft?.enabled === true)
        .filter((request) => !requestIds || requestIds.has(request.id))
        .filter((request) => !input.onlyReadyForPublish || this.isReadyForPublish(request))
        .map((request) => this.buildExportedRequestDocument({ collection, request, exportedAt }));
    });

    const exported = {
      format: 'mcp-hoppscotch-draft-bundle@1',
      exportedAt,
      source: {
        dataFilePath: this.dataFilePath,
      },
      filters: {
        collectionId: input.collectionId,
        requestIds: input.requestIds,
        onlyReadyForPublish: input.onlyReadyForPublish ?? false,
      },
      count: drafts.length,
      requests: drafts,
    } satisfies Record<string, unknown>;
    const resolvedOutputPath = input.outputPath
      ? path.resolve(input.outputPath)
      : path.join(this.exportDirectory, `draft-bundle-${exportedAt.replace(/[:.]/g, '-')}.json`);

    await this.writeExportFile(resolvedOutputPath, exported);
    return { outputPath: resolvedOutputPath, exported };
  }

  async exportRequestHoppscotch(
    requestId: string,
    input: ExportRequestHoppscotchInput = {},
  ): Promise<{ outputPath: string; exported: HoppNativeCollection[]; requestCount: number; collectionCount: number }> {
    const data = await this.loadData();
    const located = this.findRequest(data, requestId);

    if (!located) {
      throw new Error(`Request not found: ${requestId}`);
    }

    const nativeExportOptions = this.resolveNativeHoppscotchExportOptions(input);
    const exported = buildNativeHoppscotchCollections([{ collection: located.collection, request: located.request }], nativeExportOptions);
    const resolvedOutputPath = input.outputPath
      ? path.resolve(input.outputPath)
      : path.join(
          this.exportDirectory,
          `${slugifySegment(located.collection.name, 'collection')}--${slugifySegment(located.request.name, 'request')}--${located.request.id}--hoppscotch.json`,
        );

    await this.writeJsonFile(resolvedOutputPath, exported);
    return {
      outputPath: resolvedOutputPath,
      exported,
      requestCount: 1,
      collectionCount: exported.length,
    };
  }

  async exportDraftBundleHoppscotch(
    input: ExportDraftBundleInput = {},
  ): Promise<{ outputPath: string; exported: HoppNativeCollection[]; requestCount: number; collectionCount: number }> {
    const data = await this.loadData();
    const requestIds = input.requestIds ? new Set(input.requestIds) : undefined;
    const drafts = data.collections.flatMap((collection) => {
      if (input.collectionId && collection.id !== input.collectionId) {
        return [];
      }

      return collection.requests
        .filter((request) => request.workflow?.draft?.enabled === true)
        .filter((request) => !requestIds || requestIds.has(request.id))
        .filter((request) => !input.onlyReadyForPublish || this.isReadyForPublish(request))
        .map((request) => ({ collection, request }));
    });

    const exported = buildNativeHoppscotchCollections(drafts, this.resolveNativeHoppscotchExportOptions(input));
    const timestamp = nowIso().replace(/[:.]/g, '-');
    const resolvedOutputPath = input.outputPath
      ? path.resolve(input.outputPath)
      : path.join(this.exportDirectory, `draft-bundle-hoppscotch-${timestamp}.json`);

    await this.writeJsonFile(resolvedOutputPath, exported);
    return {
      outputPath: resolvedOutputPath,
      exported,
      requestCount: drafts.length,
      collectionCount: exported.length,
    };
  }

  async exportCollection(collectionId: string, outputPath?: string): Promise<{ outputPath: string; collection: StoredCollection }> {
    const data = await this.loadData();
    const collection = data.collections.find((item) => item.id === collectionId);

    if (!collection) {
      throw new Error(`Collection not found: ${collectionId}`);
    }

    const safeFileName = `${collection.name.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-') || 'collection'}-${collection.id}.json`;
    const resolvedOutputPath = outputPath
      ? path.resolve(outputPath)
      : path.join(this.exportDirectory, safeFileName);

    await fs.mkdir(path.dirname(resolvedOutputPath), { recursive: true });
    await fs.writeFile(resolvedOutputPath, `${JSON.stringify(collection, null, 2)}\n`, 'utf8');

    return {
      outputPath: resolvedOutputPath,
      collection,
    };
  }

  async importCollection(input: ImportCollectionInput): Promise<{
    collection: StoredCollection;
    replacedExisting: boolean;
  }> {
    return this.withWriteLock(async () => {
      const data = await this.loadData();
      const timestamp = nowIso();
      const remoteId = input.collection.remoteSource?.remoteId;
      const targetName = input.collection.name.trim();
      const existingIndex = input.replaceExisting
        ? data.collections.findIndex((collection) => {
            if (collection.name === targetName) {
              return true;
            }

            return Boolean(remoteId && collection.remoteSource?.remoteId === remoteId);
          })
        : -1;

      const targetCollectionId = existingIndex >= 0 ? data.collections[existingIndex].id : newId('col');
      const createdAt = existingIndex >= 0
        ? data.collections[existingIndex].createdAt
        : input.collection.createdAt ?? timestamp;

      const collection: StoredCollection = {
        id: targetCollectionId,
        name: targetName,
        description: normalizeOptionalText(input.collection.description),
        createdAt,
        updatedAt: input.collection.updatedAt ?? timestamp,
        remoteSource: input.collection.remoteSource,
        requests: input.collection.requests.map((request) => ({
          id: newId('req'),
          collectionId: targetCollectionId,
          folderPath: normalizeFolderPath(request.folderPath),
          name: request.name.trim(),
          method: request.method,
          url: request.url.trim(),
          headers: this.normalizePairs(request.headers),
          queryParams: this.normalizePairs(request.queryParams),
          body: this.normalizeBody(request.body),
          notes: normalizeOptionalText(request.notes),
          createdAt: request.createdAt ?? timestamp,
          updatedAt: request.updatedAt ?? timestamp,
          remoteSource: request.remoteSource,
        })),
      };

      if (existingIndex >= 0) {
        data.collections[existingIndex] = collection;
      } else {
        data.collections.push(collection);
      }

      await this.saveData(data);
      return {
        collection,
        replacedExisting: existingIndex >= 0,
      };
    });
  }

  async getDataFilePath(): Promise<string> {
    await this.ensureDataFile();
    return this.dataFilePath;
  }

  private async withWriteLock<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(operation, operation);
    this.writeQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  private async ensureDataFile(): Promise<void> {
    await fs.mkdir(path.dirname(this.dataFilePath), { recursive: true });

    try {
      await fs.access(this.dataFilePath);
    } catch {
      await fs.writeFile(this.dataFilePath, `${JSON.stringify(EMPTY_DATA, null, 2)}\n`, 'utf8');
    }
  }

  private async loadData(): Promise<HoppscotchDataFile> {
    await this.ensureDataFile();
    const raw = await fs.readFile(this.dataFilePath, 'utf8');
    const parsed = JSON.parse(raw) as HoppscotchDataFile;

    if (parsed.version !== 1 || parsed.generatedBy !== 'mcp-hoppscotch' || !Array.isArray(parsed.collections)) {
      throw new Error(`Invalid data file format at ${this.dataFilePath}`);
    }

    return parsed;
  }

  private async saveData(data: HoppscotchDataFile): Promise<void> {
    const tempPath = `${this.dataFilePath}.tmp`;
    await fs.writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    await fs.rename(tempPath, this.dataFilePath);
  }

  private normalizePairs(pairs?: KeyValuePair[]): KeyValuePair[] {
    return (pairs ?? []).map((item) => ({
      name: item.name.trim(),
      value: item.value.trim(),
      enabled: item.enabled ?? true,
    }));
  }

  private normalizeBody(body?: RequestBody | null): RequestBody | null {
    if (!body || body.mode === 'none') {
      return null;
    }

    return {
      mode: body.mode,
      contentType: normalizeOptionalText(body.contentType),
      text: normalizeOptionalText(body.text),
    };
  }

  private findRequest(data: HoppscotchDataFile, requestId: string): { collection: StoredCollection; request: StoredRequest } | undefined {
    for (const collection of data.collections) {
      const request = collection.requests.find((item) => item.id === requestId);
      if (request) {
        return { collection, request };
      }
    }

    return undefined;
  }

  private isReadyForPublish(request: StoredRequest): boolean {
    return Boolean(request.workflow?.draft?.enabled && request.workflow.publish?.targetCollectionName);
  }

  private buildExportedRequestDocument(input: {
    collection: StoredCollection;
    request: StoredRequest;
    exportedAt: string;
  }): Record<string, unknown> {
    const publishTarget: RequestPublishTarget | undefined = input.request.workflow?.publish
      ? {
          targetCollectionName: input.request.workflow.publish.targetCollectionName,
          targetFolderPath: input.request.workflow.publish.targetFolderPath,
        }
      : undefined;

    return {
      format: 'mcp-hoppscotch-request-export@1',
      exportedAt: input.exportedAt,
      source: {
        dataFilePath: this.dataFilePath,
        collection: {
          id: input.collection.id,
          name: input.collection.name,
        },
        requestId: input.request.id,
        localFolderPath: input.request.folderPath,
      },
      publishTarget,
      readyForPublish: this.isReadyForPublish(input.request),
      request: input.request,
    };
  }

  private async writeExportFile(outputPath: string, payload: Record<string, unknown>): Promise<void> {
    await this.writeJsonFile(outputPath, payload);
  }

  private resolveNativeHoppscotchExportOptions(input?: NativeHoppscotchExportOptions): Required<NativeHoppscotchExportOptions> {
    return {
      collectionName: normalizeOptionalText(input?.collectionName) ?? DEFAULT_NATIVE_HOPPSCOTCH_COLLECTION_NAME,
      flattenFolders: input?.flattenFolders ?? DEFAULT_NATIVE_HOPPSCOTCH_FLATTEN_FOLDERS,
    };
  }

  private async writeJsonFile(outputPath: string, payload: unknown): Promise<void> {
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }
}
