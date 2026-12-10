import { MOCK_PROJECT_DOCUMENTS } from '../../../../../testing/fixtures/document.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { AuthUser, UserRole } from '../../../../core/auth/auth.models';
import { DocumentService } from '../../../../shared/services/document.service';
import { DocumentsDrawingsTabComponent } from './documents-drawings-tab';

describe('DocumentsDrawingsTabComponent (M6-06)', () => {
  let component: DocumentsDrawingsTabComponent;
  let fixture: ComponentFixture<DocumentsDrawingsTabComponent>;
  let docService: DocumentService;
  let authContext: AuthContextService;

  const mockPmUser: AuthUser = {
    id: 'usr-pm-001',
    email: 'pm@buildzync.lk',
    fullName: 'Kamal Perera (PM)',
    role: UserRole.ContractorPM,
    organisationId: 'org-cont-001',
    organisationName: 'PrimeBuild Construction Ltd',
    assignedProjectIds: ['proj-active-001'],
  };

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
      imports: [DocumentsDrawingsTabComponent],
      providers: [DocumentService, AuthContextService],
    }).compileComponents();

    fixture = TestBed.createComponent(DocumentsDrawingsTabComponent);
    component = fixture.componentInstance;
    docService = TestBed.inject(DocumentService);
    authContext = TestBed.inject(AuthContextService);

    docService.hydrateForTesting(MOCK_PROJECT_DOCUMENTS);
    authContext.setUser(mockPmUser);
    fixture.componentRef.setInput('projectId', 'proj-active-001');
    fixture.detectChanges();
  });

  it('renders the top command header and 4 KPI metrics', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Drawings, Revisions & Document Control');
    expect(el.textContent).toContain('CONTROLLED DOC SETS');
    expect(el.textContent).toContain('PUBLISHED TO OWNER');
    expect(el.textContent).toContain('INTERNAL / TECH REVIEW');
    expect(el.textContent).toContain('OWNER SIGN-OFFS');
  });

  it('renders document register with seeded project documents', () => {
    const docs = component.filteredDocs();
    expect(docs.length).toBeGreaterThan(0);

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Architectural Ground Floor Layout Plan');
  });

  it('filters documents when discipline filter pill is clicked', () => {
    component.filterCategory.set('Structural');
    fixture.detectChanges();

    const filtered = component.filteredDocs();
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((d) => d.category === 'Structural')).toBe(true);

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Structural Column Rebar & Footing Schedule');
    expect(el.textContent).not.toContain('Architectural Ground Floor Layout Plan');
  });

  it('filters documents when search term is entered', () => {
    component.searchTerm.set('Rebar');
    fixture.detectChanges();

    const filtered = component.filteredDocs();
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((d) => d.title.toLowerCase().includes('rebar') || d.revisions.some((r) => r.fileName.toLowerCase().includes('rebar')))).toBe(true);
  });

  it('allows Contractor PM to see upload buttons', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Upload New Document');
  });

  it('hides upload and publication controls when viewed by Site Supervisor', () => {
    authContext.setUser(mockSupervisorUser);
    fixture.detectChanges();

    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')).map(
      (b: any) => b.textContent?.trim(),
    );
    expect(buttons).not.toContain('Upload New Document');
    expect(buttons).not.toContain('Publish to Owner');
    expect(buttons.some((b: any) => b?.includes('Tech Check'))).toBe(false);
    expect(buttons).not.toContain('Withdraw');
  });

  it('opens and closes the upload panel', () => {
    component.openNewDocumentForm();
    fixture.detectChanges();
    expect(component.showUploadPanel()).toBe(true);

    component.closeUploadPanel();
    fixture.detectChanges();
    expect(component.showUploadPanel()).toBe(false);
  });

  it('shows error if upload submitted without title or file', () => {
    component.openNewDocumentForm();
    component.formTitle.set('');
    component.formFileName.set('');
    component.submitUpload();
    fixture.detectChanges();

    expect(component.uploadError()).toContain('Document / Drawing Title is required');
  });

  it('signs off technical check on a revision', () => {
    const unverifiedDoc = component.projectDocs().find((d) => d.id === 'doc-003');
    expect(unverifiedDoc).toBeDefined();

    const rev = unverifiedDoc!.revisions[0];
    component.onTechCheck(unverifiedDoc!.id, rev.id);
    fixture.detectChanges();

    expect(component.actionSuccess()).toContain('Technical check signed off');
  });

  it('opens publication confirmation modal and successfully publishes to Owner', () => {
    const doc = component.projectDocs().find((d) => d.id === 'doc-003')!;
    const rev = doc.revisions[0];

    component.initiatePublish(doc, rev);
    fixture.detectChanges();

    expect(component.showPublishModal()).toBe(true);
    expect(component.targetPublish()?.rev.id).toBe(rev.id);

    component.confirmPublish();
    fixture.detectChanges();

    expect(component.showPublishModal()).toBe(false);
    expect(component.actionSuccess()).toContain('published to Owner');
  });

  it('opens withdrawal modal and requires reason before withdrawing', () => {
    const doc = component.projectDocs().find((d) => d.id === 'doc-001')!;
    const rev = doc.revisions.find((r) => r.isPublishedToOwner && !r.isWithdrawn)!;

    component.initiateWithdraw(doc, rev);
    fixture.detectChanges();

    expect(component.showWithdrawModal()).toBe(true);

    // Empty reason should fail
    component.withdrawReason.set('');
    component.confirmWithdraw();
    fixture.detectChanges();
    expect(component.actionError()).toContain('withdrawal reason must be specified');

    // Valid reason should succeed
    component.withdrawReason.set('Architect issued revised plan revision v2.2');
    component.confirmWithdraw();
    fixture.detectChanges();

    expect(component.showWithdrawModal()).toBe(false);
    expect(component.actionSuccess()).toContain('withdrawn from active circulation');
  });

  it('triggers preview modal for a document revision', () => {
    const doc = component.projectDocs()[0];
    const rev = doc.revisions[0];

    component.previewRevision(doc, rev);
    fixture.detectChanges();

    expect(component.previewItem()).toBeTruthy();
    expect(component.previewItem()?.file).toBe(rev.fileName);

    component.closePreview();
    fixture.detectChanges();
    expect(component.previewItem()).toBeNull();
  });

  it('allows posting clarification notes to a revision', () => {
    const doc = component.projectDocs()[0];
    component.selectDoc(doc.id);
    component.commentRevision.set(doc.revisions[0].revision);
    component.commentText.set('Test site clarification comment');

    component.postNote(doc.id);
    fixture.detectChanges();

    expect(component.actionSuccess()).toContain('Clarification note posted');
    expect(component.commentText()).toBe('');
  });
});
