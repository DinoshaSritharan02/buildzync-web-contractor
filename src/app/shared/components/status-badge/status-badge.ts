import { Component, computed, input } from '@angular/core';
import { getBadgeTone } from '../../../core/formatters';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  templateUrl: './status-badge.html',
  styleUrl: './status-badge.scss',
})
export class StatusBadgeComponent {
  readonly status = input.required<string>();
  readonly label = input<string>('');
  readonly badgeClass = computed(() => `bz-badge bz-badge--${getBadgeTone(this.status())}`);
}
