import { InjectionToken } from '@angular/core';
import { Observable } from 'rxjs';
import {
  ClientFilterMode,
  ClientFinancialSummary,
  ClientsKpiSummary,
  ClientSummary,
} from '../models/clients.model';

export interface IClientsRepository {
  getClients(filter: ClientFilterMode, search?: string): Observable<ClientSummary[]>;
  getClientDetail(key: string): Observable<ClientSummary | null>;
  getKpis(): Observable<ClientsKpiSummary>;
  getFinancialSummary(clientKey: string): Observable<ClientFinancialSummary>;
}

export const CLIENTS_REPOSITORY = new InjectionToken<IClientsRepository>('CLIENTS_REPOSITORY');
