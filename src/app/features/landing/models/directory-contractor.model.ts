export interface PortfolioShowcaseItem {
  id: string;
  title: string;
  category: string;
  year: string;
  size: string;
  imageUrl: string;
  description: string;
}

export interface DirectoryOrganisation {
  id: string;
  legalName: string;
  tradingName: string;
  businessRegNo: string;
  cidaGrade: string;
  locationSummary: string;
  serviceCategories: string[];
  serviceDistricts: string[];
  experienceYears: number;
  onTimeRatePct: number;
  ratingAvg: number;
  reviewCount: number;
  bio: string;
  coverImageUrl: string;
  verificationState: string;
  verifiedScopeLabel: string;
  portfolio: PortfolioShowcaseItem[];
}

export const DIRECTORY_CONTRACTOR_FIXTURES: DirectoryOrganisation[] = [
  {
    id: 'org_apex',
    legalName: 'Apex Build Contractors (Pvt) Ltd',
    tradingName: 'Apex Build Contractors',
    businessRegNo: 'PV-00284910',
    cidaGrade: 'CIDA CS-1 / C2 (National Building)',
    locationSummary: 'Colombo, Kandy & Western/Central Provinces',
    serviceCategories: ['Residential', 'Eco Villas', 'Renovations', 'Commercial'],
    serviceDistricts: ['Colombo', 'Kandy', 'Kurunegala', 'Galle', 'Jaffna'],
    experienceYears: 14,
    onTimeRatePct: 97,
    ratingAvg: 4.8,
    reviewCount: 34,
    bio: 'ISO-aligned Sri Lankan turnkey civil engineering and architectural residential builder delivering concrete superstructures, boutique villas, and commercial refurbishments.',
    coverImageUrl: '/assets/images/phase1/hero_villa.png',
    verificationState: 'Verified',
    verifiedScopeLabel: 'Business Registration & CIDA Grade Documented (Not Workmanship Guarantee)',
    portfolio: [
      {
        id: 'pf_01',
        title: 'Lotus Grove Luxury Villa',
        category: 'Residential',
        year: '2025',
        size: '4,500 sq.ft',
        imageUrl: '/assets/images/phase1/portfolio_1.png',
        description:
          'Two-storey reinforced concrete structure with cantilevered balconies, infinity plunge pool and teak timber finishes.',
      },
      {
        id: 'pf_02',
        title: 'Colombo 07 Modern Residence',
        category: 'Residential',
        year: '2024',
        size: '3,800 sq.ft',
        imageUrl: '/assets/images/Project 4tos/2058710d-574f-48eb-b61c-d06277e5a9fe.webp',
        description:
          'Architectural concrete residence with terrazzo flooring, acoustic glazing and smart home conduits.',
      },
    ],
  },
  {
    id: 'org_ceylon',
    legalName: 'Ceylon Habitat Works (Pvt) Ltd',
    tradingName: 'Ceylon Habitat Works',
    businessRegNo: 'PV-00192834',
    cidaGrade: 'CIDA M-2 (Civil & Building)',
    locationSummary: 'Kandy & Central Province',
    serviceCategories: ['Residential', 'Eco Villas', 'Renovations'],
    serviceDistricts: ['Kandy', 'Matale', 'Nuwara Eliya'],
    experienceYears: 18,
    onTimeRatePct: 96,
    ratingAvg: 4.9,
    reviewCount: 45,
    bio: 'Hill-country luxury residential constructors specializing in sloped topography retaining walls and sustainable stone/timber craftsmanship.',
    coverImageUrl: '/assets/images/phase1/portfolio_2.png',
    verificationState: 'Verified',
    verifiedScopeLabel: 'Business Registration & CIDA Grade Documented (Not Workmanship Guarantee)',
    portfolio: [
      {
        id: 'pf_04',
        title: 'Hantana Ridge Eco Villa',
        category: 'Eco Villas',
        year: '2025',
        size: '5,200 sq.ft',
        imageUrl: '/assets/images/Project 4tos/524489aa-fd31-42cd-b7cf-21da04549d66.webp',
        description:
          'Local granite retaining walls, exposed timber trusses and rainwater harvesting.',
      },
    ],
  },
  {
    id: 'org_summit',
    legalName: 'Summit Build Studio (Pvt) Ltd',
    tradingName: 'Summit Build Studio',
    businessRegNo: 'PV-00349182',
    cidaGrade: 'CIDA M-3 (Building)',
    locationSummary: 'Negombo & Gampaha',
    serviceCategories: ['Residential', 'Commercial', 'Renovations'],
    serviceDistricts: ['Gampaha', 'Colombo'],
    experienceYears: 9,
    onTimeRatePct: 94,
    ratingAvg: 4.6,
    reviewCount: 19,
    bio: 'Contemporary design-and-build specialists for light-gauge steel framing, urban townhouses, and commercial interior fit-outs.',
    coverImageUrl: '/assets/images/phase1/portfolio_3.png',
    verificationState: 'Pending Review',
    verifiedScopeLabel: 'Submitted Evidence Under Initial Admin Review',
    portfolio: [
      {
        id: 'pf_05',
        title: 'Negombo Coastal Courtyard Villa',
        category: 'Residential',
        year: '2025',
        size: '3,400 sq.ft',
        imageUrl: '/assets/images/Project 4tos/d7150b31-311b-4bd7-90a2-d58c609403f2.webp',
        description:
          'Coastal climate-resilient masonry, solar-ready roof framing, and breathable courtyard ventilation.',
      },
    ],
  },
];
