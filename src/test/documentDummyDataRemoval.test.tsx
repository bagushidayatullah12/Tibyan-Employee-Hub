import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { documentService } from '../modules/documents/documentService';
import {
  localDocumentStorage,
  LOCAL_DOCS_STORAGE_KEY,
  isDummyDocument,
} from '../modules/documents/localDocumentStorage';
import { AdminDocumentsPage } from '../pages/admin/AdminDocumentsPage';
import { useAuthStore } from '../stores/useAuthStore';
import * as supabaseModule from '../lib/supabase';
import type { EmployeeDocument } from '../types/document';

describe('Document Dummy Data Removal & Default Empty System Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.removeItem(LOCAL_DOCS_STORAGE_KEY);
    vi.restoreAllMocks();

    useAuthStore.setState({
      profile: {
        id: 'usr-admin-hr-ikhwan',
        auth_user_id: 'auth-admin-hr',
        institution_id: '11111111-1111-1111-1111-111111111111',
        full_name: 'FATTAH ALISYAHPUTRA HARAHAP, S.Pd.',
        email: 'fattah.alisyahputra@tibyan.sch.id',
        status: 'active',
        preferred_language: 'id',
        preferred_theme: 'system',
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      roles: [
        {
          id: 'ra-01',
          profile_id: 'usr-admin-hr-ikhwan',
          role_id: 'r-hr',
          role_code: 'admin_hr',
          role_name: 'Admin HR',
          institution_id: '11111111-1111-1111-1111-111111111111',
          scope_type: 'institution',
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      isAuthenticated: true,
      isLoading: false,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('1. isDummyDocument accurately identifies and flags all 3 sample dummy documents', () => {
    expect(
      isDummyDocument({
        id: 'eeeeee01-0000-0000-0000-000000000001',
        file_name: 'ktp_abdullah.pdf',
        title: 'KTP Abdullah Halim',
      })
    ).toBe(true);

    expect(
      isDummyDocument({
        id: 'eeeeee02-0000-0000-0000-000000000002',
        file_name: 'ijazah_s1.pdf',
        title: 'Ijazah S1 UIN Syarif Hidayatullah',
      })
    ).toBe(true);

    expect(
      isDummyDocument({
        id: 'eeeeee03-0000-0000-0000-000000000003',
        file_name: 'syahadah_30juz.pdf',
        title: 'Syahadah Tahfizh 30 Juz',
      })
    ).toBe(true);

    // Legitimate document should not be flagged
    expect(
      isDummyDocument({
        id: 'doc-real-123456',
        file_name: 'ktp_pegawai_asli.pdf',
        title: 'KTP Asli Pegawai',
      })
    ).toBe(false);
  });

  it('2. localDocumentStorage purges legacy dummy documents from localStorage and returns empty array', () => {
    const legacyStaleDocs: EmployeeDocument[] = [
      {
        id: 'eeeeee01-0000-0000-0000-000000000001',
        employee_id: 'bbbbbbbb-0012-0000-0000-000000000012',
        institution_id: '11111111-1111-1111-1111-111111111111',
        category_code: 'ktp_kk',
        title: 'KTP Abdullah Halim',
        file_path: '1111/docs/ktp_abdullah.pdf',
        file_name: 'ktp_abdullah.pdf',
        mime_type: 'application/pdf',
        size_bytes: 125400,
        verification_status: 'verified',
        expiry_reminder_days: 0,
        is_latest: true,
        created_at: '2026-10-24T08:00:00Z',
        updated_at: '2026-10-24T08:00:00Z',
      },
      {
        id: 'eeeeee03-0000-0000-0000-000000000003',
        employee_id: 'bbbbbbbb-0012-0000-0000-000000000012',
        institution_id: '11111111-1111-1111-1111-111111111111',
        category_code: 'sertifikat_syahadah',
        title: 'Syahadah Tahfizh 30 Juz',
        file_path: '1111/docs/syahadah_30juz.pdf',
        file_name: 'syahadah_30juz.pdf',
        mime_type: 'application/pdf',
        size_bytes: 412000,
        verification_status: 'pending',
        expiry_reminder_days: 0,
        is_latest: true,
        created_at: '2026-10-24T08:00:00Z',
        updated_at: '2026-10-24T08:00:00Z',
      },
    ];

    // Seed stale localStorage as if previously cached in the browser
    localStorage.setItem(LOCAL_DOCS_STORAGE_KEY, JSON.stringify(legacyStaleDocs));

    const retrieved = localDocumentStorage.getDocuments();
    expect(retrieved).toEqual([]);

    // Verify localStorage was cleaned
    const cleanInStorage = JSON.parse(localStorage.getItem(LOCAL_DOCS_STORAGE_KEY) || '[]');
    expect(cleanInStorage).toEqual([]);
  });

  it('3. documentService.getDocuments filters out dummy documents from remote Supabase query', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const mockQueryBuilder = {
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      then: (resolve: (val: unknown) => void) =>
        resolve({
          data: [
            {
              id: 'eeeeee01-0000-0000-0000-000000000001',
              employee_id: 'bbbbbbbb-0012-0000-0000-000000000012',
              institution_id: '11111111-1111-1111-1111-111111111111',
              category_code: 'ktp_kk',
              title: 'KTP Abdullah Halim',
              file_path: '1111/docs/ktp_abdullah.pdf',
              file_name: 'ktp_abdullah.pdf',
              mime_type: 'application/pdf',
              size_bytes: 125400,
              verification_status: 'verified',
              is_latest: true,
              created_at: '2026-10-24T08:00:00Z',
              updated_at: '2026-10-24T08:00:00Z',
            },
          ],
          error: null,
        }),
    };

    vi.spyOn(supabaseModule.supabase, 'from').mockReturnValue(
      mockQueryBuilder as unknown as ReturnType<typeof supabaseModule.supabase.from>
    );

    const docs = await documentService.getDocuments();
    expect(docs).toEqual([]);
  });

  it('4. AdminDocumentsPage renders clean empty state when no documents are uploaded yet', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(false);

    render(
      <BrowserRouter>
        <AdminDocumentsPage />
      </BrowserRouter>
    );

    // Initial loading should finish
    await waitFor(() => {
      expect(screen.queryByText(/Memuat data dokumen.../i)).toBeNull();
    });

    // Check header
    expect(screen.getByText('Pusat Verifikasi Dokumen')).toBeDefined();

    // In default pending tab, empty message should be visible
    expect(screen.getByText('Tidak Ada Antrean Verifikasi')).toBeDefined();
    expect(
      screen.getByText(/Saat ini tidak ada berkas yang menunggu verifikasi dari pegawai/i)
    ).toBeDefined();

    // Count for Semua Dokumen should be 0
    expect(screen.getByText('Semua Dokumen')).toBeDefined();
  });

  it('5. Uploading a legitimate new document works and appears without conflict', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(false);

    const realFile = new File(['REAL-PDF-CONTENT'], 'ktp_ahmad_fauzi.pdf', {
      type: 'application/pdf',
    });

    const newDoc = await documentService.uploadDocument(
      {
        employee_id: 'bbbbbbbb-0003-0000-0000-000000000003',
        institution_id: '11111111-1111-1111-1111-111111111111',
        category_code: 'ktp_kk',
        title: 'KTP Asli Ustadz Ahmad Fauzi',
        file: realFile,
      },
      'usr-admin-hr-ikhwan'
    );

    expect(newDoc).toBeDefined();
    expect(newDoc.title).toBe('KTP Asli Ustadz Ahmad Fauzi');
    expect(newDoc.file_name).toBe('ktp_ahmad_fauzi.pdf');

    const allDocs = await documentService.getDocuments();
    expect(allDocs.length).toBe(1);
    expect(allDocs[0].title).toBe('KTP Asli Ustadz Ahmad Fauzi');
  });
});
