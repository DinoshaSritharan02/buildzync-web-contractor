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
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge';
import { FileStorageService } from '../../../shared/services/file-storage.service';
import { formatDateShort } from '../../../core/formatters';

@Component({
  selector: 'app-company-verification',
  standalone: true,
  imports: [FormsModule, BzIconComponent, StatusBadgeComponent],
  templateUrl: './company-verification.html',
  styleUrl: './company-verification.scss',
})
export class CompanyVerificationComponent implements OnInit {
  readonly profileService = inject(CompanyProfileService);
  readonly authContext = inject(AuthContextService);
  private readonly fileStorage = inject(FileStorageService, { optional: true });
  private readonly stagedRawFiles = new Map<string, File>();
  readonly formatDt = formatDateShort;

  readonly org = computed(() => this.profileService.currentOrganisation());
  readonly verCase = computed(() => this.profileService.currentVerificationCase());
  readonly activeCategories = computed(() =>
    this.profileService.serviceCategories().filter((c) => c.status === 'Active'),
  );

  readonly showcaseTab = signal<'PORTFOLIO' | 'REVIEWS'>('PORTFOLIO');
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
  coverImageUrl = '';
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
    if (this.profileService.serviceCategories().length === 0) {
      await this.profileService.loadServiceCategories().catch(() => []);
    }
    const loaded = await this.profileService.loadCompanyProfile();
    this.populateForm(loaded);
    await this.profileService.loadVerificationCase();
  }

  private populateForm(o: Organisation): void {
    if (!o) return;
    this.tradingName = o.tradingName;
    this.locationSummary = o.locationSummary;
    this.headOfficeAddress = o.headOfficeAddress || '';
    this.bio = o.bio;
    this.experienceYears = o.experienceYears;
    this.coverImageUrl = o.coverImageUrl || '/assets/images/phase1/contractor_cover.png';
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
      this.coverImageUrl = dataUrl;
      this.showFeedback('success', 'Cover Photo Updated', 'Photo ready. Click "Save Public Profile Changes" to persist.');
    });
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
    if (!file || !file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      this.showFeedback('warning', 'Invalid Image', 'Select a PNG, JPG, or WEBP file under 5 MB.');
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
      this.showFeedback('warning', 'Required Field', 'Trading name is required.');
      return;
    }
    if (!this.headOfficeAddress.trim()) {
      this.showFeedback('warning', 'Required Field', 'Construction main office address is required.');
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
        coverImageUrl: this.coverImageUrl,
      });
      this.showFeedback('success', 'Profile Updated', 'Public company profile successfully updated.');
    } finally {
      this.isSaving.set(false);
    }
  }

  openEvidencePicker(input: HTMLInputElement): void {
    if (this.stagedFiles().length >= 3) {
      this.showFeedback('warning', 'File Limit Reached', 'Maximum 3 files allowed per verification submission.');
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
      this.showFeedback('warning', 'File Limit Reached', 'Maximum 3 files allowed per verification submission.');
      return;
    }
    const availableSlots = 3 - currentCount;
    const valid: VerificationFile[] = [];
    let skippedLimit = 0;

    for (const file of files) {
      const isValidType =
        file.type === 'application/pdf' || file.type.startsWith('image/') || /\.(pdf|png|jpe?g|webp)$/i.test(file.name);
      if (!isValidType || file.size > 10 * 1024 * 1024) {
        this.showFeedback('warning', 'Invalid Document', `${file.name} must be a PDF or image under 10 MB.`);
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
      this.showFeedback('warning', 'File Limit Exceeded', `Maximum 3 files allowed. ${skippedLimit} extra file(s) skipped.`);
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
      this.showFeedback('warning', 'Documents Required', 'Attach at least one document (max 3 files) before submitting.');
      return;
    }
    if (files.length > 3) {
      this.showFeedback('warning', 'File Limit Exceeded', 'Maximum 3 files allowed per verification submission.');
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
        'Verification Evidence Submitted',
        'Your verification documents have been queued for Platform Governance review. Status is set to Pending Review.',
      );
    } catch (err) {
      this.showFeedback(
        'danger',
        'Upload Failed',
        err instanceof Error
          ? err.message
          : 'Unable to upload verification files to Cloudflare R2 object storage.',
      );
    } finally {
      this.isSaving.set(false);
    }
  }

  async addPortfolio(): Promise<void> {
    if (!this.pfTitle.trim()) {
      this.showFeedback('warning', 'Title Required', 'Enter project title for the portfolio build.');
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
        description: this.pfDesc.trim() || 'Delivered on schedule with full structural compliance.',
      });

      this.pfTitle = '';
      this.pfDesc = '';
      this.pfImageUrl = '/assets/images/phase1/portfolio_1.png';
      this.pfImageName.set('');
      this.showPortfolioForm.set(false);
      this.showFeedback('success', 'Showcase Added', 'New completed build added to public portfolio.');
    } finally {
      this.isSaving.set(false);
    }
  }

  async removePortfolio(id: string): Promise<void> {
    await this.profileService.removePortfolioProject(id);
    this.showFeedback('success', 'Showcase Removed', 'Portfolio build removed from showcase.');
  }

  private showFeedback(type: 'success' | 'warning' | 'danger', title: string, text: string): void {
    this.feedbackMessage.set({ type, title, text });
  }

  dismissFeedback(): void {
    this.feedbackMessage.set(null);
  }
}
