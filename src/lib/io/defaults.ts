// Taksonomi & pengaturan bawaan (dari Tracker Excel) untuk import file export Money Manager,
// yang tidak membawa sheet Kategori / Pengaturan.
import seed from '../../../docs/seed/taxonomy-seed.json';
import type { Taxonomy, TrackerSettings } from './mmImport';
import type { Account } from '../types';
import { isAsset, isLiability } from '../types';

export function seedTaxonomy(): Taxonomy {
  return {
    kelompokOrder: seed.kelompok.map((k) => k.name),
    list: seed.kelompok.flatMap((k) => k.kategori.map((kategori) => ({ kelompok: k.name, kategori }))),
    manual: seed.manualMappings.map((m) => ({ cat: m.mmCategory, sub: m.mmSubcategory ?? null, label: m.kategori })),
  };
}

/** Akun milik sendiri & akun paylater: dari akun yang sudah ada di rumah tangga + bawaan Tracker. */
export function seedSettings(existing: Account[]): TrackerSettings {
  const own = new Set([...seed.settings.ownAccountsIgnoredInExcel, ...existing.filter((a) => isAsset(a.type)).map((a) => a.name)]);
  const fintech = new Set([...seed.settings.fintechAccounts, ...existing.filter((a) => isLiability(a.type) && a.type !== 'loan').map((a) => a.name)]);
  // Label laporan & siklus tidak diisi: pengaturan rumah tangga yang sudah ada tidak ditimpa.
  return { ownAccounts: [...own], fintechAccounts: [...fintech] };
}
