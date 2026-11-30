import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { FileStorageService } from './file-storage.service';

describe('FileStorageService (Cloudflare R2 Option 2)', () => {
  let service: FileStorageService;
  let httpTesting: HttpTestingController;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        FileStorageService,
        AuthContextService,
      ],
    });
    service = TestBed.inject(FileStorageService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    globalThis.fetch = originalFetch;
  });

  it('performs presign -> direct PUT without credentials -> complete flow for PDF upload', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const file = new File([pdfBytes], 'slab-plan.pdf', { type: 'application/pdf' });

    const uploadPromise = service.uploadFile(file, {
      category: 'ProjectDocument',
      projectId: 'prj_001',
      accessClass: 'ContractorPrivate',
    });

    const presignReq = await vi.waitFor(
      () => httpTesting.expectOne('/v1/files/presign-upload'),
      { timeout: 2000, interval: 10 },
    );
    expect(presignReq.request.method).toBe('POST');
    expect(presignReq.request.withCredentials).toBe(true);
    expect(presignReq.request.body.fileName).toBe('slab-plan.pdf');
    expect(presignReq.request.body.category).toBe('ProjectDocument');
    expect(presignReq.request.body.projectId).toBe('prj_001');

    presignReq.flush({
      fileAssetId: 'ast_r2_001',
      objectKey: 'projects/prj_001/ast_r2_001/slab-plan.pdf',
      uploadMethod: 'PUT',
      uploadUrl:
        'https://acct.r2.cloudflarestorage.com/buildzync-files/projects/prj_001/ast_r2_001/slab-plan.pdf?X-Amz-Signature=abc',
      requiredHeaders: { 'Content-Type': 'application/pdf' },
      expiresAtUtc: '2026-11-29T08:00:00Z',
      maxSizeBytes: 26214400,
      storageProvider: 'CloudflareR2',
    });

    await vi.waitFor(
      () => expect(fetchSpy).toHaveBeenCalledTimes(1),
      { timeout: 2000, interval: 10 },
    );
    const [putUrl, putInit] = fetchSpy.mock.calls[0];
    expect(putUrl).toContain('r2.cloudflarestorage.com');
    expect(putInit.method).toBe('PUT');
    expect(putInit.credentials).toBe('omit');
    expect(putInit.headers['Content-Type']).toBe('application/pdf');

    const completeReq = await vi.waitFor(
      () => httpTesting.expectOne('/v1/files/uploads/ast_r2_001/complete'),
      { timeout: 2000, interval: 10 },
    );
    expect(completeReq.request.method).toBe('POST');
    completeReq.flush({
      fileAssetId: 'ast_r2_001',
      objectKey: 'projects/prj_001/ast_r2_001/slab-plan.pdf',
      fileName: 'slab-plan.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 8,
      sha256: 'abc',
      storageState: 'Active',
      storageProvider: 'CloudflareR2',
      downloadUrlEndpoint: '/v1/files/ast_r2_001/download-url',
    });

    const result = await uploadPromise;
    expect(result.fileAssetId).toBe('ast_r2_001');
    expect(result.storageState).toBe('Active');
  });

  it('requests a presigned download URL grant for a FileAsset', async () => {
    const promise = service.getDownloadUrl('ast_r2_001', true);

    const req = httpTesting.expectOne('/v1/files/ast_r2_001/download-url?inline=true');
    expect(req.request.method).toBe('GET');
    expect(req.request.withCredentials).toBe(true);
    req.flush({
      fileAssetId: 'ast_r2_001',
      fileName: 'slab-plan.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      downloadUrl:
        'https://acct.r2.cloudflarestorage.com/buildzync-files/slab-plan.pdf?X-Amz-Signature=xyz',
      expiresAtUtc: '2026-11-29T08:05:00Z',
      storageProvider: 'CloudflareR2',
    });

    const res = await promise;
    expect(res.downloadUrl).toContain('r2.cloudflarestorage.com');
  });
});
