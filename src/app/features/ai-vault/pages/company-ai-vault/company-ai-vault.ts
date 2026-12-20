import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort, formatLkr, formatLkrCompact } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { ConfirmModalComponent } from '../../../../shared/components/confirm-modal/confirm-modal';
import {
  CompanyAiPricingStyle,
  CompanyAiVaultDocument,
  CompanyAiVaultProfile,
  KnowledgeDocType,
} from '../../models/ai-vault.model';
import { COMPANY_AI_VAULT_REPOSITORY } from '../../ports/ai-vault.repository';
import { HttpCompanyAiVaultRepository } from '../../adapters/http-ai-vault.repository';
import { FileStorageService } from '../../../../shared/services/file-storage.service';

@Component({
  selector: 'app-company-ai-vault',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    BzIconComponent,
    ConfirmModalComponent,
    TranslatePipe,
  ],
  providers: [
    {
      provide: COMPANY_AI_VAULT_REPOSITORY,
      useExisting: HttpCompanyAiVaultRepository,
    },
  ],
  templateUrl: './company-ai-vault.html',
  styleUrl: './company-ai-vault.scss',
})
export class CompanyAiVaultComponent implements OnInit {
  private readonly vaultRepo = inject(COMPANY_AI_VAULT_REPOSITORY);
  private readonly fileStorage = inject(FileStorageService, { optional: true });
  readonly authContext = inject(AuthContextService);
  readonly i18n = inject(I18nService);

  readonly formatMoney = formatLkr;
  readonly formatCompact = formatLkrCompact;
  readonly formatDt = formatDateShort;

  readonly orgId = computed(
    () => this.authContext.currentUser()?.organisationId ?? '',
  );
  readonly orgName = computed(
    () => this.authContext.currentUser()?.organisationName ?? '',
  );

  readonly loading = signal<boolean>(false);
  readonly error = signal<string>('');
  readonly profile = signal<CompanyAiVaultProfile | null>(null);

  readonly saveSuccessMsg = signal<string>('');
  readonly saveErrorMsg = signal<string>('');
  readonly isSaving = signal<boolean>(false);

  readonly standardInclusions = signal<string[]>([]);
  readonly standardExclusions = signal<string[]>([]);
  readonly newInclusionInput = signal<string>('');
  readonly newExclusionInput = signal<string>('');

  // Knowledge Document Upload State
  readonly docTitle = signal<string>('');
  readonly docType = signal<KnowledgeDocType>('PastBOQ');
  readonly docCustomNotes = signal<string>('');
  readonly selectedFileName = signal<string>('');
  readonly selectedFileSize = signal<string>('');
  readonly selectedFile = signal<File | null>(null);
  readonly isUploading = signal<boolean>(false);
  readonly uploadSuccessMsg = signal<string>('');
  readonly uploadErrorMsg = signal<string>('');

  // Delete Document Modal State
  readonly pendingDeleteDoc = signal<CompanyAiVaultDocument | null>(null);
  readonly isDeleting = signal<boolean>(false);

  readonly baseRatePerSqFt = signal<number>(0);
  readonly currentPricingStyle = signal<CompanyAiPricingStyle>('Balanced');

  // Reactive Rate Card Form (no hardcoded rate defaults; populated from live DB when configured)
  readonly rateCardForm = new FormGroup({
    pricingStyle: new FormControl<CompanyAiPricingStyle>('Balanced', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    baseRatePerSqFtLkr: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(1000), Validators.max(50000)],
    }),
    overheadPct: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(2), Validators.max(25)],
    }),
    targetProfitMarginPct: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(3), Validators.max(45)],
    }),
    masonDailyRateLkr: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(1000)],
    }),
    helperDailyRateLkr: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(1000)],
    }),
    warrantyMonths: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(3), Validators.max(60)],
    }),
    preferredFinishBrands: new FormControl<string>('', { nonNullable: true }),
    costNotes: new FormControl<string>('', { nonNullable: true }),
  });

  readonly pricingStyleLabel = computed(() => {
    const style = this.currentPricingStyle();
    if (style === 'ValueFocused') return this.i18n.t('aiVault.styleValueLabel');
    if (style === 'LuxuryTurnkey') return this.i18n.t('aiVault.styleLuxuryLabel');
    return this.i18n.t('aiVault.styleBalancedLabel');
  });

  readonly sampleQuotePreviewLkr = computed(() => {
    const rate = Math.max(0, this.baseRatePerSqFt() || 0);
    if (rate <= 0) return 0;
    return Math.round((2500 * rate) / 25000) * 25000;
  });

  readonly indexedDocs = computed(() => this.profile()?.documents || []);
  readonly indexedDocsCount = computed(() => this.indexedDocs().length);
  readonly isVaultConfigured = computed(() => this.profile()?.isConfigured ?? false);

  constructor() {
    this.rateCardForm.controls.baseRatePerSqFtLkr.valueChanges.subscribe((v) => {
      const numeric = v == null ? 0 : Math.max(0, Number(v) || 0);
      this.baseRatePerSqFt.set(numeric);
    });
    this.rateCardForm.controls.pricingStyle.valueChanges.subscribe((s) => {
      if (s) {
        this.currentPricingStyle.set(s);
      }
    });
  }

  ngOnInit(): void {
    this.loadVaultData();
  }

  loadVaultData(): void {
    this.loading.set(true);
    this.error.set('');

    this.vaultRepo.getProfile(this.orgId()).subscribe({
      next: (data) => {
        this.profile.set(data);
        const safeBase = data.isConfigured && data.baseRatePerSqFtLkr > 0 ? data.baseRatePerSqFtLkr : 0;
        this.baseRatePerSqFt.set(safeBase);
        this.currentPricingStyle.set(data.pricingStyle || 'Balanced');
        if (data.isConfigured) {
          this.rateCardForm.patchValue({
            pricingStyle: data.pricingStyle,
            baseRatePerSqFtLkr: data.baseRatePerSqFtLkr > 0 ? data.baseRatePerSqFtLkr : null,
            overheadPct: data.overheadPct > 0 ? data.overheadPct : null,
            targetProfitMarginPct: data.targetProfitMarginPct > 0 ? data.targetProfitMarginPct : null,
            masonDailyRateLkr: data.masonDailyRateLkr > 0 ? data.masonDailyRateLkr : null,
            helperDailyRateLkr: data.helperDailyRateLkr > 0 ? data.helperDailyRateLkr : null,
            warrantyMonths: data.warrantyMonths > 0 ? data.warrantyMonths : null,
            preferredFinishBrands: data.preferredFinishBrands,
            costNotes: data.costNotes,
          });
        } else {
          this.rateCardForm.patchValue({
            pricingStyle: data.pricingStyle || 'Balanced',
            baseRatePerSqFtLkr: null,
            overheadPct: null,
            targetProfitMarginPct: null,
            masonDailyRateLkr: null,
            helperDailyRateLkr: null,
            warrantyMonths: null,
            preferredFinishBrands: data.preferredFinishBrands || '',
            costNotes: data.costNotes || '',
          });
        }
        this.standardInclusions.set([...data.standardInclusions]);
        this.standardExclusions.set([...data.standardExclusions]);
        this.loading.set(false);
      },
      error: (err: Error) => {
        this.error.set(err.message || this.i18n.t('aiVault.errLoadDefault'));
        this.loading.set(false);
      },
    });
  }

  addInclusion(): void {
    const val = this.newInclusionInput().trim();
    if (!val) return;
    if (this.standardInclusions().includes(val)) return;
    this.standardInclusions.update((list) => [...list, val]);
    this.newInclusionInput.set('');
  }

  removeInclusion(index: number): void {
    this.standardInclusions.update((list) => list.filter((_, i) => i !== index));
  }

  addExclusion(): void {
    const val = this.newExclusionInput().trim();
    if (!val) return;
    if (this.standardExclusions().includes(val)) return;
    this.standardExclusions.update((list) => [...list, val]);
    this.newExclusionInput.set('');
  }

  removeExclusion(index: number): void {
    this.standardExclusions.update((list) => list.filter((_, i) => i !== index));
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.selectedFile.set(file);
    this.selectedFileName.set(file.name);
    const kb = Math.max(12, Math.round(file.size / 1024));
    this.selectedFileSize.set(kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`);

    if (!this.docTitle().trim()) {
      const derived = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
      this.docTitle.set(derived);
    }
  }

  preventWheelStep(event: WheelEvent): void {
    const target = event.target as HTMLInputElement | null;
    if (target && document.activeElement === target) {
      target.blur();
    }
    event.preventDefault();
  }

  blockNegativeOrExponent(event: KeyboardEvent): void {
    if (event.key === '-' || event.key === '+' || event.key === 'e' || event.key === 'E') {
      event.preventDefault();
    }
  }

  clampNonNegative(
    controlName:
      | 'baseRatePerSqFtLkr'
      | 'overheadPct'
      | 'targetProfitMarginPct'
      | 'masonDailyRateLkr'
      | 'helperDailyRateLkr'
      | 'warrantyMonths',
  ): void {
    const ctrl = this.rateCardForm.controls[controlName];
    const val = ctrl.value;
    if (val != null && Number(val) < 0) {
      ctrl.setValue(0);
    }
  }

  saveProfile(): void {
    if (this.rateCardForm.invalid) {
      this.rateCardForm.markAllAsTouched();
      return;
    }

    this.isSaving.set(true);
    this.saveSuccessMsg.set('');
    this.saveErrorMsg.set('');

    const formVal = this.rateCardForm.getRawValue();
    const updatedProfile: CompanyAiVaultProfile = {
      orgId: this.orgId(),
      isConfigured: true,
      pricingStyle: formVal.pricingStyle,
      baseRatePerSqFtLkr: Math.max(0, Number(formVal.baseRatePerSqFtLkr ?? 0)),
      overheadPct: Math.max(0, Number(formVal.overheadPct ?? 0)),
      targetProfitMarginPct: Math.max(0, Number(formVal.targetProfitMarginPct ?? 0)),
      masonDailyRateLkr: Math.max(0, Number(formVal.masonDailyRateLkr ?? 0)),
      helperDailyRateLkr: Math.max(0, Number(formVal.helperDailyRateLkr ?? 0)),
      warrantyMonths: Math.max(0, Number(formVal.warrantyMonths ?? 0)),
      preferredFinishBrands: formVal.preferredFinishBrands,
      costNotes: formVal.costNotes,
      standardInclusions: [...this.standardInclusions()],
      standardExclusions: [...this.standardExclusions()],
      documents: this.indexedDocs(),
      lastTrainedAt: new Date().toISOString(),
    };

    this.vaultRepo.saveProfile(updatedProfile).subscribe({
      next: (res) => {
        this.isSaving.set(false);
        if (res.success) {
          this.saveSuccessMsg.set(
            res.message || this.i18n.t('aiVault.saveSuccessDefault'),
          );
          this.profile.set(updatedProfile);
          setTimeout(() => this.saveSuccessMsg.set(''), 4500);
        } else {
          this.saveErrorMsg.set(res.message);
        }
      },
      error: (err: Error) => {
        this.isSaving.set(false);
        this.saveErrorMsg.set(
          err.message || this.i18n.t('aiVault.saveErrDefault'),
        );
      },
    });
  }

  uploadTrainingDoc(): void {
    const title = this.docTitle().trim();
    if (!title) {
      this.uploadErrorMsg.set(this.i18n.t('aiVault.uploadTitleRequired'));
      return;
    }

    this.isUploading.set(true);
    this.uploadSuccessMsg.set('');
    this.uploadErrorMsg.set('');

    const rawFile = this.selectedFile();
    const shouldPresignUpload =
      !!rawFile &&
      this.vaultRepo instanceof HttpCompanyAiVaultRepository &&
      !!this.fileStorage?.canUploadOverHttp();

    if (shouldPresignUpload && rawFile && this.fileStorage) {
      void this.fileStorage
        .uploadFile(rawFile, {
          category: 'AiVault',
          accessClass: 'ContractorPrivate',
        })
        .then(
          (completed) => this.commitTrainingDocUpload(title, completed.fileAssetId),
          (err: unknown) => {
            this.isUploading.set(false);
            this.uploadErrorMsg.set(
              err instanceof Error
                ? err.message
                : 'Failed to upload document to Cloudflare R2 object storage.',
            );
          },
        );
      return;
    }

    this.commitTrainingDocUpload(title);
  }

  private commitTrainingDocUpload(title: string, fileAssetId?: string | null): void {
    const fileName =
      this.selectedFileName().trim() ||
      `${title.replace(/\s+/g, '_')}.pdf`;

    this.vaultRepo
      .uploadKnowledgeDocument({
        orgId: this.orgId(),
        title,
        docType: this.docType(),
        fileName,
        sizeLabel: this.selectedFileSize() || '1.4 MB',
        customNotes: this.docCustomNotes().trim() || undefined,
        fileAssetId: fileAssetId ?? null,
      })
      .subscribe({
        next: (doc) => {
          this.isUploading.set(false);
          this.uploadSuccessMsg.set(
            this.i18n.t('aiVault.uploadSuccessMsg', { title: doc.title }),
          );
          const current = this.profile();
          if (current) {
            this.profile.set({
              ...current,
              isConfigured: true,
              documents: [doc, ...current.documents],
            });
          }
          this.docTitle.set('');
          this.docCustomNotes.set('');
          this.selectedFile.set(null);
          this.selectedFileName.set('');
          this.selectedFileSize.set('');
          setTimeout(() => this.uploadSuccessMsg.set(''), 4000);
        },
        error: (err: Error) => {
          this.isUploading.set(false);
          this.uploadErrorMsg.set(
            err.message || this.i18n.t('aiVault.uploadErrDefault'),
          );
        },
      });
  }

  confirmDeleteDoc(doc: CompanyAiVaultDocument): void {
    this.pendingDeleteDoc.set(doc);
  }

  cancelDeleteDoc(): void {
    this.pendingDeleteDoc.set(null);
  }

  executeDeleteDoc(): void {
    const doc = this.pendingDeleteDoc();
    if (!doc) return;

    this.isDeleting.set(true);
    this.vaultRepo.deleteKnowledgeDocument(this.orgId(), doc.id).subscribe({
      next: (success) => {
        this.isDeleting.set(false);
        this.pendingDeleteDoc.set(null);
        if (success) {
          const current = this.profile();
          if (current) {
            this.profile.set({
              ...current,
              documents: current.documents.filter((d) => d.id !== doc.id),
            });
          }
        }
      },
      error: (err: Error) => {
        this.isDeleting.set(false);
        this.pendingDeleteDoc.set(null);
        this.uploadErrorMsg.set(
          err.message || this.i18n.t('aiVault.deleteErrDefault'),
        );
      },
    });
  }
}
