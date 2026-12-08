import { Component, EventEmitter, Input, Output } from '@angular/core';
import { formatDateShort, formatLkr } from '../../../../core/formatters';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { QuotationDraft, QuotationRevisionRecord } from '../../models/quotations.model';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';

@Component({
  selector: 'app-quotation-revision-history',
  standalone: true,
  imports: [BzIconComponent, TranslatePipe],
  templateUrl: './quotation-revision-history.html',
  styleUrl: './quotation-revision-history.scss',
})
export class QuotationRevisionHistoryComponent {
  @Input() revisions: QuotationRevisionRecord[] = [];
  @Input() selectedRevision: QuotationRevisionRecord | null = null;
  @Input() currentQuote: QuotationDraft | null = null;
  @Input() canCreateRevision = true;

  @Output() selectRevision = new EventEmitter<QuotationRevisionRecord | null>();
  @Output() createRevision = new EventEmitter<number>();

  readonly formatMoney = formatLkr;
  readonly formatDt = formatDateShort;
}
