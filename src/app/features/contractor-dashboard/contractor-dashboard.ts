import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { BzIconComponent } from '../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../shared/components/svg-charts/dual-progress-bar';

export interface DashboardProjectSummary {
  id: string;
  title: string;
  district: string;
  originType: 'OwnerProject' | 'ContractorOriginated';
  status: string;
  reportedProgress: number;
  acceptedProgress: number;
  contractAmount: string;
  targetDate: string;
  coverImage: string;
}

interface DashboardApiResponse {
  projects: DashboardProjectSummary[];
  ownerLinkedCount: number;
  awaitingCount: number;
  openTendersCount: number;
  pendingAgreementsCount: number;
  activeStaffCount: number;
  openIssuesCount: number;
  actionQueueCount: number;
}

@Component({
  selector: 'app-contractor-dashboard',
  standalone: true,
  imports: [
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    StateFeedbackComponent,
  ],
  templateUrl: './contractor-dashboard.html',
  styleUrl: './contractor-dashboard.scss',
})
export class ContractorDashboard implements OnInit {
  readonly auth = inject(AuthContextService);
  private readonly http = inject(HttpClient, { optional: true });

  readonly projects = signal<DashboardProjectSummary[]>([]);
  readonly ownerLinkedCount = signal<number>(0);
  readonly awaitingCount = signal<number>(0);
  readonly openTendersCount = signal<number>(0);
  readonly pendingAgreementsCount = signal<number>(0);
  readonly activeStaffCount = signal<number>(0);
  readonly openIssuesCount = signal<number>(0);
  readonly actionQueueCount = signal<number>(0);

  ngOnInit(): void {
    if (!this.http || !this.auth.isAuthenticated()) {
      return;
    }

    this.http
      .get<DashboardApiResponse>('/v1/contractor/dashboard', { withCredentials: true })
      .subscribe({
        next: (res) => {
          this.projects.set(res?.projects ?? []);
          this.ownerLinkedCount.set(res?.ownerLinkedCount ?? 0);
          this.awaitingCount.set(res?.awaitingCount ?? 0);
          this.openTendersCount.set(res?.openTendersCount ?? 0);
          this.pendingAgreementsCount.set(res?.pendingAgreementsCount ?? 0);
          this.activeStaffCount.set(res?.activeStaffCount ?? 0);
          this.openIssuesCount.set(res?.openIssuesCount ?? 0);
          this.actionQueueCount.set(res?.actionQueueCount ?? 0);
        },
        error: () => {
          this.projects.set([]);
        },
      });
  }
}
