import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { LocaleCode } from '../../../../core/i18n/i18n.types';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';

export type { LocaleCode };

@Component({
  selector: 'app-contractor-settings',
  standalone: true,
  imports: [FormsModule, BzIconComponent, StatusBadgeComponent],
  templateUrl: './contractor-settings.html',
  styleUrl: './contractor-settings.scss',
})
export class ContractorSettingsComponent {
  readonly auth = inject(AuthContextService);
  private readonly authService = inject(AuthService, { optional: true });
  private readonly router = inject(Router, { optional: true });
  readonly i18n = inject(I18nService);

  readonly selectedLocale = this.i18n.locale;

  readonly localeSaveSuccess = signal<string | null>(null);
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  // Change / Set Password state
  pwCurrent = '';
  pwNew = '';
  pwConfirm = '';
  readonly showCurrentPw = signal(false);
  readonly showNewPw = signal(false);
  readonly showConfirmPw = signal(false);
  readonly showDeactivatePw = signal(false);
  readonly hasSetPasswordLocally = signal(false);
  readonly isGoogleOnlyAccount = computed(
    () => this.auth.currentUser()?.authMethod === 'google' && !this.hasSetPasswordLocally(),
  );
  readonly pwBusy = signal(false);
  readonly pwError = signal<string | null>(null);
  readonly pwSuccess = signal<string | null>(null);

  // Deactivate Account state
  readonly showDeactivateConfirm = signal(false);
  deactivatePassword = '';
  deactivateConfirmText = '';
  readonly deactivateBusy = signal(false);
  readonly deactivateError = signal<string | null>(null);

  readonly userRoleLabel = computed(() => {
    const role = this.auth.currentRole();
    if (role === UserRole.ContractorPM) return this.i18n.t('settings.roleContractorPm');
    if (role === UserRole.SiteSupervisor) return this.i18n.t('settings.roleSiteSupervisor');
    if (role === UserRole.SiteEngineer) return this.i18n.t('settings.roleSiteEngineer');
    return this.i18n.t('settings.roleAuthenticatedStaff');
  });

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

  async submitChangePassword(): Promise<void> {
    this.pwError.set(null);
    this.pwSuccess.set(null);

    if (!this.isGoogleOnlyAccount() && !this.pwCurrent.trim()) {
      this.pwError.set('Please enter your current password.');
      return;
    }
    if (this.pwNew.length < 8) {
      this.pwError.set('New password must be at least 8 characters.');
      return;
    }
    if (this.pwNew !== this.pwConfirm) {
      this.pwError.set('New password and confirm password do not match.');
      return;
    }
    if (!this.authService) {
      this.pwError.set('Authentication service unavailable.');
      return;
    }

    this.pwBusy.set(true);
    try {
      const currentToSend = this.isGoogleOnlyAccount() ? '' : this.pwCurrent;
      const res = await this.authService.changePassword(currentToSend, this.pwNew);
      if (!res.ok) {
        this.pwError.set(res.error || 'Could not update password.');
        return;
      }
      const wasGoogleOnly = this.isGoogleOnlyAccount();
      this.pwCurrent = '';
      this.pwNew = '';
      this.pwConfirm = '';
      this.showCurrentPw.set(false);
      this.showNewPw.set(false);
      this.showConfirmPw.set(false);
      if (wasGoogleOnly) {
        this.hasSetPasswordLocally.set(true);
        const curUser = this.auth.currentUser();
        if (curUser) {
          this.auth.setUser({ ...curUser, authMethod: 'password' });
        }
        this.pwSuccess.set('Password set successfully. You can now also sign in with email and password.');
      } else {
        this.pwSuccess.set('Password updated successfully. Other devices have been signed out.');
      }
    } finally {
      this.pwBusy.set(false);
    }
  }

  async submitDeactivateAccount(): Promise<void> {
    this.deactivateError.set(null);

    if (!this.deactivatePassword.trim() && this.deactivateConfirmText.trim().toUpperCase() !== 'DEACTIVATE') {
      this.deactivateError.set('Enter your password (or type DEACTIVATE if you signed in with Google).');
      return;
    }
    if (!this.authService) {
      this.deactivateError.set('Authentication service unavailable.');
      return;
    }

    this.deactivateBusy.set(true);
    try {
      const res = await this.authService.deactivateAccount(this.deactivatePassword, this.deactivateConfirmText);
      if (!res.ok) {
        this.deactivateError.set(res.error || 'Could not deactivate account.');
        return;
      }
      void this.router?.navigateByUrl('/auth');
    } finally {
      this.deactivateBusy.set(false);
    }
  }
}
