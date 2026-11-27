import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export const STORAGE_BUCKET = 'app-files';
const DEFAULT_SIGNED_URL_TTL_SEC = 3600;

function sanitizeSegment(segment: string | number): string {
  const cleaned = String(segment)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) {
    throw new Error('Invalid storage path segment.');
  }
  return cleaned;
}

function sanitizeExtension(extension: string): string {
  const cleaned = String(extension || '')
    .trim()
    .replace(/^\.+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return cleaned || 'bin';
}

export function isUserOwnedStoragePath(userId: string, objectPath: string): boolean {
  const normalized = String(objectPath || '').trim();
  if (!normalized || normalized.includes('..') || normalized.startsWith('/')) {
    return false;
  }
  return normalized.startsWith(`${userId}/`);
}

export function isStorageObjectPath(rawPath: string | null | undefined): boolean {
  if (!rawPath) return false;
  const trimmed = rawPath.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:')
  ) {
    return false;
  }
  return !trimmed.includes('..');
}

/**
 * Builds a strict user-scoped Supabase Storage key:
 * `${auth.uid()}/${featureName}/${itemId}/${uuid}.${extension}`
 */
export function buildUserStoragePath(params: {
  userId: string;
  featureName: 'investigations' | 'comparisons' | 'avatars' | 'attachments';
  itemId: string | number;
  extension: string;
  suffix?: string;
}): string {
  const safeUserId = sanitizeSegment(params.userId);
  const safeFeature = sanitizeSegment(params.featureName);
  const safeItemId = sanitizeSegment(params.itemId);
  const ext = sanitizeExtension(params.extension);
  const suffixPart = params.suffix ? `-${sanitizeSegment(params.suffix)}` : '';
  return `${safeUserId}/${safeFeature}/${safeItemId}/${crypto.randomUUID()}${suffixPart}.${ext}`;
}

export async function uploadToAppFiles(
  supabase: SupabaseClient,
  objectPath: string,
  fileBuffer: Buffer,
  contentType: string
): Promise<string> {
  if (!isStorageObjectPath(objectPath)) {
    throw new Error('Invalid storage object path.');
  }

  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(objectPath, fileBuffer, {
      contentType: contentType || 'application/octet-stream',
      upsert: false,
    });

  if (error || !data?.path) {
    console.error('Supabase Storage upload error:', error);
    throw new Error(
      error?.message || `Failed to upload file to "${STORAGE_BUCKET}" storage bucket.`
    );
  }

  return data.path;
}

export async function downloadFromAppFiles(
  supabase: SupabaseClient,
  objectPath: string
): Promise<Buffer> {
  if (!isStorageObjectPath(objectPath)) {
    throw new Error('Invalid storage object path.');
  }

  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .download(objectPath);

  if (error || !data) {
    console.error('Supabase Storage download error:', error);
    throw new Error(error?.message || 'Failed to download file from Supabase Storage.');
  }

  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function createSignedFileUrl(
  supabase: SupabaseClient,
  objectPath: string,
  expiresInSec = DEFAULT_SIGNED_URL_TTL_SEC
): Promise<string> {
  if (!isStorageObjectPath(objectPath)) {
    return objectPath;
  }

  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(objectPath, expiresInSec);

  if (error || !data?.signedUrl) {
    console.error('Supabase Storage createSignedUrl error:', error);
    throw new Error(error?.message || 'Failed to generate signed file URL.');
  }

  return data.signedUrl;
}

export async function createSignedFileUrlMap(
  supabase: SupabaseClient,
  paths: Array<string | null | undefined>,
  expiresInSec = DEFAULT_SIGNED_URL_TTL_SEC
): Promise<Map<string, string>> {
  const urlMap = new Map<string, string>();
  const uniquePaths = Array.from(
    new Set(paths.filter((p): p is string => Boolean(p) && isStorageObjectPath(p)))
  );

  if (uniquePaths.length === 0) {
    return urlMap;
  }

  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrls(uniquePaths, expiresInSec);

  if (error) {
    console.error('Supabase Storage createSignedUrls error:', error);
    return urlMap;
  }

  for (const entry of data ?? []) {
    if (entry.path && entry.signedUrl) {
      urlMap.set(entry.path, entry.signedUrl);
    }
  }

  return urlMap;
}

export async function removeFromAppFiles(
  supabase: SupabaseClient,
  userId: string,
  paths: Array<string | null | undefined>
): Promise<void> {
  const validPaths = Array.from(
    new Set(
      paths.filter(
        (p): p is string =>
          Boolean(p) && isStorageObjectPath(p) && isUserOwnedStoragePath(userId, p as string)
      )
    )
  );

  if (validPaths.length === 0) return;

  for (let i = 0; i < validPaths.length; i += 100) {
    const batch = validPaths.slice(i, i + 100);
    const { error } = await supabase.storage.from(STORAGE_BUCKET).remove(batch);
    if (error) {
      console.error('Supabase Storage remove error:', error);
      throw new Error(error.message || 'Failed to delete file(s) from Supabase Storage.');
    }
  }
}
