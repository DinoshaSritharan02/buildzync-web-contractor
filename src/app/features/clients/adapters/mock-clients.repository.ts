import { Injectable, inject } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import {
  ClientFilterMode,
  ClientFinancialSummary,
  ClientsKpiSummary,
  ClientSummary,
} from '../models/clients.model';
import { IClientsRepository } from '../ports/clients.repository';

export const MOCK_CLIENT_SUMMARIES: ClientSummary[] = [
  {
    key: 'usr-owner-001',
    ownerUserId: 'usr-owner-001',
    fullName: 'Deshamanya Rohan De Silva',
    initials: 'RD',
    email: 'rohan.desilva@capitalholdings.lk',
    phone: '+94 77 234 5678',
    classification: 'Verified Project Owner (CIDA Client)',
    accountState: 'Active',
    preferredLocale: 'en',
    primaryDistrict: 'Colombo',
    activeCount: 1,
    completedCount: 1,
    totalContractLkr: 70500000,
    acknowledgedPaidLkr: 36200000,
    pendingPaymentLkr: 4800000,
    pendingDecisionsCount: 1,
    projects: [
      {
        id: 'proj-active-001',
        title: 'Cinnamon Gardens Modern Villa',
        category: 'Residential Luxury',
        district: 'Colombo',
        privateSiteAddress: 'No. 42/B, Ward Place, Colombo 07',
        sizeDescription: '4,200 sq.ft Two-Storey Luxury Build',
        status: 'Active',
        reportedProgressPercent: 45,
        acceptedProgressPercent: 40,
        originalContractLkr: 48500000,
        approvedContractLkr: 48500000,
        targetCompletionDate: '2027-04-30T00:00:00Z',
        coverImageUrl: 'assets/images/phase1/hero_slide_1.jpg',
        agreementDocumentName: 'Cinnamon_Gardens_Villa_Contract_CIDA_Standard.pdf',
      },
      {
        id: 'proj-past-001',
        title: 'Havelock City Luxury Penthouse Fitout',
        category: 'Interior Architectural',
        district: 'Colombo',
        privateSiteAddress: 'Tower 3, Level 18, Havelock City, Colombo 05',
        sizeDescription: '2,800 sq.ft High-End Apartment Fitout',
        status: 'Completed',
        reportedProgressPercent: 100,
        acceptedProgressPercent: 100,
        originalContractLkr: 22000000,
        approvedContractLkr: 22000000,
        targetCompletionDate: '2026-08-15T00:00:00Z',
        coverImageUrl: 'assets/images/phase1/hero_slide_2.jpg',
        agreementDocumentName: 'Havelock_City_Penthouse_Signed_Agreement.pdf',
      },
    ],
  },
  {
    key: 'usr-owner-002',
    ownerUserId: 'usr-owner-002',
    fullName: 'Dr. Anoma Wijesinghe',
    initials: 'AW',
    email: 'anoma.wijesinghe@peradeniya.ac.lk',
    phone: '+94 71 890 1234',
    classification: 'Verified Project Owner',
    accountState: 'Active',
    preferredLocale: 'si',
    primaryDistrict: 'Kandy',
    activeCount: 1,
    completedCount: 0,
    totalContractLkr: 34200000,
    acknowledgedPaidLkr: 21000000,
    pendingPaymentLkr: 3500000,
    pendingDecisionsCount: 2,
    projects: [
      {
        id: 'proj-active-002',
        title: 'Kandy Hillside Contemporary Residence',
        category: 'Residential Eco-Hillside',
        district: 'Kandy',
        privateSiteAddress: 'No. 18, Richmond Hill Road, Heerassagala, Kandy',
        sizeDescription: '3,100 sq.ft Three-Tier Residence',
        status: 'Active',
        reportedProgressPercent: 65,
        acceptedProgressPercent: 60,
        originalContractLkr: 34200000,
        approvedContractLkr: 34200000,
        targetCompletionDate: '2027-01-20T00:00:00Z',
        coverImageUrl: 'assets/images/phase1/hero_slide_3.jpg',
        agreementDocumentName: 'Kandy_Hillside_Residence_Contract_Agreement.pdf',
      },
    ],
  },
  {
    key: 'usr-owner-003',
    ownerUserId: 'usr-owner-003',
    fullName: 'Dinesh & Priyanthi Fernando',
    initials: 'DF',
    email: 'dinesh.fernando@mirissabay.com',
    phone: '+94 77 567 8901',
    classification: 'Verified Project Owner',
    accountState: 'Active',
    preferredLocale: 'en',
    primaryDistrict: 'Galle',
    activeCount: 1,
    completedCount: 0,
    totalContractLkr: 28000000,
    acknowledgedPaidLkr: 8400000,
    pendingPaymentLkr: 2800000,
    pendingDecisionsCount: 0,
    projects: [
      {
        id: 'proj-active-003',
        title: 'Southern Coast Boutique Bungalow',
        category: 'Hospitality / Eco-Resort',
        district: 'Galle',
        privateSiteAddress: 'Matara Road, Talpe, Galle',
        sizeDescription: '2,400 sq.ft Single-Storey Coastal Bungalow',
        status: 'Active',
        reportedProgressPercent: 30,
        acceptedProgressPercent: 25,
        originalContractLkr: 28000000,
        approvedContractLkr: 28000000,
        targetCompletionDate: '2027-06-30T00:00:00Z',
        coverImageUrl: 'assets/images/phase1/hero_slide_1.jpg',
        agreementDocumentName: 'Southern_Coast_Bungalow_Contract.pdf',
      },
    ],
  },
  {
    key: 'usr-owner-004',
    ownerUserId: 'usr-owner-004',
    fullName: 'Suresh Thangarajah',
    initials: 'ST',
    email: 'suresh.thanga@jaffnatrade.lk',
    phone: '+94 76 345 6789',
    classification: 'Verified Project Owner',
    accountState: 'Active',
    preferredLocale: 'ta',
    primaryDistrict: 'Jaffna',
    activeCount: 0,
    completedCount: 1,
    totalContractLkr: 19500000,
    acknowledgedPaidLkr: 19500000,
    pendingPaymentLkr: 0,
    pendingDecisionsCount: 0,
    projects: [
      {
        id: 'proj-past-002',
        title: 'Nallur Heritage Eco-Resort',
        category: 'Commercial Hospitality',
        district: 'Jaffna',
        privateSiteAddress: 'Point Pedro Road, Nallur, Jaffna',
        sizeDescription: '2,600 sq.ft Traditional Heritage Build',
        status: 'HandedOver',
        reportedProgressPercent: 100,
        acceptedProgressPercent: 100,
        originalContractLkr: 19500000,
        approvedContractLkr: 19500000,
        targetCompletionDate: '2026-05-10T00:00:00Z',
        coverImageUrl: 'assets/images/phase1/hero_slide_2.jpg',
        agreementDocumentName: 'Nallur_Heritage_Final_Handover_Agreement.pdf',
      },
    ],
  },
];

@Injectable({
  providedIn: 'root',
})
export class MockClientsRepository implements IClientsRepository {
  private readonly authContext = inject(AuthContextService);
  private clients = [...MOCK_CLIENT_SUMMARIES];

  getClients(filter: ClientFilterMode, search?: string): Observable<ClientSummary[]> {
    if (!this.authContext.isDevEnvironment()) {
      return of([]);
    }

    const q = (search || '').trim().toLowerCase();
    const result = this.clients.filter((client) => {
      if (filter === 'ACTIVE' && client.activeCount === 0) return false;
      if (filter === 'COMPLETED' && client.completedCount === 0) return false;
      if (!q) return true;
      return (
        client.fullName.toLowerCase().includes(q) ||
        client.email.toLowerCase().includes(q) ||
        client.phone.toLowerCase().includes(q) ||
        client.primaryDistrict.toLowerCase().includes(q) ||
        client.projects.some(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            p.district.toLowerCase().includes(q) ||
            p.privateSiteAddress.toLowerCase().includes(q),
        )
      );
    });

    return of(result);
  }

  getClientDetail(key: string): Observable<ClientSummary | null> {
    if (!this.authContext.isDevEnvironment()) {
      return of(null);
    }
    const match = this.clients.find((c) => c.key === key) || null;
    return of(match);
  }

  getKpis(): Observable<ClientsKpiSummary> {
    if (!this.authContext.isDevEnvironment()) {
      return of({
        verifiedClientsCount: 0,
        activeSitesCount: 0,
        completedHandoverCount: 0,
      });
    }

    const verifiedClientsCount = this.clients.length;
    let activeSitesCount = 0;
    let completedHandoverCount = 0;

    for (const client of this.clients) {
      activeSitesCount += client.activeCount;
      completedHandoverCount += client.completedCount;
    }

    return of({
      verifiedClientsCount,
      activeSitesCount,
      completedHandoverCount,
    });
  }

  getFinancialSummary(clientKey: string): Observable<ClientFinancialSummary> {
    if (!this.authContext.isDevEnvironment()) {
      return of({
        totalContractPortfolioLkr: 0,
        verifiedCashReceivedLkr: 0,
        pendingClaimValueLkr: 0,
        pendingDecisionsCount: 0,
        activeProjectsCount: 0,
        totalProjectsCount: 0,
      });
    }

    const client = this.clients.find((c) => c.key === clientKey);
    if (!client) {
      return of({
        totalContractPortfolioLkr: 0,
        verifiedCashReceivedLkr: 0,
        pendingClaimValueLkr: 0,
        pendingDecisionsCount: 0,
        activeProjectsCount: 0,
        totalProjectsCount: 0,
      });
    }

    return of({
      totalContractPortfolioLkr: client.totalContractLkr,
      verifiedCashReceivedLkr: client.acknowledgedPaidLkr,
      pendingClaimValueLkr: client.pendingPaymentLkr,
      pendingDecisionsCount: client.pendingDecisionsCount,
      activeProjectsCount: client.activeCount,
      totalProjectsCount: client.projects.length,
    });
  }
}
