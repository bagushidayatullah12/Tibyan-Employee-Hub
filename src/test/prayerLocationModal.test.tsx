import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PrayerLocationModal } from '../components/layout/PrayerLocationModal';
import { usePrayerLocationStore } from '../stores/usePrayerLocationStore';
import { useUIStore } from '../stores/useUIStore';

describe('PrayerLocationModal Component', () => {
  beforeEach(() => {
    localStorage.clear();
    usePrayerLocationStore.getState().resetToTibyanDefault('IKHWAN');
    useUIStore.getState().setLocale('id');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders nothing when isOpen is false', () => {
    const { container } = render(
      <PrayerLocationModal isOpen={false} onClose={vi.fn()} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders modal dialog with 3 tabs and header when open', () => {
    render(<PrayerLocationModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Atur Lokasi Jadwal Sholat')).toBeInTheDocument();
    expect(screen.getByTestId('tab-gps')).toBeInTheDocument();
    expect(screen.getByTestId('tab-manual')).toBeInTheDocument();
    expect(screen.getByTestId('tab-presets')).toBeInTheDocument();
  });

  it('switches between tabs smoothly', async () => {
    render(<PrayerLocationModal isOpen={true} onClose={vi.fn()} />);

    // Default tab is GPS
    expect(screen.getByTestId('content-tab-gps')).toBeInTheDocument();

    // Click Manual tab
    await act(async () => {
      fireEvent.click(screen.getByTestId('tab-manual'));
    });
    expect(screen.getByTestId('content-tab-manual')).toBeInTheDocument();

    // Click Presets tab
    await act(async () => {
      fireEvent.click(screen.getByTestId('tab-presets'));
    });
    expect(screen.getByTestId('content-tab-presets')).toBeInTheDocument();
  });

  it('allows selecting a campus preset and updates the store', async () => {
    const onClose = vi.fn();
    render(<PrayerLocationModal isOpen={true} onClose={onClose} />);

    // Switch to presets tab
    await act(async () => {
      fireEvent.click(screen.getByTestId('tab-presets'));
    });

    // Select Jakarta preset
    const jktBtn = screen.getByTestId('preset-btn-jakarta_monas');
    await act(async () => {
      fireEvent.click(jktBtn);
    });

    const store = usePrayerLocationStore.getState();
    expect(store.displayNameId).toBe('DKI Jakarta (Monas / Pusat)');
    expect(store.isCustom).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('allows manual administrative hierarchy selection and applies it', async () => {
    const onClose = vi.fn();
    render(<PrayerLocationModal isOpen={true} onClose={onClose} />);

    // Switch to manual tab
    await act(async () => {
      fireEvent.click(screen.getByTestId('tab-manual'));
    });

    // Change province to Sumatera Utara (id 12)
    const provSelect = screen.getByTestId('select-province');
    await act(async () => {
      fireEvent.change(provSelect, { target: { value: '12' } });
    });

    // Change regency to Kota Medan (id 1271)
    const regSelect = screen.getByTestId('select-regency');
    await act(async () => {
      fireEvent.change(regSelect, { target: { value: '1271' } });
    });

    // Wait for districts to load
    await waitFor(() => {
      const distSelect = screen.getByTestId('select-district');
      expect(distSelect).not.toBeDisabled();
    });

    // Click apply manual button
    const applyBtn = screen.getByTestId('btn-apply-manual');
    await act(async () => {
      fireEvent.click(applyBtn);
    });

    const store = usePrayerLocationStore.getState();
    expect(store.regencyName).toBe('Kota Medan');
    expect(store.timezoneLabel).toBe('WIB');
    expect(store.isCustom).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('detects GPS location via mock geolocation and applies it', async () => {
    const onClose = vi.fn();

    // Mock navigator.geolocation
    const mockGeolocation = {
      getCurrentPosition: vi.fn().mockImplementation((success) => {
        success({
          coords: {
            latitude: -5.1477,
            longitude: 119.4327,
            accuracy: 12,
          },
        });
      }),
    };
    vi.stubGlobal('navigator', {
      ...window.navigator,
      geolocation: mockGeolocation,
    });

    render(<PrayerLocationModal isOpen={true} onClose={onClose} />);

    // Click detect GPS
    const detectBtn = screen.getByTestId('btn-detect-gps');
    await act(async () => {
      fireEvent.click(detectBtn);
    });

    // Result box should appear
    await waitFor(() => {
      expect(screen.getByTestId('gps-result-box')).toBeInTheDocument();
    });

    expect(screen.getByText('Kota Makassar')).toBeInTheDocument();
    expect(screen.getByText('WITA')).toBeInTheDocument();

    // Click apply GPS
    const applyGpsBtn = screen.getByTestId('btn-apply-gps');
    await act(async () => {
      fireEvent.click(applyGpsBtn);
    });

    const store = usePrayerLocationStore.getState();
    expect(store.type).toBe('gps');
    expect(store.latitude).toBeCloseTo(-5.1477);
    expect(store.timezoneLabel).toBe('WITA');
    expect(store.isCustom).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('resets to default At Tibyan Ikhwan when reset button clicked', async () => {
    const onClose = vi.fn();
    // Pre-set to custom
    usePrayerLocationStore.getState().applyPreset({
      id: 'custom_test',
      nameId: 'Custom Test',
      nameAr: 'مخصص',
      descriptionId: 'Desc',
      descriptionAr: 'وصف',
      latitude: -7.0,
      longitude: 110.0,
      timezoneOffset: 7,
      timezoneLabel: 'WIB',
      provinceName: 'Jawa Tengah',
      regencyName: 'Semarang',
    });
    expect(usePrayerLocationStore.getState().isCustom).toBe(true);

    render(<PrayerLocationModal isOpen={true} onClose={onClose} />);

    // Switch to presets tab
    await act(async () => {
      fireEvent.click(screen.getByTestId('tab-presets'));
    });

    // Click reset default button
    const resetBtn = screen.getByTestId('btn-reset-default');
    await act(async () => {
      fireEvent.click(resetBtn);
    });

    const store = usePrayerLocationStore.getState();
    expect(store.isCustom).toBe(false);
    expect(store.displayNameId).toContain('Ponpes At Tibyan Ikhwan');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports Arabic locale properly', () => {
    useUIStore.getState().setLocale('ar');
    render(<PrayerLocationModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByText('ضبط موقع مواقيت الصلاة')).toBeInTheDocument();
    expect(screen.getByText('تحديد GPS تلقائي')).toBeInTheDocument();
  });
});
