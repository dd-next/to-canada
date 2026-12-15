import type { ProvinceCode } from '../types/contract';

// Basic deposit for a monthly market tenancy. Keep pet, key and service
// deposits separate. A maximum is a reserve assumption, never a quoted fee.
interface Rule { months: number; note: string; url: string }
export const depositRules: Partial<Record<ProvinceCode, Rule>> = {
  AB: { months: 1, note: 'At most one month of rent at the start of the tenancy.',
    url: 'https://www.alberta.ca/starting-a-tenancy' },
  BC: { months: 0.5, note: 'At most half the first month’s rent. A pet deposit may be separate.',
    url: 'https://www2.gov.bc.ca/gov/content/housing-tenancy/residential-tenancies/starting-a-tenancy/deposits-fees' },
  MB: { months: 0.5, note: 'Section 29 limits the basic security deposit to half the first month’s rent.',
    url: 'https://web2.gov.mb.ca/laws/statutes/ccsm/r119.php?lang=en' },
  NL: { months: 0.75, note: 'Section 14 limits the deposit to three quarters of the first month’s rent.',
    url: 'https://www.assembly.nl.ca/Legislation/sr/statutes/r14-2.htm' },
  NS: { months: 0.5, note: 'Up to half of one month’s rent.',
    url: 'https://www.novascotia.ca/sites/default/files/documents/1-1764/residential-tenancies-guides-renting-en.pdf' },
  NT: { months: 1, note: 'Section 14 allows one month’s rent. You may pay half at the start and half within three months.',
    url: 'https://gnwt.ca/sites/default/files/documents/Residential%20Tenancies%20Act.pdf' },
  NU: { months: 1, note: 'Section 14 allows one month’s rent. You may pay half at the start and half within three months.',
    url: 'https://www.nunavutlegislation.ca/sites/default/files/consolidated-law-current/CSNucR60.pdf' },
  ON: { months: 1, note: 'Up to one month’s rent, for the last rental period only. No damage deposit. This budget assumes you stay beyond month 12.',
    url: 'https://tribunalsontario.ca/documents/ltb/Brochures/Information%20for%20New%20Tenants.html' },
  QC: { months: 0, note: 'A landlord cannot require a security deposit. First rent may be due in advance and is counted in month 1.',
    url: 'https://www.tal.gouv.qc.ca/en/being-a-lessee/paying-the-rent' },
  SK: { months: 1, note: 'Up to one calendar month’s rent. At most half the deposit is due on signing and the rest within two months of possession.',
    url: 'https://www.saskatchewan.ca/residents/housing-and-renting/renting-and-leasing/security-deposits' },
  YT: { months: 1, note: 'Up to one month’s rent. A pet deposit may be separate.',
    url: 'https://yukon.ca/en/housing-and-property/landlords-and-tenants-responsibilities/security-and-pet-deposits' },
};

export function depositLimit(code: ProvinceCode | undefined, rent: number | null): number | null {
  const rule = code && depositRules[code];
  if (!rule) return null;
  if (!rule.months) return 0;
  return rent === null ? null : Math.floor(Math.round(rent * 100) * rule.months) / 100;
}
