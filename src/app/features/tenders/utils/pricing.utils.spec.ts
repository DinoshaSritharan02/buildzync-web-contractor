import { describe, expect, it } from 'vitest';
import {
  calculateLineTotal,
  calculateQuoteTotal,
  countUnpricedLines,
  daysToEstimatedMonths,
  formatLkrExact,
  formatLkrStandard,
  monthsToEstimatedDays,
  formatLkrExact,
  formatLkrStandard,
  parseLkr,
  validateBoqLine,
  validateQuotationForSubmission,
} from './pricing.utils';
import { BoqLineItem } from '../models/quotations.model';

describe('Pricing & BOQ Utilities (pricing.utils)', () => {
  describe('formatLkrExact', () => {
    it('should format valid numbers to 2 decimal places with LKR prefix', () => {
      expect(formatLkrExact(1250000)).toBe('LKR 1,250,000.00');
      expect(formatLkrExact(4500.5)).toBe('LKR 4,500.50');
      expect(formatLkrExact(0)).toBe('LKR 0.00');
    });

    it('should return "Unpriced" for null or undefined', () => {
      expect(formatLkrExact(null)).toBe('Unpriced');
      expect(formatLkrExact(undefined)).toBe('Unpriced');
    });

    it('should handle large amounts safely', () => {
      expect(formatLkrExact(45000000)).toBe('LKR 45,000,000.00');
      expect(formatLkrExact(1250000000.75)).toBe('LKR 1,250,000,000.75');
    });

    it('should fallback gracefully on NaN or negative', () => {
      expect(formatLkrExact(NaN)).toBe('LKR 0.00');
      expect(formatLkrExact(-500)).toBe('LKR 0.00');
    });
  });

  describe('formatLkrStandard', () => {
    it('should format integer amounts cleanly', () => {
      const res = formatLkrStandard(1500000);
      expect(res).toContain('1,500,000');
      expect(res).toContain('LKR');
    });

    it('should return "Unpriced" when given null', () => {
      expect(formatLkrStandard(null)).toBe('Unpriced');
    });
  });

  describe('parseLkr', () => {
    it('should parse formatted LKR currency strings', () => {
      expect(parseLkr('LKR 1,250,000.00')).toBe(1250000);
      expect(parseLkr('lkr 4500.50')).toBe(4500.5);
      expect(parseLkr('3,800,000')).toBe(3800000);
    });

    it('should return null for unpriced, empty, or invalid inputs', () => {
      expect(parseLkr('Unpriced')).toBeNull();
      expect(parseLkr('unpriced')).toBeNull();
      expect(parseLkr('')).toBeNull();
      expect(parseLkr('   ')).toBeNull();
      expect(parseLkr(null)).toBeNull();
      expect(parseLkr(undefined)).toBeNull();
      expect(parseLkr('invalid-text')).toBeNull();
      expect(parseLkr('12.345')).toBeNull(); // More than 2 decimals rejected
    });

    it('should reject negative amounts', () => {
      expect(parseLkr('-5000')).toBeNull();
      expect(parseLkr(-250)).toBeNull();
    });

    it('should pass through valid numbers rounded to 2 decimal places', () => {
      expect(parseLkr(5400.256)).toBe(5400.26);
    });
  });

  describe('calculateLineTotal', () => {
    it('should compute quantity * unitRate', () => {
      expect(calculateLineTotal(10, 2500)).toBe(25000);
      expect(calculateLineTotal(2.5, 400)).toBe(1000);
    });

    it('should return null if either value is null, undefined, or zero/negative', () => {
      expect(calculateLineTotal(null, 500)).toBeNull();
      expect(calculateLineTotal(10, null)).toBeNull();
      expect(calculateLineTotal(0, 500)).toBeNull();
      expect(calculateLineTotal(-5, 500)).toBeNull();
    });
  });

  describe('calculateQuoteTotal', () => {
    it('should sum all priced lines and ignore null unpriced lines', () => {
      const lines: { amountLkr: number | null }[] = [
        { amountLkr: 3800000 },
        { amountLkr: null }, // Unpriced
        { amountLkr: 6400000 },
        { amountLkr: null }, // Unpriced
      ];
      expect(calculateQuoteTotal(lines)).toBe(10200000);
    });

    it('should return 0 for empty or all-unpriced lists', () => {
      expect(calculateQuoteTotal([])).toBe(0);
      expect(calculateQuoteTotal([{ amountLkr: null }, { amountLkr: null }])).toBe(0);
    });

    it('should prevent floating-point precision leaks', () => {
      const lines = [
        { amountLkr: 0.1 },
        { amountLkr: 0.2 },
      ];
      expect(calculateQuoteTotal(lines)).toBe(0.3);
    });

    it('should never produce NaN even with malformed line items', () => {
      const lines = [
        { amountLkr: NaN as any },
        { amountLkr: 500 },
      ];
      expect(calculateQuoteTotal(lines)).toBe(500);
    });
  });

  describe('countUnpricedLines', () => {
    it('should accurately count null lines', () => {
      const lines = [
        { amountLkr: 1000 },
        { amountLkr: null },
        { amountLkr: 2000 },
        { amountLkr: null },
      ];
      expect(countUnpricedLines(lines)).toBe(2);
    });
  });

  describe('validateBoqLine', () => {
    it('should accept valid priced and unpriced lines', () => {
      const priced: BoqLineItem = {
        id: '1',
        title: 'Concrete Slabs',
        description: 'Grade 25 concrete',
        amountLkr: 500000,
      };
      expect(validateBoqLine(priced).valid).toBe(true);

      const unpriced: BoqLineItem = {
        id: '2',
        title: 'Specialized MEP',
        description: 'Pending electrical specification',
        amountLkr: null,
      };
      expect(validateBoqLine(unpriced).valid).toBe(true);
    });

    it('should reject short title or short description', () => {
      const bad: BoqLineItem = {
        id: '3',
        title: 'ab',
        description: 'abc',
        amountLkr: 100,
      };
      const res = validateBoqLine(bad);
      expect(res.valid).toBe(false);
      expect(res.errors.length).toBeGreaterThanOrEqual(2);
    });

    it('should reject negative or zero amount when priced', () => {
      const zero: BoqLineItem = {
        id: '4',
        title: 'Painting Works',
        description: 'Two coats emulsion',
        amountLkr: 0,
      };
      expect(validateBoqLine(zero).valid).toBe(false);

      const negative: BoqLineItem = {
        id: '5',
        title: 'Painting Works',
        description: 'Two coats emulsion',
        amountLkr: -500,
      };
      expect(validateBoqLine(negative).valid).toBe(false);
    });
  });

  describe('Duration Months to Estimated Days Conversion (v2.4 alignment)', () => {
    it('should convert months to average calendar days accurately', () => {
      expect(monthsToEstimatedDays(1)).toBe(30);
      expect(monthsToEstimatedDays(6)).toBe(183);
      expect(monthsToEstimatedDays(12)).toBe(365);
    });

    it('should convert days back to integer months', () => {
      expect(daysToEstimatedMonths(30)).toBe(1);
      expect(daysToEstimatedMonths(183)).toBe(6);
      expect(daysToEstimatedMonths(365)).toBe(12);
    });
  });

  describe('validateQuotationForSubmission', () => {
    const validBaseInput = {
      lineItems: [
        { id: '1', title: 'Substructure', description: 'Foundation works', amountLkr: 4000000 },
        { id: '2', title: 'Finishes', description: 'Ceramic tiles', amountLkr: null },
      ],
      durationMonths: 6,
      proposedStartDate: '2027-01-01',
      proposedEndDate: '2027-07-01',
      validityDate: '2027-01-15',
      currentScopeVersion: 1,
      acknowledgedScopeVersion: 1,
    };

    it('should pass for completely valid submission data', () => {
      const res = validateQuotationForSubmission(validBaseInput);
      expect(res.valid).toBe(true);
      expect(res.errors).toHaveLength(0);
      expect(res.pricedCount).toBe(1);
      expect(res.unpricedCount).toBe(1);
      expect(res.totalLkr).toBe(4000000);
    });

    it('should reject submission if no priced line exists', () => {
      const allUnpriced = {
        ...validBaseInput,
        lineItems: [
          { id: '1', title: 'Line 1', description: 'Unpriced line', amountLkr: null },
        ],
      };
      const res = validateQuotationForSubmission(allUnpriced);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('at least one priced line'))).toBe(true);
    });

    it('should reject if handover date is before or same as start date', () => {
      const badDates = {
        ...validBaseInput,
        proposedStartDate: '2027-05-01',
        proposedEndDate: '2027-04-01',
      };
      const res = validateQuotationForSubmission(badDates);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('strictly after'))).toBe(true);
    });

    it('should reject if latest scope addendum is not acknowledged', () => {
      const unackScope = {
        ...validBaseInput,
        currentScopeVersion: 2,
        acknowledgedScopeVersion: 1,
      };
      const res = validateQuotationForSubmission(unackScope);
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('addendum (v2) must be acknowledged'))).toBe(true);
    });
  });
});
