import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { AuthMode, SignInResponse, StaffInvitation } from '../../../core/auth/auth.models';
import { validateStrictGmail } from '../../../core/auth/gmail-validation';
import { I18nService } from '../../../core/i18n/i18n.service';
import { BzIconComponent } from '../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge';

export interface PasswordStrengthReport {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  tone: 'empty' | 'weak' | 'fair' | 'good' | 'strong';
  hint: string;
  hasLength: boolean;
  hasMixedCase: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
}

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
  readonly showRegConfirmPw = signal(false);
  readonly showInvitePw = signal(false);
  readonly showResetPw = signal(false);
  readonly showResetConfirmPw = signal(false);
  readonly showForcePw = signal(false);
  readonly showForceConfirmPw = signal(false);
  readonly resetCodeSent = signal(false);
  readonly resetOtpVerified = signal(false);
  readonly editingOtpEmail = signal(false);
  readonly otpFromRegister = signal(false);
  readonly otpCooldown = signal(0);
  readonly pendingForceChangeUserId = signal<string | null>(null);
  readonly pendingForceChangeEmail = signal('');
  readonly pendingGoogleOnboardingTicket = signal<string | null>(null);

  readonly regStep = signal<1 | 2>(1);
  readonly switchDirection = signal<'forward' | 'back'>('forward');
  readonly shakeTrigger = signal(0);
  readonly cardSpotX = signal('50%');
  readonly cardSpotY = signal('0%');
  readonly leftParallaxX = signal('0px');
  readonly leftParallaxY = signal('0px');

  readonly stageBackgroundImage = computed(() => {
    switch (this.hudMode()) {
      case 'register':
      case 'onboarding':
        return '/assets/images/phase1/register_construction_hero.jpg';
      case 'invite':
        return '/assets/images/landing/hero_studio.jpg';
      case 'otp':
      case 'recovery':
        return '/assets/images/phase1/hero_villa.png';
      default:
        return '/assets/images/landing/hero_architecture.jpg';
    }
  });

  readonly otpCooldownPct = computed(() =>
    Math.min(100, Math.max(0, Math.round((this.otpCooldown() / 45) * 100))),
  );

  readonly hudMode = computed<
    'signin' | 'register' | 'otp' | 'onboarding' | 'recovery' | 'invite' | 'verifying' | 'alert'
  >(() => {
    if (this.errorMsg()) {
      return 'alert';
    }
    if (this.isSubmitting() || this.isGoogleLoading() || this.inviteLoading()) {
      return 'verifying';
    }
    if (this.inviteToken()) {
      return 'invite';
    }
    switch (this.mode()) {
      case 'register':
        return 'register';
      case 'otp':
        return 'otp';
      case 'googleOnboarding':
        return 'onboarding';
      case 'reset':
      case 'forcePasswordChange':
        return 'recovery';
      default:
        return 'signin';
    }
  });

  readonly hudTelemetryLabel = computed(() => {
    switch (this.hudMode()) {
      case 'alert':
        return 'VALIDATION INTERLOCK ACTIVE';
      case 'verifying':
        return 'AUTHENTICATING WORKSPACE SESSION';
      case 'invite':
        return 'SITE STAFF INVITATION GATE';
      case 'register':
        return 'CIDA FIRM REGISTRATION';
      case 'otp':
        return this.otpCooldown() > 0
          ? `OTP WINDOW • RESEND IN ${this.otpCooldown()}S`
          : 'AWAITING 6-DIGIT EMAIL OTP';
      case 'onboarding':
        return 'GOOGLE WORKSPACE ONBOARDING';
      case 'recovery':
        return 'ENCRYPTED CREDENTIAL RECOVERY';
      default:
        return 'CONTRACTOR WORKSPACE GATE';
    }
  });

  private shakeTimerHandle: ReturnType<typeof setTimeout> | null = null;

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
  googlePassword = '';
  googleConfirmPassword = '';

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
  regCidaGrade = '';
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
    if (this.shakeTimerHandle) {
      clearTimeout(this.shakeTimerHandle);
      this.shakeTimerHandle = null;
    }
  }

  onCardPointerMove(event: PointerEvent): void {
    const card = event.currentTarget as HTMLElement | null;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.round(((event.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((event.clientY - rect.top) / rect.height) * 100);
    this.cardSpotX.set(`${Math.max(0, Math.min(100, x))}%`);
    this.cardSpotY.set(`${Math.max(0, Math.min(100, y))}%`);
  }

  onLeftPointerMove(event: PointerEvent): void {
    const pane = event.currentTarget as HTMLElement | null;
    if (!pane) return;
    const rect = pane.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    this.leftParallaxX.set(`${Math.round(nx * -14)}px`);
    this.leftParallaxY.set(`${Math.round(ny * -10)}px`);
  }

  private setAuthError(message: string): void {
    this.errorMsg.set(message);
    this.shakeTrigger.update((n) => n + 1);
    if (this.shakeTimerHandle) {
      clearTimeout(this.shakeTimerHandle);
    }
    this.shakeTimerHandle = setTimeout(() => {
      this.shakeTrigger.set(0);
    }, 420);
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
    const prev = this.mode();
    this.switchDirection.set(
      next === 'register' || next === 'otp' || next === 'googleOnboarding' ? 'forward' : 'back',
    );
    if (prev !== next && next === 'register') {
      this.regStep.set(1);
    }
    this.errorMsg.set('');
    this.infoMsg.set('');
    this.sessionLimitReached.set(false);
    this.mode.set(next);
    if (next !== 'otp') {
      this.otpFromRegister.set(false);
    }
    if (next === 'otp') {
      this.editingOtpEmail.set(false);
      this.startOtpTimer();
    }
  }

  validateRegisterGmail(rawEmail: string): string | null {
    return validateStrictGmail(rawEmail, this.i18n.t('auth.errRegEmail'));
  }

  nextRegisterStep(): void {
    this.errorMsg.set('');
    this.infoMsg.set('');
    if (!this.regName.trim()) {
      this.setAuthError(this.i18n.t('auth.errRegName'));
      return;
    }
    const gmailError = this.validateRegisterGmail(this.regEmail);
    if (gmailError) {
      this.setAuthError(gmailError);
      return;
    }
    if (!this.regLegalName.trim()) {
      this.setAuthError(this.i18n.t('auth.errRegLegal'));
      return;
    }
    if (!this.regPhone.trim()) {
      this.setAuthError(this.i18n.t('auth.errRegPhone'));
      return;
    }
    this.switchDirection.set('forward');
    this.regStep.set(2);
  }

  prevRegisterStep(): void {
    this.errorMsg.set('');
    this.switchDirection.set('back');
    this.regStep.set(1);
  }

  evaluatePasswordStrength(pw: string, minLength = 8): PasswordStrengthReport {
    const raw = pw || '';
    const hasLength = raw.length >= minLength;
    const hasMixedCase = /[a-z]/.test(raw) && /[A-Z]/.test(raw);
    const hasNumber = /\d/.test(raw);
    const hasSymbol = /[^A-Za-z0-9]/.test(raw);

    if (!raw) {
      return {
        score: 0,
        label: 'Enter password',
        tone: 'empty',
        hint: `Use ${minLength}+ characters with uppercase, lowercase, numbers & symbols.`,
        hasLength,
        hasMixedCase,
        hasNumber,
        hasSymbol,
      };
    }

    const passed = [hasLength, hasMixedCase, hasNumber, hasSymbol].filter(Boolean).length;
    if (!hasLength || passed <= 1) {
      return {
        score: 1,
        label: 'Weak Password',
        tone: 'weak',
        hint: `Too weak — use ${minLength}+ chars, mixed case, numbers & symbols.`,
        hasLength,
        hasMixedCase,
        hasNumber,
        hasSymbol,
      };
    }
    if (passed === 2) {
      return {
        score: 2,
        label: 'Fair Password',
        tone: 'fair',
        hint: 'Add uppercase letters, numbers, or a symbol to strengthen.',
        hasLength,
        hasMixedCase,
        hasNumber,
        hasSymbol,
      };
    }
    if (passed === 3) {
      return {
        score: 3,
        label: 'Good Password',
        tone: 'good',
        hint: 'Almost strong — add one more character variety for top security.',
        hasLength,
        hasMixedCase,
        hasNumber,
        hasSymbol,
      };
    }
    return {
      score: 4,
      label: 'Strong Password',
      tone: 'strong',
      hint: 'Strong password meets all BuildZync security criteria.',
      hasLength,
      hasMixedCase,
      hasNumber,
      hasSymbol,
    };
  }

  goToReset(): void {
    this.resetEmail = this.loginEmail;
    this.resetCodeSent.set(false);
    this.resetOtpVerified.set(false);
    this.resetOtp = '';
    this.resetNewPw = '';
    this.resetConfirmPw = '';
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
      this.setAuthError(res.error || this.i18n.t('auth.errGoogleFailed'));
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
      this.setAuthError(this.i18n.t('auth.errGoogleRequired'));
      return;
    }

    const optionalPassword = this.googlePassword.trim();
    if (optionalPassword) {
      if (optionalPassword.length < 8) {
        this.setAuthError('Password must be at least 8 characters long.');
        return;
      }
      if (optionalPassword !== this.googleConfirmPassword.trim()) {
        this.setAuthError('Passwords do not match.');
        return;
      }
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
        password: optionalPassword || undefined,
      });

      if (!res.ok) {
        this.setAuthError(res.error || this.i18n.t('auth.errGoogleOnboard'));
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
      this.setAuthError(this.i18n.t('auth.errValidEmail'));
      return;
    }

    if (!this.loginPassword.trim()) {
      this.setAuthError(this.i18n.t('auth.errEnterPassword'));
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
        this.setAuthError(res.error || this.i18n.t('auth.errSignInFailed'));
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
      this.regStep.set(1);
      this.setAuthError(this.i18n.t('auth.errRegName'));
      return;
    }

    const gmailError = this.validateRegisterGmail(this.regEmail);
    if (gmailError) {
      this.regStep.set(1);
      this.setAuthError(gmailError);
      return;
    }

    if (!this.regLegalName.trim()) {
      this.regStep.set(1);
      this.setAuthError(this.i18n.t('auth.errRegLegal'));
      return;
    }

    if (!this.regPhone.trim()) {
      this.regStep.set(1);
      this.setAuthError(this.i18n.t('auth.errRegPhone'));
      return;
    }

    if (this.regPassword.trim().length < 8) {
      this.regStep.set(2);
      this.setAuthError(this.i18n.t('auth.errRegPwLen'));
      return;
    }

    if (this.regPassword !== this.regConfirmPassword) {
      this.regStep.set(2);
      this.setAuthError(this.i18n.t('auth.errRegPwMatch'));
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
        businessRegNo: this.regBusinessRegNo.trim() || undefined,
        cidaGrade: this.regCidaGrade,
        district: this.regDistrict,
        headOfficeAddress: this.regHeadOfficeAddress.trim() || undefined,
        password: this.regPassword,
      });

      if (!res.ok) {
        this.setAuthError(res.error || this.i18n.t('auth.errRegGeneric'));
        return;
      }

      this.otpEmail = this.regEmail;
      this.otpDigits = ['', '', '', '', '', ''];
      this.editingOtpEmail.set(false);
      this.otpFromRegister.set(true);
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
      this.setAuthError(this.i18n.t('auth.errOtpEmailFirst'));
      return;
    }
    if (this.otpFromRegister() || this.editingOtpEmail()) {
      const gmailError = this.validateRegisterGmail(targetEmail);
      if (gmailError) {
        this.setAuthError(gmailError);
        return;
      }
    }
    this.startOtpTimer();
    const res = await this.authService.resendContractorOtp(targetEmail);
    if (!res.ok) {
      this.setAuthError(res.error || this.i18n.t('auth.errOtpResendFailed'));
      return;
    }
    this.infoMsg.set(this.i18n.t('auth.msgOtpResent', { email: targetEmail }));
  }

  async submitOtp(): Promise<void> {
    this.errorMsg.set('');
    const targetEmail = this.otpEmail.trim();
    if (!targetEmail) {
      this.setAuthError(this.i18n.t('auth.errOtpEmailRequired'));
      return;
    }
    const code = this.otpDigits.join('');
    if (code.length < 6) {
      this.setAuthError(this.i18n.t('auth.errOtpCodeLen'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.verifyContractorOtp(targetEmail, code);
      if (!res.ok) {
        this.setAuthError(res.error || this.i18n.t('auth.errOtpFailed'));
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
      this.setAuthError(this.i18n.t('auth.errValidEmail'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.requestPasswordReset(this.resetEmail);
      if (!res.ok) {
        this.setAuthError(res.error || this.i18n.t('auth.errResetLocate'));
        return;
      }
      this.resetCodeSent.set(true);
      this.resetOtpVerified.set(false);
      this.resetOtp = '';
      this.resetNewPw = '';
      this.resetConfirmPw = '';
      this.infoMsg.set(this.i18n.t('auth.msgResetSent', { email: this.resetEmail }));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async verifyResetCode(): Promise<void> {
    this.errorMsg.set('');
    this.infoMsg.set('');
    if (this.resetOtp.trim().length !== 6) {
      this.setAuthError(this.i18n.t('auth.errOtpCodeLen'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.verifyPasswordReset(this.resetEmail, this.resetOtp);
      if (!res.ok) {
        this.setAuthError(res.error || this.i18n.t('auth.errResetVerify'));
        return;
      }
      this.resetOtpVerified.set(true);
      this.infoMsg.set(this.i18n.t('auth.msgResetVerified'));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async completeReset(): Promise<void> {
    this.errorMsg.set('');
    if (!this.resetOtpVerified()) {
      this.setAuthError(this.i18n.t('auth.errResetVerifyFirst'));
      return;
    }
    if (this.resetNewPw !== this.resetConfirmPw) {
      this.setAuthError(this.i18n.t('auth.errResetMismatch'));
      return;
    }

    if (this.resetNewPw.trim().length < 8) {
      this.setAuthError(this.i18n.t('auth.errResetLen'));
      return;
    }

    this.isSubmitting.set(true);
    try {
      const res = await this.authService.completePasswordReset(this.resetEmail, this.resetOtp, this.resetNewPw);
      if (!res.ok) {
        this.setAuthError(res.error || this.i18n.t('auth.errPwUpdate'));
        return;
      }
      this.loginEmail = this.resetEmail;
      this.resetCodeSent.set(false);
      this.resetOtpVerified.set(false);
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
        this.setAuthError(res.error || this.i18n.t('auth.errPwUpdate'));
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
      this.setAuthError(this.i18n.t('auth.errInvitePwLen'));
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
        this.setAuthError(res.error || this.i18n.t('auth.errInviteAccept'));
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
