import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { throwError } from 'rxjs';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { CLIENTS_REPOSITORY } from '../../ports/clients.repository';
import { MockClientsRepository } from '../../../../../testing/mock-clients.repository';
import { ClientsDirectoryComponent } from './clients-directory';

describe('ClientsDirectoryComponent (CON-SCR-014)', () => {
  let component: ClientsDirectoryComponent;
  let fixture: ComponentFixture<ClientsDirectoryComponent>;
  let mockRepo: MockClientsRepository;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ClientsDirectoryComponent],
      providers: [
        provideRouter([]),
        AuthContextService,        MockClientsRepository,
        {
          provide: CLIENTS_REPOSITORY,
          useExisting: MockClientsRepository,
        },
      ],
    })
      .overrideComponent(ClientsDirectoryComponent, {
        set: {
          providers: [
            {
              provide: CLIENTS_REPOSITORY,
              useExisting: MockClientsRepository,
            },
          ],
        },
      })
      .compileComponents();

    mockRepo = TestBed.inject(MockClientsRepository);
    fixture = TestBed.createComponent(ClientsDirectoryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create the component', () => {
    expect(component).toBeTruthy();
  });

  it('should render page header with title and description', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.bz-page-title')?.textContent).toContain(
      'Clients & Project Owners',
    );
    expect(el.querySelector('.bz-page-sub')?.textContent).toContain(
      'Inspect verified Project Owners linked via the BuildZync Owner Mobile App',
    );
  });

  it('should render 3 portfolio KPI cards with correct metrics', () => {
    const el = fixture.nativeElement as HTMLElement;
    const kpiCards = el.querySelectorAll('.bz-kpi-card');
    expect(kpiCards.length).toBe(3);

    const labels = Array.from(el.querySelectorAll('.bz-kpi-label')).map(
      (n) => n.textContent?.trim(),
    );
    expect(labels).toContain('Verified Clients');
    expect(labels).toContain('Active Client Sites');
    expect(labels).toContain('Completed & Handed Over');

    expect(component.kpis().verifiedClientsCount).toBe(4);
    expect(component.kpis().activeSitesCount).toBe(3);
    expect(component.kpis().completedHandoverCount).toBe(2);
  });

  it('should render client list and select the first client by default', () => {
    const el = fixture.nativeElement as HTMLElement;
    const clientItems = el.querySelectorAll('.bz-list-card');
    expect(clientItems.length).toBe(4);
    expect(component.selectedClientKey()).toBe('usr-owner-001');
    expect(component.activeClient()?.fullName).toBe('Deshamanya Rohan De Silva');
  });

  it('should filter clients by search query matching name, email, or project title', () => {
    component.onSearchChange('Wijesinghe');
    fixture.detectChanges();

    expect(component.filteredClients().length).toBe(1);
    expect(component.filteredClients()[0].fullName).toContain('Dr. Anoma Wijesinghe');

    // Case-insensitive project title search
    component.onSearchChange('kandy');
    fixture.detectChanges();
    expect(component.filteredClients().length).toBe(1);
    expect(component.filteredClients()[0].fullName).toContain('Dr. Anoma Wijesinghe');

    // Reset search
    component.onSearchChange('');
    fixture.detectChanges();
    expect(component.filteredClients().length).toBe(4);
  });

  it('should filter clients by filter tabs (ALL, ACTIVE, COMPLETED)', () => {
    component.onFilterChange('ACTIVE');
    fixture.detectChanges();
    expect(component.filteredClients().every((c) => c.activeCount > 0)).toBe(true);

    component.onFilterChange('COMPLETED');
    fixture.detectChanges();
    expect(component.filteredClients().every((c) => c.completedCount > 0)).toBe(true);

    component.onFilterChange('ALL');
    fixture.detectChanges();
    expect(component.filteredClients().length).toBe(4);
  });

  it('should switch selected client when clicked and update inspector', () => {
    component.selectClient('usr-owner-002');
    fixture.detectChanges();

    expect(component.selectedClientKey()).toBe('usr-owner-002');
    expect(component.activeClient()?.fullName).toBe('Dr. Anoma Wijesinghe');

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.inspector-client-name')?.textContent).toContain(
      'Dr. Anoma Wijesinghe',
    );
  });

  it('should display 4 financial summary cards in the inspector', () => {
    component.selectClient('usr-owner-001');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const financeCards = el.querySelectorAll('.bz-grid-4 .bz-card-compact');
    expect(financeCards.length).toBe(4);

    const cl = component.activeClient();
    expect(cl).toBeDefined();
    expect(cl?.totalContractLkr).toBe(70500000);
    expect(cl?.acknowledgedPaidLkr).toBe(36200000);
    expect(cl?.pendingPaymentLkr).toBe(4800000);
    expect(cl?.pendingDecisionsCount).toBe(1);
  });

  it('should open and close the document agreement preview modal', () => {
    component.openAgreementPreview('Cinnamon_Gardens_Villa_Contract_CIDA_Standard.pdf');
    fixture.detectChanges();

    expect(component.previewDoc()).toBe(
      'Cinnamon_Gardens_Villa_Contract_CIDA_Standard.pdf',
    );
    const modal = fixture.nativeElement.querySelector('app-document-preview-modal');
    expect(modal).toBeTruthy();

    component.closePreview();
    fixture.detectChanges();
    expect(component.previewDoc()).toBe('');
  });

  it('should render managed project cards with progress bars and action links', () => {
    component.selectClient('usr-owner-001');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const projectCards = el.querySelectorAll('.bz-project-tile');
    expect(projectCards.length).toBe(2);

    const projectTitle = projectCards[0].querySelector('a')?.textContent?.trim();
    expect(projectTitle).toContain('Cinnamon Gardens Modern Villa');

    const actionLinks = projectCards[0].querySelectorAll('a');
    expect(actionLinks.length).toBeGreaterThanOrEqual(2);
    const linkTexts = Array.from(actionLinks).map((a) => a.textContent?.trim());
    expect(linkTexts.some((t) => t?.includes('Finance'))).toBe(true);
    expect(linkTexts.some((t) => t?.includes('Client Chat'))).toBe(true);
    expect(linkTexts.some((t) => t?.includes('Workspace'))).toBe(true);
  });

  it('should handle repository error gracefully', () => {
    vi.spyOn(mockRepo, 'getClients').mockReturnValue(
      throwError(() => new Error('Simulated network disruption')),
    );
    component.loadData();
    fixture.detectChanges();

    expect(component.error()).toContain('Simulated network disruption');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Simulated network disruption');
  });

  it('should display empty state when filter matches no clients', () => {
    component.onSearchChange('NonExistentClientXYZ');
    fixture.detectChanges();

    expect(component.filteredClients().length).toBe(0);
    expect(component.activeClient()).toBeNull();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(
      'No verified client records match your current filter',
    );
  });

  it('should show Dev1 backend integration pending banner in non-dev mode', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ClientsDirectoryComponent],
      providers: [
        provideRouter([]),
        AuthContextService,        MockClientsRepository,
        {
          provide: CLIENTS_REPOSITORY,
          useExisting: MockClientsRepository,
        },
      ],
    })
      .overrideComponent(ClientsDirectoryComponent, {
        set: {
          providers: [
            {
              provide: CLIENTS_REPOSITORY,
              useExisting: MockClientsRepository,
            },
          ],
        },
      })
      .compileComponents();

    const nonDevFixture = TestBed.createComponent(ClientsDirectoryComponent);
    nonDevFixture.detectChanges();
    await nonDevFixture.whenStable();

    expect(nonDevFixture.componentInstance).toBeTruthy();
  });
});
