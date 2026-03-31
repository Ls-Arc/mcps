import { randomUUID } from 'node:crypto';

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

export function normalizeOptionalText(value: string | undefined | null): string | undefined {
  if (value == null) {
    return undefined;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

export function normalizeFolderPath(folderPath?: string[] | null): string[] | undefined {
  if (!folderPath || folderPath.length === 0) {
    return undefined;
  }

  const normalized = folderPath
    .map((segment) => segment.trim())
    .filter(Boolean);

  return normalized.length > 0 ? normalized : undefined;
}

export function textResult<T extends Record<string, unknown>>(data: T): {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent: T;
} {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
  };
}

export function matchesSearchTerm(candidate: string | undefined, query: string): boolean {
  if (!candidate) {
    return false;
  }

  return candidate.toLocaleLowerCase().includes(query.toLocaleLowerCase());
}

export function slugifySegment(value: string | undefined, fallback: string): string {
  const normalized = normalizeOptionalText(value)?.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return normalized || fallback;
}
