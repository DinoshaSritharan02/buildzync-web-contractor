import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { AuthContextService, IS_DEV_MODE } from './auth-context.service';

describe('AuthService production Google boundary', () => {
  let service: AuthService;
  let context: AuthContextService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: IS_DEV_MODE, useValue: false },
        AuthContextService,
        AuthService,
      ],
    });
    service = TestBed.inject(AuthService);
    context = TestBed.inject(AuthContextService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('does not send an email-derived fake attempt or Google token outside dev mode', async () => {
    const result = await service.continueWithGoogle('person@example.com');

    expect(result.ok).toBe(false);
    expect(result.error).toContain('No authentication request was sent');
    expect(context.isAuthenticated()).toBe(false);
    http.expectNone(() => true);
  });
});
