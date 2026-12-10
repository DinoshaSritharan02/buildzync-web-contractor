/**
 * BuildZync Procurement & Material Delivery Models (M6-03)
 *
 * Governs:
 * - Field Requisitions (Supervisor / PM)
 * - Purchase Orders (PM Commercial Authority Only)
 * - Gate Goods Receipts (Physical Site Supervisor Attestation Only)
 * - Discrepancy / Exception Management
 *
 * INVARIANT: Site Supervisors and Site Engineers MUST NEVER receive commercial
 * unit rates or PO total amounts.
 */

import { ClaimRemittance } from './finance.model';

export type MaterialRequestStatus =
  | 'PendingPM'
  | 'ApprovedForQuote'
  | 'Ordered'
  | 'Fulfilled'
  | 'Rejected';

export interface MaterialRequest {
  id: string;
  projectId: string;
  taskId?: string;
  taskTitle?: string;
  milestoneId?: string;
  milestoneTitle?: string;
  materialName: string;
  specification: string;
  unit: string;
  requestedQty: number;
  needByDate: string;
  requestedByUserId: string;
  requestedByName: string;
  status: MaterialRequestStatus;
  pmDecisionNotes?: string;
  createdAt: string;
  requiresOwnerSelection?: boolean;
  selectionCategory?: string;
  linkedDecisionId?: string | null;
  selectionStatus?:
    | 'NotRequired'
    | 'PendingCuration'
    | 'PublishedToOwner'
    | 'OwnerSelected'
    | 'OwnerConfirmed'
    | 'RejectedByOwner';
  selectedOptionName?: string | null;
  linkedClaimId?: string | null;
  advanceClaimStatus?: string | null;
  advanceClaimAmountLkr?: number | null;
  advanceRemittance?: ClaimRemittance | null;
}

export interface OwnerBrandDecisionOption {
  id: string;
  optionName: string;
  brand: string;
  supplierName?: string | null;
  unitCostImpactLkr: number;
  imageUrl: string;
  description?: string | null;
  isRecommended: boolean;
  isSelected: boolean;
}

export interface OwnerBrandDecision {
  id: string;
  projectId: string;
  decisionCode: string;
  title: string;
  description: string;
  category: string;
  milestoneId?: string | null;
  milestoneTitle?: string | null;
  dueDate: string;
  status: 'Pending' | 'Selected' | 'Approved' | 'Rejected' | 'PaymentSent' | 'Confirmed';
  selectedOptionId?: string | null;
  selectedOptionName?: string | null;
  ownerChoiceNote?: string | null;
  costImpactLkr: number;
  decisionMadeAt?: string | null;
  createdAt: string;
  options: OwnerBrandDecisionOption[];
}

export interface ExternalVendor {
  id: string;
  orgId?: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  specialty: string;
  rating?: number;
}

export type PurchaseOrderStatus =
  | 'IssuedExternal'
  | 'PartiallyDelivered'
  | 'Delivered'
  | 'Closed';

export interface ExternalPurchaseOrder {
  id: string;
  projectId: string;
  materialRequestId?: string;
  milestoneId?: string;
  milestoneTitle?: string;
  vendorId: string;
  vendorName: string;
  poNumber: string;
  materialName: string;
  selectedSpecification?: string;
  unit: string;
  orderedQty: number;
  receivedQty: number;
  unitPriceLkr: number; // COMMERCIAL: Redacted from Supervisor & Engineer
  totalPoLkr: number;   // COMMERCIAL: Redacted from Supervisor & Engineer
  expectedDeliveryDate: string;
  linkedVariationId?: string | null;
  hasUnresolvedDispute?: boolean;
  status: PurchaseOrderStatus;
  paymentStatus?: 'PendingDisbursement' | 'PaidDisbursed';
  paymentRef?: string | null;
  expenseId?: string | null;
  paidAt?: string | null;
  approvedByPmName: string;
  createdAt: string;
}

export interface MaterialReceipt {
  id: string;
  projectId: string;
  poId: string;
  poNumber: string;
  materialName: string;
  deliveryNoteNo: string;
  receivedDate: string;
  acceptedQty: number;
  rejectedQty: number;
  damagedQty: number;
  photoUrl: string;
  photoUrls?: string[];
  notes: string;
  attestedByUserId: string;
  attestedByName: string;
  attestedRole: 'SiteSupervisor' | 'ContractorPM';
  pmDisputed: boolean;
  disputeResolutionNotes?: string;
  resolvedAt?: string;
  resolvedByName?: string;
  isPaymentDisbursed?: boolean;
  expenseId?: string | null;
}

export interface CreateMaterialRequestDto {
  projectId: string;
  taskId?: string;
  materialName: string;
  specification?: string;
  unit: string;
  requestedQty: number;
  needByDate: string;
  requiresOwnerSelection?: boolean;
  notes?: string;
}

export interface IssuePurchaseOrderDto {
  projectId: string;
  materialRequestId?: string;
  milestoneId?: string;
  vendorId: string;
  vendorName: string;
  materialName: string;
  specification?: string;
  unit: string;
  orderedQty: number;
  unitPriceLkr: number;
  expectedDeliveryDate: string;
}

export interface CreateBrandDecisionOptionDto {
  optionName: string;
  brand: string;
  unitCostImpactLkr: number;
  supplierName?: string;
  imageUrl?: string;
  description?: string;
  isRecommended?: boolean;
}

export interface CreateOwnerDecisionDto {
  projectId: string;
  materialRequestId?: string;
  milestoneId?: string;
  title: string;
  description?: string;
  category?: string;
  dueDate?: string;
  options: CreateBrandDecisionOptionDto[];
}

export interface DisbursePoDto {
  paymentMode: string;
  paymentRef?: string;
  notes?: string;
}

export interface AttestGateReceiptDto {
  poId: string;
  deliveryNoteNo: string;
  acceptedQty: number;
  rejectedQty?: number;
  damagedQty?: number;
  photoUrls: string[];
  notes?: string;
}

export interface ResolveDiscrepancyDto {
  receiptId: string;
  resolutionNotes: string;
}

export interface ProcurementOpResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}
