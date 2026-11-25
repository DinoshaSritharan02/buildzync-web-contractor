import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort, formatLkr, formatLkrCompact } from '../../../../core/formatters';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { DocumentPreviewModalComponent } from '../../../../shared/components/document-preview-modal/document-preview-modal';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import {
  ClientFilterMode,
  ClientFinancialSummary,
  ClientsKpiSummary,
  ClientSummary,
} from '../../models/clients.model';
import { CLIENTS_REPOSITORY } from '../../ports/clients.repository';
import { MockClientsRepository } from '../../adapters/mock-clients.repository';
import { HttpClientsRepository } from '../../adapters/http-clients.repository';

@Component({
  selector: 'app-clients-directory',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    DocumentPreviewModalComponent,
  ],
  providers: [
    {
      provide: CLIENTS_REPOSITORY,
      useFactory: () => {
        const auth = inject(AuthContextService);
        return auth.isDevEnvironment()
          ? inject(MockClientsRepository)
          : inject(HttpClientsRepository);
      },
    },
  ],
  templateUrl: './clients-directory.html',
  styleUrl: './clients-directory.scss',
})
export class ClientsDirectoryComponent implements OnInit {
  private readonly clientsRepo = inject(CLIENTS_REPOSITORY);
  readonly authContext = inject(AuthContextService);

  readonly formatDt = formatDateShort;
  readonly formatMoney = formatLkr;
  readonly formatCompact = formatLkrCompact;

  readonly filterMode = signal<ClientFilterMode>('ALL');
  readonly searchQuery = signal<string>('');
  readonly selectedClientKey = signal<string>('');
  readonly previewDoc = signal<string>('');
  readonly loading = signal<boolean>(false);
  readonly error = signal<string>('');

  readonly clients = signal<ClientSummary[]>([]);
  readonly kpis = signal<ClientsKpiSummary>({
    verifiedClientsCount: 0,
    activeSitesCount: 0,
    completedHandoverCount: 0,
  });

  readonly filteredClients = computed(() => {
    const mode = this.filterMode();
    const q = this.searchQuery().trim().toLowerCase();

    return this.clients().filter((client) => {
      if (mode === 'ACTIVE' && client.activeCount === 0) return false;
      if (mode === 'COMPLETED' && client.completedCount === 0) return false;
      if (!q) return true;

      return (
        client.fullName.toLowerCase().includes(q) ||
        client.email.toLowerCase().includes(q) ||
        client.phone.toLowerCase().includes(q) ||
        client.primaryDistrict.toLowerCase().includes(q) ||
        client.projects.some(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            p.district.toLowerCase().includes(q) ||
            p.privateSiteAddress.toLowerCase().includes(q),
        )
      );
    });
  });

  readonly activeClient = computed<ClientSummary | null>(() => {
    const list = this.filteredClients();
    if (list.length === 0) return null;
    const match = list.find((c) => c.key === this.selectedClientKey());
    return match ?? list[0] ?? null;
  });

  readonly totalActiveBuilds = computed(() => this.kpis().activeSitesCount);
  readonly totalCompletedBuilds = computed(() => this.kpis().completedHandoverCount);

  ngOnInit(): void {
    this.loadData();
  }

  loadData(): void {
    this.loading.set(true);
    this.error.set('');

    this.clientsRepo.getKpis().subscribe({
      next: (kpiData) => this.kpis.set(kpiData),
      error: (err: Error) => this.error.set(err.message || 'Failed to load KPI metrics.'),
    });

    this.clientsRepo.getClients(this.filterMode(), this.searchQuery()).subscribe({
      next: (clientList) => {
        this.clients.set(clientList);
        if (clientList.length > 0 && !this.selectedClientKey()) {
          this.selectedClientKey.set(clientList[0].key);
        }
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.error.set(err.message || 'Unable to retrieve client directory.');
        this.loading.set(false);
      },
    });
  }

  onFilterChange(mode: ClientFilterMode): void {
    this.filterMode.set(mode);
    const first = this.filteredClients()[0];
    if (first) {
      this.selectedClientKey.set(first.key);
    }
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    const first = this.filteredClients()[0];
    if (first) {
      this.selectedClientKey.set(first.key);
    }
  }

  selectClient(key: string): void {
    this.selectedClientKey.set(key);
  }

  openAgreementPreview(docName?: string): void {
    if (docName) {
      this.previewDoc.set(docName);
    }
  }

  closePreview(): void {
    this.previewDoc.set('');
  }

  localeLabel(code: string): string {
    if (code === 'ta') return 'தமிழ் (Tamil)';
    if (code === 'si') return 'සිංහල (Sinhala)';
    return 'English';
  }
}
