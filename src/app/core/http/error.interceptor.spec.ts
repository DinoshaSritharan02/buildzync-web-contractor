import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { errorInterceptor } from './error.interceptor';
import { ApiError } from './api-error.model';

describe('errorInterceptor', () => {
  let httpClient: HttpClient;
  let httpTestingController: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        {
          provide: Router,
          useValue: { navigate: vi.fn() },
        },
      ],
    });

    httpClient = TestBed.inject(HttpClient);
    httpTestingController = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  it('should transform HTTP 422 error to structured ApiError', () => {
    let capturedError: ApiError | undefined;

    httpClient.get('/api/v1/test').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        capturedError = err;
      },
    });

    const req = httpTestingController.expectOne('/api/v1/test');
    req.flush(
      {
        title: 'Validation Failed',
        detail: 'The submitted model is invalid.',
        errors: [{ field: 'brn', message: 'BRN is required' }],
      },
      { status: 422, statusText: 'Unprocessable Entity' }
    );

    expect(capturedError).toBeDefined();
    expect(capturedError?.status).toBe(422);
    expect(capturedError?.title).toBe('Validation Failed');
    expect(capturedError?.errors?.length).toBe(1);
    expect(capturedError?.errors?.[0].field).toBe('brn');
  });

  it('should redirect to /auth when receiving HTTP 401 on protected endpoint', () => {
    httpClient.get('/api/v1/projects/protected').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        expect(err.status).toBe(401);
      },
    });

    const req = httpTestingController.expectOne('/api/v1/projects/protected');
    req.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    expect(router.navigate).toHaveBeenCalledWith(['/auth']);
  });

  it('should NOT redirect to /auth when receiving HTTP 401 on an auth endpoint (e.g. login)', () => {
    let capturedError: ApiError | undefined;

    httpClient.post('/api/v1/auth/sign-in', {}).subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        capturedError = err;
      },
    });

    const req = httpTestingController.expectOne('/api/v1/auth/sign-in');
    req.flush(
      { title: 'Invalid Credentials', detail: 'Invalid email or password' },
      { status: 401, statusText: 'Unauthorized' }
    );

    expect(capturedError?.status).toBe(401);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('should transform HTTP 403 Forbidden to structured ApiError', () => {
    let capturedError: ApiError | undefined;

    httpClient.get('/api/v1/projects/123/sensitive').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        capturedError = err;
      },
    });

    const req = httpTestingController.expectOne('/api/v1/projects/123/sensitive');
    req.flush('Forbidden access', { status: 403, statusText: 'Forbidden' });

    expect(capturedError?.status).toBe(403);
    expect(capturedError?.title).toBe('Forbidden');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('should transform HTTP 500 Server Error to structured ApiError', () => {
    let capturedError: ApiError | undefined;

    httpClient.get('/api/v1/server-crash').subscribe({
      next: () => {
        throw new Error('should have failed');
      },
      error: (err: ApiError) => {
        capturedError = err;
      },
    });

    const req = httpTestingController.expectOne('/api/v1/server-crash');
    req.flush('Internal Crash', { status: 500, statusText: 'Internal Server Error' });

    expect(capturedError?.status).toBe(500);
    expect(capturedError?.title).toBe('Internal Server Error');
  });
});
