import { inject, Pipe, PipeTransform } from '@angular/core';
import { I18nService, TranslationKey } from './i18n.service';
import { TranslationParams } from './i18n.types';

@Pipe({
  name: 't',
  standalone: true,
  pure: false,
})
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(key: TranslationKey, params?: TranslationParams): string {
    return this.i18n.t(key, params);
  }
}
