import * as React from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Search, X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { useOverlayBackHandler } from '../../hooks/useOverlayBackHandler';

export interface NativeSelectOption {
  value: string;
  label: React.ReactNode;
  disabled?: boolean;
  icon?: React.ReactNode;
  description?: string;
}

function extractTextFromNode(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractTextFromNode).join('');
  }
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode };
    return extractTextFromNode(props.children);
  }
  return '';
}

export interface NativeSelectProps {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onValueChange?: (value: string) => void;
  options?: NativeSelectOption[];
  placeholder?: string;
  className?: string;
  triggerClassName?: string;
  labelClassName?: string;
  menuClassName?: string;
  itemClassName?: string;
  icon?: React.ReactNode;
  name?: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  children?: React.ReactNode;
  variant?: 'default' | 'well' | 'minimal' | 'flat' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  align?: 'start' | 'end';
  placement?: 'auto' | 'top' | 'bottom';
  searchable?: boolean;
  searchPlaceholder?: string;
  usePortal?: boolean;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'data-testid'?: string;
}

export function NativeSelect({
  value,
  defaultValue,
  onChange,
  onValueChange,
  options,
  placeholder,
  className,
  triggerClassName,
  labelClassName,
  menuClassName,
  itemClassName,
  icon,
  name,
  id,
  required,
  disabled = false,
  children,
  variant = 'default',
  size = 'md',
  fullWidth = false,
  align = 'start',
  placement = 'auto',
  searchable = false,
  searchPlaceholder,
  usePortal = true,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledby,
  'data-testid': testId,
}: NativeSelectProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [openUpward, setOpenUpward] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [internalValue, setInternalValue] = React.useState<string>(
    value !== undefined ? String(value) : defaultValue !== undefined ? String(defaultValue) : ''
  );
  const [focusedIndex, setFocusedIndex] = React.useState<number>(-1);

  const containerRef = React.useRef<HTMLDivElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const overlayToken = React.useId();

  useOverlayBackHandler({
    isOpen,
    id: `native-select-${overlayToken}`,
    priority: 95,
    onClose: () => {
      setIsOpen(false);
      triggerRef.current?.focus();
    },
  });

  const isTestEnv =
    typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
  const shouldPortal =
    usePortal !== false &&
    !isTestEnv &&
    typeof document !== 'undefined' &&
    Boolean(document.body);

  const [floatingCoords, setFloatingCoords] = React.useState<{
    top?: number;
    bottom?: number;
    left: number | 'auto';
    right?: number;
    width?: number;
    minWidth: number;
    maxWidth: number;
    maxHeight: number;
  } | null>(null);

  const isFullWidth = fullWidth || Boolean(className && /\bw-full\b/.test(className));

  const calculatePosition = React.useCallback(() => {
    if (!triggerRef.current) return null;
    const rect = triggerRef.current.getBoundingClientRect();
    const vvHeight = window.visualViewport?.height;
    const viewportHeight =
      typeof vvHeight === 'number' && vvHeight > 0
        ? Math.min(window.innerHeight, vvHeight)
        : window.innerHeight;
    const viewportWidth = window.innerWidth;
    const edgeMargin = 12;
    const maxViewportWidth = Math.max(200, viewportWidth - edgeMargin * 2);
    const minPopupWidth = Math.min(maxViewportWidth, Math.max(196, rect.width));
    const fixedWidth = isFullWidth && rect.width >= 220 ? rect.width : undefined;

    const spaceBelow = Math.max(0, viewportHeight - rect.bottom);
    const spaceAbove = Math.max(0, rect.top);

    let shouldOpenUpward: boolean;
    if (placement === 'top') {
      shouldOpenUpward = true;
    } else if (placement === 'bottom') {
      shouldOpenUpward = false;
    } else {
      // Auto flip: If space below is less than 220px and space above has more room, open upward
      shouldOpenUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    }

    setOpenUpward(shouldOpenUpward);

    const availableHeight = shouldOpenUpward
      ? Math.max(140, Math.min(360, spaceAbove - 16))
      : Math.max(140, Math.min(360, spaceBelow - 16));

    let calculatedLeft: number | 'auto';
    let calculatedRight: number | undefined = undefined;
    let calculatedMaxWidth: number;

    const shouldAnchorRightOnMobile =
      viewportWidth < 640 &&
      !fixedWidth &&
      rect.left > viewportWidth * 0.42 &&
      rect.right <= viewportWidth;

    if (align === 'end' || shouldAnchorRightOnMobile) {
      calculatedLeft = 'auto';
      calculatedRight = Math.max(edgeMargin, viewportWidth - rect.right);
      calculatedMaxWidth = Math.min(maxViewportWidth, Math.max(minPopupWidth, viewportWidth - calculatedRight - edgeMargin));
    } else {
      const anchorWidth = fixedWidth ?? minPopupWidth;
      calculatedLeft = Math.max(
        edgeMargin,
        Math.min(rect.left, viewportWidth - anchorWidth - edgeMargin)
      );
      calculatedMaxWidth = Math.min(maxViewportWidth, Math.max(minPopupWidth, viewportWidth - calculatedLeft - edgeMargin));
    }

    return {
      top: shouldOpenUpward ? undefined : rect.bottom + 6,
      bottom: shouldOpenUpward ? viewportHeight - rect.top + 6 : undefined,
      left: calculatedLeft,
      right: calculatedRight,
      width: fixedWidth,
      minWidth: minPopupWidth,
      maxWidth: calculatedMaxWidth,
      maxHeight: availableHeight,
    };
  }, [placement, align, isFullWidth]);

  // Synchronize floating position on open, scroll, and resize
  React.useEffect(() => {
    if (!isOpen) return;

    if (shouldPortal) {
      const update = (event?: Event) => {
        if (!triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const isResizeEvent =
          event?.type === 'resize' ||
          event?.target === window.visualViewport;
        const isSearchFocused =
          searchable && document.activeElement === searchInputRef.current;

        if (isResizeEvent && (isSearchFocused || searchable)) {
          const vvH = window.visualViewport?.height ?? window.innerHeight;
          if (rect.bottom > vvH - 12 || rect.top < 0) {
            triggerRef.current.scrollIntoView?.({ block: 'center', behavior: 'auto' });
          }
          const coords = calculatePosition();
          if (coords) setFloatingCoords(coords);
          return;
        }

        if (!isSearchFocused && (rect.bottom < -24 || rect.top > window.innerHeight + 24)) {
          setIsOpen(false);
          return;
        }
        const coords = calculatePosition();
        if (coords) setFloatingCoords(coords);
      };

      update();

      window.addEventListener('scroll', update, true);
      window.addEventListener('resize', update);
      window.visualViewport?.addEventListener('resize', update);
      window.visualViewport?.addEventListener('scroll', update);
      return () => {
        window.removeEventListener('scroll', update, true);
        window.removeEventListener('resize', update);
        window.visualViewport?.removeEventListener('resize', update);
        window.visualViewport?.removeEventListener('scroll', update);
      };
    } else {
      // Non-portal (fallback/test) placement calculation
      if (placement === 'top') {
        setOpenUpward(true);
        return;
      }
      if (placement === 'bottom') {
        setOpenUpward(false);
        return;
      }

      if (triggerRef.current) {
        const rect = triggerRef.current.getBoundingClientRect();
        const viewportHeight = window.innerHeight;
        const spaceBelow = viewportHeight - rect.bottom;
        const spaceAbove = rect.top;

        const scrollParent = triggerRef.current.closest('.overflow-y-auto');
        if (scrollParent) {
          const parentRect = scrollParent.getBoundingClientRect();
          const parentSpaceBelow = parentRect.bottom - rect.bottom;
          const parentSpaceAbove = rect.top - parentRect.top;

          if (parentSpaceBelow < 250 && parentSpaceAbove > parentSpaceBelow) {
            setOpenUpward(true);
            return;
          }
        }

        if (spaceBelow < 250 && spaceAbove > spaceBelow) {
          setOpenUpward(true);
        } else {
          setOpenUpward(false);
        }
      }
    }
  }, [isOpen, shouldPortal, placement, calculatePosition]);

  // Focus search input when dropdown opens
  React.useEffect(() => {
    if (isOpen && searchable && searchInputRef.current) {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
    if (!isOpen) {
      setSearchQuery('');
    }
  }, [isOpen, searchable]);

  // Sync controlled value
  React.useEffect(() => {
    if (value !== undefined) {
      setInternalValue(String(value));
    }
  }, [value]);

  // Extract options from props or children (<option value="...">Label</option>)
  const parsedOptions = React.useMemo(() => {
    if (options && options.length > 0) {
      return options;
    }
    const extracted: NativeSelectOption[] = [];

    function extractFromNodes(nodes: React.ReactNode) {
      React.Children.forEach(nodes, (child) => {
        if (!React.isValidElement(child)) return;

        // Handle React.Fragment
        if (child.type === React.Fragment) {
          const fragProps = child.props as { children?: React.ReactNode };
          if (fragProps && fragProps.children) {
            extractFromNodes(fragProps.children);
          }
          return;
        }

        const props = child.props as {
          value?: string | number;
          children?: React.ReactNode;
          disabled?: boolean;
          'data-description'?: string;
        };
        const val = props.value !== undefined ? String(props.value) : '';
        const label = props.children ?? val;
        const isDisabled = Boolean(props.disabled);
        const description = props['data-description'];
        extracted.push({
          value: val,
          label,
          disabled: isDisabled,
          description,
        });
      });
    }

    extractFromNodes(children);
    return extracted;
  }, [options, children]);

  // Filter options based on search query
  const visibleOptions = React.useMemo(() => {
    if (!searchable || !searchQuery.trim()) {
      return parsedOptions;
    }
    const q = searchQuery.toLowerCase().trim();
    return parsedOptions.filter((opt) => {
      const labelText = extractTextFromNode(opt.label) || String(opt.value);
      const descText = opt.description || '';
      const combinedText = `${labelText} ${descText} (${descText}) ${opt.value}`.toLowerCase();
      return combinedText.includes(q);
    });
  }, [parsedOptions, searchable, searchQuery]);

  // Count selectable options (excluding empty placeholder option)
  const totalSelectableCount = React.useMemo(
    () => parsedOptions.filter((opt) => opt.value !== '').length,
    [parsedOptions]
  );
  const matchingSelectableCount = React.useMemo(
    () => visibleOptions.filter((opt) => opt.value !== '').length,
    [visibleOptions]
  );

  // Selected Option
  const selectedOption = parsedOptions.find((opt) => opt.value === internalValue);

  // Close on outside click
  React.useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!listRef.current || !listRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen]);

  // Select an option
  const handleSelect = (optValue: string) => {
    setInternalValue(optValue);
    setIsOpen(false);
    triggerRef.current?.focus();

    onValueChange?.(optValue);

    if (onChange) {
      const syntheticEvent = {
        target: { value: optValue, name, id },
        currentTarget: { value: optValue, name, id },
        persist: () => {},
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.ChangeEvent<HTMLSelectElement>;
      onChange(syntheticEvent);
    }
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (shouldPortal) {
          const coords = calculatePosition();
          if (coords) setFloatingCoords(coords);
        }
        setIsOpen(true);
        const currentIndex = visibleOptions.findIndex((opt) => opt.value === internalValue);
        setFocusedIndex(currentIndex >= 0 ? currentIndex : 0);
      }
      return;
    }

    switch (e.key) {
      case 'Escape':
      case 'Tab':
        setIsOpen(false);
        break;
      case 'ArrowDown': {
        e.preventDefault();
        setFocusedIndex((prev) => {
          let next = prev + 1;
          while (next < visibleOptions.length && visibleOptions[next]?.disabled) {
            next++;
          }
          const resolved = next < visibleOptions.length ? next : prev;
          const optionEls = listRef.current?.querySelectorAll<HTMLElement>('[role="option"]');
          optionEls?.[resolved]?.scrollIntoView?.({ block: 'nearest' });
          return resolved;
        });
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        setFocusedIndex((prev) => {
          let prevIdx = prev - 1;
          while (prevIdx >= 0 && visibleOptions[prevIdx]?.disabled) {
            prevIdx--;
          }
          const resolved = prevIdx >= 0 ? prevIdx : prev;
          const optionEls = listRef.current?.querySelectorAll<HTMLElement>('[role="option"]');
          optionEls?.[resolved]?.scrollIntoView?.({ block: 'nearest' });
          return resolved;
        });
        break;
      }
      case 'Enter':
      case ' ': {
        // Allow typing spaces inside the search input
        if (e.key === ' ' && e.target === searchInputRef.current) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (focusedIndex >= 0 && focusedIndex < visibleOptions.length) {
          const opt = visibleOptions[focusedIndex];
          if (opt && !opt.disabled) {
            handleSelect(opt.value);
          }
        }
        break;
      }
    }
  };

  // Variant classes (keeps legacy class names whose styles now map to --nx-field flat surfaces)
  const variantStyles = {
    default:
      'neuo-select text-[var(--nx-ink)] hover:border-[var(--nx-hairline-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]',
    well:
      'neuo-well text-[var(--nx-ink)] border border-[var(--nx-hairline)] hover:border-[var(--nx-hairline-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]',
    minimal:
      'neuo-inset text-[var(--nx-ink)] border border-transparent hover:border-[var(--nx-hairline-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]',
    flat:
      'neuo-btn text-[var(--nx-ink)] hover:border-[var(--nx-hairline-strong)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]',
    ghost:
      'bg-transparent border border-transparent text-[var(--nx-ink)] shadow-none hover:bg-black/[0.04] dark:hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]',
  }[variant];

  // Size classes: compact, proportional, perfectly aligning with search boxes (h-9 / 36px)
  const sizeStyles = {
    sm: 'text-xs h-8 py-1 px-2.5 rounded-xl gap-1.5',
    md: 'text-xs h-9 py-1.5 px-3 rounded-xl gap-2',
    lg: 'text-xs sm:text-sm h-10 py-2 px-3.5 rounded-xl gap-2.5',
  }[size];

  // Strip layout-distorting padding classes from the outer wrapper container
  const containerClasses = React.useMemo(() => {
    if (!className) return '';
    return className
      .split(/\s+/)
      .filter((cls) => !/^(p[xytblrse]?-\d+(\.\d+)?|p-\d+(\.\d+)?)\b/.test(cls))
      .join(' ');
  }, [className]);

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative text-start select-none',
        isFullWidth ? 'block w-full' : 'inline-block max-w-full',
        isOpen && 'z-40',
        containerClasses
      )}
      onKeyDown={handleKeyDown}
    >
      {/* Hidden native select for accessibility and form integration */}
      <select
        id={id}
        name={name}
        value={internalValue}
        required={required}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          setInternalValue(e.target.value);
          onChange?.(e);
          onValueChange?.(e.target.value);
        }}
        className="sr-only pointer-events-none absolute opacity-0"
      >
        {placeholder && <option value="">{placeholder}</option>}
        {parsedOptions.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {extractTextFromNode(opt.label) || opt.value}
          </option>
        ))}
      </select>

      {/* Native App Trigger Button */}
      <button
        ref={triggerRef}
        type="button"
        data-testid={testId}
        role="combobox"
        disabled={disabled}
        onClick={() => {
          if (!isOpen && shouldPortal) {
            const coords = calculatePosition();
            if (coords) setFloatingCoords(coords);
          }
          setIsOpen((prev) => !prev);
        }}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        title={selectedOption ? extractTextFromNode(selectedOption.label) : undefined}
        className={cn(
          'w-full flex items-center justify-between text-start font-medium transition-all outline-none cursor-pointer',
          'active:scale-[0.98] disabled:bg-[var(--nx-disabled-bg)] disabled:text-[var(--nx-disabled-text)] disabled:opacity-100 disabled:cursor-not-allowed disabled:active:scale-100',
          variantStyles,
          sizeStyles,
          triggerClassName
        )}
      >
        <span className="flex items-center gap-1.5 min-w-0 flex-1 overflow-hidden">
          {icon && <span className="shrink-0">{icon}</span>}
          {selectedOption ? (
            <>
              <span
                className={cn(
                  'text-start truncate whitespace-nowrap font-medium text-xs leading-snug',
                  labelClassName
                )}
              >
                {selectedOption.label}
              </span>
              {selectedOption.description && (
                <span className="shrink-0 text-[10px] font-mono font-semibold text-[var(--nx-ink)] self-center">
                  · {selectedOption.description}
                </span>
              )}
            </>
          ) : (
            <span className="truncate whitespace-nowrap text-[var(--nx-ink)] font-normal text-xs leading-none">
              {placeholder || 'Pilih...'}
            </span>
          )}
        </span>

        <ChevronDown
          className={cn(
            'w-3.5 h-3.5 shrink-0 transition-transform duration-200 ms-1.5 text-[var(--nx-ink)]',
            isOpen && 'rotate-180 text-[var(--nx-ink)]'
          )}
        />
      </button>

      {/* Floating Native-App Dropdown Popover */}
      {isOpen &&
        (() => {
          const listboxBody = (
            <>
              {searchable && (
                <div className="p-2.5 border-b border-[var(--nx-hairline)] bg-[var(--nx-surface)] shrink-0">
                  <div className="relative flex items-center">
                    <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-[var(--nx-ink)] pointer-events-none" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setFocusedIndex(0);
                      }}
                      placeholder={searchPlaceholder || 'Cari pilihan...'}
                      className="w-full ps-8 pe-20 py-2 text-xs rounded-full neuo-search-input"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsOpen(false);
                          triggerRef.current?.focus();
                        }
                      }}
                    />
                    <div className="absolute end-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      <span className="text-[10px] font-semibold text-[var(--nx-ink)] tabular-nums select-none px-1">
                        {searchQuery.trim()
                          ? `${matchingSelectableCount}/${totalSelectableCount}`
                          : totalSelectableCount}
                      </span>
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSearchQuery('');
                            setFocusedIndex(0);
                            searchInputRef.current?.focus();
                          }}
                          className="text-[var(--nx-ink)] p-1 rounded-full hover:bg-[var(--nx-surface-pressed)] transition-colors cursor-pointer"
                          title="Hapus pencarian"
                          aria-label="Hapus pencarian"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="overflow-y-auto overscroll-contain py-1.5 px-1.5 flex-1">
                {visibleOptions.length === 0 ? (
                  <div className="px-3 py-5 text-xs text-[var(--nx-ink)] text-center space-y-1.5">
                    <p className="font-medium text-[var(--nx-ink)]">Tidak ada hasil yang sesuai</p>
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSearchQuery('');
                          searchInputRef.current?.focus();
                        }}
                        className="text-[11px] font-semibold text-[var(--nx-ink)] underline underline-offset-2 cursor-pointer"
                      >
                        Reset pencarian
                      </button>
                    )}
                  </div>
                ) : (
                  visibleOptions.map((opt, idx) => {
                    const isSelected = opt.value === internalValue;
                    const isFocused = idx === focusedIndex;

                    return (
                      <div
                        key={opt.value}
                        role="option"
                        aria-selected={isSelected}
                        aria-disabled={opt.disabled}
                        onClick={() => !opt.disabled && handleSelect(opt.value)}
                        onMouseEnter={() => !opt.disabled && setFocusedIndex(idx)}
                        title={extractTextFromNode(opt.label)}
                        className={cn(
                          'relative flex items-center justify-between gap-2 px-3 py-2 sm:py-2.5 my-0.5 rounded-[14px] text-xs sm:text-sm cursor-pointer transition-colors',
                          'min-h-[38px] sm:min-h-[40px]',
                          isSelected
                            ? 'bg-[var(--nx-field)] text-[var(--nx-ink)] font-semibold border border-[var(--nx-hairline-strong)]'
                            : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)] font-medium',
                          isFocused && !isSelected && 'bg-[var(--nx-field)]',
                          opt.disabled && 'opacity-40 cursor-not-allowed hover:bg-transparent',
                          itemClassName
                        )}
                      >
                        <span className="flex items-center gap-2 min-w-0 flex-1">
                          {opt.icon && <span className="shrink-0 mt-0.5 self-start">{opt.icon}</span>}
                          <span className="text-start break-words whitespace-normal leading-snug">
                            {opt.label}
                          </span>
                        </span>

                        <span className="flex items-center gap-1.5 shrink-0 ms-2 self-center">
                          {opt.description && (
                            <span
                              className={cn(
                                'text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md tabular-nums',
                                isSelected
                                  ? 'bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)]'
                                  : 'bg-[var(--nx-field)] text-[var(--nx-ink)]'
                              )}
                            >
                              {opt.description}
                            </span>
                          )}
                          {isSelected && (
                            <Check className="w-4 h-4 shrink-0 text-[var(--nx-ink)] animate-in zoom-in-50 duration-150" />
                          )}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          );

          if (shouldPortal && typeof document !== 'undefined' && document.body) {
            return createPortal(
              <div
                ref={listRef}
                role="listbox"
                data-nx-dropdown-open="true"
                tabIndex={-1}
                aria-label={ariaLabel || 'Pilihan'}
                style={{
                  position: 'fixed',
                  top: floatingCoords ? (floatingCoords.top !== undefined ? `${floatingCoords.top}px` : undefined) : undefined,
                  bottom: floatingCoords ? (floatingCoords.bottom !== undefined ? `${floatingCoords.bottom}px` : undefined) : undefined,
                  left:
                    floatingCoords && floatingCoords.left !== undefined
                      ? typeof floatingCoords.left === 'number'
                        ? `${floatingCoords.left}px`
                        : floatingCoords.left
                      : undefined,
                  right: floatingCoords && floatingCoords.right !== undefined ? `${floatingCoords.right}px` : undefined,
                  width: floatingCoords?.width !== undefined ? `${floatingCoords.width}px` : undefined,
                  minWidth: floatingCoords ? `${floatingCoords.minWidth}px` : '11rem',
                  maxWidth: floatingCoords ? `${floatingCoords.maxWidth}px` : 'calc(100vw - 24px)',
                  maxHeight: floatingCoords ? `${floatingCoords.maxHeight}px` : '320px',
                  zIndex: 9999,
                }}
                className={cn(
                  'rounded-[20px] overflow-hidden flex flex-col max-w-[calc(100vw-24px)]',
                  'bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)]',
                  openUpward
                    ? 'animate-in fade-in-0 slide-in-from-bottom-2 duration-150 ease-out'
                    : 'animate-in fade-in-0 zoom-in-95 duration-150 ease-out',
                  menuClassName
                )}
              >
                {listboxBody}
              </div>,
              document.body
            );
          }

          return (
            <div
              ref={listRef}
              role="listbox"
              data-nx-dropdown-open="true"
              tabIndex={-1}
              aria-label={ariaLabel || 'Pilihan'}
              className={cn(
                'absolute z-50 min-w-[11rem] max-w-[calc(100vw-2rem)] rounded-[20px] overflow-hidden flex flex-col',
                'bg-[var(--nx-surface)] text-[var(--nx-ink)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)]',
                openUpward
                  ? 'bottom-full mb-1.5 animate-in fade-in-0 slide-in-from-bottom-2 duration-150 ease-out'
                  : 'top-full mt-1.5 animate-in fade-in-0 zoom-in-95 duration-150 ease-out',
                searchable ? 'max-h-72 sm:max-h-80' : 'max-h-60 sm:max-h-72',
                align === 'end' ? 'end-0' : 'start-0',
                isFullWidth ? 'w-full min-w-full left-0 right-0 sm:min-w-fit' : 'min-w-full w-max max-w-[calc(100vw-2rem)]',
                menuClassName
              )}
            >
              {listboxBody}
            </div>
          );
        })()}
    </div>
  );
}
