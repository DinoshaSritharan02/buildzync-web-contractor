import { MOCK_PROJECT_DOCUMENTS } from '../../../testing/fixtures/document.fixture';
import { TestBed } from '@angular/core/testing';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { AuthUser, UserRole } from '../../core/auth/auth.models';
import { DocumentService } from './document.service';

describe('DocumentService (M6-06)', () => {
  let service: DocumentService;
  let authContext: AuthContextService;

  const mockPmUser: AuthUser = {
    id: 'usr-pm-001',
    email: 'pm@buildzync.lk',
    fullName: 'Kamal Perera (PM)',
    role: UserRole.ContractorPM,
    organisationId: 'org-cont-001',
    organisationName: 'PrimeBuild Construction Ltd',
    assignedProjectIds: ['proj-active-001', 'proj-active-002'],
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

  const mockEngineerUser: AuthUser = {
    id: 'usr-eng-001',
    email: 'engineer@buildzync.lk',
    fullName: 'Anura Kumara (Site Engineer)',
    role: UserRole.SiteEngineer,
    organisationId: 'org-cont-001',
    organisationName: 'PrimeBuild Construction Ltd',
    assignedProjectIds: ['proj-active-001'],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [DocumentService, AuthContextService],
    });
    service = TestBed.inject(DocumentService);
    authContext = TestBed.inject(AuthContextService);
    service.hydrateForTesting(MOCK_PROJECT_DOCUMENTS);
  });

  describe('Document Library Queries and KPI Counters', () => {
    it('returns all documents for a given project', () => {
      const docs = service.getDocumentsByProject('proj-active-001');
      expect(docs.length).toBeGreaterThan(0);
      expect(docs.every((d) => d.projectId === 'proj-active-001')).toBe(true);
    });

    it('calculates KPIs correctly from active document state', () => {
      expect(service.totalDocsCount()).toBeGreaterThan(0);
      expect(service.totalRevisionsCount()).toBeGreaterThan(0);
      expect(service.publishedDocsCount()).toBeGreaterThan(0);
      expect(service.internalOnlyCount()).toBeGreaterThanOrEqual(0);
      expect(service.ownerAckCount()).toBeGreaterThan(0);
    });

    it('redacts commercial documents and unapproved revisions for Site Supervisor', () => {
      authContext.setUser(mockSupervisorUser);
      const supervisorDocs = service.getPublishedDrawingsForSupervisor('proj-active-001');

      // Must NOT contain QS / BOQ or Contracts
      const categories = supervisorDocs.map((d) => d.category);
      expect(categories).not.toContain('QS / BOQ');
      expect(categories).not.toContain('Contracts');

      // Must only contain Architectural, Structural, MEP
      expect(
        supervisorDocs.every((d) =>
          ['Architectural', 'Structural', 'MEP'].includes(d.category),
        ),
      ).toBe(true);

      // Must only contain published, non-withdrawn revisions
      for (const d of supervisorDocs) {
        expect(d.revisions.length).toBeGreaterThan(0);
        for (const r of d.revisions) {
          expect(r.isPublishedToOwner).toBe(true);
          expect(r.isWithdrawn).toBe(false);
        }
      }
    });
  });

  describe('Document Creation & Revision Upload (PM Authority)', () => {
    beforeEach(() => {
      authContext.setUser(mockPmUser);
    });

    it('allows Contractor PM to register a new drawing set with valid file', () => {
      const res = service.uploadDocumentRevision({
        projectId: 'proj-active-001',
        title: 'Roof Truss & Drainage Layout',
        category: 'Structural',
        revision: 'v1.0',
        fileName: 'Roof-Truss-Layout-v1.0.pdf',
        fileSizeBytes: 4200000,
        publishImmediately: false,
        requiresAcknowledgement: true,
      });

      expect(res.ok).toBe(true);
      expect(res.data).toBeDefined();
      expect(res.data?.title).toBe('Roof Truss & Drainage Layout');
      expect(res.data?.revisions.length).toBe(1);
      expect(res.data?.revisions[0].revision).toBe('v1.0');
      expect(res.data?.revisions[0].isPublishedToOwner).toBe(false);
      expect(res.data?.revisions[0].isTechnicallyVerified).toBe(false);
    });

    it('allows Contractor PM to upload a next revision to an existing document and supersedes older revisions', () => {
      const existingDoc = service.getDocumentById('doc-002');
      expect(existingDoc).toBeDefined();

      const res = service.uploadDocumentRevision({
        projectId: 'proj-active-001',
        docId: 'doc-002',
        title: existingDoc!.title,
        category: existingDoc!.category,
        revision: 'v2.0',
        fileName: 'Hillside-Column-Rebar-v2.0.pdf',
        fileSizeBytes: 5800000,
        publishImmediately: true,
        requiresAcknowledgement: true,
      });

      expect(res.ok).toBe(true);
      const updated = service.getDocumentById('doc-002');
      expect(updated?.revisions.length).toBe(2);

      const latestRev = updated?.revisions.find((r) => r.revision === 'v2.0');
      const olderRev = updated?.revisions.find((r) => r.revision === 'v1.0');

      expect(latestRev?.isPublishedToOwner).toBe(true);
      expect(latestRev?.isSuperseded).toBe(false);
      expect(olderRev?.isSuperseded).toBe(true);
    });

    it('rejects duplicate revision code on the same document', () => {
      const res = service.uploadDocumentRevision({
        projectId: 'proj-active-001',
        docId: 'doc-001',
        title: 'Architectural Ground Floor Layout Plan',
        category: 'Architectural',
        revision: 'v2.1', // already exists
        fileName: 'Hillside-Ground-Floor-duplicate.pdf',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('already exists');
    });

    it('rejects unsupported file extensions', () => {
      const res = service.uploadDocumentRevision({
        projectId: 'proj-active-001',
        title: 'Script File Attempt',
        category: 'Architectural',
        revision: 'v1.0',
        fileName: 'blueprint.exe',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Unsupported file format');
    });

    it('rejects files exceeding 25 MB size limit', () => {
      const res = service.uploadDocumentRevision({
        projectId: 'proj-active-001',
        title: 'Huge Model File',
        category: 'Architectural',
        revision: 'v1.0',
        fileName: 'large-model.dwg',
        fileSizeBytes: 26 * 1024 * 1024, // 26 MB
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('exceeds the 25 MB limit');
    });
  });

  describe('Role-Based Governance Invariants', () => {
    it('strictly forbids Site Supervisor from uploading drawings or revisions', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.uploadDocumentRevision({
        projectId: 'proj-active-001',
        title: 'Supervisor Upload Attempt',
        category: 'Architectural',
        revision: 'v1.0',
        fileName: 'unauthorized.pdf',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Site Supervisors and Site Engineers cannot');
    });

    it('strictly forbids Site Engineer from uploading drawings or revisions', () => {
      authContext.setUser(mockEngineerUser);

      const res = service.uploadDocumentRevision({
        projectId: 'proj-active-001',
        title: 'Engineer Upload Attempt',
        category: 'Architectural',
        revision: 'v1.0',
        fileName: 'engineer-upload.pdf',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Site Supervisors and Site Engineers cannot');
    });

    it('strictly forbids Site Supervisor from executing technical verification check', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.technicalCheckRevision({
        docId: 'doc-003',
        revisionId: 'rev-003-10',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Only Contractor Project Managers');
    });

    it('strictly forbids Site Supervisor from publishing drawing revisions to Owner', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.publishRevisionToOwner({
        docId: 'doc-003',
        revisionId: 'rev-003-10',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Only Contractor Project Managers hold publication authority');
    });

    it('strictly forbids Site Supervisor from withdrawing revisions', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.withdrawRevision({
        docId: 'doc-001',
        revisionId: 'rev-001-21',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Only Contractor Project Managers hold document withdrawal authority');
    });
  });

  describe('Technical Verification Workflow', () => {
    beforeEach(() => {
      authContext.setUser(mockPmUser);
    });

    it('allows Contractor PM to perform technical check on draft revision', () => {
      const res = service.technicalCheckRevision({
        docId: 'doc-003',
        revisionId: 'rev-003-10',
        outcome: 'Verified against IEE Wiring Regulations 18th Ed.',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.isTechnicallyVerified).toBe(true);
      expect(res.data?.techReviewerName).toBe('Kamal Perera (PM)');
      expect(res.data?.techReviewOutcome).toContain('IEE Wiring Regulations');
    });

    it('prevents technical verification on an already withdrawn revision', () => {
      const res = service.technicalCheckRevision({
        docId: 'doc-006',
        revisionId: 'rev-006-10',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('withdrawn revision');
    });
  });

  describe('Publication to Owner & Superseding Workflow', () => {
    beforeEach(() => {
      authContext.setUser(mockPmUser);
    });

    it('allows PM to publish an unpublished revision and marks it visible', () => {
      const res = service.publishRevisionToOwner({
        docId: 'doc-003',
        revisionId: 'rev-003-10',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.isPublishedToOwner).toBe(true);
      expect(res.data?.publishedAt).toBeTruthy();
      expect(res.data?.publishedByName).toBe('Kamal Perera (PM)');
    });

    it('rejects publishing a revision that is already published', () => {
      const res = service.publishRevisionToOwner({
        docId: 'doc-001',
        revisionId: 'rev-001-21',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('already published');
    });

    it('rejects publishing a withdrawn revision', () => {
      const res = service.publishRevisionToOwner({
        docId: 'doc-006',
        revisionId: 'rev-006-10',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('withdrawn revision');
    });
  });

  describe('Document Withdrawal Workflow', () => {
    beforeEach(() => {
      authContext.setUser(mockPmUser);
    });

    it('allows PM to withdraw an active drawing revision with reason', () => {
      const res = service.withdrawRevision({
        docId: 'doc-002',
        revisionId: 'rev-002-10',
        reason: 'Structural engineer re-issuing footing design with increased reinforcement.',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.isWithdrawn).toBe(true);
      expect(res.data?.withdrawnAt).toBeTruthy();
      expect(res.data?.withdrawalReason).toContain('increased reinforcement');

      // Verify audit history preserved
      const doc = service.getDocumentById('doc-002');
      expect(doc?.revisions.some((r) => r.id === 'rev-002-10' && r.isWithdrawn)).toBe(true);
    });

    it('rejects withdrawing a revision that is already withdrawn', () => {
      const res = service.withdrawRevision({
        docId: 'doc-006',
        revisionId: 'rev-006-10',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('already marked as withdrawn');
    });
  });

  describe('Drawing Clarifications & Markup Notes', () => {
    it('allows team members to post revision-specific clarification notes', () => {
      authContext.setUser(mockPmUser);

      const res = service.postClarificationNote({
        docId: 'doc-001',
        revision: 'v2.1',
        text: 'Site measurement confirmed on Grid B-4.',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.text).toBe('Site measurement confirmed on Grid B-4.');
      expect(res.data?.revision).toBe('v2.1');
      expect(res.data?.authorRole).toBe(UserRole.ContractorPM);

      const doc = service.getDocumentById('doc-001');
      expect(doc?.comments.some((c) => c.text === 'Site measurement confirmed on Grid B-4.')).toBe(true);
    });

    it('rejects empty clarification note text', () => {
      authContext.setUser(mockPmUser);

      const res = service.postClarificationNote({
        docId: 'doc-001',
        revision: 'v2.1',
        text: '   ',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('cannot be blank');
    });
  });

  describe('Owner Sign-Off Acknowledgment Mock Helper', () => {
    it('records Owner sign-off on published drawings requiring acknowledgment', () => {
      const res = service.mockOwnerAcknowledgeRevision('doc-002', 'rev-002-10');
      expect(res.ok).toBe(true);
      expect(res.data?.isAcknowledgedByOwner).toBe(true);
      expect(res.data?.acknowledgedAt).toBeTruthy();
    });
  });
});
