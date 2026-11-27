import { HttpClient } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';

export interface OrgAuditEvent {
  id: string;
  timestamp: string;
  eventType: string;
  category: 'Contract' | 'Milestone' | 'Finance' | 'Security';
  actorName: string;
  actorRole: string;
  projectRef: string;
  description: string;
  status: string;
}

export interface ReportsStats {
  projectsTracked: number;
  signedAgreements: number;
  auditEventsCount: number;
  notificationsCount: number;
}

@Component({
  selector: 'app-contractor-reports',
  standalone: true,
  imports: [FormsModule, BzIconComponent, StatusBadgeComponent],
  templateUrl: './contractor-reports.html',
  styleUrl: './contractor-reports.scss',
})
export class ContractorReportsComponent implements OnInit {
  readonly auth = inject(AuthContextService);
  private readonly http = inject(HttpClient, { optional: true });

  readonly searchQuery = signal('');
  readonly selectedCategory = signal<string>('ALL');
  readonly isLoading = signal(false);

  readonly stats = signal<ReportsStats>({
    projectsTracked: 0,
    signedAgreements: 0,
    auditEventsCount: 0,
    notificationsCount: 0,
  });

  readonly events = signal<OrgAuditEvent[]>([]);

  ngOnInit(): void {
    if (!this.http || !this.auth.isAuthenticated()) {
      return;
    }
    this.isLoading.set(true);
    this.http
      .get<{ stats?: ReportsStats; items?: OrgAuditEvent[] }>('/v1/contractor/reports/audit-logs', {
        withCredentials: true,
      })
      .subscribe({
        next: (res) => {
          this.events.set(res?.items ?? []);
          if (res?.stats) {
            this.stats.set(res.stats);
          }
          this.isLoading.set(false);
        },
        error: () => {
          this.events.set([]);
          this.isLoading.set(false);
        },
      });
  }

  readonly filteredEvents = computed<OrgAuditEvent[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cat = this.selectedCategory();

    return this.events().filter((evt) => {
      const matchesCat = cat === 'ALL' || evt.category === cat;
      const matchesQuery =
        !q ||
        evt.description.toLowerCase().includes(q) ||
        evt.eventType.toLowerCase().includes(q) ||
        evt.actorName.toLowerCase().includes(q) ||
        evt.projectRef.toLowerCase().includes(q);

      return matchesCat && matchesQuery;
    });
  });

  formatDate(isoString: string): string {
    try {
      const d = new Date(isoString);
      return d.toLocaleString('en-GB', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.selectedCategory.set('ALL');
  }
}
