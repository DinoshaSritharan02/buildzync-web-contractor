import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { API_CONFIG } from '../../core/http/api-config';

export type ObjectStorageCategory =
  | 'ProjectDocument'
  | 'AiVault'
  | 'VerificationEvidence'
  | 'TenderAttachment'
  | 'TaskEvidence';

export type ObjectAccessClass = 'ContractorPrivate' | 'OwnerShared' | 'AdminReview';

export interface PresignUploadRequest {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category?: ObjectStorageCategory;
  projectId?: string | null;
  accessClass?: ObjectAccessClass;
  sha256?: string | null;
}

export interface PresignUploadResponse {
  fileAssetId: string;
  objectKey: string;
  uploadMethod: string;
  uploadUrl: string;
  requiredHeaders: Record<string, string>;
  expiresAtUtc: string;
  maxSizeBytes: number;
  storageProvider: string;
}

export interface CompleteUploadResponse {
  fileAssetId: string;
  objectKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storageState: string;
  storageProvider: string;
  downloadUrlEndpoint: string;
}

export interface PresignedDownloadResponse {
  fileAssetId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  downloadUrl: string;
  expiresAtUtc: string;
  storageProvider: string;
}

export interface StorageStatusResponse {
  provider: string;
  isRemoteR2Enabled: boolean;
  bucketConfigured: boolean;
  mode: string;
  maxPdfSizeBytes: number;
  maxImageSizeBytes: number;
}

@Injectable({
  providedIn: 'root',
})
export class FileStorageService {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly auth = inject(AuthContextService, { optional: true });
  private readonly apiConfig = inject(API_CONFIG);

  canUploadOverHttp(): boolean {
    return !!this.http && (this.auth?.isAuthenticated?.() ?? false);
  }

  async getStorageStatus(): Promise<StorageStatusResponse | null> {
    if (!this.http) return null;
    return await firstValueFrom(
      this.http.get<StorageStatusResponse>(`${this.apiConfig.baseUrl}/files/storage-status`, {
        withCredentials: true,
      }),
    );
  }

  /**
   * Option 2 Direct Cloudflare R2 Presigned Flow:
   * 1. Compute SHA-256 hex digest in-browser (when SubtleCrypto is available)
   * 2. POST /v1/files/presign-upload to mint short-lived SigV4 PUT grant + FileAsset row
   * 3. Direct PUT bytes to R2 (or local dev signed URL) WITHOUT sending app cookies/Bearer token
   * 4. POST /v1/files/{id}/complete so backend verifies %PDF- header + SHA-256 and marks Active
   */
  async uploadFile(
    file: File,
    options?: {
      category?: ObjectStorageCategory;
      projectId?: string | null;
      accessClass?: ObjectAccessClass;
    },
  ): Promise<CompleteUploadResponse> {
    if (!this.http) {
      throw new Error('HttpClient is unavailable for presigned uploads.');
    }

    const mimeType = file.type?.trim() || this.inferMimeType(file.name);
    const sha256 = await this.computeSha256Hex(file);

    const presign = await firstValueFrom(
      this.http.post<PresignUploadResponse>(
        `${this.apiConfig.baseUrl}/files/presign-upload`,
        {
          fileName: file.name,
          mimeType,
          sizeBytes: file.size,
          category: options?.category ?? 'ProjectDocument',
          projectId: options?.projectId ?? null,
          accessClass: options?.accessClass ?? 'ContractorPrivate',
          sha256,
        } satisfies PresignUploadRequest,
        { withCredentials: true },
      ),
    );

    const headers: Record<string, string> = {
      ...(presign.requiredHeaders ?? {}),
    };
    if (!headers['Content-Type']) {
      headers['Content-Type'] = mimeType;
    }

    // Remote R2 presigned URLs sign host + Content-Type only; avoid sending cookies or Authorization headers.
    const isRelativeDevUrl = presign.uploadUrl.startsWith('/');
    const putResponse = await fetch(presign.uploadUrl, {
      method: presign.uploadMethod || 'PUT',
      headers,
      body: file,
      credentials: isRelativeDevUrl ? 'include' : 'omit',
    });

    if (!putResponse.ok) {
      throw new Error(
        `Direct object storage upload failed (${putResponse.status} ${putResponse.statusText}). Check R2 bucket CORS configuration.`,
      );
    }

    return await firstValueFrom(
      this.http.post<CompleteUploadResponse>(
        `${this.apiConfig.baseUrl}/files/uploads/${encodeURIComponent(presign.fileAssetId)}/complete`,
        {},
        { withCredentials: true },
      ),
    );
  }

  async getDownloadUrl(
    fileAssetId: string,
    inline = true,
  ): Promise<PresignedDownloadResponse> {
    if (!this.http) {
      throw new Error('HttpClient is unavailable for presigned downloads.');
    }

    return await firstValueFrom(
      this.http.get<PresignedDownloadResponse>(
        `${this.apiConfig.baseUrl}/files/${encodeURIComponent(fileAssetId)}/download-url`,
        {
          params: { inline: String(inline) },
          withCredentials: true,
        },
      ),
    );
  }

  private inferMimeType(fileName: string): string {
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.csv')) return 'text/csv';
    if (lower.endsWith('.xlsx')) {
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    }
    if (lower.endsWith('.docx')) {
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    return 'application/octet-stream';
  }

  private async computeSha256Hex(file: File): Promise<string | undefined> {
    try {
      if (!globalThis.crypto?.subtle || typeof file.arrayBuffer !== 'function') {
        return undefined;
      }
      const buffer = await file.arrayBuffer();
      const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return undefined;
    }
  }
}
