import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface ApiConfig {
  /**
   * API prefix aligned with BuildZync API v2.4 register (`/v1/...`).
   * Uses `/v1` via proxy in local dev and full cloud API URL in production builds.
   */
  baseUrl: string;
  timeoutMs: number;
}

export const DEFAULT_API_CONFIG: ApiConfig = {
  baseUrl: environment.apiBaseUrl,
  timeoutMs: 30000,
};

export const API_CONFIG = new InjectionToken<ApiConfig>('API_CONFIG', {
  providedIn: 'root',
  factory: () => DEFAULT_API_CONFIG,
});
