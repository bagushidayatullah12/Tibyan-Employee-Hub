// [Prinsip: 04. Interaction Design] - Konfigurasi debounce untuk meredam eksekusi filter berlebih dan menjaga INP tetap di bawah 150ms.

import { useState, useEffect } from 'react';

export function useDebouncedValue<T>(value: T, delayMs = 220): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    if (delayMs <= 0) {
      setDebounced(value);
      return;
    }
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
