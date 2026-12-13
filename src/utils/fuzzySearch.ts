// [Prinsip: 36. Findability] - Algoritma fuzzy matching, penyorotan kecocokan karakter, dan riwayat pencarian lokal.

const RECENT_SEARCH_KEY = 'tibyan_ux_recent_searches';
const MAX_RECENT_SEARCHES = 6;

export interface HighlightSegment {
  text: string;
  matched: boolean;
}

export interface FuzzyMatchResult {
  matched: boolean;
  score: number;
}

export function fuzzyMatchQuery(query: string, targetText: string): FuzzyMatchResult {
  const q = query.trim().toLowerCase();
  if (!q) return { matched: true, score: 1 };
  const target = targetText.toLowerCase();

  // Kecocokan persis atau awalan mendapat skor tertinggi
  const exactIdx = target.indexOf(q);
  if (exactIdx === 0) return { matched: true, score: 100 };
  if (exactIdx > 0) return { matched: true, score: 85 - Math.min(30, exactIdx) };

  // Kecocokan urutan subsekuens karakter (fuzzy)
  let qi = 0;
  let consecutive = 0;
  let bestRun = 0;
  for (let ti = 0; ti < target.length && qi < q.length; ti++) {
    if (target[ti] === q[qi]) {
      qi++;
      consecutive++;
      if (consecutive > bestRun) bestRun = consecutive;
    } else {
      consecutive = 0;
    }
  }

  if (qi < q.length) return { matched: false, score: 0 };
  const coverage = q.length / Math.max(1, target.length);
  return { matched: true, score: Math.round(35 + bestRun * 4 + coverage * 20) };
}

// [Prinsip: 36. Findability] - Memecah teks label menjadi segmen sorotan aman tanpa HTML injection (React node friendly).
export function buildHighlightSegments(text: string, query: string): HighlightSegment[] {
  const q = query.trim().toLowerCase();
  if (!q || !text) return [{ text, matched: false }];

  const lower = text.toLowerCase();
  const idx = lower.indexOf(q);
  if (idx !== -1) {
    const out: HighlightSegment[] = [];
    if (idx > 0) out.push({ text: text.slice(0, idx), matched: false });
    out.push({ text: text.slice(idx, idx + q.length), matched: true });
    if (idx + q.length < text.length) {
      out.push({ text: text.slice(idx + q.length), matched: false });
    }
    return out;
  }

  // Fallback penyorotan per karakter untuk kecocokan fuzzy
  const segments: HighlightSegment[] = [];
  let qi = 0;
  let buffer = '';
  let bufferMatched = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const isMatch = qi < q.length && ch.toLowerCase() === q[qi];
    if (isMatch) qi++;

    if (i === 0) {
      buffer = ch;
      bufferMatched = isMatch;
    } else if (isMatch === bufferMatched) {
      buffer += ch;
    } else {
      segments.push({ text: buffer, matched: bufferMatched });
      buffer = ch;
      bufferMatched = isMatch;
    }
  }

  if (buffer) {
    segments.push({ text: buffer, matched: bufferMatched });
  }

  return segments;
}

export function getRecentSearches(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(query: string): string[] {
  const normalized = query.trim();
  if (!normalized || normalized.length < 2) return getRecentSearches();
  const current = getRecentSearches().filter(
    (item) => item.toLowerCase() !== normalized.toLowerCase()
  );
  const next = [normalized, ...current].slice(0, MAX_RECENT_SEARCHES);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next));
    } catch {
      // Abaikan kuota storage
    }
  }
  return next;
}

export function clearRecentSearches(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(RECENT_SEARCH_KEY);
  } catch {
    // Ignore
  }
}
