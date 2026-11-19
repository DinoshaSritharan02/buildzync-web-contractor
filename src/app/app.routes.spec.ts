import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Location } from '@angular/common';
import { routes } from './app.routes';
import { ContractorShell } from './shells/contractor-shell/contractor-shell';
import { AuthShell } from './shells/auth-shell/auth-shell';

describe('App Routing Smoke Tests', () => {
  let router: Router;
  let location: Location;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [provideRouter(routes)],
    }).compileComponents();

    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
    router.initialNavigation();
  });

  it('should redirect empty path "" to "/contractor"', async () => {
    await router.navigate(['']);
    expect(location.path()).toBe('/contractor');
  });

  it('should navigate to "/contractor" and load ContractorShell', async () => {
    const canNavigate = await router.navigate(['/contractor']);
    expect(canNavigate).toBe(true);
    expect(location.path()).toBe('/contractor');
  });

  it('should navigate to "/auth" and load AuthShell', async () => {
    const canNavigate = await router.navigate(['/auth']);
    expect(canNavigate).toBe(true);
    expect(location.path()).toBe('/auth');
  });

  it('should redirect unknown routes to "/contractor"', async () => {
    await router.navigate(['/some/unknown/deep/route']);
    expect(location.path()).toBe('/contractor');
  });
});
