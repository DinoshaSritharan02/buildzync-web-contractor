import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import {
  ClientFilterMode,
  ClientFinancialSummary,
  ClientsKpiSummary,
  ClientSummary,
} from '../models/clients.model';
import { IClientsRepository } from '../ports/clients.repository';

@Injectable({
  providedIn: 'root',
})
export class HttpClientsRepository implements IClientsRepository {
  private readonly http = inject(HttpClient);

  getClients(filter: ClientFilterMode, search?: string): Observable<ClientSummary[]> {
    let params = new HttpParams();
    if (filter && filter !== 'ALL') {
      params = params.set('filter', filter);
    }
    if (search?.trim()) {
      params = params.set('search', search.trim());
    }
    return this.http
      .get<{ items?: ClientSummary[] }>('/v1/contractor/clients', { params, withCredentials: true })
      .pipe(map((res) => res?.items ?? []));
  }

  getClientDetail(key: string): Observable<ClientSummary | null> {
    return this.http.get<ClientSummary>(`/v1/contractor/clients/${encodeURIComponent(key)}`, {
      withCredentials: true,
    });
  }

  getKpis(): Observable<ClientsKpiSummary> {
    return this.http.get<ClientsKpiSummary>('/v1/contractor/clients/kpis', {
      withCredentials: true,
    });
  }

  getFinancialSummary(clientKey: string): Observable<ClientFinancialSummary> {
    return this.http.get<ClientFinancialSummary>(
      `/v1/contractor/clients/${encodeURIComponent(clientKey)}/finance`,
      { withCredentials: true },
    );
  }
}
