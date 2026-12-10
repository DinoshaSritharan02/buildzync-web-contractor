import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';

export type RestrictedVariant = 'suspended' | 'access-denied' | 'project';

@Component({
  selector: 'app-restricted-states',
  standalone: true,
  imports: [BzIconComponent, StatusBadgeComponent],
  templateUrl: './restricted-states.html',
  styleUrl: './restricted-states.scss',
})
export class RestrictedStatesComponent {
  readonly auth = inject(AuthContextService);
  readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly variant = computed<RestrictedVariant>(() => {
    const segments = this.route.snapshot.url.map((s) => s.path);
    if (segments.includes('suspended')) return 'suspended';
    if (segments.includes('project')) return 'project';
    return 'access-denied';
  });

  readonly projectId = computed(() => this.route.snapshot.paramMap.get('projectId') ?? '');

  readonly suspensionReason = signal<string>('');
  readonly resolvedSuspensionReason = computed(
    () => this.suspensionReason() || this.i18n.t('restricted.defaultSuspensionReason'),
  );

  readonly homeRoute = computed<string>(() => {
    if (!this.auth.isAuthenticated()) return '/auth';
    if (this.auth.isSupervisor()) return '/supervisor/dashboard';
    return '/contractor/dashboard';
  });

  readonly assignedSitesRoute = computed<string>(() => {
    if (this.auth.isSupervisor()) return '/supervisor/sites';
    return '/contractor/projects';
  });

  goToVerification(): void {
    void this.router.navigateByUrl('/contractor/verification');
  }

  returnToWorkspace(): void {
    void this.router.navigateByUrl(this.homeRoute());
  }

  returnToAssignedSites(): void {
    void this.router.navigateByUrl(this.assignedSitesRoute());
  }

  signOut(): void {
    this.auth.clearSession();
    void this.router.navigateByUrl('/auth');
  }
}
