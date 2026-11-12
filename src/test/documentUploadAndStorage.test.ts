import { describe, it, expect, beforeEach, vi } from 'vitest';
import { documentService } from '../modules/documents/documentService';
import { LOCAL_DOCS_STORAGE_KEY } from '../modules/documents/localDocumentStorage';
import * as supabaseModule from '../lib/supabase';

describe('Document Upload & Storage Resilience Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.removeItem(LOCAL_DOCS_STORAGE_KEY);
    vi.restoreAllMocks();
  });

  it('retrieves active document categories', async () => {
    const categories = await documentService.getCategories();
    expect(categories.length).toBeGreaterThanOrEqual(6);
    expect(categories.some((c) => c.code === 'ktp_kk')).toBe(true);
    expect(categories.some((c) => c.code === 'ijazah')).toBe(true);
  });

  it('rejects files exceeding 5MB or invalid MIME types during upload', async () => {
    const oversizedFile = new File(['x'.repeat(6 * 1024 * 1024)], 'dokumen_terlalu_besar.pdf', {
      type: 'application/pdf',
    });

    await expect(
      documentService.uploadDocument({
        employee_id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        category_code: 'ktp_kk',
        title: 'KTP Asli',
        file: oversizedFile,
      })
    ).rejects.toThrow(/melebihi batas maksimum 5 MB/i);

    const invalidTypeFile = new File(['echo hello'], 'script.exe', {
      type: 'application/x-msdownload',
    });

    await expect(
      documentService.uploadDocument({
        employee_id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        category_code: 'ktp_kk',
        title: 'Script',
        file: invalidTypeFile,
      })
    ).rejects.toThrow(/Format file tidak didukung/i);
  });

  it('successfully uploads and retrieves documents when Supabase is running with mock keys (offline/local mode)', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(false);

    const sampleFile = new File(['PDF-MOCK-CONTENT-FOR-TESTING'], 'ktp_bagus_hidayatullah.pdf', {
      type: 'application/pdf',
    });

    const uploaded = await documentService.uploadDocument(
      {
        employee_id: 'emp-001',
        institution_id: '11111111-1111-1111-1111-111111111111',
        category_code: 'ktp_kk',
        title: 'KTP & KK Bagus Hidayatullah',
        file: sampleFile,
      },
      'profile-usr-01'
    );

    expect(uploaded).toBeDefined();
    expect(uploaded.id).toContain('doc-');
    expect(uploaded.title).toBe('KTP & KK Bagus Hidayatullah');
    expect(uploaded.category_code).toBe('ktp_kk');
    expect(uploaded.verification_status).toBe('pending');
    expect(uploaded.size_bytes).toBe(sampleFile.size);

    // Verify document can be retrieved via getDocuments
    const docs = await documentService.getDocuments({ employeeId: 'emp-001' });
    expect(docs.length).toBe(1);
    expect(docs[0].id).toBe(uploaded.id);
    expect(docs[0].title).toBe('KTP & KK Bagus Hidayatullah');
  });

  it('gracefully handles "Invalid Compact JWS" error from Supabase storage and falls back to local storage', async () => {
    // Simulate isSupabaseConfigured returning true, but supabase.storage returning "Invalid Compact JWS"
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(true);

    const mockStorageClient = supabaseModule.supabase.storage;
    vi.spyOn(mockStorageClient, 'from').mockReturnValue({
      upload: vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'Invalid Compact JWS', statusCode: 400 },
      }),
      createSignedUrl: vi.fn(),
      remove: vi.fn(),
    } as unknown as ReturnType<typeof mockStorageClient.from>);

    const sampleFile = new File(['IJAZAH-PDF-TEST-STREAM'], 'ijazah_s1_bagus.pdf', {
      type: 'application/pdf',
    });

    const uploaded = await documentService.uploadDocument(
      {
        employee_id: 'emp-002',
        institution_id: '11111111-1111-1111-1111-111111111111',
        category_code: 'ijazah',
        title: 'Ijazah S1 & Transkrip Nilai',
        file: sampleFile,
      },
      'profile-usr-02'
    );

    expect(uploaded).toBeDefined();
    expect(uploaded.verification_status).toBe('pending');
    expect(uploaded.title).toBe('Ijazah S1 & Transkrip Nilai');

    // Document is saved in local storage and accessible
    const allDocs = await documentService.getDocuments({ employeeId: 'emp-002' });
    expect(allDocs.some((d) => d.id === uploaded.id)).toBe(true);
  });

  it('generates an accessible signed/blob URL for previewing and downloading the uploaded document', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(false);

    const sampleFile = new File(['SURAT-SEHAT-CONTENT'], 'surat_keterangan_sehat.jpg', {
      type: 'image/jpeg',
    });

    const uploaded = await documentService.uploadDocument({
      employee_id: 'emp-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      category_code: 'surat_sehat',
      title: 'Surat Keterangan Sehat 2026',
      file: sampleFile,
    });

    const url = await documentService.createSignedUrl(uploaded.file_path, 120, uploaded.id);
    expect(url).toBeDefined();
    expect(typeof url).toBe('string');
    expect(url.length).toBeGreaterThan(0);
  });

  it('allows Admin HR to verify and approve a pending document', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(false);

    const sampleFile = new File(['KONTRAK-KERJA-DOC'], 'kontrak_kerja_2026.pdf', {
      type: 'application/pdf',
    });

    const uploaded = await documentService.uploadDocument({
      employee_id: 'emp-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      category_code: 'kontrak_kerja',
      title: 'Perjanjian Kerja Waktu Tertentu',
      file: sampleFile,
    });

    expect(uploaded.verification_status).toBe('pending');

    const verified = await documentService.verifyDocument(uploaded.id, 'admin-hr-profile-01');
    expect(verified.verification_status).toBe('verified');
    expect(verified.verified_by).toBe('admin-hr-profile-01');
    expect(verified.verified_at).toBeDefined();

    const reloaded = await documentService.getDocuments({ employeeId: 'emp-001' });
    const target = reloaded.find((d) => d.id === uploaded.id);
    expect(target?.verification_status).toBe('verified');
  });

  it('allows Admin HR to reject a document with mandatory reason', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(false);

    const sampleFile = new File(['BURAM-KTP'], 'ktp_buram.png', {
      type: 'image/png',
    });

    const uploaded = await documentService.uploadDocument({
      employee_id: 'emp-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      category_code: 'ktp_kk',
      title: 'KTP Buram',
      file: sampleFile,
    });

    await expect(
      documentService.rejectDocument(uploaded.id, 'admin-hr-profile-01', '')
    ).rejects.toThrow(/Alasan penolakan dokumen wajib diisi/i);

    const rejected = await documentService.rejectDocument(
      uploaded.id,
      'admin-hr-profile-01',
      'Foto KTP buram dan nomor NIK tidak terbaca jelas'
    );

    expect(rejected.verification_status).toBe('rejected');
    expect(rejected.rejection_reason).toBe('Foto KTP buram dan nomor NIK tidak terbaca jelas');
  });

  it('supports replacing and deleting documents', async () => {
    vi.spyOn(supabaseModule, 'isSupabaseConfigured').mockReturnValue(false);

    const initialFile = new File(['INITIAL-FILE'], 'sertifikat_lama.pdf', {
      type: 'application/pdf',
    });

    const doc = await documentService.uploadDocument({
      employee_id: 'emp-001',
      institution_id: '11111111-1111-1111-1111-111111111111',
      category_code: 'sertifikat_syahadah',
      title: 'Syahadah Tahfizh',
      file: initialFile,
    });

    const newFile = new File(['NEW-REPLACED-FILE'], 'sertifikat_baru_hd.pdf', {
      type: 'application/pdf',
    });

    const replaced = await documentService.replaceDocument(
      doc.id,
      newFile,
      doc.institution_id,
      doc.employee_id,
      doc.category_code
    );

    expect(replaced.file_name).toBe('sertifikat_baru_hd.pdf');
    expect(replaced.verification_status).toBe('pending');

    await documentService.deleteDocument(doc.id, replaced.file_path);

    const afterDelete = await documentService.getDocuments({ employeeId: 'emp-001' });
    expect(afterDelete.some((d) => d.id === doc.id)).toBe(false);
  });
});
