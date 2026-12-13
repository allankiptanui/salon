import { describe, expect, it } from 'vitest';
import { resolveAgeCategory, resolveServicePrice, validateAgeCategories, type AgeCategory } from '../lib/salon/age-pricing';

const categories: AgeCategory[] = [
  { id: 'child', key: 'child', minAge: 0, maxAge: 12, active: true },
  { id: 'adult', key: 'adult', minAge: 13, maxAge: null, active: true }
];

describe('configurable age pricing', () => {
  it('uses inclusive configured age boundaries', () => {
    expect(resolveAgeCategory(0, categories)?.key).toBe('child');
    expect(resolveAgeCategory(12, categories)?.key).toBe('child');
    expect(resolveAgeCategory(13, categories)?.key).toBe('adult');
    expect(resolveAgeCategory(120, categories)?.key).toBe('adult');
    expect(resolveAgeCategory(-1, categories)).toBeNull();
    expect(resolveAgeCategory(12.5, categories)).toBeNull();
  });

  it('rejects overlapping active age categories', () => {
    expect(validateAgeCategories(categories)).toEqual([]);
    expect(validateAgeCategories([
      ...categories,
      { id: 'teen', key: 'teen', minAge: 12, maxAge: 17, active: true }
    ])).toContain('Age ranges overlap: child and teen.');
  });

  it('prefers branch-specific prices over salon-wide prices', () => {
    const result = resolveServicePrice({
      age: 10, branchId: 'branch-a', basePrice: 1000, categories,
      today: '2026-12-07',
      variants: [
        { branchId: null, categoryId: 'child', price: 600, active: true, startsOn: '2026-01-01', endsOn: null },
        { branchId: 'branch-a', categoryId: 'child', price: 500, active: true, startsOn: '2026-01-01', endsOn: null }
      ]
    });
    expect(result?.price).toBe(500);
    expect(result?.source).toBe('branch_variant');
  });

  it('falls back to salon-wide variant and then adult base price only', () => {
    const child = resolveServicePrice({
      age: 8, branchId: 'branch-a', basePrice: 1000, categories, today: '2026-12-07',
      variants: [{ branchId: null, categoryId: 'child', price: 450, active: true, startsOn: '2026-01-01', endsOn: null }]
    });
    expect(child?.price).toBe(450);
    expect(child?.source).toBe('salon_variant');
    const adult = resolveServicePrice({
      age: 30, branchId: 'branch-a', basePrice: 1000, categories, variants: []
    });
    expect(adult?.price).toBe(1000);
    expect(adult?.source).toBe('adult_base');
    expect(resolveServicePrice({
      age: 8, branchId: 'branch-a', basePrice: 1000, categories, variants: []
    })).toBeNull();
  });

  it('ignores inactive, expired and other-branch variants', () => {
    const result = resolveServicePrice({
      age: 9, branchId: 'branch-a', basePrice: 1000, categories, today: '2026-12-07',
      variants: [
        { branchId: 'branch-a', categoryId: 'child', price: 100, active: false, startsOn: '2026-01-01', endsOn: null },
        { branchId: 'branch-a', categoryId: 'child', price: 200, active: true, startsOn: '2026-01-01', endsOn: '2026-12-06' },
        { branchId: 'branch-b', categoryId: 'child', price: 300, active: true, startsOn: '2026-01-01', endsOn: null }
      ]
    });
    expect(result).toBeNull();
  });
});
