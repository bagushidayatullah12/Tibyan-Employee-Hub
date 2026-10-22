import { describe, it, expect } from 'vitest';
import { cn } from '../utils/cn';

describe('cn utility', () => {
  it('menggabungkan classnames dengan benar', () => {
    expect(cn('px-2', 'py-1')).toBe('px-2 py-1');
  });

  it('meng-override conflict class tailwind dengan rapi', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4');
  });

  it('menangani conditional class falsy', () => {
    const isHidden = false;
    expect(cn('base-class', isHidden && 'hidden', undefined, null)).toBe('base-class');
  });
});
