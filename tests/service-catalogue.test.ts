import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type Catalogue = {
  currency: string;
  categories: string[];
  services: Array<{
    slug: string;
    category: string;
    name: string;
    description: string;
    durationMin: number;
    priceKes: number;
    imageAlt: string;
    imagePrompt: string;
  }>;
};

const catalogue = JSON.parse(
  readFileSync(join(process.cwd(), 'supabase/seed/service-catalogue.json'), 'utf8')
) as Catalogue;

describe('Lilland service catalogue seed', () => {
  it('contains the planned 100 services across 12 categories', () => {
    expect(catalogue.currency).toBe('KES');
    expect(catalogue.categories).toHaveLength(12);
    expect(catalogue.services).toHaveLength(100);
    expect(new Set(catalogue.categories).size).toBe(12);
  });

  it('uses unique service slugs and names', () => {
    expect(new Set(catalogue.services.map((service) => service.slug)).size).toBe(100);
    expect(new Set(catalogue.services.map((service) => service.name)).size).toBe(100);
  });

  it('contains valid booking durations, fixed KES prices and complete image briefs', () => {
    for (const service of catalogue.services) {
      expect(service.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(catalogue.categories).toContain(service.category);
      expect(service.description.trim().length).toBeGreaterThanOrEqual(8);
      expect(Number.isInteger(service.durationMin)).toBe(true);
      expect(service.durationMin).toBeGreaterThanOrEqual(15);
      expect(service.durationMin).toBeLessThanOrEqual(480);
      expect(service.durationMin % 15).toBe(0);
      expect(Number.isInteger(service.priceKes)).toBe(true);
      expect(service.priceKes).toBeGreaterThan(0);
      expect(service.imageAlt.trim()).not.toBe('');
      expect(service.imagePrompt.trim().length).toBeGreaterThan(40);
    }
  });
});
