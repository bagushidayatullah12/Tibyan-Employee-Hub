// [Prinsip: 53. Mental Model] - Pengelompokan tab berbasis Radix UI mengikuti konvensi standar keyboard arrow-key & ARIA tablist.
// [Prinsip: 54. Cognitive Load] - Mengurangi beban kognitif dengan memisahkan konteks tampilan ke dalam segmen tab yang rapi.

import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/utils/cn';
import { runAnimeTabReveal, schedulePostLayoutFrame } from '@/utils/motionEngine';

const Tabs = TabsPrimitive.Root;

export interface TabsListProps
  extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> {
  variant?: 'segmented' | 'underline';
}

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  TabsListProps
>(({ className, variant = 'segmented', ...props }, ref) => {
  const isWrapped = Boolean(className?.includes('flex-wrap'));
  return (
    <TabsPrimitive.List
      ref={ref}
      data-variant={variant}
      className={cn(
        variant === 'underline'
          ? 'nx-tabs-list text-[var(--nx-ink)]'
          : [
              'inline-flex items-center justify-center gap-1.5 bg-[var(--nx-surface)] border border-[var(--nx-hairline)] p-1.5 text-[var(--nx-ink)]',
              isWrapped ? 'rounded-[20px]' : 'rounded-full',
            ],
        className
      )}
      {...props}
    />
  );
});
TabsList.displayName = TabsPrimitive.List.displayName;

export interface TabsTriggerProps
  extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> {
  variant?: 'segmented' | 'underline';
}

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  TabsTriggerProps
>(({ className, variant = 'segmented', ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      variant === 'underline'
        ? 'nx-tab focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] disabled:pointer-events-none disabled:opacity-50'
        : 'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-transparent h-8 px-3.5 text-xs sm:text-[13px] font-semibold transition-all duration-200 ease-nx focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)] disabled:pointer-events-none disabled:opacity-50 text-[var(--nx-ink)] hover:bg-[var(--nx-field)] data-[state=active]:bg-[#064e3b] dark:data-[state=active]:bg-emerald-600 data-[state=active]:text-white data-[state=active]:hover:bg-[#064e3b] dark:data-[state=active]:hover:bg-emerald-600 data-[state=active]:font-semibold data-[state=active]:border-transparent cursor-pointer',
      className
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, forwardedRef) => {
  const panelRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    return schedulePostLayoutFrame(() => runAnimeTabReveal(panelRef.current));
  }, []);

  const mergeRefs = React.useCallback(
    (node: HTMLDivElement | null) => {
      panelRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    },
    [forwardedRef]
  );

  return (
    <TabsPrimitive.Content
      ref={mergeRefs}
      className={cn(
        'mt-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--nx-focus)]',
        className
      )}
      {...props}
    />
  );
});
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
