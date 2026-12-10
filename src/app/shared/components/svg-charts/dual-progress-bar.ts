import { Component, inject, input } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';

@Component({
  selector: 'app-dual-progress-bar',
  standalone: true,
  templateUrl: './dual-progress-bar.html',
  styleUrl: './dual-progress-bar.scss',
})
export class DualProgressBarComponent {
  readonly i18n = inject(I18nService);
  readonly reported = input<number>(0);
  readonly accepted = input<number>(0);
  readonly dark = input<boolean>(false);
  readonly sideBySide = input<boolean>(false);
}
