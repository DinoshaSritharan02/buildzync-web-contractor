import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { BzIconComponent } from '../../shared/components/bz-icon/bz-icon';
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

@Component({
  selector: 'app-contractor-dashboard',
  standalone: true,
  imports: [RouterLink, BzIconComponent, StatusBadgeComponent, DualProgressBarComponent],
  templateUrl: './contractor-dashboard.html',
  styleUrl: './contractor-dashboard.scss',
})
export class ContractorDashboard {
  readonly auth = inject(AuthContextService);

  readonly projects: DashboardProjectSummary[] = [
    {
      id: 'proj-active-001',
      title: 'Colombo Horizon Luxury Residence',
      district: 'Colombo 07',
      originType: 'OwnerProject',
      status: 'Active',
      reportedProgress: 35,
      acceptedProgress: 28,
      contractAmount: 'LKR 45.00M',
      targetDate: '31 Dec 2026',
      coverImage: '/assets/images/Project 4tos/2058710d-574f-48eb-b61c-d06277e5a9fe.webp',
    },
    {
      id: 'proj-active-002',
      title: 'Kandy Hillside Modern Villa',
      district: 'Kandy',
      originType: 'OwnerProject',
      status: 'Active',
      reportedProgress: 60,
      acceptedProgress: 55,
      contractAmount: 'LKR 32.50M',
      targetDate: '15 Oct 2026',
      coverImage: '/assets/images/Project 4tos/524489aa-fd31-42cd-b7cf-21da04549d66.webp',
    },
    {
      id: 'proj-active-003',
      title: 'Galle Fort Heritage Residence',
      district: 'Galle',
      originType: 'ContractorOriginated',
      status: 'Active',
      reportedProgress: 85,
      acceptedProgress: 80,
      contractAmount: 'LKR 18.20M',
      targetDate: '30 Jun 2026',
      coverImage: '/assets/images/Project 4tos/d7150b31-311b-4bd7-90a2-d58c609403f2.webp',
    },
  ];

  readonly ownerLinkedCount = 3;
  readonly awaitingCount = 0;
}
