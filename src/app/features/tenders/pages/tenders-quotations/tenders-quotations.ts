import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TendersService } from '../../services/tenders.service';
import { QuotationsService } from '../../services/quotations.service';
import { CompanyAiService } from '../../services/company-ai.service';
import { AgreementsService } from '../../../agreements/services/agreements.service';
import { CompanyProfileService } from '../../../company-profile/services/company-profile.service';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { LiveSyncService } from '../../../../core/services/live-sync.service';
import {
  BidEligibilityStatus,
  ContractorTenderPackage,
  ContractorTenderSummary,
  TENDER_DECLINE_REASONS,
  TenderDeclineReasonCode,
} from '../../models/tenders.model';
import {
  BidStrategyMode,
  BoqLineItem,
  GeneratedCompanyQuoteDraft,
  QuotationAttachment,
  QuotationDraft,
  QuotationRevisionRecord,
} from '../../models/quotations.model';
import { FileStorageService } from '../../../../shared/services/file-storage.service';
import { ContractorAgreementConfirmRequest } from '../../../agreements/models/agreements.model';
import { formatDateShort, formatLkr, formatLkrCompact } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { calculateQuoteTotal, countUnpricedLines } from '../../utils/pricing.utils';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DocumentPreviewModalComponent } from '../../../../shared/components/document-preview-modal/document-preview-modal';
import { QuotationSubmitModalComponent } from '../../components/quotation-submit-modal/quotation-submit-modal';
import { QuotationRevisionHistoryComponent } from '../../components/quotation-revision-history/quotation-revision-history';
import { AgreementReviewCardComponent } from '../../../agreements/components/agreement-review-card/agreement-review-card';
import { AgreementConfirmModalComponent } from '../../../agreements/components/agreement-confirm-modal/agreement-confirm-modal';

@Component({
  selector: 'app-tenders-quotations',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    DocumentPreviewModalComponent,
    QuotationSubmitModalComponent,
    QuotationRevisionHistoryComponent,
    AgreementReviewCardComponent,
    AgreementConfirmModalComponent,
    TranslatePipe,
  ],
  templateUrl: './tenders-quotations.html',
  styleUrl: './tenders-quotations.scss',
})
export class TendersQuotationsComponent implements OnInit, OnDestroy {
  readonly tendersService = inject(TendersService);
  readonly quotationsService = inject(QuotationsService);
  readonly companyAiService = inject(CompanyAiService);
  readonly agreementsService = inject(AgreementsService);
  readonly authContext = inject(AuthContextService);
  readonly companyProfileService = inject(CompanyProfileService);
  private readonly fileStorageService = inject(FileStorageService);
  readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private livePollHandle: ReturnType<typeof setInterval> | null = null;
  private stopLiveSync: (() => void) | null = null;
  private readonly liveSync = inject(LiveSyncService);
  private countdownHandle: ReturnType<typeof setInterval> | null = null;
  private isLiveSyncInFlight = false;
  readonly nowTick = signal<number>(Date.now());
  private readonly visibilityHandler = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.silentLiveSync();
    }
  };

  readonly formatDt = formatDateShort;
  readonly formatMoney = formatLkr;
  readonly formatCompact = formatLkrCompact;

  readonly declineOptions = TENDER_DECLINE_REASONS;

  // UI state signals
  readonly previewDoc = signal<string>('');
  readonly previewDocAssetId = signal<string>('');
  readonly previewDocUrl = signal<string>('');
  readonly decliningInv = signal<boolean>(false);
  readonly isAccepting = signal<boolean>(false);
  readonly isAcknowledging = signal<boolean>(false);
  readonly isSubmittingDecline = signal<boolean>(false);
  readonly showSubmitModal = signal<boolean>(false);
  readonly showAgreementConfirmModal = signal<boolean>(false);
  readonly isGeneratingAi = signal<boolean>(false);
  readonly aiErrorMessage = signal<string | null>(null);
  readonly lastAiDraft = signal<GeneratedCompanyQuoteDraft | null>(null);

  // Form states
  declineReasonCode: TenderDeclineReasonCode = 'CAPACITY_CONSTRAINTS';
  declineExplanation = '';

  aiBidStrategy: BidStrategyMode = 'StandardVault';
  aiFlagUnpriced = true;

  quoteDurationMonths = 8;
  quoteStart = '2026-12-15';
  quoteEndDate = '2027-08-15';
  quoteValidity = '2026-12-30';
  newInclusionText = '';
  newExclusionText = '';
  clarificationText = '';

  readonly draftLines = signal<BoqLineItem[]>([]);
  readonly inclusions = signal<string[]>([]);
  readonly exclusions = signal<string[]>([]);
  readonly boqAttachments = signal<QuotationAttachment[]>([]);
  readonly isUploadingBoqDoc = signal<boolean>(false);
  readonly boqDocError = signal<string | null>(null);

  readonly searchQuery = signal<string>('');

  readonly pendingInvitationsCount = computed<number>(() =>
    this.tendersService.allInvitations().filter((i) => i.status === 'PendingResponse').length,
  );

  readonly acceptedInvitationsCount = computed<number>(() =>
    this.tendersService.allInvitations().filter((i) => i.status === 'Accepted').length,
  );

  readonly competitiveTendersCount = computed<number>(() =>
    this.tendersService.allInvitations().filter((i) => !i.isDirectRequest).length,
  );

  readonly directRequestsCount = computed<number>(() =>
    this.tendersService.allInvitations().filter((i) => i.isDirectRequest).length,
  );

  readonly displayedInvitations = computed<ContractorTenderSummary[]>(() => {
    const list = this.tendersService.filteredInvitations();
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (t) =>
        t.projectTitle.toLowerCase().includes(q) ||
        t.projectDistrict.toLowerCase().includes(q) ||
        t.projectCategory.toLowerCase().includes(q),
    );
  });

  readonly selectedTenderId = computed(() => this.tendersService.selectedTenderId());
  readonly selectedTender = computed<ContractorTenderPackage | null>(() =>
    this.tendersService.selectedTender(),
  );

  readonly activeQuote = computed<QuotationDraft | null>(() =>
    this.quotationsService.currentQuotation(),
  );
  readonly revisionHistory = computed<QuotationRevisionRecord[]>(() =>
    this.quotationsService.revisionHistory(),
  );
  readonly inspectedRevision = computed<QuotationRevisionRecord | null>(() =>
    this.quotationsService.inspectedRevision(),
  );

  readonly companyVault = computed(() => {
    const orgId = this.authContext.currentUser()?.organisationId || 'org-cont-001';
    return this.companyAiService.getProfileForOrg(orgId);
  });

  readonly eligibility = computed<BidEligibilityStatus>(() => {
    const t = this.selectedTender();
    if (!t) {
      return {
        eligible: false,
        code: 'SCOPE_INCOMPLETE',
        title: this.i18n.t('tenders.noTenderSelectedTitle'),
        reason: this.i18n.t('tenders.noTenderSelectedReason'),
      };
    }
    return this.tendersService.computeBidEligibility(t);
  });

  declineReasonLabel(code: TenderDeclineReasonCode | string): string {
    switch (code) {
      case 'CAPACITY_CONSTRAINTS':
        return this.i18n.t('tenders.declineCapacity');
      case 'OUT_OF_GEOGRAPHIC_SCOPE':
      case 'OUTSIDE_OPERATING_DISTRICT':
        return this.i18n.t('tenders.declineLocation');
      case 'SCOPE_OUTSIDE_SPECIALIZATION':
      case 'CIDA_GRADE_EXCEEDED':
        return this.i18n.t('tenders.declineScope');
      case 'TIMELINE_MISALIGNMENT':
      case 'TIMELINE_UNREALISTIC':
        return this.i18n.t('tenders.declineTimeline');
      case 'OTHER':
        return this.i18n.t('tenders.declineOther');
      default:
        return this.declineOptions.find((o) => o.code === code)?.label ?? String(code);
    }
  }

  readonly selectedStep = signal<1 | 2 | 3 | 4 | null>(null);

  readonly isInvitationClosed = computed<boolean>(() => {
    const t = this.selectedTender();
    if (!t) return false;
    if (
      t.status === 'NotSelected' ||
      t.status === 'Cancelled' ||
      t.status === 'Withdrawn' ||
      t.status === 'Declined' ||
      t.status === 'Expired'
    ) {
      return true;
    }
    return (t.status === 'PendingResponse' || t.status === 'Accepted') && this.isDeadlineExpired(t);
  });

  readonly lifecycleStage = computed<1 | 2 | 3 | 4>(() => {
    const t = this.selectedTender();
    if (!t) return 1;
    if (this.isInvitationClosed()) {
      return 1; // Closed/cancelled/expired invitations remain strictly read-only on Stage 1 brief
    }
    const ag = this.agreementsService.activeAgreement();
    if (ag && ag.isActivated) {
      return 4; // Active Site Stage
    }
    const q = this.activeQuote();
    if (ag) {
      return 3; // Agreement & Dual Confirmation stage (unlocked only once Owner awards)
    }
    if (
      t.status === 'Accepted' ||
      t.status === 'QuoteSubmitted' ||
      t.status === 'Awarded' ||
      (t.status !== 'PendingResponse' &&
        t.status !== 'Declined' &&
        t.status !== 'Expired' &&
        q &&
        (q.status === 'Draft' || q.status === 'Submitted' || q.status === 'RevisionRequested'))
    ) {
      return 2; // BOQ Quotation Stage
    }
    return 1; // Owner Brief Stage
  });

  readonly displayedStep = computed<1 | 2 | 3 | 4>(() => {
    const unlockedMax = this.lifecycleStage();
    const chosen = this.selectedStep();
    if (chosen !== null && chosen <= unlockedMax) {
      return chosen;
    }
    return unlockedMax;
  });

  canAccessStep(step: 1 | 2 | 3 | 4): boolean {
    return step <= this.lifecycleStage();
  }

  selectStep(step: 1 | 2 | 3 | 4): void {
    if (!this.canAccessStep(step)) return;
    this.selectedStep.set(step);
    if (step === 4) {
      const inv = this.selectedTender();
      if (inv?.projectId) {
        void this.router.navigate(['/contractor/projects', inv.projectId]);
      }
    }
  }

  stepLockTooltip(step: 1 | 2 | 3 | 4): string {
    if (this.canAccessStep(step)) return '';
    switch (step) {
      case 2:
        return 'Accept the Owner Brief invitation first to unlock BOQ Quote';
      case 3:
        return 'Submit your BOQ Quotation first to unlock Agreement';
      case 4:
        return 'Complete dual Agreement confirmation to unlock Active Site';
      default:
        return '';
    }
  }

  isDeclineDisabled(): boolean {
    return !this.declineReasonCode || this.declineExplanation.trim().length < 5;
  }

  readonly computedQuoteTotal = computed<number>(() => {
    return calculateQuoteTotal(this.draftLines());
  });

  readonly unpricedCount = computed<number>(() => {
    return countUnpricedLines(this.draftLines());
  });

  constructor() {
    // Synchronize form fields whenever active quote changes
    effect(() => {
      const q = this.activeQuote();
      if (q) {
        this.quoteDurationMonths = q.durationMonths;
        this.quoteStart = q.proposedStartDate;
        this.quoteEndDate = q.proposedEndDate;
        this.quoteValidity = q.validityDate;
        this.draftLines.set(q.lineItems.map((li) => ({ ...li })));
        this.inclusions.set([...q.inclusions]);
        this.exclusions.set([...q.exclusions]);
        this.boqAttachments.set([...(q.attachments ?? [])]);
      }
    });
  }

  ngOnInit(): void {
    const paramId = this.route.snapshot.paramMap.get('tenderId');
    const agreementParamId = this.route.snapshot.paramMap.get('agreementId');
    const targetId = paramId || this.selectedTenderId();
    const orgId = this.authContext.currentUser()?.organisationId;
    if (orgId) {
      this.companyAiService.loadProfileForOrg(orgId);
    }
    this.companyProfileService.loadCompanyProfile().catch(() => {});
    if (agreementParamId) {
      this.agreementsService.loadAgreement(agreementParamId).subscribe({
        next: (ag) => {
          if (ag?.tenderId) {
            this.tendersService.selectTender(ag.tenderId);
            this.quotationsService.setActiveTenderId(ag.tenderId);
            this.quotationsService.loadQuotationFromServer(ag.tenderId);
          }
        },
        error: () => undefined,
      });
    } else if (targetId) {
      this.tendersService.selectTender(targetId);
      this.quotationsService.setActiveTenderId(targetId);
      this.quotationsService.loadQuotationFromServer(targetId);
      this.agreementsService.loadAgreementForTender(targetId).subscribe();
    }
    this.tendersService.fetchTenders().subscribe((list) => {
      if (targetId) {
        const exists = list.some((t) => t.id === targetId);
        if (exists) {
          this.tendersService.selectTender(targetId);
          return;
        }
      }
      const firstActionable = list.find(
        (t) => t.status === 'PendingResponse' || t.status === 'Accepted',
      );
      const nextId = firstActionable?.id || this.selectedTenderId() || list[0]?.id;
      if (nextId) {
        this.tendersService.selectTender(nextId);
        this.quotationsService.setActiveTenderId(nextId);
        this.quotationsService.loadQuotationFromServer(nextId);
        this.agreementsService.loadAgreementForTender(nextId).subscribe();
      }
    });

    // Live polling every 25 seconds with in-flight guard so Owner awards & dual agreement signatures reflect reliably
    if (typeof window !== 'undefined') {
      this.countdownHandle = setInterval(() => {
        const now = Date.now();
        this.nowTick.set(now);
        this.tendersService.purgeExpiredTenders(now);
      }, 1000);
      if (this.authContext.isAuthenticated()) {
        this.stopLiveSync = this.liveSync.watch(
          () => this.silentLiveSync(),
          20000,
          undefined,
          ['tenders', 'quotes', 'agreements'],
        );
      }
    }
  }

  ngOnDestroy(): void {
    if (this.countdownHandle) {
      clearInterval(this.countdownHandle);
      this.countdownHandle = null;
    }
    if (this.stopLiveSync) {
      this.stopLiveSync();
      this.stopLiveSync = null;
    }
    if (this.livePollHandle) {
      clearInterval(this.livePollHandle);
      this.livePollHandle = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  isDeadlineExpired(inv: ContractorTenderSummary): boolean {
    if (inv.status === 'Expired') return true;
    const ms = new Date(inv.expiresAt).getTime();
    return Number.isFinite(ms) && this.nowTick() >= ms;
  }

  isAwardWindowExpired(inv: ContractorTenderSummary): boolean {
    if (!inv.awardClosesAt) return false;
    const ms = new Date(inv.awardClosesAt).getTime();
    return Number.isFinite(ms) && this.nowTick() >= ms;
  }

  isQuoteValidityExpired(): boolean {
    const q = this.activeQuote();
    if (!q || q.status !== 'Submitted' || !q.validityDate) return false;
    const ms = Date.parse(`${q.validityDate}T23:59:59Z`);
    return Number.isFinite(ms) && this.nowTick() >= ms;
  }

  isSubmittedQuoteExpired(inv: ContractorTenderSummary): boolean {
    return (
      inv.status === 'QuoteSubmitted' &&
      (this.isAwardWindowExpired(inv) || this.isQuoteValidityExpired())
    );
  }

  effectiveQuoteExpiryDate(inv: ContractorTenderSummary): string {
    return this.activeQuote()?.validityDate || inv.awardClosesAt || inv.expiresAt;
  }

  formatCountdown(isoTarget: string): string {
    const targetMs = new Date(isoTarget).getTime();
    if (!Number.isFinite(targetMs)) return '--';
    const diffMs = targetMs - this.nowTick();
    if (diffMs <= 0) return '00d 00h 00m 00s (Expired)';
    const totalSec = Math.floor(diffMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hrs = String(Math.floor((totalSec % 86400) / 3600)).padStart(2, '0');
    const mins = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const secs = String(totalSec % 60).padStart(2, '0');
    return `${days}d ${hrs}h ${mins}m ${secs}s`;
  }

  deadlineRemainingPct(inv: ContractorTenderSummary): number {
    const startMs = new Date(inv.sentAt).getTime();
    const endMs = new Date(inv.expiresAt).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;
    const rem = Math.max(0, endMs - this.nowTick());
    return Math.min(100, Math.max(0, Math.round((rem / (endMs - startMs)) * 100)));
  }

  private silentLiveSync(): void {
    if (!this.authContext.isAuthenticated() || this.isLiveSyncInFlight) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!this.quotationsService.isFixturesOnly()) {
      this.tendersService.fetchTenders().subscribe({ error: () => undefined });
    }
    const activeId = this.selectedTenderId();
    if (activeId) {
      this.isLiveSyncInFlight = true;
      this.agreementsService.loadAgreementForTender(activeId, undefined, { silent: true }).subscribe({
        next: () => { this.isLiveSyncInFlight = false; },
        error: () => { this.isLiveSyncInFlight = false; },
      });
    }
  }

  selectInvitation(id: string): void {
    this.selectedStep.set(null);
    this.tendersService.selectTender(id);
    this.quotationsService.setActiveTenderId(id);
    this.quotationsService.loadQuotationFromServer(id);
    this.agreementsService.loadAgreementForTender(id).subscribe();
    this.decliningInv.set(false);
    this.declineExplanation = '';
    this.declineReasonCode = 'CAPACITY_CONSTRAINTS';
    this.lastAiDraft.set(null);
  }

  retryLoad(): void {
    this.tendersService.fetchTenders().subscribe();
  }

  toggleDeclinePanel(): void {
    this.decliningInv.update((d) => !d);
    if (!this.decliningInv()) {
      this.declineExplanation = '';
    }
  }

  submitDecline(tenderId: string): void {
    if (this.isDeclineDisabled() || this.isInvitationClosed()) return;

    this.isSubmittingDecline.set(true);
    this.tendersService
      .declineInvitation(tenderId, {
        reasonCode: this.declineReasonCode,
        explanation: this.declineExplanation,
      })
      .subscribe(() => {
        this.isSubmittingDecline.set(false);
        this.decliningInv.set(false);
        this.declineExplanation = '';
      });
  }

  acknowledgeAddendum(tender: ContractorTenderPackage): void {
    if (this.isInvitationClosed()) return;
    this.isAcknowledging.set(true);
    const addendumId = tender.addendumNotes[0]?.addendumId || `ad_${tender.id}_${tender.scopeVersion}`;
    this.tendersService
      .acknowledgeAddendum(tender.id, {
        addendumId,
        version: tender.scopeVersion,
      })
      .subscribe(() => {
        this.isAcknowledging.set(false);
      });
  }

  acceptInvitation(tenderId: string): void {
    if (!this.eligibility().eligible || this.isInvitationClosed()) return;

    this.isAccepting.set(true);
    this.tendersService.acceptInvitation(tenderId).subscribe(() => {
      this.isAccepting.set(false);
      this.quotationsService.setActiveTenderId(tenderId);
      this.selectedStep.set(2);
    });
  }

  openDocPreview(doc: { name: string; fileAssetId?: string; url?: string } | string): void {
    if (typeof doc === 'string') {
      this.previewDoc.set(doc);
      this.previewDocAssetId.set('');
      this.previewDocUrl.set('');
    } else {
      this.previewDoc.set(doc.name);
      this.previewDocAssetId.set(doc.fileAssetId || '');
      this.previewDocUrl.set(doc.url || '');
    }
  }

  closeDocPreview(): void {
    this.previewDoc.set('');
    this.previewDocAssetId.set('');
    this.previewDocUrl.set('');
  }

  onLineAmountChange(index: number, raw: number | string | null): void {
    const parsed = raw === null || raw === '' ? 0 : Number(raw);
    const safeVal = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    this.draftLines.update((list) =>
      list.map((item, i) => (i === index ? { ...item, amountLkr: safeVal } : item)),
    );
  }

  // BOQ Line Item Operations
  syncEndDateFromDuration(): void {
    const start = new Date(this.quoteStart);
    if (!Number.isNaN(start.getTime())) {
      const d = new Date(start);
      d.setMonth(d.getMonth() + Math.max(1, Number(this.quoteDurationMonths) || 6));
      this.quoteEndDate = d.toISOString().slice(0, 10);
    }
  }

  toggleUnpriced(line: BoqLineItem): void {
    line.amountLkr = line.amountLkr === null ? 500000 : null;
    this.draftLines.set([...this.draftLines()]);
  }

  addLine(): void {
    this.draftLines.update((list) => [
      ...list,
      {
        id: `li_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: this.i18n.t('tenders.newLineDefaultTitle'),
        description: this.i18n.t('tenders.newLineDefaultDesc'),
        amountLkr: 350000,
      },
    ]);
  }

  removeLine(index: number): void {
    this.draftLines.update((list) => list.filter((_, i) => i !== index));
  }

  addInclusion(): void {
    if (!this.newInclusionText.trim()) return;
    this.inclusions.update((list) => [...list, this.newInclusionText.trim()]);
    this.newInclusionText = '';
  }

  removeInclusion(index: number): void {
    this.inclusions.update((list) => list.filter((_, i) => i !== index));
  }

  addExclusion(): void {
    if (!this.newExclusionText.trim()) return;
    this.exclusions.update((list) => [...list, this.newExclusionText.trim()]);
    this.newExclusionText = '';
  }

  removeExclusion(index: number): void {
    this.exclusions.update((list) => list.filter((_, i) => i !== index));
  }

  isBoqQuoteLocked(): boolean {
    const inv = this.selectedTender();
    const q = this.activeQuote();
    return (
      this.isInvitationClosed() ||
      q?.status === 'Submitted' ||
      inv?.status === 'QuoteSubmitted' ||
      inv?.status === 'Awarded'
    );
  }

  async onBoqDocumentSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const files = input?.files ? Array.from(input.files) : [];
    if (input) input.value = '';
    if (files.length === 0 || this.isBoqQuoteLocked()) return;

    const tender = this.selectedTender();
    if (!tender) return;

    this.boqDocError.set(null);
    this.isUploadingBoqDoc.set(true);

    const allowedExts = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.png', '.jpg', '.jpeg', '.webp'];

    try {
      const newlyAdded: QuotationAttachment[] = [];
      for (const file of files) {
        const lower = file.name.toLowerCase();
        const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.')) : '';
        if (!allowedExts.includes(ext)) {
          throw new Error(
            `Unsupported file type "${file.name}". Please upload PDF, Excel/CSV, Word, or image files.`,
          );
        }

        const isImage = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext);
        const isSheet = ['.xls', '.xlsx', '.csv'].includes(ext);
        const isPdf = ext === '.pdf';
        const maxBytes = isImage ? 10 * 1024 * 1024 : 20 * 1024 * 1024;
        if (file.size > maxBytes) {
          throw new Error(
            `"${file.name}" exceeds the ${isImage ? '10 MB' : '20 MB'} upload limit.`,
          );
        }

        const attType: QuotationAttachment['type'] = isImage
          ? 'image'
          : isSheet
            ? 'spreadsheet'
            : isPdf
              ? 'pdf'
              : 'document';

        if (this.fileStorageService.canUploadOverHttp() && !this.quotationsService.isFixturesOnly()) {
          const uploaded = await this.fileStorageService.uploadFile(file, {
            category: 'TenderAttachment',
            projectId: tender.projectId,
            accessClass: 'OwnerShared',
          });
          newlyAdded.push({
            id: uploaded.fileAssetId,
            fileAssetId: uploaded.fileAssetId,
            name: uploaded.fileName || file.name,
            type: attType,
            mimeType: uploaded.mimeType || file.type || undefined,
            sizeBytes: uploaded.sizeBytes || file.size,
            url: uploaded.downloadUrlEndpoint,
            uploadedAt: new Date().toISOString(),
          });
        } else {
          newlyAdded.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            type: attType,
            mimeType: file.type || undefined,
            sizeBytes: file.size,
            uploadedAt: new Date().toISOString(),
          });
        }
      }

      if (newlyAdded.length > 0) {
        this.boqAttachments.update((list) => [...list, ...newlyAdded]);
        this.saveDraft();
      }
    } catch (err: any) {
      this.boqDocError.set(
        err?.error?.error || err?.message || 'Failed to upload BOQ supporting document.',
      );
    } finally {
      this.isUploadingBoqDoc.set(false);
    }
  }

  removeBoqAttachment(index: number): void {
    if (this.isBoqQuoteLocked()) return;
    this.boqDocError.set(null);
    this.boqAttachments.update((list) => list.filter((_, i) => i !== index));
    this.saveDraft();
  }

  formatAttachmentSize(sizeBytes: number): string {
    if (!sizeBytes || sizeBytes <= 0) return 'Attached';
    if (sizeBytes >= 1024 * 1024) {
      return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  }

  // Draft Save
  saveDraft(): void {
    const tender = this.selectedTender();
    if (!tender || this.isInvitationClosed()) return;

    this.quotationsService.saveDraft(tender.id, {
      durationMonths: Number(this.quoteDurationMonths) || 6,
      proposedStartDate: this.quoteStart,
      proposedEndDate: this.quoteEndDate,
      validityDate: this.quoteValidity,
      lineItems: this.draftLines(),
      inclusions: this.inclusions(),
      exclusions: this.exclusions(),
      attachments: this.boqAttachments(),
    });
  }

  // Submission Workflow
  openSubmitModal(): void {
    if (this.isInvitationClosed()) return;
    const tender = this.selectedTender();
    if (tender) {
      this.quotationsService.saveDraft(
        tender.id,
        {
          durationMonths: Number(this.quoteDurationMonths) || 6,
          proposedStartDate: this.quoteStart,
          proposedEndDate: this.quoteEndDate,
          validityDate: this.quoteValidity,
          lineItems: this.draftLines(),
          inclusions: this.inclusions(),
          exclusions: this.exclusions(),
          attachments: this.boqAttachments(),
        },
        { skipHttp: true },
      );
    }
    this.showSubmitModal.set(true);
  }

  closeSubmitModal(): void {
    this.showSubmitModal.set(false);
  }

  confirmSubmitQuotation(): void {
    const tender = this.selectedTender();
    const current = this.activeQuote();
    if (!tender || !current || this.isInvitationClosed()) return;

    // Sync latest form state into local draft first (skipHttp avoids racing with submitQuotation's sequential create/patch+submit pipeline)
    this.quotationsService.saveDraft(
      tender.id,
      {
        durationMonths: Number(this.quoteDurationMonths) || 6,
        proposedStartDate: this.quoteStart,
        proposedEndDate: this.quoteEndDate,
        validityDate: this.quoteValidity,
        lineItems: this.draftLines(),
        inclusions: this.inclusions(),
        exclusions: this.exclusions(),
        attachments: this.boqAttachments(),
      },
      { skipHttp: true },
    );

    this.quotationsService.submitQuotation(
      tender.id,
      current.version,
      tender.acknowledgedScopeVersion,
      () => {
        this.closeSubmitModal();
        this.tendersService.fetchTenders().subscribe();
      },
    );
  }

  // Revisions Workflow
  handleSelectRevision(rev: QuotationRevisionRecord | null): void {
    this.quotationsService.inspectRevision(rev);
  }

  handleCreateRevision(basedOnVersion: number): void {
    const tender = this.selectedTender();
    if (!tender || this.isInvitationClosed() || this.isDeadlineExpired(tender) || this.isSubmittedQuoteExpired(tender)) return;

    this.quotationsService.createRevision(tender.id, `Created Revision based on v${basedOnVersion}`);
  }

  // AI BOQ Drafter (Live Gemini 2.5 Flash via backend Company AI Vault endpoint)
  generateAiDraft(): void {
    const tender = this.selectedTender();
    const org = this.authContext.currentUser();
    if (!tender || !org) return;

    this.isGeneratingAi.set(true);
    this.aiErrorMessage.set(null);

    if (this.companyAiService.isFixtureMode()) {
      try {
        const draft = this.companyAiService.generatePersonalizedBoqDraft({
          orgId: org.organisationId || 'org-cont-001',
          companyName: org.organisationName || 'PrimeBuild Construction Ltd',
          tender,
          bidStrategy: this.aiBidStrategy,
          flagAmbiguousAsUnpriced: this.aiFlagUnpriced,
        });
        this.lastAiDraft.set(draft);
      } finally {
        this.isGeneratingAi.set(false);
      }
      return;
    }

    this.companyAiService
      .generatePersonalizedBoqDraftRemote({
        orgId: org.organisationId || 'org-cont-001',
        companyName: org.organisationName || 'PrimeBuild Construction Ltd',
        tender,
        bidStrategy: this.aiBidStrategy,
        flagAmbiguousAsUnpriced: this.aiFlagUnpriced,
      })
      .subscribe({
        next: (draft) => {
          this.lastAiDraft.set(draft);
          this.isGeneratingAi.set(false);
        },
        error: (err) => {
          this.isGeneratingAi.set(false);
          const detail =
            err?.error?.detail ||
            err?.error?.message ||
            err?.message ||
            'AI BOQ estimator is temporarily unavailable. Check Gemini API configuration or enter BOQ lines manually.';
          this.aiErrorMessage.set(detail);
        },
      });
  }

  applyAiDraftToEditor(): void {
    const draft = this.lastAiDraft();
    if (!draft) return;

    this.draftLines.set(draft.lineItems.map((li) => ({ ...li })));
    this.quoteDurationMonths = draft.recommendedMonths;
    this.syncEndDateFromDuration();
    this.inclusions.set([...draft.inclusions]);
    this.exclusions.set([...draft.exclusions]);
    this.clarificationText = draft.suggestedClarificationQuestion;
  }

  // Clarifications
  draftClarificationFromVault(): void {
    const draft = this.lastAiDraft();
    if (draft) {
      this.clarificationText = draft.suggestedClarificationQuestion;
    } else {
      this.clarificationText = this.i18n.t('tenders.defaultClarificationText');
    }
  }

  sendClarification(): void {
    const tender = this.selectedTender();
    if (!tender || !this.clarificationText.trim() || this.isInvitationClosed()) return;

    const res = this.quotationsService.sendClarification(tender.id, this.clarificationText);
    if (res.ok) {
      this.clarificationText = '';
    }
  }

  // Agreement Review & Confirmation Handlers (M3-04)
  openAgreementConfirmModal(): void {
    this.showAgreementConfirmModal.set(true);
  }

  closeAgreementConfirmModal(): void {
    this.showAgreementConfirmModal.set(false);
  }

  handleContractorAgreementConfirm(req: ContractorAgreementConfirmRequest): void {
    this.agreementsService.confirmAgreement(req).subscribe((res) => {
      if (res.success) {
        this.closeAgreementConfirmModal();
        if (res.receipt?.isProjectActivated) {
          const activatedProjectId = this.selectedTender()?.projectId;
          if (activatedProjectId) {
            this.tendersService.markProjectActivated(activatedProjectId);
          }
          this.tendersService.fetchTenders().subscribe();
        }
      }
    });
  }

  handleReturnForAmendment(reason: string): void {
    const ag = this.agreementsService.activeAgreement();
    if (ag) {
      this.agreementsService.returnForAmendment(ag.agreementId, reason).subscribe();
    }
  }

  handleDeclinePendingAward(reason: string): void {
    const ag = this.agreementsService.activeAgreement();
    if (ag) {
      this.agreementsService.declineAward(ag.agreementId, reason).subscribe((res) => {
        if (res.success) {
          this.tendersService.fetchTenders().subscribe();
        }
      });
    }
  }

  handleRefreshAgreement(agreementId: string): void {
    this.agreementsService.refreshLatestVersion(agreementId);
  }

  handleAcknowledgeAgreementVersion(version: number): void {
    const ag = this.agreementsService.activeAgreement();
    if (ag) {
      this.agreementsService.acknowledgeReviewedVersion(ag.agreementId, version);
    }
  }

  handleUploadAgreementPdf(file: File): void {
    const ag = this.agreementsService.activeAgreement();
    if (ag) {
      this.agreementsService.uploadAgreementPdf(ag.agreementId, file).subscribe();
    }
  }

  handleInspectAgreementDoc(docName: string): void {
    const assetId = this.agreementsService.activeAgreement()?.agreementDocumentFileAssetId ?? undefined;
    this.openDocPreview(assetId ? { name: docName, fileAssetId: assetId } : docName);
  }

  senderInitials(name?: string | null, role?: string): string {
    const raw = (name || '').replace(/^(Eng\.|S\.|Dr\.)\s+/i, '').trim();
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    if (raw.length >= 2) return raw.slice(0, 2).toUpperCase();
    return role === 'Owner' ? 'OW' : 'PM';
  }
}
