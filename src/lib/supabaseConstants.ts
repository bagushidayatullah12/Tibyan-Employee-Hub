// src/lib/supabaseConstants.ts
// Zero-dependency canonical Supabase project constants and public-key validators.
// Kept separate from `supabase.ts` so services and stores remain resilient to partial
// Vitest mocks of `../lib/supabase` while `supabase.ts` re-exports all symbols identically.

export const CANONICAL_SUPABASE_PROJECT_REF = 'gclbfgszstthdsbtwsjg';
export const CANONICAL_SUPABASE_PROJECT_URL = `https://${CANONICAL_SUPABASE_PROJECT_REF}.supabase.co`;
export const SUPABASE_AUTH_STORAGE_KEY = `sb-${CANONICAL_SUPABASE_PROJECT_REF}-auth-token`;

/**
 * Checks whether a token string looks like a 3-segment dot-separated JWT (e.g., user access token
 * or legacy anon/service JWT). Publishable keys (`sb_publishable_...`) are NOT JWTs and must
 * NOT be passed inside `Authorization: Bearer ...` headers.
 */
export function isJwtLikeToken(token?: string | null): boolean {
  if (!token) return false;
  const trimmed = token.trim();
  if (!trimmed || trimmed.startsWith('sb_publishable_') || trimmed.startsWith('sb_secret_')) {
    return false;
  }
  const parts = trimmed.split('.');
  return parts.length === 3 && parts[0].length > 0 && parts[1].length > 0 && parts[2].length > 0;
}

/**
 * Checks whether a public API key is a valid Supabase Publishable Key (`sb_publishable_...`)
 * or legacy JWT anon key (excluding mock/placeholder keys).
 */
export function isValidSupabasePublicKey(rawKey?: string | null): boolean {
  if (!rawKey) return false;
  const key = rawKey.trim();
  if (
    !key ||
    key === 'mock-anon-key' ||
    key === 'mock-anon-key-local-development' ||
    key.startsWith('mock-') ||
    key.includes('your-public-anon-key-here') ||
    key.includes('your-publishable-key-here')
  ) {
    return false;
  }
  if (key.startsWith('sb_publishable_')) {
    return key.length >= 24 && !/\s/.test(key);
  }
  const parts = key.split('.');
  return parts.length === 3 && parts[0].length > 0;
}
