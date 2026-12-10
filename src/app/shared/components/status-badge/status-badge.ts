import { Component, computed, inject, input } from '@angular/core';
import { getBadgeTone } from '../../../core/formatters';
import { I18nService } from '../../../core/i18n/i18n.service';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  templateUrl: './status-badge.html',
  styleUrl: './status-badge.scss',
})
export class StatusBadgeComponent {
  readonly i18n = inject(I18nService);
  readonly status = input.required<string>();
  readonly label = input<string>('');
  readonly badgeClass = computed(() => `bz-badge bz-badge--${getBadgeTone(this.status())}`);
  readonly displayLabel = computed(() => {
    if (this.label()) return this.label();
    if (this.i18n.locale() === 'en') return this.status();
    return this.i18n.statusLabel(this.status());
  });
}
