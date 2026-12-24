export interface CountryDialItem {
  iso: string;
  country: string;
  code: string;
}

export const COUNTRY_LIST: CountryDialItem[] = [
  { iso: 'CO', country: 'Colombia', code: '57' },
  { iso: 'MX', country: 'México', code: '52' },
  { iso: 'US', country: 'Estados Unidos / Canadá', code: '1' },
  { iso: 'ES', country: 'España', code: '34' },
  { iso: 'AR', country: 'Argentina', code: '54' },
  { iso: 'CL', country: 'Chile', code: '56' },
  { iso: 'PE', country: 'Perú', code: '51' },
  { iso: 'EC', country: 'Ecuador', code: '593' },
  { iso: 'VE', country: 'Venezuela', code: '58' },
  { iso: 'BO', country: 'Bolivia', code: '591' },
  { iso: 'GT', country: 'Guatemala', code: '502' },
  { iso: 'CR', country: 'Costa Rica', code: '506' },
  { iso: 'PA', country: 'Panamá', code: '507' },
  { iso: 'UY', country: 'Uruguay', code: '598' },
  { iso: 'PY', country: 'Paraguay', code: '595' },
  { iso: 'BR', country: 'Brasil', code: '55' },
];
