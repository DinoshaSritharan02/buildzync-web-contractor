import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CompanyProfileService } from '../services/company-profile.service';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import {
  Organisation,
  VerificationFile,
  VerificationTier,
} from '../models/company-profile.model';
import { BzIconComponent } from '../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge';
import { FileStorageService } from '../../../shared/services/file-storage.service';
import { formatDateShort } from '../../../core/formatters';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

export interface TrustTierInfo {
  id: Exclude<VerificationTier, 'None'>;
  rank: number;
  title: string;
  badgeText: string;
  audience: string;
  ownerMeaning: string;
  colorClass: 'tier-identity' | 'tier-business' | 'tier-cida';
  requirements: string[];
}

export interface EvidenceUploadSlot {
  docType: string;
  label: string;
  hint: string;
  requiredForTiers: Array<Exclude<VerificationTier, 'None'>>;
  optional?: boolean;
  accept: string;
}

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

  readonly maxVerificationFiles = 8;

  readonly trustTiers: TrustTierInfo[] = [
    {
      id: 'IdentityVerified',
      rank: 1,
      title: 'Tier 1 · Independent Builder',
      badgeText: '✓ Identity Verified',
      audience: 'Informal & Small Independent Builders',
      ownerMeaning: 'Personal NIC, address & contact verified by BuildZync Admin. Ideal for small works & budget builds.',
      colorClass: 'tier-identity',
      requirements: ['Full Name & NIC Number', 'NIC Front & Back + Selfie with NIC', 'Past Work Portfolio (2–3 photos)'],
    },
    {
      id: 'BusinessVerified',
      rank: 2,
      title: 'Tier 2 · Registered Business',
      badgeText: '✓ Business Verified',
      audience: 'Registered Businesses (Without CIDA)',
      ownerMeaning: 'Legally registered Sri Lankan business (BR / Form 1). Trusted for private homes & renovations.',
      colorClass: 'tier-business',
      requirements: ['All Identity Verified items', 'Registered Business Name & BR Number', 'Business Registration (BR) / Form 1'],
    },
    {
      id: 'CidaVerified',
      rank: 3,
      title: 'Tier 3 · CIDA Registered',
      badgeText: '✓ CIDA Verified',
      audience: 'CIDA Registered Contractors',
      ownerMeaning: 'Active CIDA Certificate, Grade & Expiry verified by Admin. Best for large homes & bank loan projects.',
      colorClass: 'tier-cida',
      requirements: ['All Business Verified items', 'Valid CIDA Certificate & Grade', 'CIDA Reg No, Specialty & Expiry Date'],
    },
  ];

  readonly cidaGradeOptions = ['CS2', 'CS1', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9'];

  readonly cidaSpecialtyOptions = [
    'Building Construction',
    'Civil Engineering',
    'Electrical & Mechanical (MEP)',
    'Interior & Renovation Works',
    'Water Supply & Drainage',
    'Landscaping & External Works',
  ];

  readonly sriLankaDistricts = [
    'Colombo',
    'Gampaha',
    'Kalutara',
    'Kandy',
    'Matale',
    'Nuwara Eliya',
    'Galle',
    'Matara',
    'Hambantota',
    'Jaffna',
    'Kilinochchi',
    'Mannar',
    'Vavuniya',
    'Mullaitivu',
    'Batticaloa',
    'Ampara',
    'Trincomalee',
    'Kurunegala',
    'Puttalam',
    'Anuradhapura',
    'Polonnaruwa',
    'Badulla',
    'Monaragala',
    'Ratnapura',
    'Kegalle',
  ];

  readonly evidenceSlots: EvidenceUploadSlot[] = [
    {
      docType: 'NIC Front Photo',
      label: 'NIC Photo (Front)',
      hint: 'Clear, readable front photo of National Identity Card',
      requiredForTiers: ['IdentityVerified', 'BusinessVerified', 'CidaVerified'],
      accept: 'image/png,image/jpeg,image/webp,.pdf',
    },
    {
      docType: 'NIC Back Photo',
      label: 'NIC Photo (Back)',
      hint: 'Clear, readable back photo of National Identity Card',
      requiredForTiers: ['IdentityVerified', 'BusinessVerified', 'CidaVerified'],
      accept: 'image/png,image/jpeg,image/webp,.pdf',
    },
    {
      docType: 'Selfie with NIC',
      label: 'Selfie with NIC (or Live Photo)',
      hint: 'Hold your NIC beside your face so Admin can confirm identity',
      requiredForTiers: ['IdentityVerified', 'BusinessVerified', 'CidaVerified'],
      accept: 'image/png,image/jpeg,image/webp',
    },
    {
      docType: 'Address Proof',
      label: 'Address Proof (Optional)',
      hint: 'Utility bill (CEB/Water) or Grama Niladhari letter',
      requiredForTiers: ['IdentityVerified', 'BusinessVerified', 'CidaVerified'],
      optional: true,
      accept: '.pdf,image/png,image/jpeg,image/webp',
    },
    {
      docType: 'Business Registration Certificate (BR)',
      label: 'Business Registration (BR) / Form 1',
      hint: 'Sole Proprietorship / Partnership BR or Pvt Ltd Certificate of Incorporation',
      requiredForTiers: ['BusinessVerified', 'CidaVerified'],
      accept: '.pdf,image/png,image/jpeg,image/webp',
    },
    {
      docType: 'CIDA Registration Certificate',
      label: 'Valid CIDA Registration Certificate',
      hint: 'Active CIDA certificate showing Reg No, Grade, Specialty & Expiry Date',
      requiredForTiers: ['CidaVerified'],
      accept: '.pdf,image/png,image/jpeg,image/webp',
    },
  ];

  readonly org = computed(() => this.profileService.currentOrganisation());
  readonly verCase = computed(() => this.profileService.currentVerificationCase());
  readonly activeCategories = computed(() =>
    this.profileService.serviceCategories().filter((c) => c.status === 'Active'),
  );

  readonly effectiveTier = computed<VerificationTier>(() => {
    const o = this.org();
    if (!o) return 'None';
    if (o.effectiveVerificationTier && o.effectiveVerificationTier !== 'None') {
      return o.effectiveVerificationTier;
    }
    if (o.verificationTier && o.verificationTier !== 'None') {
      return o.verificationTier;
    }
    if (o.verificationState === 'Verified') {
      if (o.cidaGrade && o.cidaGrade.toLowerCase() !== 'pending') return 'CidaVerified';
      if (o.businessRegNo && !o.businessRegNo.startsWith('PENDING-')) return 'BusinessVerified';
      return 'IdentityVerified';
    }
    return 'None';
  });

  readonly effectiveTierRank = computed(() => this.tierRank(this.effectiveTier()));

  readonly heroBadgeLabel = computed(() => {
    const o = this.org();
    const tier = this.effectiveTier();
    if (tier === 'CidaVerified') {
      const grade = o?.cidaGrade && o.cidaGrade.toLowerCase() !== 'pending' ? o.cidaGrade : '';
      return grade ? `✓ CIDA Verified • ${grade.startsWith('CIDA') ? grade : 'Grade ' + grade}` : '✓ CIDA Verified';
    }
    if (tier === 'BusinessVerified') return '✓ Business Verified';
    if (tier === 'IdentityVerified') return '✓ Identity Verified';
    return 'Verification In Progress';
  });

  readonly heroBadgeClass = computed(() => {
    const tier = this.effectiveTier();
    if (tier === 'CidaVerified') return 'bz-trust-pill--cida';
    if (tier === 'BusinessVerified') return 'bz-trust-pill--business';
    if (tier === 'IdentityVerified') return 'bz-trust-pill--identity';
    return 'bz-trust-pill--pending';
  });

  readonly latestAdminFeedback = computed(() => {
    const vc = this.verCase();
    if (!vc) return null;
    if (vc.verificationState !== 'Needs Information' && vc.verificationState !== 'Rejected' && vc.verificationState !== 'Revoked') {
      return null;
    }
    const latestDecision = vc.decisionHistory?.[0];
    const reason = vc.rejectionRationale || latestDecision?.reason || '';
    if (!reason) return null;
    return {
      state: vc.verificationState,
      reason,
      timestamp: latestDecision?.timestamp || vc.submittedAt,
    };
  });

  readonly showcaseTab = signal<'PORTFOLIO' | 'REVIEWS'>('PORTFOLIO');
  readonly isLoading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly isSavingProfile = signal(false);
  readonly isSavingCover = signal(false);
  readonly isSubmittingEvidence = signal(false);
  readonly isAddingPortfolio = signal(false);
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

  // Section B Form Fields (Public Profile + Identity Base)
  tradingName = '';
  legalName = '';
  ownerFullName = '';
  ownerNicNumber = '';
  ownerPhone = '';
  locationSummary = '';
  headOfficeAddress = '';
  bio = '';
  experienceYears = 10;
  readonly coverImageUrl = signal('');
  readonly selectedCats = signal<string[]>([]);
  readonly selectedDistricts = signal<string[]>([]);

  // Section C 3-Tier Verification Evidence & Metadata
  readonly targetTier = signal<Exclude<VerificationTier, 'None'>>('IdentityVerified');
  businessRegNo = '';
  cidaRegNo = '';
  cidaGrade = '';
  cidaSpecialty = 'Building Construction';
  cidaExpiresAt = '';
  uploadDocType = 'NIC Front Photo';
  readonly stagedFiles = signal<VerificationFile[]>([]);
  appealStatement = '';

  readonly visibleSlots = computed(() => {
    const tier = this.targetTier();
    return this.evidenceSlots.filter((s) => s.requiredForTiers.includes(tier));
  });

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
      const vc = await this.profileService.loadVerificationCase();
      if (vc?.requestedTier && vc.requestedTier !== 'None') {
        this.targetTier.set(vc.requestedTier);
      }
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
    this.legalName = o.legalName || '';
    this.ownerFullName = o.ownerFullName || '';
    this.ownerNicNumber = o.ownerNicNumber || '';
    this.ownerPhone = o.ownerPhone || '';
    this.businessRegNo = o.businessRegNo && !o.businessRegNo.startsWith('PENDING-') ? o.businessRegNo : '';
    this.cidaRegNo = o.cidaRegNo || '';
    this.cidaGrade = o.cidaGrade && o.cidaGrade.toLowerCase() !== 'pending' ? o.cidaGrade : '';
    this.cidaSpecialty = o.cidaSpecialty || 'Building Construction';
    this.cidaExpiresAt = o.cidaExpiresAt || o.verificationExpiresAt || '';
    this.locationSummary = o.locationSummary;
    this.headOfficeAddress = o.headOfficeAddress || '';
    this.bio = o.bio;
    this.experienceYears = o.experienceYears;
    this.coverImageUrl.set(o.coverImageUrl || '/assets/images/phase1/contractor_cover.png');
    this.selectedCats.set([...o.serviceCategories]);
    const initialDistricts = (o.serviceDistricts ?? []).filter((d) => d && d.trim().length > 0);
    if (initialDistricts.length > 0) {
      this.selectedDistricts.set([...initialDistricts]);
    } else if (o.locationSummary) {
      const parsed = o.locationSummary
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      this.selectedDistricts.set(parsed);
    } else {
      this.selectedDistricts.set([]);
    }
    if (o.serviceCategories.length > 0) {
      this.pfCategory = o.serviceCategories[0];
    }

    const currTier = this.effectiveTier();
    if (currTier === 'IdentityVerified') {
      this.targetTier.set('BusinessVerified');
    } else if (currTier === 'BusinessVerified' || currTier === 'CidaVerified') {
      this.targetTier.set('CidaVerified');
    } else {
      this.targetTier.set('IdentityVerified');
    }
  }

  tierRank(tier: VerificationTier): number {
    if (tier === 'CidaVerified') return 3;
    if (tier === 'BusinessVerified') return 2;
    if (tier === 'IdentityVerified') return 1;
    return 0;
  }

  selectTargetTier(tier: Exclude<VerificationTier, 'None'>): void {
    this.targetTier.set(tier);
  }

  stagedFilesForDocType(docType: string): VerificationFile[] {
    return this.stagedFiles().filter((f) => f.docType === docType);
  }

  onSlotFileChange(event: Event, docType: string): void {
    const input = event.target as HTMLInputElement;
    if (input.files?.length) {
      this.uploadDocType = docType;
      this.appendEvidenceFiles(Array.from(input.files), docType);
      input.value = '';
    }
  }

  removeStagedByFile(target: VerificationFile): void {
    const idx = this.stagedFiles().indexOf(target);
    if (idx >= 0) {
      this.removeStagedFile(idx);
    }
  }

  toggleCategory(name: string): void {
    this.selectedCats.update((list) =>
      list.includes(name) ? list.filter((i) => i !== name) : [...list, name],
    );
  }

  toggleDistrict(district: string): void {
    this.selectedDistricts.update((list) => {
      if (district === 'All Island') {
        return list.includes('All Island') ? [] : ['All Island'];
      }
      const withoutAll = list.filter((d) => d !== 'All Island');
      return withoutAll.includes(district)
        ? withoutAll.filter((d) => d !== district)
        : [...withoutAll, district];
    });
    this.syncLocationSummaryFromDistricts();
  }

  private syncLocationSummaryFromDistricts(): void {
    const districts = this.selectedDistricts();
    if (districts.length === 0) return;
    if (districts.includes('All Island')) {
      this.locationSummary = 'All Island';
    } else {
      this.locationSummary = districts.join(', ');
    }
  }

  onOrgCoverUpload(event: Event): void {
    this.readUploadedImage(event, (dataUrl) => {
      this.coverImageUrl.set(dataUrl);
      void this.persistCoverPhoto(dataUrl);
    });
  }

  private async persistCoverPhoto(dataUrl: string): Promise<void> {
    this.isSavingCover.set(true);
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
      this.isSavingCover.set(false);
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

    this.isSavingProfile.set(true);
    try {
      const o = this.org();
      await this.profileService.updateCompanyProfile({
        tradingName: this.tradingName.trim(),
        legalName: this.legalName.trim() || undefined,
        fullName: this.ownerFullName.trim() || undefined,
        nicNumber: this.ownerNicNumber.trim() || undefined,
        phone: this.ownerPhone.trim() || undefined,
        businessRegNo: this.businessRegNo.trim() || undefined,
        cidaRegNo: this.cidaRegNo.trim() || undefined,
        cidaGrade: this.cidaGrade.trim() || undefined,
        cidaSpecialty: this.cidaSpecialty.trim() || undefined,
        cidaExpiresAt: this.cidaExpiresAt.trim() || undefined,
        locationSummary: this.locationSummary.trim(),
        headOfficeAddress: this.headOfficeAddress.trim(),
        bio: this.bio.trim(),
        serviceCategories: this.selectedCats(),
        serviceDistricts: this.selectedDistricts().length > 0 ? this.selectedDistricts() : (o?.serviceDistricts || ['Colombo']),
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
      this.isSavingProfile.set(false);
    }
  }

  openEvidencePicker(input: HTMLInputElement): void {
    if (this.stagedFiles().length >= this.maxVerificationFiles) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbLimitTitle'),
        `Maximum of ${this.maxVerificationFiles} documents per verification submission.`,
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

  appendEvidenceFiles(files: File[], explicitDocType?: string): void {
    const currentCount = this.stagedFiles().length;
    if (currentCount >= this.maxVerificationFiles) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbLimitTitle'),
        `Maximum of ${this.maxVerificationFiles} documents per verification submission.`,
      );
      return;
    }
    const availableSlots = this.maxVerificationFiles - currentCount;
    const valid: VerificationFile[] = [];
    let skippedLimit = 0;
    const docType = explicitDocType || this.uploadDocType;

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
      valid.push({ docType, fileName: file.name, sizeLabel });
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
    if (files.length > this.maxVerificationFiles) {
      this.showFeedback(
        'warning',
        this.i18n.t('companyProfile.fbLimitExceededTitle'),
        `Maximum of ${this.maxVerificationFiles} documents per verification submission.`,
      );
      return;
    }

    this.isSubmittingEvidence.set(true);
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

      await this.profileService.submitVerificationEvidence(preparedFiles, this.appealStatement, {
        requestedTier: this.targetTier(),
        fullName: this.ownerFullName.trim() || undefined,
        nicNumber: this.ownerNicNumber.trim() || undefined,
        registeredBusinessName: this.legalName.trim() || undefined,
        businessRegNo: this.businessRegNo.trim() || undefined,
        cidaRegNo: this.cidaRegNo.trim() || undefined,
        cidaGrade: this.cidaGrade.trim() || undefined,
        cidaSpecialty: this.cidaSpecialty.trim() || undefined,
        cidaExpiresAt: this.cidaExpiresAt.trim() || undefined,
      });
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
      this.isSubmittingEvidence.set(false);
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

    this.isAddingPortfolio.set(true);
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
      this.isAddingPortfolio.set(false);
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
