import { Component, computed, inject, signal } from '@angular/core';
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

const SAMPLE_AUDIT_EVENTS: OrgAuditEvent[] = [
  {
    id: 'evt-aud-001',
    timestamp: '2026-11-22T14:30:00Z',
    eventType: 'AgreementDualConfirmed',
    category: 'Contract',
    actorName: 'Kamal Perera',
    actorRole: 'ContractorPM',
    projectRef: 'Hillside Residence — Kandy (proj-active-001)',
    description: 'Contractor PM digitally confirmed Agreement v1.0 following Owner digital signature. Project transitioned to ACTIVE.',
    status: 'Verified',
  },
  {
    id: 'evt-aud-002',
    timestamp: '2026-11-22T11:15:00Z',
    eventType: 'BankCreditVerified',
    category: 'Finance',
    actorName: 'Kamal Perera',
    actorRole: 'ContractorPM',
    projectRef: 'Lakeview Eco Villa — Dambulla (proj-active-002)',
    description: 'Verified actual bank receipt of LKR 850,000 for Mobilization Advance Claim #CLM-001. Issued Official Receipt #REC-2026-004.',
    status: 'Verified',
  },
  {
    id: 'evt-aud-003',
    timestamp: '2026-11-21T16:45:00Z',
    eventType: 'MilestoneQualityPublished',
    category: 'Milestone',
    actorName: 'Kamal Perera',
    actorRole: 'ContractorPM',
    projectRef: 'Hillside Residence — Kandy (proj-active-001)',
    description: 'Approved and published Substructure Foundation milestone evidence to Project Owner Mobile App.',
    status: 'Completed',
  },
  {
    id: 'evt-aud-004',
    timestamp: '2026-11-20T09:00:00Z',
    eventType: 'SiteSupervisorAssigned',
    category: 'Security',
    actorName: 'Kamal Perera',
    actorRole: 'ContractorPM',
    projectRef: 'Hillside Residence — Kandy (proj-active-001)',
    description: 'Assigned Site Supervisor Sunil Silva (usr-sup-001) with gate material receipt attestation authority.',
    status: 'AuditLogged',
  },
  {
    id: 'evt-aud-005',
    timestamp: '2026-11-19T13:20:00Z',
    eventType: 'VariationSubmitted',
    category: 'Contract',
    actorName: 'Kamal Perera',
    actorRole: 'ContractorPM',
    projectRef: 'Lakeview Eco Villa — Dambulla (proj-active-002)',
    description: 'Submitted Contractor Variation Proposal VAR-001 (+LKR 120,000, +4 Days) for structural footing reinforcement.',
    status: 'AuditLogged',
  },
  {
    id: 'evt-aud-006',
    timestamp: '2026-11-18T10:00:00Z',
    eventType: 'SecuritySessionCreated',
    category: 'Security',
    actorName: 'Kamal Perera',
    actorRole: 'ContractorPM',
    projectRef: 'Organization Level',
    description: 'Authenticated session established with Token v1. Session verified against Sri Lankan CIDA compliance registry.',
    status: 'AuditLogged',
  },
];

@Component({
  selector: 'app-contractor-reports',
  standalone: true,
  imports: [FormsModule, BzIconComponent, StatusBadgeComponent],
  templateUrl: './contractor-reports.html',
  styleUrl: './contractor-reports.scss',
})
export class ContractorReportsComponent {
  readonly auth = inject(AuthContextService);

  readonly searchQuery = signal('');
  readonly selectedCategory = signal<string>('ALL');
  readonly isLoading = signal(false);

  readonly stats = computed<ReportsStats>(() => ({
    projectsTracked: 4,
    signedAgreements: 3,
    auditEventsCount: this.events().length,
    notificationsCount: 12,
  }));

  readonly events = computed<OrgAuditEvent[]>(() => {
    if (!this.auth.isDevEnvironment()) {
      return [];
    }
    return SAMPLE_AUDIT_EVENTS;
  });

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
