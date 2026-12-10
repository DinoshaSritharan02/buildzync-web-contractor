import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { MOCK_PROJECTS_LIST } from '../../../../../testing/fixtures/active-project.fixture';
import { MOCK_PROJECT_DOCUMENTS } from '../../../../../testing/fixtures/document.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { AuthUser, UserRole } from '../../../../core/auth/auth.models';
import { DocumentService } from '../../../../shared/services/document.service';
import { SupervisorDrawingsComponent } from './supervisor-drawings';

describe('SupervisorDrawingsComponent (M6-06)', () => {
  let component: SupervisorDrawingsComponent;
  let fixture: ComponentFixture<SupervisorDrawingsComponent>;
  let docService: DocumentService;
  let authContext: AuthContextService;

  const mockSupervisorUser: AuthUser = {
    id: 'usr-sup-001',
    email: 'supervisor@buildzync.lk',
    fullName: 'Sunil Silva (Site Supervisor)',
    role: UserRole.SiteSupervisor,
    organisationId: 'org-cont-001',
    organisationName: 'PrimeBuild Construction Ltd',
    assignedProjectIds: ['proj-active-001'],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SupervisorDrawingsComponent],
      providers: [DocumentService, AuthContextService, provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(SupervisorDrawingsComponent);
    component = fixture.componentInstance;
    docService = TestBed.inject(DocumentService);
    authContext = TestBed.inject(AuthContextService);

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST);
    docService.hydrateForTesting(MOCK_PROJECT_DOCUMENTS);
    authContext.setUser(mockSupervisorUser);
    fixture.detectChanges();
  });

  it('renders standalone header, site selector and privacy safeguard banner', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Site Drawings & Technical Sheets (Read-Only)');
    expect(el.textContent).toContain('Rates & Commercials Redacted');
    expect(el.querySelector('select')).toBeTruthy();
  });

  it('strictly displays only technical drawings and redacts commercial documents', () => {
    const drawings = component.drawingsList();
    expect(drawings.length).toBeGreaterThan(0);

    const categories = drawings.map((d) => d.category);
    expect(categories).not.toContain('QS / BOQ');
    expect(categories).not.toContain('Contracts');
    expect(categories.every((c) => ['Architectural', 'Structural', 'MEP'].includes(c))).toBe(true);

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('BOQ Structural Concrete');
    expect(el.textContent).not.toContain('CIDA Building Construction Agreement');
  });

  it('filters drawings by discipline filter buttons', () => {
    component.disciplineFilter.set('Structural');
    fixture.detectChanges();

    const filtered = component.filteredDrawings();
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((d) => d.category === 'Structural')).toBe(true);
  });

  it('filters drawings by text search', () => {
    component.searchTerm.set('Rebar');
    fixture.detectChanges();

    const filtered = component.filteredDrawings();
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((d) => d.title.toLowerCase().includes('rebar') || d.revisions.some((r) => r.fileName.toLowerCase().includes('rebar')))).toBe(true);
  });

  it('supports embedded mode with lockedProjectId and hides standalone page header', () => {
    fixture.componentRef.setInput('lockedProjectId', 'proj-active-001');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('Site Drawings & Technical Sheets (Read-Only)');
    expect(el.querySelector('.bz-page-head')).toBeNull();
  });

  it('opens preview modal when View Sheet is clicked and closes it', () => {
    const doc = component.filteredDrawings()[0];
    const rev = doc.revisions[0];

    component.previewSheet(doc.title, rev);
    fixture.detectChanges();

    expect(component.previewItem()).toBeTruthy();
    expect(component.previewItem()?.file).toBe(rev.fileName);

    component.closePreview();
    fixture.detectChanges();
    expect(component.previewItem()).toBeNull();
  });

  it('enforces read-only invariant: no upload, tech check, publish, or withdraw buttons exist', () => {
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')).map(
      (b: any) => b.textContent?.trim(),
    );

    expect(buttons).not.toContain('Upload New Document');
    expect(buttons).not.toContain('Publish to Owner');
    expect(buttons).not.toContain('Withdraw');
    expect(buttons.some((b: any) => b?.includes('Tech Check'))).toBe(false);
  });
});
