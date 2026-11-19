import { TestBed } from '@angular/core/testing';
import { LoadingService } from './loading.service';

describe('LoadingService', () => {
  let service: LoadingService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(LoadingService);
  });

  it('should initialize with isLoading = false', () => {
    expect(service.isLoading()).toBe(false);
  });

  it('should set isLoading = true when request starts', () => {
    service.startLoading();
    expect(service.isLoading()).toBe(true);
  });

  it('should reset isLoading = false when all requests complete', () => {
    service.startLoading();
    service.startLoading();
    expect(service.isLoading()).toBe(true);

    service.stopLoading();
    expect(service.isLoading()).toBe(true);

    service.stopLoading();
    expect(service.isLoading()).toBe(false);
  });

  it('should not allow count to drop below zero', () => {
    service.stopLoading();
    expect(service.isLoading()).toBe(false);

    service.startLoading();
    expect(service.isLoading()).toBe(true);
    service.stopLoading();
    expect(service.isLoading()).toBe(false);
  });
});
