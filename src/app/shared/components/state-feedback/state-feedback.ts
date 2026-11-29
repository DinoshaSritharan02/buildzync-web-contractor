import { Component, inject, input, output } from '@angular/core';
import { ApiError } from '../../../core/http/api-error.model';
import { I18nService } from '../../../core/i18n/i18n.service';
import { BzIconComponent } from '../bz-icon/bz-icon';

export type FeedbackStateKind = 'loading' | 'error' | 'empty';

@Component({
  selector: 'app-state-feedback',
  standalone: true,
  imports: [BzIconComponent],
  templateUrl: './state-feedback.html',
  styleUrl: './state-feedback.scss',
})
export class StateFeedbackComponent {
  readonly i18n = inject(I18nService);
  readonly state = input.required<FeedbackStateKind>();
  readonly title = input<string>('');
  readonly message = input<string>('');
  readonly error = input<ApiError | null>(null);
  readonly retryable = input<boolean>(false);
  readonly emptyIcon = input<string>('file');

  readonly retry = output<void>();
}
