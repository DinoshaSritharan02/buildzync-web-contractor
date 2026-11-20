import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { loadingInterceptor } from './loading.interceptor';
import { LoadingService } from './loading.service';

describe('loadingInterceptor', () => {
  let httpClient: HttpClient;
  let httpTestingController: HttpTestingController;
  let loadingService: LoadingService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([loadingInterceptor])),
        provideHttpClientTesting(),
        LoadingService,
      ],
    });

    httpClient = TestBed.inject(HttpClient);
    httpTestingController = TestBed.inject(HttpTestingController);
    loadingService = TestBed.inject(LoadingService);
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  it('should set isLoading=true during an active request and reset to false on success', () => {
    expect(loadingService.isLoading()).toBe(false);

    httpClient.get('/v1/projects').subscribe();
    expect(loadingService.isLoading()).toBe(true);

    const req = httpTestingController.expectOne('/v1/projects');
    req.flush([]);

    expect(loadingService.isLoading()).toBe(false);
  });

  it('should reset isLoading=false when an HTTP request fails', () => {
    httpClient.get('/v1/projects/fail').subscribe({
      error: () => {
        // expected
      },
    });
    expect(loadingService.isLoading()).toBe(true);

    const req = httpTestingController.expectOne('/v1/projects/fail');
    req.flush('Server Error', { status: 500, statusText: 'Internal Server Error' });

    expect(loadingService.isLoading()).toBe(false);
  });

  it('should keep isLoading=true across overlapping concurrent requests until all complete', () => {
    httpClient.get('/v1/projects').subscribe();
    httpClient.get('/v1/tenders').subscribe();
    expect(loadingService.isLoading()).toBe(true);

    const req1 = httpTestingController.expectOne('/v1/projects');
    const req2 = httpTestingController.expectOne('/v1/tenders');

    req1.flush([]);
    expect(loadingService.isLoading()).toBe(true);

    req2.flush([]);
    expect(loadingService.isLoading()).toBe(false);
  });

  it('should reset isLoading=false when an in-flight request is unsubscribed/cancelled', () => {
    const sub = httpClient.get('/v1/projects/slow').subscribe();
    expect(loadingService.isLoading()).toBe(true);

    const req = httpTestingController.expectOne('/v1/projects/slow');
    sub.unsubscribe();

    expect(req.cancelled).toBe(true);
    expect(loadingService.isLoading()).toBe(false);
  });
});
