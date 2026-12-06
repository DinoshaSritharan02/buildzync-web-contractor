import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CompanyProfileService } from '../services/company-profile.service';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import {
  Organisation,
  VerificationFile,
  VerificationRequest,
} from '../models/company-profile.model';
import { BzIconComponent } from '../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge';
import { FileStorageService } from '../../../shared/services/file-storage.service';
import { formatDateShort } from '../../../core/formatters';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-company-verification',
  standalone: true,
  imports: [FormsModule, BzIconComponent, StatusBadgeComponent, StateFeedbackComponent, TranslatePipe],
  templateUrl: './company-verification.html',
  styleUrl: './company-verification.scss',
})
export class CompanyVerificationComponent implements OnInit {
  readonly profileService = inject(CompanyProfileService);
  readonly authContext = inject(AuthContextService);
  private readonly fileStorage = inject(FileStorageService, { optional: true });
  private readonly stagedRawFiles = new Map<string, File>();
  readonly i18n = inject(I18nService);
  readonly formatDt = formatDateShort;

  readonly org = computed(() => this.profileService.currentOrganisation());
  readonly verCase = computed(() => this.profileService.currentVerificationCase());
  readonly activeCategories = computed(() =>
    this.profileService.serviceCategories().filter((c) => c.status === 'Active'),
  );

  readonly showcaseTab = signal<'PORTFOLIO' | 'REVIEWS'>('PORTFOLIO');
  readonly isLoading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly isSaving = signal(false);
  readonly feedbackMessage = signal<{ type: 'success' | 'warning' | 'danger'; title: string; text: string } | null>(
    null,
  );

  readonly submittedFiles = computed(() => {
    const history = this.verCase()?.evidenceHistory ?? [];
    return [...history]
      .reverse()
      .flatMap((ev) =>
        ev.files.map((f) => ({
          ...f,
          version: ev.version,
          uploadedAt: ev.uploadedAt,
        })),
      );
  });

  // Section B Form Fields
  tradingName = '';
  locationSummary = '';
  headOfficeAddress = '';
  bio = '';
  experienceYears = 10;
  readonly coverImageUrl = signal('');
  readonly selectedCats = signal<string[]>([]);

  // Section C Verification Evidence
  uploadDocType = 'CIDA Renewal Certificate';
  readonly stagedFiles = signal<VerificationFile[]>([]);
  appealStatement = '';

  // Section D Portfolio Fields
  readonly showPortfolioForm = signal(false);
  pfTitle = '';
  pfCategory = 'Residential';
  pfYear = '2026';
  pfSize = '3,200 sq.ft';
  pfDesc = '';
  pfImageUrl = '/assets/images/phase1/portfolio_1.png';
  readonly pfImageName = signal('');

  async ngOnInit(): Promise<void> {
    await this.loadCompanyData();
  }

  async loadCompanyData(): Promise<void> {
    this.isLoading.set(true);
    this.loadError.set(null);
    try {
      if (this.profileService.serviceCategories().length === 0) {
        await this.profileService.loadServiceCategories().catch(() => []);
      }
      const loaded = await this.profileService.loadCompanyProfile();
      this.populateForm(loaded);
      await this.profileService.loadVerificationCase();
    } catch {
      if (!this.org()?.id) {
        this.loadError.set(this.i18n.t('shared.serverUnavailableMsg'));
      }
    } finally {
      this.isLoading.set(false);
    }
  }

  private populateForm(o: Organisation): void {
    if (!o) return;
    this.tradingName = o.tradingName;
    this.locationSummary = o.locationSummary;
    this.headOfficeAddress = o.headOfficeAddress || '';
    this.bio = o.bio;
    this.experienceYears = o.experienceYears;
    this.coverImageUrl.set(o.coverImageUrl || '/assets/images/phase1/contractor_cover.png');
    this.selectedCats.set([...o.serviceCategories]);
    if (o.serviceCategories.length > 0) {
      this.pfCategory = o.serviceCategories[0];
    }
  }

  toggleCategory(name: string): void {
    this.selectedCats.update((list) =>
      list.includes(name) ? list.filter((i) => i !== name) : [...list, name],
    );
  }

  onOrgCoverUpload(event: Event): void {
    this.readUploadedImage(event, (dataUrl) => {
      this.coverImageUrl.set(dataUrl);
      void this.persistCoverPhoto(dataUrl);
    });
  }

  private async persistCoverPhoto(dataUrl: string): Promise<void> {
    this.isSaving.set(true);
    try {
      const o = this.org();
      await this.profileService.updateCompanyProfile({
        tradingName: this.tradingName.trim() || o?.tradingName || '',
        locationSummary: this.locationSummary.trim() || o?.locationSummary || '',
        headOfficeAddress: this.headOfficeAddress.trim() || o?.headOfficeAddress || '',
        bio: this.bio.trim() || o?.bio || '',
        serviceCategories: this.selectedCats().length > 0 ? this.selectedCats() : (o?.serviceCategories ?? []),
        serviceDistricts: o?.serviceDistricts?.length ? o.serviceDistricts : ['Colombo'],
        experienceYears: Number(this.experienceYears) || o?.experienceYears || 0,
        coverImageUrl: dataUrl,
      });
      this.showFeedback(
        'success',
        this.i18n.t('companyProfile.fbCoverTitle'),
        'Cover photo uploaded and saved successfully.',
      );
    } catch (err) {
      this.showFeedback('danger', 'Cover Photo Save Failed', this.extractUploadErrorMessage(err));
    } finally {
      this.isSaving.set(false);
    }
  }

  onPortfolioImageUpload(event: Event): void {
    this.readUploadedImage(event, (dataUrl, fileName) => {
      this.pfImageUrl = dataUrl;
      this.pfImageName.set(fileName);
    });
  }

  private readUploadedImage(event: Event, onSuccess: (dataUrl: string, name: string) => void): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbInvalidImgTitle'),
        this.i18n.t('companyProfile.fbInvalidImgText'),
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onSuccess(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
  }

  async saveProfile(): Promise<void> {
    if (!this.tradingName.trim()) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbRequiredTitle'),
        this.i18n.t('companyProfile.fbTradingNameReq'),
      );
      return;
    }
    if (!this.headOfficeAddress.trim()) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbRequiredTitle'),
        this.i18n.t('companyProfile.fbOfficeAddrReq'),
      );
      return;
    }

    this.isSaving.set(true);
    try {
      const o = this.org();
      await this.profileService.updateCompanyProfile({
        tradingName: this.tradingName.trim(),
        locationSummary: this.locationSummary.trim(),
        headOfficeAddress: this.headOfficeAddress.trim(),
        bio: this.bio.trim(),
        serviceCategories: this.selectedCats(),
        serviceDistricts: o?.serviceDistricts || ['Colombo'],
        experienceYears: Number(this.experienceYears) || 0,
        coverImageUrl: this.coverImageUrl(),
      });
      this.showFeedback(
        'success',
        this.i18n.t('companyProfile.fbProfileSavedTitle'),
        this.i18n.t('companyProfile.fbProfileSavedText'),
      );
    } catch (err) {
      this.showFeedback('danger', 'Save Failed', this.extractUploadErrorMessage(err));
    } finally {
      this.isSaving.set(false);
    }
  }

  openEvidencePicker(input: HTMLInputElement): void {
    if (this.stagedFiles().length >= 3) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbLimitTitle'),
        this.i18n.t('companyProfile.fbLimitText'),
      );
      return;
    }
    input.click();
  }

  onEvidenceFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files?.length) {
      this.appendEvidenceFiles(Array.from(input.files));
      input.value = '';
    }
  }

  onEvidenceFileDrop(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer?.files?.length) {
      this.appendEvidenceFiles(Array.from(event.dataTransfer.files));
    }
  }

  appendEvidenceFiles(files: File[]): void {
    const currentCount = this.stagedFiles().length;
    if (currentCount >= 3) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbLimitTitle'),
        this.i18n.t('companyProfile.fbLimitText'),
      );
      return;
    }
    const availableSlots = 3 - currentCount;
    const valid: VerificationFile[] = [];
    let skippedLimit = 0;

    for (const file of files) {
      const isValidType =
        file.type === 'application/pdf' || file.type.startsWith('image/') || /\.(pdf|png|jpe?g|webp)$/i.test(file.name);
      if (!isValidType || file.size > 10 * 1024 * 1024) {
        this.showFeedback(
          'warning',
          this.i18n.t('companyProfile.fbInvalidDocTitle'),
          this.i18n.t('companyProfile.fbInvalidDocText', { name: file.name }),
        );
        continue;
      }
      if (valid.length >= availableSlots) {
        skippedLimit++;
        continue;
      }
      const sizeLabel =
        file.size >= 1024 * 1024
          ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(file.size / 1024))} KB`;
      this.stagedRawFiles.set(`${file.name}::${sizeLabel}`, file);
      valid.push({ docType: this.uploadDocType, fileName: file.name, sizeLabel });
    }

    if (skippedLimit > 0) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbLimitExceededTitle'),
        this.i18n.t('companyProfile.fbLimitSkippedText', { count: skippedLimit }),
      );
    }
    if (valid.length > 0) {
      this.stagedFiles.update((curr) => [...curr, ...valid]);
    }
  }

  removeStagedFile(index: number): void {
    const removed = this.stagedFiles()[index];
    if (removed) {
      this.stagedRawFiles.delete(`${removed.fileName}::${removed.sizeLabel}`);
    }
    this.stagedFiles.update((curr) => curr.filter((_, i) => i !== index));
  }

  async submitEvidence(): Promise<void> {
    const files = this.stagedFiles();
    if (files.length === 0) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbDocsReqTitle'),
        this.i18n.t('companyProfile.fbDocsReqText'),
      );
      return;
    }
    if (files.length > 3) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbLimitExceededTitle'),
        this.i18n.t('companyProfile.fbLimitText'),
      );
      return;
    }

    this.isSaving.set(true);
    try {
      let preparedFiles = files;
      if (this.fileStorage?.canUploadOverHttp()) {
        const uploaded: VerificationFile[] = [];
        for (const sf of files) {
          const raw = this.stagedRawFiles.get(`${sf.fileName}::${sf.sizeLabel}`);
          if (raw) {
            const completed = await this.fileStorage.uploadFile(raw, {
              category: 'VerificationEvidence',
              accessClass: 'AdminReview',
            });
            uploaded.push({ ...sf, fileAssetId: completed.fileAssetId });
          } else {
            uploaded.push(sf);
          }
        }
        preparedFiles = uploaded;
      }

      await this.profileService.submitVerificationEvidence(preparedFiles, this.appealStatement);
      this.stagedRawFiles.clear();
      this.stagedFiles.set([]);
      this.appealStatement = '';
      this.showFeedback(
        'success',
        this.i18n.t('companyProfile.fbEvidenceSubmittedTitle'),
        this.i18n.t('companyProfile.fbEvidenceSubmittedText'),
      );
    } catch (err) {
      this.showFeedback('danger', 'Upload Failed', this.extractUploadErrorMessage(err));
    } finally {
      this.isSaving.set(false);
    }
  }

  private extractUploadErrorMessage(err: unknown): string {
    if (err instanceof Error && err.message) {
      return err.message;
    }
    if (err && typeof err === 'object') {
      const httpErr = err as {
        status?: number;
        statusText?: string;
        message?: string;
        error?: { detail?: string; error?: string; title?: string; message?: string } | string;
      };
      if (typeof httpErr.error === 'string' && httpErr.error.trim()) {
        return httpErr.error.trim();
      }
      if (httpErr.error && typeof httpErr.error === 'object') {
        const bodyMsg =
          httpErr.error.detail ||
          httpErr.error.error ||
          httpErr.error.message ||
          httpErr.error.title;
        if (bodyMsg) {
          return httpErr.status ? `${bodyMsg} (HTTP ${httpErr.status})` : bodyMsg;
        }
      }
      if (httpErr.status) {
        return `Verification upload request failed (HTTP ${httpErr.status}${httpErr.statusText ? ' ' + httpErr.statusText : ''}).`;
      }
      if (httpErr.message) {
        return httpErr.message;
      }
    }
    return 'Unable to upload verification files to Cloudflare R2 object storage.';
  }

  async addPortfolio(): Promise<void> {
    if (!this.pfTitle.trim()) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbTitleReqTitle'),
        this.i18n.t('companyProfile.fbTitleReqText'),
      );
      return;
    }

    this.isSaving.set(true);
    try {
      await this.profileService.addPortfolioProject({
        title: this.pfTitle.trim(),
        category: this.pfCategory || this.selectedCats()[0] || 'Residential',
        year: this.pfYear.trim() || '2026',
        size: this.pfSize.trim() || '3,200 sq.ft',
        imageUrl: this.pfImageUrl || '/assets/images/phase1/portfolio_1.png',
        description: this.pfDesc.trim() || this.i18n.t('companyProfile.defaultPortfolioDesc'),
      });

      this.pfTitle = '';
      this.pfDesc = '';
      this.pfImageUrl = '/assets/images/phase1/portfolio_1.png';
      this.pfImageName.set('');
      this.showPortfolioForm.set(false);
      this.showFeedback(
        'success',
        this.i18n.t('companyProfile.fbShowcaseAddedTitle'),
        this.i18n.t('companyProfile.fbShowcaseAddedText'),
      );
    } finally {
      this.isSaving.set(false);
    }
  }

  async removePortfolio(id: string): Promise<void> {
    await this.profileService.removePortfolioProject(id);
    this.showFeedback(
      'success',
      this.i18n.t('companyProfile.fbShowcaseRemovedTitle'),
      this.i18n.t('companyProfile.fbShowcaseRemovedText'),
    );
  }

  private showFeedback(type: 'success' | 'warning' | 'danger', title: string, text: string): void {
    this.feedbackMessage.set({ type, title, text });
  }

  dismissFeedback(): void {
    this.feedbackMessage.set(null);
  }
}
