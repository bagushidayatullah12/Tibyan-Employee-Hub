import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminEmployeesPage } from '../pages/admin/AdminEmployeesPage';
import { TableSideScrollSlider } from '../components/common';
import { useTableSideScroll } from '../hooks/useTableSideScroll';
import { useAuthStore } from '../stores/useAuthStore';
import { useUIStore } from '../stores/useUIStore';

function TableSliderHarness() {
  const scroll = useTableSideScroll();
  return (
    <div>
      <TableSideScrollSlider
        position="top"
        testIdPrefix="harness-slider"
        scrollPercent={scroll.scrollPercent}
        canScrollLeft={scroll.canScrollLeft}
        canScrollRight={scroll.canScrollRight}
        onScrollLeft={scroll.handleScrollLeft}
        onScrollRight={scroll.handleScrollRight}
        onScrollToStart={scroll.handleScrollToStart}
        onScrollToEnd={scroll.handleScrollToEnd}
        onSliderChange={scroll.handleSliderChange}
        onWheel={scroll.handleSliderBarWheel}
      />
      <div
        ref={scroll.containerRef}
        data-testid="harness-scroll-container"
        style={{ width: '360px', overflowX: 'auto' }}
      >
        <div style={{ width: '1240px' }} />
      </div>
    </div>
  );
}

describe('Non-Passive Wheel Listener Regression (Side-Scroll Slider Bars)', () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({ locale: 'id' });
    useAuthStore.setState({
      roles: [
        {
          id: 'r1',
          profile_id: 'p1',
          role_id: 'role-hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
    });
  });

  it('attaches native { passive: false } wheel listeners on top and bottom slider bars in AdminEmployeesPage and cleans up on unmount', () => {
    const addSpy = vi.spyOn(HTMLDivElement.prototype, 'addEventListener');
    const removeSpy = vi.spyOn(HTMLDivElement.prototype, 'removeEventListener');
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const { unmount } = render(
        <MemoryRouter>
          <AdminEmployeesPage />
        </MemoryRouter>
      );

      const topBar = screen.getByTestId('employee-table-slider-bar-top');
      const bottomBar = screen.getByTestId('employee-table-slider-bar-bottom');

      const topWheelAdds = addSpy.mock.calls.filter(
        ([type, , options], idx) =>
          type === 'wheel' &&
          addSpy.mock.contexts[idx] === topBar &&
          typeof options === 'object' &&
          options !== null &&
          options.passive === false
      );
      const bottomWheelAdds = addSpy.mock.calls.filter(
        ([type, , options], idx) =>
          type === 'wheel' &&
          addSpy.mock.contexts[idx] === bottomBar &&
          typeof options === 'object' &&
          options !== null &&
          options.passive === false
      );

      expect(topWheelAdds.length).toBeGreaterThanOrEqual(1);
      expect(bottomWheelAdds.length).toBeGreaterThanOrEqual(1);

      const tableWrapper = document.querySelector('.overflow-x-auto > table')
        ?.parentElement as HTMLDivElement | null;
      expect(tableWrapper).not.toBeNull();
      Object.defineProperty(tableWrapper!, 'scrollWidth', { value: 1400, configurable: true });
      Object.defineProperty(tableWrapper!, 'clientWidth', { value: 400, configurable: true });

      const topWheelEvent = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: 120,
      });
      fireEvent(topBar, topWheelEvent);

      expect(topWheelEvent.defaultPrevented).toBe(true);
      expect(tableWrapper!.scrollLeft).toBe(120);

      const bottomWheelEvent = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: 80,
      });
      fireEvent(bottomBar, bottomWheelEvent);

      expect(bottomWheelEvent.defaultPrevented).toBe(true);
      expect(tableWrapper!.scrollLeft).toBe(200);

      const nonCancelableWheel = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: false,
        deltaY: 50,
      });
      expect(() => fireEvent(topBar, nonCancelableWheel)).not.toThrow();
      expect(nonCancelableWheel.defaultPrevented).toBe(false);
      expect(tableWrapper!.scrollLeft).toBe(250);

      const passiveWarnings = consoleErrorSpy.mock.calls.filter((call) =>
        call.some((arg) => String(arg).toLowerCase().includes('passive'))
      );
      expect(passiveWarnings).toHaveLength(0);

      unmount();

      const topWheelRemovals = removeSpy.mock.calls.filter(
        ([type], idx) => type === 'wheel' && removeSpy.mock.contexts[idx] === topBar
      );
      const bottomWheelRemovals = removeSpy.mock.calls.filter(
        ([type], idx) => type === 'wheel' && removeSpy.mock.contexts[idx] === bottomBar
      );
      expect(topWheelRemovals.length).toBeGreaterThanOrEqual(1);
      expect(bottomWheelRemovals.length).toBeGreaterThanOrEqual(1);
    } finally {
      addSpy.mockRestore();
      removeSpy.mockRestore();
      consoleErrorSpy.mockRestore();
    }
  });

  it('attaches native { passive: false } wheel listener in TableSideScrollSlider + useTableSideScroll', () => {
    const addSpy = vi.spyOn(HTMLDivElement.prototype, 'addEventListener');
    const removeSpy = vi.spyOn(HTMLDivElement.prototype, 'removeEventListener');

    try {
      const { unmount } = render(<TableSliderHarness />);

      const bar = screen.getByTestId('harness-slider-bar-top');
      const container = screen.getByTestId('harness-scroll-container') as HTMLDivElement;
      Object.defineProperty(container, 'scrollWidth', { value: 1240, configurable: true });
      Object.defineProperty(container, 'clientWidth', { value: 360, configurable: true });

      const wheelAdds = addSpy.mock.calls.filter(
        ([type, , options], idx) =>
          type === 'wheel' &&
          addSpy.mock.contexts[idx] === bar &&
          typeof options === 'object' &&
          options !== null &&
          options.passive === false
      );
      expect(wheelAdds.length).toBe(1);

      const cancelableEvent = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        deltaY: 160,
      });
      fireEvent(bar, cancelableEvent);

      expect(cancelableEvent.defaultPrevented).toBe(true);
      expect(container.scrollLeft).toBe(160);

      const nonCancelableEvent = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: false,
        deltaY: 40,
      });
      expect(() => fireEvent(bar, nonCancelableEvent)).not.toThrow();
      expect(nonCancelableEvent.defaultPrevented).toBe(false);
      expect(container.scrollLeft).toBe(200);

      unmount();

      const wheelRemovals = removeSpy.mock.calls.filter(
        ([type], idx) => type === 'wheel' && removeSpy.mock.contexts[idx] === bar
      );
      expect(wheelRemovals.length).toBe(1);
    } finally {
      addSpy.mockRestore();
      removeSpy.mockRestore();
    }
  });
});
