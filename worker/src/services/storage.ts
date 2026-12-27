import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../lib/firebase';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB (matches existing UI)
const MAX_CERT_BYTES = 6 * 1024 * 1024; // 6 MB (matches existing UI)

function fileExtensionForMime(mime: string): string {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return 'jpg';
  }
}

function validateImageFile(file: File, maxBytes: number): void {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Please upload a JPG, PNG, or WebP image.');
  }
  if (file.size <= 0 || file.size > maxBytes) {
    throw new Error(`Image must be under ${Math.round(maxBytes / (1024 * 1024))} MB.`);
  }
}

export interface UploadedMediaResult {
  downloadUrl: string;
  storagePath: string;
}

function formatStorageUploadError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes('storage/unauthorized') ||
    raw.includes('storage/retry-limit-exceeded') ||
    raw.includes('storage/bucket-not-found') ||
    raw.includes('storage/unknown')
  ) {
    return new Error(
      'Image uploads require Firebase Cloud Storage on the Blaze plan. You can skip photo uploads for now while using $0 Starter Tier mode.',
    );
  }
  return err instanceof Error ? err : new Error(raw);
}

export const storageService = {
  async uploadWorkerAvatar(workerId: string, file: File): Promise<UploadedMediaResult> {
    validateImageFile(file, MAX_AVATAR_BYTES);
    const ext = fileExtensionForMime(file.type);
    const storagePath = `workers/${workerId}/avatar/avatar_${Date.now()}.${ext}`;
    const storageRef = ref(storage, storagePath);
    try {
      await uploadBytes(storageRef, file, {
        contentType: file.type,
        cacheControl: 'public,max-age=3600',
      });
      const downloadUrl = await getDownloadURL(storageRef);
      return { downloadUrl, storagePath };
    } catch (err) {
      throw formatStorageUploadError(err);
    }
  },

  async uploadWorkerCertificate(
    workerId: string,
    certId: string,
    file: File,
  ): Promise<UploadedMediaResult> {
    validateImageFile(file, MAX_CERT_BYTES);
    const ext = fileExtensionForMime(file.type);
    const safeId = certId.replace(/[^a-zA-Z0-9_-]/g, '') || `cert_${Date.now()}`;
    const storagePath = `workers/${workerId}/certifications/${safeId}_${Date.now()}.${ext}`;
    const storageRef = ref(storage, storagePath);
    try {
      await uploadBytes(storageRef, file, {
        contentType: file.type,
        cacheControl: 'private,max-age=3600',
      });
      const downloadUrl = await getDownloadURL(storageRef);
      return { downloadUrl, storagePath };
    } catch (err) {
      throw formatStorageUploadError(err);
    }
  },

  async deleteByPath(storagePath?: string): Promise<void> {
    if (!storagePath) return;
    try {
      await deleteObject(ref(storage, storagePath));
    } catch {
      // Ignore missing objects on best-effort cleanup
    }
  },
};
