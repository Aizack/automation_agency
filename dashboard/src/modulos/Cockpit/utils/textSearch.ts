/**
 * Utilidades de búsqueda tolerante a tildes, mayúsculas y puntuación.
 * Garantiza que "maria lopez" encuentre a "María Fernanda López" y
 * que "1140822310" encuentre "1.140.822.310" o "+57 302-555-0202".
 */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.,\-_/()+#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDigitsAndLetters(value: string | null | undefined): string {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function matchesFuzzyTokens(
  query: string,
  fields: Array<string | number | null | undefined>
): boolean {
  const cleanQuery = normalizeSearchText(query);
  if (!cleanQuery) return false;

  const tokens = cleanQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return false;

  const combinedText = fields.map((f) => normalizeSearchText(f != null ? String(f) : '')).join(' ');
  const combinedCompact = fields
    .map((f) => normalizeDigitsAndLetters(f != null ? String(f) : ''))
    .join(' ');

  return tokens.every((token) => {
    if (combinedText.includes(token)) return true;
    const compactToken = normalizeDigitsAndLetters(token);
    return compactToken.length > 0 && combinedCompact.includes(compactToken);
  });
}
