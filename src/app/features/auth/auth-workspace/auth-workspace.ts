import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { AuthMode, SignInResponse, StaffInvitation } from '../../../core/auth/auth.models';
import { I18nService } from '../../../core/i18n/i18n.service';
import { BzIconComponent } from '../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge';

@Component({
  selector: 'app-auth-workspace',
  standalone: true,
  imports: [FormsModule, RouterLink, BzIconComponent, StatusBadgeComponent],
  templateUrl: './auth-workspace.html',
  styleUrl: './auth-workspace.scss',
})
export class AuthWorkspaceComponent implements OnInit, OnDestroy {
  readonly authService = inject(AuthService);
  readonly authContext = inject(AuthContextService);
  readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private otpTimerHandle: ReturnType<typeof setInterval> | null = null;

  readonly mode = signal<AuthMode>('signin');
  readonly errorMsg = signal('');
  readonly infoMsg = signal('');
  readonly sessionLimitReached = signal(false);
  readonly sessionLimitSource = signal<'password' | 'google'>('password');
  readonly isSubmitting = signal(false);
  readonly isGoogleLoading = signal(false);

  readonly inviteToken = signal<string | null>(null);
  readonly inviteLoading = signal(false);
  readonly loadedInvite = signal<StaffInvitation | null>(null);

  readonly showLoginPw = signal(false);
  readonly showRegPw = signal(false);
  readonly showInvitePw = signal(false);
  readonly showResetPw = signal(false);
  readonly showForcePw = signal(false);
  readonly resetCodeSent = signal(false);
  readonly editingOtpEmail = signal(false);
  readonly otpCooldown = signal(0);
  readonly pendingForceChangeUserId = signal<string | null>(null);
  readonly pendingForceChangeEmail = signal('');
  readonly pendingGoogleOnboardingTicket = signal<string | null>(null);

  private mountedOverlayEl: HTMLElement | null = null;
  private overlayRefreshTimer: ReturnType<typeof setTimeout> | null = null;

  @ViewChild('googleGsiOverlay')
  set googleGsiOverlayRef(ref: ElementRef<HTMLElement> | undefined) {
    const el = ref?.nativeElement ?? null;
    if (el === this.mountedOverlayEl) {
      return;
    }
    this.mountedOverlayEl = el;
    if (this.overlayRefreshTimer) {
      clearTimeout(this.overlayRefreshTimer);
      this.overlayRefreshTimer = null;
    }
    if (el) {
      void this.prepareGoogleOverlay(el);
    }
  }

  // Google Contractor onboarding fields
  googleFullName = '';
  googleEmail = '';
  googleLegalName = '';
  googleBusinessRegNo = '';
  googleCidaGrade = 'C4';
  googleDistrict = 'Colombo';
  googlePhone = '';
  googleHeadOfficeAddress = '';

  // Sign in fields
  loginEmail = '';
  loginPassword = '';
  rememberDevice = true;

  // Register fields
  regName = '';
  regEmail = '';
  regPhone = '';
  regLegalName = '';
  regTradingName = '';
  regBusinessRegNo = '';
  regCidaGrade = 'C4';
  regDistrict = 'Colombo';
  regHeadOfficeAddress = '';
  regPassword = '';
  regConfirmPassword = '';

  // OTP fields
  otpEmail = '';
  otpDigits: string[] = ['', '', '', '', '', ''];

  // Reset fields
  resetEmail = '';
  resetOtp = '';
  resetNewPw = '';
  resetConfirmPw = '';

  // Force password change fields
  forceNewPw = '';
  forceConfirmPw = '';

  // Staff invite fields
  inviteFullName = '';
  invitePhone = '';
  invitePassword = '';

  ngOnInit(): void {
    this.route.queryParamMap.subscribe((qp) => {
      const m = qp.get('mode');
      if (m === 'register' || m === 'signin' || m === 'otp' || m === 'reset' || m === 'forcePasswordChange') {
        this.mode.set(m as AuthMode);
        if (m === 'otp') {
          this.startOtpTimer();
        }
      }
      const prefillEmail = qp.get('email');
      if (prefillEmail) {
        this.loginEmail = prefillEmail;
        this.loginPassword = '';
      }
      const inviteQp = qp.get('invite');
      if (inviteQp) {
        void this.loadInviteByToken(inviteQp);
      }
    });

    this.route.paramMap.subscribe((params) => {
      const token = params.get('token');
      if (token) {
        void this.loadInviteByToken(token);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.otpTimerHandle) {
      clearInterval(this.otpTimerHandle);
      this.otpTimerHandle = null;
    }
    if (this.overlayRefreshTimer) {
      clearTimeout(this.overlayRefreshTimer);
      this.overlayRefreshTimer = null;
    }
  }

  private async loadInviteByToken(token: string): Promise<void> {
    this.inviteToken.set(token);
    this.inviteLoading.set(true);
    try {
      const inv = await this.authService.fetchStaffInviteByToken(token);
      this.loadedInvite.set(inv);
      if (inv) {
        this.inviteFullName = inv.inviteeName;
        this.invitePhone = inv.inviteePhone;
      }
    } finally {
      this.inviteLoading.set(false);
    }
  }

  switchMode(next: AuthMode): void {
    this.errorMsg.set('');
    this.infoMsg.set('');
    this.sessionLimitReached.set(false);
    this.mode.set(next);
    if (next === 'otp') {
      this.editingOtpEmail.set(false);
      this.startOtpTimer();
    }
  }

  goToReset(): void {
    this.resetEmail = this.loginEmail;
    this.resetCodeSent.set(false);
    this.switchMode('reset');
  }

  private async prepareGoogleOverlay(overlayEl: HTMLElement, retryAttempt = 0): Promise<void> {
    const mounted = await this.authService.mountGoogleOverlay(
      overlayEl,
      (res) => this.handleGoogleResult(res),
      (loading) => this.isGoogleLoading.set(loading),
    );
    if (overlayEl !== this.mountedOverlayEl || !overlayEl.isConnected) {
      return;
    }

    if (mounted) {
      this.overlayRefreshTimer = setTimeout(() => {
        if (overlayEl === this.mountedOverlayEl && overlayEl.isConnected) {
          void this.prepareGoogleOverlay(overlayEl, 0);
        }
      }, 240_000);
    } else if (retryAttempt < 3 && this.authService.hasGoogleSdk()) {
      this.overlayRefreshTimer = setTimeout(() => {
        if (overlayEl === this.mountedOverlayEl && overlayEl.isConnected) {
          void this.prepareGoogleOverlay(overlayEl, retryAttempt + 1);
        }
      }, 3000);
    }
  }

  private handleGoogleResult(res: SignInResponse): void {
    if (res.onboardingTicket) {
      this.pendingGoogleOnboardingTicket.set(res.onboardingTicket);
      this.googleEmail = res.onboardingEmail || '';
      this.googleFullName = res.onboardingName || '';
      this.mode.set('googleOnboarding');
      this.infoMsg.set(this.i18n.t('auth.msgGoogleVerified'));
      return;
    }
    if (!res.ok) {
      if (res.redirectTo) {
        void this.router.navigateByUrl(res.redirectTo);
        return;
      }
      this.sessionLimitReached.set(!!res.sessionLimitReached);
      if (res.sessionLimitReached) {
        this.sessionLimitSource.set('google');
      }
      this.errorMsg.set(res.error || this.i18n.t('auth.errGoogleFailed'));
      return;
    }
    this.sessionLimitReached.set(false);
    if (res.redirectTo) {
      void this.router.navigateByUrl(res.redirectTo);
    }
  }

  async startGoogleSignIn(replaceOldestSession = false): Promise<void> {
    this.errorMsg.set('');
    this.infoMsg.set('');
    this.sessionLimitReached.set(false);
    this.isGoogleLoading.set(true);
    try {
      const res = await this.authService.continueWithGoogle(undefined, replaceOldestSession);
      this.handleGoogleResult(res);
    } finally {
      this.isGoogleLoading.set(false);
    }
  }

  async submitGoogleOnboarding(): Promise<void> {
    const ticket = this.pendingGoogleOnboardingTicket();
    if (!ticket) return;
    this.errorMsg.set('');
    this.infoMsg.set('');

    if (!this.googleFullName.trim() || !this.googleLegalName.trim() || !this.googleDistrict.trim()) {
      this.errorMsg.set(this.i18n.t('auth.errGoogleRequired'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.completeContractorGoogleOnboarding({
        onboardingTicket: ticket,
        fullName: this.googleFullName.trim(),
        legalCompanyName: this.googleLegalName.trim(),
        district: this.googleDistrict.trim(),
        phone: this.googlePhone.trim() || undefined,
        email: this.googleEmail.trim() || undefined,
        businessRegNo: this.googleBusinessRegNo.trim() || undefined,
        cidaGrade: this.googleCidaGrade,
        headOfficeAddress: this.googleHeadOfficeAddress.trim() || undefined,
      });

      if (!res.ok) {
        this.errorMsg.set(res.error || this.i18n.t('auth.errGoogleOnboard'));
        return;
      }
      this.pendingGoogleOnboardingTicket.set(null);
      if (res.redirectTo) {
        void this.router.navigateByUrl(res.redirectTo);
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async submitSignIn(replaceOldestSession = false): Promise<void> {
    this.errorMsg.set('');
    this.infoMsg.set('');
    this.sessionLimitReached.set(false);

    if (!this.loginEmail.trim() || !this.loginEmail.includes('@')) {
      this.errorMsg.set(this.i18n.t('auth.errValidEmail'));
      return;
    }

    if (!this.loginPassword.trim()) {
      this.errorMsg.set(this.i18n.t('auth.errEnterPassword'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.signInContractor(
        this.loginEmail,
        this.loginPassword,
        replaceOldestSession,
      );
      if (res.redirectTo) {
        void this.router.navigateByUrl(res.redirectTo);
        return;
      }
      if (res.requiresOtp) {
        this.otpEmail = this.loginEmail;
        this.otpDigits = ['', '', '', '', '', ''];
        this.editingOtpEmail.set(false);
        this.mode.set('otp');
        this.otpCooldown.set(0);
        this.infoMsg.set(this.i18n.t('auth.msgRequiresOtp'));
        return;
      }
      if (res.requiresPasswordChange && res.userId) {
        this.pendingForceChangeUserId.set(res.userId);
        this.pendingForceChangeEmail.set(this.loginEmail.trim().toLowerCase());
        this.forceNewPw = '';
        this.forceConfirmPw = '';
        this.mode.set('forcePasswordChange');
        this.infoMsg.set(this.i18n.t('auth.msgTempPwAccepted'));
        return;
      }
      if (!res.ok) {
        this.sessionLimitReached.set(!!res.sessionLimitReached);
        if (res.sessionLimitReached) {
          this.sessionLimitSource.set('password');
        }
        this.errorMsg.set(res.error || this.i18n.t('auth.errSignInFailed'));
        return;
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async replaceOldestSessionAndSignIn(): Promise<void> {
    if (this.sessionLimitSource() === 'google') {
      await this.startGoogleSignIn(true);
      return;
    }
    await this.submitSignIn(true);
  }

  async submitRegister(): Promise<void> {
    this.errorMsg.set('');
    this.infoMsg.set('');

    if (!this.regName.trim()) {
      this.errorMsg.set(this.i18n.t('auth.errRegName'));
      return;
    }

    if (!this.regEmail.trim() || !this.regEmail.includes('@')) {
      this.errorMsg.set(this.i18n.t('auth.errRegEmail'));
      return;
    }

    if (!this.regLegalName.trim()) {
      this.errorMsg.set(this.i18n.t('auth.errRegLegal'));
      return;
    }

    if (!this.regBusinessRegNo.trim()) {
      this.errorMsg.set(this.i18n.t('auth.errRegBrn'));
      return;
    }

    if (!this.regPhone.trim()) {
      this.errorMsg.set(this.i18n.t('auth.errRegPhone'));
      return;
    }

    if (this.regPassword.trim().length < 8) {
      this.errorMsg.set(this.i18n.t('auth.errRegPwLen'));
      return;
    }

    if (this.regPassword !== this.regConfirmPassword) {
      this.errorMsg.set(this.i18n.t('auth.errRegPwMatch'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.registerContractorCompany({
        fullName: this.regName,
        email: this.regEmail,
        phone: this.regPhone.trim(),
        legalName: this.regLegalName,
        tradingName: this.regTradingName.trim() || undefined,
        businessRegNo: this.regBusinessRegNo.trim(),
        cidaGrade: this.regCidaGrade,
        district: this.regDistrict,
        headOfficeAddress: this.regHeadOfficeAddress.trim() || undefined,
        password: this.regPassword,
      });

      if (!res.ok) {
        this.errorMsg.set(res.error || this.i18n.t('auth.errRegGeneric'));
        return;
      }

      this.otpEmail = this.regEmail;
      this.otpDigits = ['', '', '', '', '', ''];
      this.editingOtpEmail.set(false);
      this.mode.set('otp');
      this.startOtpTimer();
      this.infoMsg.set(this.i18n.t('auth.msgOtpDispatched'));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  startOtpTimer(): void {
    if (this.otpTimerHandle) {
      clearInterval(this.otpTimerHandle);
    }
    this.otpCooldown.set(45);
    this.otpTimerHandle = setInterval(() => {
      const next = this.otpCooldown() - 1;
      this.otpCooldown.set(Math.max(0, next));
      if (next <= 0 && this.otpTimerHandle) {
        clearInterval(this.otpTimerHandle);
        this.otpTimerHandle = null;
      }
    }, 1000);
  }

  onOtpDigitInput(idx: number, val: string, inputEl?: HTMLInputElement): void {
    const clean = val.replace(/\D/g, '').slice(-1);
    this.otpDigits[idx] = clean;
    if (clean && inputEl) {
      const row = inputEl.closest('.bz-otp-row');
      const boxes = row?.querySelectorAll<HTMLInputElement>('.bz-otp-box');
      if (boxes && idx < boxes.length - 1) {
        boxes[idx + 1].focus();
      }
    }
  }

  onOtpKeyDown(idx: number, ev: KeyboardEvent): void {
    if (ev.key === 'Backspace' && !this.otpDigits[idx] && idx > 0) {
      const target = ev.target as HTMLInputElement;
      const row = target.closest('.bz-otp-row');
      const boxes = row?.querySelectorAll<HTMLInputElement>('.bz-otp-box');
      if (boxes) {
        boxes[idx - 1].focus();
      }
    }
  }

  onOtpPaste(ev: ClipboardEvent): void {
    const text = ev.clipboardData?.getData('text') ?? '';
    const digits = text.replace(/\D/g, '').slice(0, 6);
    if (!digits) return;
    ev.preventDefault();
    for (let i = 0; i < 6; i++) {
      this.otpDigits[i] = digits[i] ?? '';
    }
    const container = ev.currentTarget as HTMLElement | null;
    const boxes = container?.querySelectorAll<HTMLInputElement>('.bz-otp-box');
    if (boxes?.length) {
      const targetIdx = Math.min(digits.length, 6) - 1;
      boxes[Math.max(0, targetIdx)]?.focus();
    }
  }

  async resendOtp(): Promise<void> {
    this.errorMsg.set('');
    const targetEmail = this.otpEmail.trim();
    if (!targetEmail) {
      this.errorMsg.set(this.i18n.t('auth.errOtpEmailFirst'));
      return;
    }
    this.startOtpTimer();
    const res = await this.authService.resendContractorOtp(targetEmail);
    if (!res.ok) {
      this.errorMsg.set(res.error || this.i18n.t('auth.errOtpResendFailed'));
      return;
    }
    this.infoMsg.set(this.i18n.t('auth.msgOtpResent', { email: targetEmail }));
  }

  async submitOtp(): Promise<void> {
    this.errorMsg.set('');
    const targetEmail = this.otpEmail.trim();
    if (!targetEmail) {
      this.errorMsg.set(this.i18n.t('auth.errOtpEmailRequired'));
      return;
    }
    const code = this.otpDigits.join('');
    if (code.length < 6) {
      this.errorMsg.set(this.i18n.t('auth.errOtpCodeLen'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.verifyContractorOtp(targetEmail, code);
      if (!res.ok) {
        this.errorMsg.set(res.error || this.i18n.t('auth.errOtpFailed'));
        return;
      }
      if (res.session && res.redirectTo) {
        void this.router.navigateByUrl(res.redirectTo);
        return;
      }
      if (res.activated) {
        this.loginEmail = targetEmail;
        this.loginPassword = '';
        this.mode.set('signin');
        this.infoMsg.set(this.i18n.t('auth.msgEmailActivated'));
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async sendResetCode(): Promise<void> {
    this.errorMsg.set('');
    this.infoMsg.set('');
    if (!this.resetEmail.trim() || !this.resetEmail.includes('@')) {
      this.errorMsg.set(this.i18n.t('auth.errValidEmail'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.requestPasswordReset(this.resetEmail);
      if (!res.ok) {
        this.errorMsg.set(res.error || this.i18n.t('auth.errResetLocate'));
        return;
      }
      this.resetCodeSent.set(true);
      this.infoMsg.set(this.i18n.t('auth.msgResetSent', { email: this.resetEmail }));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async completeReset(): Promise<void> {
    this.errorMsg.set('');
    if (this.resetNewPw !== this.resetConfirmPw) {
      this.errorMsg.set(this.i18n.t('auth.errResetMismatch'));
      return;
    }

    if (this.resetNewPw.trim().length < 6) {
      this.errorMsg.set(this.i18n.t('auth.errResetLen'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.completePasswordReset(this.resetEmail, this.resetOtp, this.resetNewPw);
      if (!res.ok) {
        this.errorMsg.set(res.error || this.i18n.t('auth.errPwUpdate'));
        return;
      }
      this.loginEmail = this.resetEmail;
      this.mode.set('signin');
      this.infoMsg.set(this.i18n.t('auth.msgPwUpdated'));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async submitForcePasswordChange(): Promise<void> {
    this.errorMsg.set('');
    this.infoMsg.set('');
    const uid = this.pendingForceChangeUserId();
    if (!uid) {
      this.mode.set('signin');
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.completeFirstLoginPasswordChange(uid, this.forceNewPw, this.forceConfirmPw);
      if (!res.ok) {
        this.errorMsg.set(res.error || this.i18n.t('auth.errPwUpdate'));
        return;
      }
      this.pendingForceChangeUserId.set(null);
      if (res.redirectTo) {
        void this.router.navigateByUrl(res.redirectTo);
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async acceptInvite(): Promise<void> {
    const token = this.inviteToken();
    if (!token) return;
    this.errorMsg.set('');

    if (this.invitePassword.trim().length < 6) {
      this.errorMsg.set(this.i18n.t('auth.errInvitePwLen'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.acceptStaffInvitation({
        token,
        fullName: this.inviteFullName,
        phone: this.invitePhone,
        password: this.invitePassword,
        activateNow: true,
      });

      if (!res.ok) {
        this.errorMsg.set(res.error || this.i18n.t('auth.errInviteAccept'));
        return;
      }
      if (res.redirectTo) {
        void this.router.navigateByUrl(res.redirectTo);
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
