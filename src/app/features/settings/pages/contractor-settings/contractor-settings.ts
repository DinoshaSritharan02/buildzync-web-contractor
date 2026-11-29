import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';

export type LocaleCode = 'en' | 'ta' | 'si';

export interface GovernancePolicy {
  id: string;
  title: string;
  version: string;
  docType: string;
  effectiveDate: string;
  summary: string;
  keyPoints: string[];
}

function readStoredLocale(): LocaleCode {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      return (localStorage.getItem('bz_preferred_locale') as LocaleCode) || 'en';
    }
  } catch {
    // Storage unavailable in restricted runtime
  }
  return 'en';
}

@Component({
  selector: 'app-contractor-settings',
  standalone: true,
  imports: [FormsModule, BzIconComponent, StatusBadgeComponent],
  templateUrl: './contractor-settings.html',
  styleUrl: './contractor-settings.scss',
})
export class ContractorSettingsComponent {
  readonly auth = inject(AuthContextService);

  readonly selectedLocale = signal<LocaleCode>(readStoredLocale());

  readonly localeSaveSuccess = signal<string | null>(null);

  readonly tokenVersion = computed(() => {
    return '1';
  });

  readonly userRoleLabel = computed(() => {
    const role = this.auth.currentRole();
    if (role === UserRole.ContractorPM) return 'Contractor Project Manager';
    if (role === UserRole.SiteSupervisor) return 'Site Supervisor';
    if (role === UserRole.SiteEngineer) return 'Site Engineer';
    return 'Authenticated Staff';
  });

  readonly policies: GovernancePolicy[] = [
    {
      id: 'pol-data-retention',
      title: 'Data Retention & Audit Policy',
      version: 'v2.4',
      docType: 'Platform Governance',
      effectiveDate: 'November 2026',
      summary:
        'Immutable chronological event logs are retained permanently for all commercial contracts, tender quotations, and financial allocations.',
      keyPoints: [
        'Tamper-evident audit trails record actor, UTC timestamp, and document version for every state transition.',
        'Morning worker muster group photos are automatically purged from storage upon PM attendance verification for privacy protection.',
        'Audit records are strictly tenant-isolated and cannot be modified or deleted via frontend or API mutations.',
      ],
    },
    {
      id: 'pol-commercial-redaction',
      title: 'Multi-Role Commercial Redaction Policy',
      version: 'v2.4',
      docType: 'Access Control & Security',
      effectiveDate: 'November 2026',
      summary:
        'Strict role separation is enforced server-side. Commercial contract sums, profit margins, and daily wage rates are strictly redacted from field staff.',
      keyPoints: [
        'Site Supervisors and Site Engineers cannot view contract financial totals, BOQ item markups, or claim payment reconciliations.',
        'Purchase order unit prices and supplier rates are hidden from gate receipt logging views.',
        'Worker wage rates and cumulative payroll liabilities are accessible exclusively to authorized Contractor PMs.',
      ],
    },
    {
      id: 'pol-dual-confirmation',
      title: 'Dual-Confirmation Commercial Rule',
      version: 'v2.4',
      docType: 'Contract Invariant',
      effectiveDate: 'November 2026',
      summary:
        'No construction contract, scope variation, or final handover becomes active without independent two-party confirmation.',
      keyPoints: [
        'Both the Project Owner (via Owner App) and Contractor PM (via Contractor Web) must confirm the exact identical document version.',
        'One-sided approvals or unverified client assertions never trigger financial movements or contract activation.',
        'Any concurrent document amendment resets prior approvals, requiring re-inspection by both parties.',
      ],
    },
  ];

  changeLocale(newLocale: LocaleCode): void {
    this.selectedLocale.set(newLocale);
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
        localStorage.setItem('bz_preferred_locale', newLocale);
      }
    } catch {
      // LocalStorage access handling
    }
    const labelMap: Record<LocaleCode, string> = {
      en: 'English (International)',
      ta: 'தமிழ் (Tamil)',
      si: 'සිංහල (Sinhala)',
    };
    this.localeSaveSuccess.set(`Language updated to ${labelMap[newLocale]}. Syncing preferences across your BuildZync session.`);
    setTimeout(() => {
      this.localeSaveSuccess.set(null);
    }, 4000);
  }
}
