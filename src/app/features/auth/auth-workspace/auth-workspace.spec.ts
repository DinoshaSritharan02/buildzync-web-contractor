import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { AuthWorkspaceComponent } from './auth-workspace';
import { AuthService } from '../../../core/auth/auth.service';
import { AuthContextService, IS_DEV_MODE } from '../../../core/auth/auth-context.service';
import { UserRole } from '../../../core/auth/auth.models';

describe('AuthWorkspaceComponent', () => {
  let component: AuthWorkspaceComponent;
  let fixture: ComponentFixture<AuthWorkspaceComponent>;
  let authService: AuthService;
  let authContext: AuthContextService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AuthWorkspaceComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        AuthService,
        AuthContextService,
        { provide: IS_DEV_MODE, useValue: true },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AuthWorkspaceComponent);
    component = fixture.componentInstance;
    authService = TestBed.inject(AuthService);
    authContext = TestBed.inject(AuthContextService);
    router = TestBed.inject(Router);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create the AuthWorkspaceComponent', () => {
    expect(component).toBeTruthy();
    expect(component.mode()).toBe('signin');
  });

  describe('Sign-In View (CON-SCR-002)', () => {
    it('should show error when signing in with invalid email', async () => {
      component.loginEmail = 'invalid-email';
      component.loginPassword = 'somepassword';
      await component.submitSignIn();
      expect(component.errorMsg()).toBe('Enter a valid work email address.');
    });

    it('should show error when signing in with empty password', async () => {
      component.loginEmail = 'nimal.perera@apexbuild.lk';
      component.loginPassword = '';
      await component.submitSignIn();
      expect(component.errorMsg()).toBe('Enter your workspace password.');
    });

    it('should sign in successfully with valid credentials and redirect', async () => {
      const navigateSpy = vi.spyOn(router, 'navigateByUrl');
      component.loginEmail = 'nimal.perera@apexbuild.lk';
      component.loginPassword = 'demo-password';
      await component.submitSignIn();
      expect(component.errorMsg()).toBe('');
      expect(navigateSpy).toHaveBeenCalledWith('/contractor/dashboard');
      expect(authContext.isAuthenticated()).toBe(true);
    });

    it('should transition to OTP mode when user account requires OTP', async () => {
      component.loginEmail = 'pending@company.lk';
      component.loginPassword = 'demo-password';
      await component.submitSignIn();
      expect(component.mode()).toBe('otp');
      expect(component.infoMsg()).toContain('requires OTP');
    });

    it('should transition to forcePasswordChange mode when temp password is used', async () => {
      component.loginEmail = 'firstlogin@company.lk';
      component.loginPassword = 'demo-password';
      await component.submitSignIn();
      expect(component.mode()).toBe('forcePasswordChange');
      expect(component.infoMsg()).toContain('Temporary password');
    });
  });

  describe('Registration View (CON-SCR-003)', () => {
    beforeEach(() => {
      component.switchMode('register');
      fixture.detectChanges();
    });

    it('should validate required fields on registration', async () => {
      component.regName = '';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Enter your full legal name.');

      component.regName = 'Eng. Chamara Fernando';
      component.regEmail = 'invalid-email';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Enter a valid corporate email address.');

      component.regEmail = 'chamara@lankabuild.lk';
      component.regLegalName = '';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Enter your contracting firm or company name.');
    });

    it('should validate password length and password match', async () => {
      component.regName = 'Eng. Chamara Fernando';
      component.regEmail = 'chamara@lankabuild.lk';
      component.regLegalName = 'Lanka Precision Builders';
      component.regPassword = '123';
      component.regConfirmPassword = '123';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Create a password of at least 6 characters.');

      component.regPassword = 'password123';
      component.regConfirmPassword = 'mismatchPassword';
      await component.submitRegister();
      expect(component.errorMsg()).toBe('Password and Confirm Password do not match.');
    });

    it('should submit registration and transition to OTP verification mode', async () => {
      component.regName = 'Eng. Chamara Fernando';
      component.regEmail = 'chamara@lankabuild.lk';
      component.regLegalName = 'Lanka Precision Builders';
      component.regDistrict = 'Colombo';
      component.regPassword = 'securepassword';
      component.regConfirmPassword = 'securepassword';
      await component.submitRegister();
      expect(component.mode()).toBe('otp');
      expect(component.otpEmail).toBe('chamara@lankabuild.lk');
      expect(component.infoMsg()).toContain('Verification code dispatched');
    });
  });

  describe('Email OTP Verification View (CON-SCR-004)', () => {
    beforeEach(() => {
      component.switchMode('otp');
      component.otpEmail = 'chamara@lankabuild.lk';
      fixture.detectChanges();
    });

    it('should auto-fill demo OTP code 123456', () => {
      component.fillDemoOtp();
      expect(component.otpDigits.join('')).toBe('123456');
    });

    it('should handle paste of full 6-digit OTP code', () => {
      const pasteEvent = {
        clipboardData: {
          getData: () => '654321',
        },
        preventDefault: vi.fn(),
        currentTarget: null,
      } as unknown as ClipboardEvent;

      component.onOtpPaste(pasteEvent);
      expect(component.otpDigits).toEqual(['6', '5', '4', '3', '2', '1']);
    });

    it('should reject incomplete OTP submission', async () => {
      component.otpDigits = ['1', '2', '3', '', '', ''];
      await component.submitOtp();
      expect(component.errorMsg()).toBe('Please enter all 6 digits of your verification code.');
    });

    it('should verify OTP and redirect on valid 6-digit code', async () => {
      const navigateSpy = vi.spyOn(router, 'navigateByUrl');
      component.otpDigits = ['1', '2', '3', '4', '5', '6'];
      await component.submitOtp();
      expect(navigateSpy).toHaveBeenCalledWith('/contractor/dashboard');
      expect(authContext.isAuthenticated()).toBe(true);
    });
  });

  describe('Password Recovery & Reset (CON-SCR-005)', () => {
    beforeEach(() => {
      component.switchMode('reset');
      fixture.detectChanges();
    });

    it('should validate email and send recovery code', async () => {
      component.resetEmail = 'invalid';
      await component.sendResetCode();
      expect(component.errorMsg()).toBe('Enter a valid work email address.');

      component.resetEmail = 'nimal.perera@apexbuild.lk';
      await component.sendResetCode();
      expect(component.resetCodeSent()).toBe(true);
      expect(component.infoMsg()).toContain('6-digit recovery code sent');
    });

    it('should validate passwords matching and min length on reset completion', async () => {
      component.resetEmail = 'nimal.perera@apexbuild.lk';
      component.resetOtp = '123456';
      component.resetNewPw = 'pass1';
      component.resetConfirmPw = 'pass2';
      await component.completeReset();
      expect(component.errorMsg()).toBe('New password and confirmation do not match.');

      component.resetNewPw = '123';
      component.resetConfirmPw = '123';
      await component.completeReset();
      expect(component.errorMsg()).toBe('New password must be at least 6 characters.');
    });

    it('should complete reset and transition back to signin mode', async () => {
      component.resetEmail = 'nimal.perera@apexbuild.lk';
      component.resetOtp = '123456';
      component.resetNewPw = 'newpassword123';
      component.resetConfirmPw = 'newpassword123';
      await component.completeReset();
      expect(component.mode()).toBe('signin');
      expect(component.infoMsg()).toContain('Password updated cleanly');
    });
  });

  describe('Mandatory Password Change (CON-SCR-006)', () => {
    beforeEach(() => {
      component.mode.set('forcePasswordChange');
      component.pendingForceChangeUserId.set('usr-firstlogin-01');
      fixture.detectChanges();
    });

    it('should require minimum 8 characters and matching passwords', async () => {
      component.forceNewPw = 'short';
      component.forceConfirmPw = 'short';
      await component.submitForcePasswordChange();
      expect(component.errorMsg()).toBe('New password must be at least 8 characters.');

      component.forceNewPw = 'validPassword8';
      component.forceConfirmPw = 'mismatched8';
      await component.submitForcePasswordChange();
      expect(component.errorMsg()).toBe('New password and confirmation do not match.');
    });

    it('should activate account and redirect to supervisor projects', async () => {
      const navigateSpy = vi.spyOn(router, 'navigateByUrl');
      component.forceNewPw = 'newSuperSecurePass8';
      component.forceConfirmPw = 'newSuperSecurePass8';
      await component.submitForcePasswordChange();
      expect(navigateSpy).toHaveBeenCalledWith('/contractor/projects');
    });
  });

  describe('Staff Invitation Token Onboarding (CON-SCR-007)', () => {
    it('should handle valid staff invitation token and activate account', async () => {
      const navigateSpy = vi.spyOn(router, 'navigateByUrl');
      component.inviteToken.set('inv_tharindu_site_lead');
      const inv = authService.getStaffInviteByToken('inv_tharindu_site_lead');
      component.loadedInvite.set(inv);
      component.inviteFullName = 'Tharindu Silva';
      component.invitePassword = 'secureStaffPassword';
      await component.acceptInvite();

      expect(navigateSpy).toHaveBeenCalledWith('/contractor/projects');
      expect(authContext.currentUser()?.role).toBe(UserRole.SiteSupervisor);
    });

    it('should reject invalid or missing password for invitation', async () => {
      component.inviteToken.set('inv_tharindu_site_lead');
      component.loadedInvite.set(authService.getStaffInviteByToken('inv_tharindu_site_lead'));
      component.invitePassword = '123';
      await component.acceptInvite();
      expect(component.errorMsg()).toBe('Create a password of at least 6 characters.');
    });
  });

  describe('Google OAuth Integration', () => {
    it('should open Google picker and sign in with selected account', async () => {
      const navigateSpy = vi.spyOn(router, 'navigateByUrl');
      component.openGooglePicker('signin');
      expect(component.googlePickerMode()).toBe('signin');

      await component.selectGoogleAccount('nimal.perera@apexbuild.lk', 'Eng. Nimal Perera');
      expect(component.googlePickerMode()).toBeNull();
      expect(navigateSpy).toHaveBeenCalledWith('/contractor/dashboard');
      expect(authContext.isAuthenticated()).toBe(true);
    });
  });

  describe('1-Click Demo Persona Switcher', () => {
    it('should switch demo personas cleanly in development mode', () => {
      const navigateSpy = vi.spyOn(router, 'navigateByUrl');
      component.quickDemo('usr_sup_tharindu');
      expect(authContext.isSupervisor()).toBe(true);
      expect(navigateSpy).toHaveBeenCalledWith('/supervisor/dashboard');

      component.quickDemo('usr_pm_nimal');
      expect(authContext.isPM()).toBe(true);
      expect(navigateSpy).toHaveBeenCalledWith('/contractor/dashboard');
    });
  });
});
