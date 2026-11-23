import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import {
  ClientFilterMode,
  ClientFinancialSummary,
  ClientsKpiSummary,
  ClientSummary,
} from '../models/clients.model';
import { IClientsRepository } from '../ports/clients.repository';

/**
 * HttpClientsRepository:
 * Prepared implementation boundary for Dev1/Dev2 real backend APIs.
 * Fails safely and explicitly when backend APIs are not yet deployed.
 */
@Injectable({
  providedIn: 'root',
})
export class HttpClientsRepository implements IClientsRepository {
  private readonly http = inject(HttpClient);

  getClients(filter: ClientFilterMode, search?: string): Observable<ClientSummary[]> {
    return throwError(
      () =>
        new Error(
          'Dev1 backend client relationship directory endpoint (/v1/contractor/clients) is pending integration.',
        ),
    );
  }

  getClientDetail(key: string): Observable<ClientSummary | null> {
    return throwError(
      () =>
        new Error(
          `Dev1 backend client detail endpoint (/v1/contractor/clients/${key}) is pending integration.`,
        ),
    );
  }

  getKpis(): Observable<ClientsKpiSummary> {
    return throwError(
      () =>
        new Error(
          'Dev1 backend client KPI metrics endpoint (/v1/contractor/clients/kpis) is pending integration.',
        ),
    );
  }

  getFinancialSummary(clientKey: string): Observable<ClientFinancialSummary> {
    return throwError(
      () =>
        new Error(
          `Dev2 backend client financial summary endpoint (/v1/contractor/clients/${clientKey}/finance) is pending integration.`,
        ),
    );
  }
}
