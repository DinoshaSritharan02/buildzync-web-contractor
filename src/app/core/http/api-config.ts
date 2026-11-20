import { InjectionToken } from '@angular/core';

export interface ApiConfig {
  /**
   * API prefix aligned with BuildZync API v2.4 register (`/v1/...`).
   * Override via Angular DI provider per deployment environment.
   * Final runtime host/prefix confirmation remains part of M0-16 cross-team alignment with Dev1.
   */
  baseUrl: string;
  timeoutMs: number;
}

export const DEFAULT_API_CONFIG: ApiConfig = {
  baseUrl: '/v1',
  timeoutMs: 30000,
};

export const API_CONFIG = new InjectionToken<ApiConfig>('API_CONFIG', {
  providedIn: 'root',
  factory: () => DEFAULT_API_CONFIG,
});
