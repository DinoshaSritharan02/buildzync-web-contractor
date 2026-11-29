import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { LocaleCode } from '../../../../core/i18n/i18n.types';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';

export type { LocaleCode };

export interface GovernancePolicy {
  id: string;
  title: string;
  version: string;
  docType: string;
  effectiveDate: string;
  summary: string;
  keyPoints: string[];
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
  readonly i18n = inject(I18nService);

  readonly selectedLocale = this.i18n.locale;

  readonly localeSaveSuccess = signal<string | null>(null);
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  readonly tokenVersion = computed(() => {
    return '1';
  });

  readonly userRoleLabel = computed(() => {
    const role = this.auth.currentRole();
    if (role === UserRole.ContractorPM) return this.i18n.t('settings.roleContractorPm');
    if (role === UserRole.SiteSupervisor) return this.i18n.t('settings.roleSiteSupervisor');
    if (role === UserRole.SiteEngineer) return this.i18n.t('settings.roleSiteEngineer');
    return this.i18n.t('settings.roleAuthenticatedStaff');
  });

  readonly policies = computed<GovernancePolicy[]>(() => [
    {
      id: 'pol-data-retention',
      title: this.i18n.t('settings.policyDataRetentionTitle'),
      version: 'v2.4',
      docType: this.i18n.t('settings.policyDataRetentionDocType'),
      effectiveDate: this.i18n.t('settings.policyDataRetentionEffective'),
      summary: this.i18n.t('settings.policyDataRetentionSummary'),
      keyPoints: [
        this.i18n.t('settings.policyDataRetentionPoint1'),
        this.i18n.t('settings.policyDataRetentionPoint2'),
        this.i18n.t('settings.policyDataRetentionPoint3'),
      ],
    },
    {
      id: 'pol-commercial-redaction',
      title: this.i18n.t('settings.policyRedactionTitle'),
      version: 'v2.4',
      docType: this.i18n.t('settings.policyRedactionDocType'),
      effectiveDate: this.i18n.t('settings.policyRedactionEffective'),
      summary: this.i18n.t('settings.policyRedactionSummary'),
      keyPoints: [
        this.i18n.t('settings.policyRedactionPoint1'),
        this.i18n.t('settings.policyRedactionPoint2'),
        this.i18n.t('settings.policyRedactionPoint3'),
      ],
    },
    {
      id: 'pol-dual-confirmation',
      title: this.i18n.t('settings.policyDualConfirmTitle'),
      version: 'v2.4',
      docType: this.i18n.t('settings.policyDualConfirmDocType'),
      effectiveDate: this.i18n.t('settings.policyDualConfirmEffective'),
      summary: this.i18n.t('settings.policyDualConfirmSummary'),
      keyPoints: [
        this.i18n.t('settings.policyDualConfirmPoint1'),
        this.i18n.t('settings.policyDualConfirmPoint2'),
        this.i18n.t('settings.policyDualConfirmPoint3'),
      ],
    },
  ]);

  changeLocale(newLocale: LocaleCode): void {
    this.i18n.setLocale(newLocale);
    const labelMap: Record<LocaleCode, string> = {
      en: this.i18n.t('settings.languageEnOption'),
      ta: this.i18n.t('settings.languageTaOption'),
      si: this.i18n.t('settings.languageSiOption'),
    };
    this.localeSaveSuccess.set(
      this.i18n.t('settings.languageSavedBanner', { language: labelMap[this.i18n.locale()] }),
    );
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.localeSaveSuccess.set(null);
      this.saveTimer = null;
    }, 4000);
  }
}
