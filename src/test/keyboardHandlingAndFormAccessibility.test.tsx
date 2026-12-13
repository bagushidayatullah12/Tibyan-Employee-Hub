import fs from 'node:fs';
import path from 'node:path';
import React, { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  installGlobalKeyboardViewportManager,
  resetKeyboardViewportCssState,
} from '@/utils/keyboardViewport';
import { useDialogAccessibility } from '@/hooks/useDialogAccessibility';
import { resetOverlayBackStackForTests } from '@/utils/overlayBackStack';
import { NativeSelect } from '@/components/ui/NativeSelect';
import { EmployeeAutofillInput } from '@/components/organization/EmployeeAutofillInput';
import { LoginPage } from '@/pages/auth/LoginPage';
import { ContractFormModal } from '@/components/contracts/ContractFormModal';
import { PeriodCreateModal } from '@/components/payroll/PeriodCreateModal';
import { PermissionRequestModal } from '@/components/permission/PermissionRequestModal';
import { DocumentVerificationModal } from '@/components/documents/DocumentVerificationModal';
import { DEFAULT_INSTITUTIONS, useAuthStore } from '@/stores/useAuthStore';
import { useUIStore } from '@/stores/useUIStore';
import type { Employee } from '@/types/employee';
import type { EmployeeDocument } from '@/types/document';

const rootDir = process.cwd();

function collectTsxFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxFiles(full));
    } else if (entry.name.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

describe('Keyboard Handling Across All Form Screens, Modals, and Android IME Viewport', () => {
  beforeEach(() => {
    cleanup();
    resetOverlayBackStackForTests();
    resetKeyboardViewportCssState();
    useUIStore.setState({ locale: 'id', theme: 'light' });
    useAuthStore.setState({
      profile: {
        id: 'prof-test-01',
        full_name: 'Fulan Al-Fadhil',
        email: 'fulan@attibyan.sch.id',
        employee_id: 'emp-001',
        institution_id: DEFAULT_INSTITUTIONS[0].id,
      } as never,
      roles: [],
      assignedRoles: [],
      activeRoleCode: null,
      institutions: DEFAULT_INSTITUTIONS,
      activeInstitution: DEFAULT_INSTITUTIONS[0],
      primaryDashboard: 'hr',
      shellKind: 'admin',
      isAuthenticated: true,
      isDemoSession: true,
      isLoading: false,
      error: null,
    });
  });

  afterEach(() => {
    resetOverlayBackStackForTests();
    resetKeyboardViewportCssState();
    vi.restoreAllMocks();
  });

  it('configures AndroidManifest, MainActivity IME insets, index.html interactive-widget, and CSS keyboard rules', () => {
    const manifest = fs.readFileSync(
      path.join(rootDir, 'android/app/src/main/AndroidManifest.xml'),
      'utf8'
    );
    const mainActivity = fs.readFileSync(
      path.join(
        rootDir,
        'android/app/src/main/java/id/sch/attibyan/employeehub/MainActivity.java'
      ),
      'utf8'
    );
    const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
    const indexCss = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');

    expect(manifest).toContain('android:windowSoftInputMode="adjustResize"');
    expect(mainActivity).toContain('WindowInsetsCompat.Type.ime()');
    expect(mainActivity).toContain('--android-keyboard-height');
    expect(mainActivity).toContain('tibyan:native-keyboard');
    expect(mainActivity).toContain('Locale.US');
    expect(indexHtml).toContain('interactive-widget=resizes-content');

    expect(indexCss).toContain('html.nx-keyboard-open [data-floating-nav="true"]');
    expect(indexCss).toContain('scroll-margin-bottom');
    expect(indexCss).toContain('--nx-viewport-height');
    expect(indexCss).toContain('input:not([type])');
  });

  it('has zero hardcoded max-h-[*vh] modal containers left in src/components or src/pages', () => {
    const tsxFiles = [
      ...collectTsxFiles(path.join(rootDir, 'src/components')),
      ...collectTsxFiles(path.join(rootDir, 'src/pages')),
    ];
    const offending: string[] = [];

    for (const file of tsxFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (/\bmax-h-\[\d+vh\]/.test(content)) {
        offending.push(path.relative(rootDir, file));
      }
    }

    expect(offending).toEqual([]);
  });

  it('tracks native Android / visualViewport keyboard open, auto-scrolls focused field, and handles textarea Ctrl+Enter & filter Enter guards', () => {
    const origInnerHeight = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { value: 460, configurable: true, writable: true });
    const uninstall = installGlobalKeyboardViewportManager();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());

    try {
      render(
        <form onSubmit={onSubmit} data-testid="test-form">
          <input
            type="text"
            data-prevent-form-submit-on-enter="true"
            aria-label="Filter Pegawai"
          />
          <textarea aria-label="Catatan" defaultValue="Baris 1" />
          <button type="submit">Kirim</button>
        </form>
      );

      const filterInput = screen.getByLabelText('Filter Pegawai') as HTMLInputElement;
      const textarea = screen.getByLabelText('Catatan') as HTMLTextAreaElement;
      const scrollSpy = vi.fn();
      textarea.scrollIntoView = scrollSpy;
      textarea.getBoundingClientRect = () =>
        ({
          top: 620,
          bottom: 700,
          left: 16,
          right: 300,
          width: 284,
          height: 80,
          x: 16,
          y: 620,
          toJSON: () => ({}),
        }) as DOMRect;

      // Filter input inside a form must not accidentally submit the form on Enter
      fireEvent.keyDown(filterInput, { key: 'Enter' });
      expect(onSubmit).not.toHaveBeenCalled();

      // Focusing textarea + native IME opening toggles nx-keyboard-open and scrolls field into view
      act(() => {
        textarea.focus();
        fireEvent.focusIn(textarea);
        window.dispatchEvent(
          new CustomEvent('tibyan:native-keyboard', {
            detail: { isOpen: true, heightDp: 300, resizedByNative: true },
          })
        );
      });

      expect(document.documentElement.classList.contains('nx-keyboard-open')).toBe(true);
      expect(scrollSpy).toHaveBeenCalled();

      // Plain Enter inside textarea keeps newline instead of submitting
      fireEvent.keyDown(textarea, { key: 'Enter' });
      expect(onSubmit).not.toHaveBeenCalled();

      // Ctrl+Enter submits enclosing form
      fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });
      expect(onSubmit).toHaveBeenCalledTimes(1);

      act(() => {
        window.dispatchEvent(
          new CustomEvent('tibyan:native-keyboard', {
            detail: { isOpen: false, heightDp: 0, resizedByNative: true },
          })
        );
        fireEvent.focusOut(textarea);
      });
    } finally {
      Object.defineProperty(window, 'innerHeight', {
        value: origInnerHeight,
        configurable: true,
        writable: true,
      });
      uninstall();
    }
  });

  it('yields Escape to open child dropdowns before closing modal, and closes only top-most nested dialog', () => {
    const parentClose = vi.fn();
    const childClose = vi.fn();

    const NestedModalFixture = () => {
      const [parentOpen, setParentOpen] = useState(true);
      const [childOpen, setChildOpen] = useState(true);
      const [branch, setBranch] = useState('ikhwan');
      const parentRef = useRef<HTMLDivElement>(null);
      const childRef = useRef<HTMLDivElement>(null);

      useDialogAccessibility({
        isOpen: parentOpen,
        onClose: () => {
          parentClose();
          setParentOpen(false);
        },
        containerRef: parentRef,
      });

      useDialogAccessibility({
        isOpen: childOpen,
        onClose: () => {
          childClose();
          setChildOpen(false);
        },
        containerRef: childRef,
      });

      return (
        <div>
          {parentOpen && (
            <div ref={parentRef} role="dialog" aria-modal="true" tabIndex={-1} data-testid="parent-dialog">
              <NativeSelect
                value={branch}
                onValueChange={setBranch}
                aria-label="Cabang Yayasan"
              >
                <option value="ikhwan">Ikhwan</option>
                <option value="akhwat">Akhwat</option>
              </NativeSelect>
            </div>
          )}
          {childOpen && (
            <div ref={childRef} role="dialog" aria-modal="true" tabIndex={-1} data-testid="child-dialog">
              <button type="button">Nested Action</button>
            </div>
          )}
        </div>
      );
    };

    render(<NestedModalFixture />);

    // First Escape closes only the nested child dialog, not parent
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(childClose).toHaveBeenCalledTimes(1);
    expect(parentClose).not.toHaveBeenCalled();

    // Open NativeSelect inside parent dialog, press Escape -> closes dropdown ONLY
    const combobox = screen.getByRole('combobox');
    fireEvent.click(combobox);
    expect(screen.getByRole('listbox')).toHaveAttribute('data-nx-dropdown-open', 'true');

    fireEvent.keyDown(combobox, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(parentClose).not.toHaveBeenCalled();

    // Next Escape now closes parent dialog cleanly
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(parentClose).toHaveBeenCalledTimes(1);
  });

  it('prevents EmployeeAutofillInput Enter from prematurely submitting an incomplete parent form', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const mockEmployees: Employee[] = [
      {
        id: 'emp-a1',
        employee_code: 'TYB-IKH-001',
        full_name: 'Ustadz Ahmad Fauzi',
        institution_id: DEFAULT_INSTITUTIONS[0].id,
      } as Employee,
    ];

    const AutofillForm = () => {
      const [head, setHead] = useState('');
      return (
        <form onSubmit={onSubmit}>
          <EmployeeAutofillInput
            value={head}
            onChange={(val) => setHead(val)}
            employees={mockEmployees}
          />
          <button type="submit">Simpan</button>
        </form>
      );
    };

    render(<AutofillForm />);
    const input = screen.getByTestId('input-unit-head');

    // First Enter while closed opens suggestions instead of submitting empty form
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('listbox')).toHaveAttribute('data-nx-dropdown-open', 'true');

    // Second Enter while suggestion list is open selects top employee without submitting prematurely
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSubmit).not.toHaveBeenCalled();
    expect((input as HTMLInputElement).value).toBe('Ustadz Ahmad Fauzi');
  });

  it('closes form modals cleanly on Escape (ContractFormModal, PeriodCreateModal, PermissionRequestModal, DocumentVerificationModal)', () => {
    const onCloseContract = vi.fn();
    render(
      <ContractFormModal
        isOpen={true}
        onClose={onCloseContract}
        onSuccess={vi.fn()}
        employees={[]}
      />
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCloseContract).toHaveBeenCalledTimes(1);
    cleanup();

    const onClosePeriod = vi.fn();
    render(
      <PeriodCreateModal
        isOpen={true}
        onClose={onClosePeriod}
        onSuccess={vi.fn()}
        institutionId={DEFAULT_INSTITUTIONS[0].id}
      />
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClosePeriod).toHaveBeenCalledTimes(1);
    cleanup();

    const onClosePermission = vi.fn();
    render(
      <PermissionRequestModal
        isOpen={true}
        onClose={onClosePermission}
        onSuccess={vi.fn()}
      />
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClosePermission).toHaveBeenCalledTimes(1);
    cleanup();

    const onCloseDoc = vi.fn();
    const doc = {
      id: 'doc-001',
      employee_id: 'emp-001',
      category_code: 'ktp_kk',
      title: 'KTP Pegawai',
      file_name: 'ktp.pdf',
      file_path: 'docs/ktp.pdf',
      size_bytes: 512000,
      status: 'pending',
      created_at: new Date().toISOString(),
    } as unknown as EmployeeDocument;

    render(
      <DocumentVerificationModal
        isOpen={true}
        onClose={onCloseDoc}
        onSuccess={vi.fn()}
        document={doc}
      />
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCloseDoc).toHaveBeenCalledTimes(1);
  });

  it('moves LoginPage email Enter (enterKeyHint="next") focus to password input when password is empty', async () => {
    const mockLogin = vi.fn();
    useAuthStore.setState({
      isAuthenticated: false,
      profile: null,
      login: mockLogin,
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText(/^Username atau Email Akun$/i) as HTMLInputElement;
    const passwordInput = screen.getByLabelText(/^Kata Sandi$/i) as HTMLInputElement;

    fireEvent.change(emailInput, { target: { value: 'pegawai@attibyan.sch.id' } });
    emailInput.focus();
    fireEvent.keyDown(emailInput, { key: 'Enter' });

    await waitFor(() => {
      expect(document.activeElement).toBe(passwordInput);
    });
    expect(mockLogin).not.toHaveBeenCalled();
  });
});
