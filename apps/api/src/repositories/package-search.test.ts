import { expect, it, vi } from 'vitest';
import { discoveryDays } from '@frameroom/shared';
import type { Transaction } from './database.js';
import { discoverProviders, listProvidersByType } from './catalog.js';
import { exploreQuerySchema } from '../schemas/catalog.js';

it('binds all package filters before paginating either provider directory', async () => {
  const day = discoveryDays()[1];
  const filters = exploreQuerySchema.parse({
    genre: 'portrait',
    priceMin: '0',
    priceMax: '500000',
    city: 'Hanoi',
    availableDate: day,
    availableHour: '11',
    q: '@mai',
    ratingMin: '3',
    sort: 'price',
    page: '2',
    pageSize: '12',
  });
  const rows = vi.fn().mockResolvedValue([]);
  const tx = { rows } as unknown as Transaction;
  await discoverProviders(tx, filters);
  await listProvidersByType(tx, 'studio', filters);
  for (const [sql, values] of rows.mock.calls) {
    expect(sql).toMatch(
      /match_provider_packages[\s\S]+lower\(p.city\)[\s\S]+rating_avg >=[\s\S]+order by p.price_from[\s\S]+limit/,
    );
    expect(values).toEqual(expect.arrayContaining(['portrait', 0, 500000, day, 11, '@mai', 3]));
    expect(values.slice(-2)).toEqual([12, 12]);
  }
});
it.each([
  { priceMin: 10, priceMax: 9 },
  { priceMin: -1 },
  { availableDate: '2001-01-01' },
  { availableHour: '10' },
  { availableDate: '2099-01-01' },
])('rejects impossible discovery inputs %o', (values) => {
  expect(exploreQuerySchema.safeParse(values).success).toBe(false);
});
