import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';

interface ResponsiveTableScrollContainerProps {
  children: ReactNode;
  className?: string;
}

/**
 * Prevents row double-click quick-edit from firing when double-clicking
 * interactive controls inside a table row.
 */
export function shouldHandleRowDoubleClick(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return true;
  return !target.closest(
    'button, a, input, select, textarea, label, [role="button"], [role="radio"]'
  );
}

/**
 * Desktop table scroll wrapper that adds a synchronized horizontal scrollbar
 * directly above the table header whenever the table overflows horizontally.
 */
export function ResponsiveTableScrollContainer({
  children,
  className = '',
}: ResponsiveTableScrollContainerProps) {
  const topScrollRef = useRef<HTMLDivElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const syncingSourceRef = useRef<'top' | 'table' | null>(null);
  const rafRef = useRef<number | null>(null);

  const [scrollWidth, setScrollWidth] = useState(0);
  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false);

  const measureOverflow = useCallback(() => {
    const tableContainer = tableScrollRef.current;
    if (!tableContainer) return;

    const nextScrollWidth = tableContainer.scrollWidth;
    const nextClientWidth = tableContainer.clientWidth;
    const overflowing = nextScrollWidth > nextClientWidth + 1;

    setScrollWidth((prev) => (prev === nextScrollWidth ? prev : nextScrollWidth));
    setHasHorizontalOverflow((prev) => (prev === overflowing ? prev : overflowing));

    if (
      overflowing &&
      topScrollRef.current &&
      topScrollRef.current.scrollLeft !== tableContainer.scrollLeft
    ) {
      topScrollRef.current.scrollLeft = tableContainer.scrollLeft;
    }
  }, []);

  useEffect(() => {
    const tableContainer = tableScrollRef.current;
    if (!tableContainer) return;

    measureOverflow();

    const scheduleMeasure = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        measureOverflow();
      });
    };

    const resizeObserver = new ResizeObserver(scheduleMeasure);
    resizeObserver.observe(tableContainer);
    if (tableContainer.firstElementChild) {
      resizeObserver.observe(tableContainer.firstElementChild);
    }

    const mutationObserver = new MutationObserver(scheduleMeasure);
    mutationObserver.observe(tableContainer, {
      childList: true,
      subtree: true,
    });

    window.addEventListener('resize', scheduleMeasure);

    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [measureOverflow]);

  const handleTopScroll = () => {
    const topEl = topScrollRef.current;
    const tableEl = tableScrollRef.current;
    if (!topEl || !tableEl) return;
    if (syncingSourceRef.current === 'table') return;

    syncingSourceRef.current = 'top';
    tableEl.scrollLeft = topEl.scrollLeft;
    window.requestAnimationFrame(() => {
      if (syncingSourceRef.current === 'top') {
        syncingSourceRef.current = null;
      }
    });
  };

  const handleTableScroll = () => {
    const topEl = topScrollRef.current;
    const tableEl = tableScrollRef.current;
    if (!topEl || !tableEl) return;
    if (syncingSourceRef.current === 'top') return;

    syncingSourceRef.current = 'table';
    topEl.scrollLeft = tableEl.scrollLeft;
    window.requestAnimationFrame(() => {
      if (syncingSourceRef.current === 'table') {
        syncingSourceRef.current = null;
      }
    });
  };

  return (
    <div className={`hidden md:block ${className}`}>
      {hasHorizontalOverflow && (
        <div
          ref={topScrollRef}
          onScroll={handleTopScroll}
          aria-label="Thanh cuộn ngang bảng dữ liệu"
          className="overflow-x-auto overflow-y-hidden border-b border-slate-200/80 bg-slate-50/90 [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar-track]:bg-slate-100 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400"
        >
          <div
            style={{ width: `${scrollWidth}px` }}
            className="h-px pointer-events-none"
          />
        </div>
      )}
      <div
        ref={tableScrollRef}
        onScroll={handleTableScroll}
        className="overflow-x-auto [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar-track]:bg-slate-100 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400"
      >
        {children}
      </div>
    </div>
  );
}
