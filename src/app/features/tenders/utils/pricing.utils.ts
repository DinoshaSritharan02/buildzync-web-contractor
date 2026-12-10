import { BoqLineItem, QuotationValidationResult } from '../models/quotations.model';

/**
 * BuildZync Centralized LKR Pricing & BOQ Calculation Utilities
 * Enforces decimal-safe financial math and Sri Lankan Rupee formatting.
 */

export function parseLkr(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) {
    return null;
  }

  if (typeof input === 'number') {
    if (!Number.isFinite(input) || Number.isNaN(input) || input < 0) {
      return null;
    }
    return Math.round(input * 100) / 100;
  }

  const trimmed = input.trim();
  if (!trimmed || trimmed.toLowerCase() === 'unpriced') {
    return null;
  }

  // Remove currency prefix, commas, and excess whitespace
  const cleanStr = trimmed
    .replace(/^lkr\s*/i, '')
    .replace(/,/g, '')
    .trim();

  // Reject unsafe formats (e.g. scientific notation, non-numeric chars)
  if (!/^\d+(\.\d{1,2})?$/.test(cleanStr)) {
    return null;
  }

  const parsed = parseFloat(cleanStr);
  if (!Number.isFinite(parsed) || Number.isNaN(parsed) || parsed < 0) {
    return null;
  }

  return Math.round(parsed * 100) / 100;
}

export function formatLkrExact(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) {
    return 'Unpriced';
  }

  if (!Number.isFinite(amount) || Number.isNaN(amount) || amount < 0) {
    return 'LKR 0.00';
  }

  const rounded = Math.round(amount * 100) / 100;
  const parts = rounded.toFixed(2).split('.');
  const integerPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `LKR ${integerPart}.${parts[1]}`;
}

export function formatLkrStandard(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) {
    return 'Unpriced';
  }

  if (!Number.isFinite(amount) || Number.isNaN(amount) || amount < 0) {
    return 'LKR 0';
  }

  const rounded = Math.round(amount * 100) / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'LKR',
    currencyDisplay: 'code',
    minimumFractionDigits: rounded % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })
    .format(rounded)
    .replace('LKR', 'LKR ')
    .trim();
}

export function calculateLineTotal(
  quantity: number | null | undefined,
  unitRate: number | null | undefined,
): number | null {
  if (
    quantity === null ||
    quantity === undefined ||
    unitRate === null ||
    unitRate === undefined ||
    !Number.isFinite(quantity) ||
    !Number.isFinite(unitRate) ||
    quantity <= 0 ||
    unitRate < 0
  ) {
    return null;
  }

  return Math.round(quantity * unitRate * 100) / 100;
}

export function calculateQuoteTotal(lines: { amountLkr: number | null }[]): number {
  if (!lines || !Array.isArray(lines) || lines.length === 0) {
    return 0;
  }

  let totalCents = 0;
  for (const line of lines) {
    if (
      line.amountLkr !== null &&
      line.amountLkr !== undefined &&
      Number.isFinite(line.amountLkr) &&
      !Number.isNaN(line.amountLkr) &&
      line.amountLkr > 0
    ) {
      totalCents += Math.round(line.amountLkr * 100);
    }
  }

  return totalCents / 100;
}

export function countUnpricedLines(lines: { amountLkr: number | null }[]): number {
  if (!lines || !Array.isArray(lines)) return 0;
  return lines.filter((l) => l.amountLkr === null || l.amountLkr === undefined).length;
}

/**
 * Converts months to average estimated days (30.4375 days per month)
 * for v2.4 contract DTO alignment (`estimatedDurationDays`).
 */
export function monthsToEstimatedDays(months: number): number {
  if (!months || !Number.isFinite(months) || months <= 0) return 30;
  return Math.round(months * 30.4375);
}

/**
 * Converts estimated duration days to integer months.
 */
export function daysToEstimatedMonths(days: number): number {
  if (!days || !Number.isFinite(days) || days <= 0) return 1;
  return Math.max(1, Math.round(days / 30.4375));
}

export function validateBoqLine(line: BoqLineItem): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!line.title || line.title.trim().length < 3) {
    errors.push('Trade title must be at least 3 characters.');
  }

  if (!line.description || line.description.trim().length < 5) {
    errors.push('Work description must be at least 5 characters.');
  }

  if (line.amountLkr !== null) {
    if (!Number.isFinite(line.amountLkr) || Number.isNaN(line.amountLkr)) {
      errors.push('Line price must be a valid number or marked Unpriced.');
    } else if (line.amountLkr < 0) {
      errors.push('Line price cannot be negative.');
    } else if (line.amountLkr === 0) {
      errors.push('Line price must be greater than zero, or marked Unpriced (null).');
    } else if (line.amountLkr > 100_000_000_000) {
      errors.push('Line price exceeds maximum supported transaction threshold (100 Billion LKR).');
    }
  }

  return { valid: errors.length === 0, errors };
}

export interface QuotationSubmissionInput {
  lineItems: BoqLineItem[];
  durationMonths: number;
  proposedStartDate: string;
  proposedEndDate: string;
  validityDate: string;
  currentScopeVersion: number;
  acknowledgedScopeVersion: number;
}

export function validateQuotationForSubmission(
  input: QuotationSubmissionInput,
): QuotationValidationResult {
  const errors: string[] = [];

  if (!input.lineItems || input.lineItems.length === 0) {
    errors.push('At least one BOQ line item is required.');
  }

  const pricedLines = (input.lineItems || []).filter(
    (l) => l.amountLkr !== null && Number.isFinite(l.amountLkr) && l.amountLkr > 0,
  );
  const unpricedLines = (input.lineItems || []).filter((l) => l.amountLkr === null);

  if (pricedLines.length === 0) {
    errors.push('Quotation must contain at least one priced line item to be submitted.');
  }

  const totalLkr = calculateQuoteTotal(input.lineItems || []);
  if (totalLkr <= 0) {
    errors.push('Total quoted sum must be positive.');
  }

  if (!input.durationMonths || input.durationMonths <= 0 || !Number.isFinite(input.durationMonths)) {
    errors.push('Proposed project duration must be a positive number of months.');
  }

  if (!input.proposedStartDate) {
    errors.push('Proposed start date is required.');
  }

  if (!input.proposedEndDate) {
    errors.push('Estimated handover / completion date is required.');
  } else if (input.proposedStartDate && input.proposedEndDate <= input.proposedStartDate) {
    errors.push('Estimated handover date must be strictly after the proposed start date.');
  }

  if (!input.validityDate) {
    errors.push('Bid validity date is required.');
  } else {
    const today = new Date().toISOString().slice(0, 10);
    if (input.validityDate < today) {
      errors.push('Bid validity date cannot be in the past.');
    }
  }

  if (input.acknowledgedScopeVersion < input.currentScopeVersion) {
    errors.push(
      `Latest scope addendum (v${input.currentScopeVersion}) must be acknowledged before formal quote submission.`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    unpricedCount: unpricedLines.length,
    pricedCount: pricedLines.length,
    totalLkr,
  };
}
