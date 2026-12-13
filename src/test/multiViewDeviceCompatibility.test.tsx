import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useUIStore } from '../stores/useUIStore';
import { useAuthStore } from '../stores/useAuthStore';
import { DEMO_USERS } from '../modules/auth/demoUsers';
import { AdminTopbar } from '../components/layout/AdminTopbar';
import { AdminSidebar } from '../components/layout/AdminSidebar';
import { AdminShell } from '../components/layout/AdminShell';
import { EmployeeShell } from '../components/layout/EmployeeShell';
import { EmployeeMenuPage } from '../pages/employee/EmployeeMenuPage';

describe('Multi-View Device Compatibility Suite (Desktop/Laptop, Mobile, Tablet/iPad)', () => {
  const adminFixture = DEMO_USERS.find((u) => u.roles.some((r) => r.role_code === 'super_admin'))!;
  const pegawaiFixture = DEMO_USERS.find((u) => u.roles.some((r) => r.role_code === 'pegawai'))!;

  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({
      theme: 'light',
      locale: 'id',
      activeViewMode: 'admin',
      isSidebarOpen: true,
      isMobileMenuOpen: false,
    });

    useAuthStore.getState().setMockSession(
      adminFixture.profile,
      adminFixture.roles,
      adminFixture.targetInstitution
    );
  });

  describe('1. Mobile Menu State & Drawer Actions in useUIStore', () => {
    it('menginisialisasi isMobileMenuOpen dengan false secara default', () => {
      expect(useUIStore.getState().isMobileMenuOpen).toBe(false);
    });

    it('toggleMobileMenu dapat membuka dan menutup menu mobile secara reaktif', () => {
      useUIStore.getState().toggleMobileMenu();
      expect(useUIStore.getState().isMobileMenuOpen).toBe(true);

      useUIStore.getState().toggleMobileMenu();
      expect(useUIStore.getState().isMobileMenuOpen).toBe(false);
    });

    it('setMobileMenuOpen dapat mengatur status menu drawer secara eksplisit', () => {
      useUIStore.getState().setMobileMenuOpen(true);
      expect(useUIStore.getState().isMobileMenuOpen).toBe(true);

      useUIStore.getState().setMobileMenuOpen(false);
      expect(useUIStore.getState().isMobileMenuOpen).toBe(false);
    });
  });

  describe('2. AdminTopbar Multi-Device Compatibility', () => {
    it('tidak merender tombol hamburger trigger pada tampilan mobile (navigasi eksklusif bottom nav)', () => {
      render(
        <MemoryRouter>
          <AdminTopbar />
        </MemoryRouter>
      );

      // Verifikasi hamburger trigger dihapus
      expect(screen.queryByTestId('admin-mobile-menu-trigger')).not.toBeInTheDocument();
      // Verifikasi logo mobile terpasang
      const mobileLogo = screen.getByAltText('Tibyan Logo');
      expect(mobileLogo).toBeInTheDocument();
    });
  });

  describe('3. AdminSidebar Multi-Device Layout (Desktop Sidebar Eksklusif)', () => {
    it('merender desktop sidebar dengan class hidden md:flex', () => {
      render(
        <MemoryRouter>
          <AdminSidebar />
        </MemoryRouter>
      );

      const desktopSidebar = screen.getByTestId('admin-sidebar');
      expect(desktopSidebar).toBeInTheDocument();
      expect(desktopSidebar).toHaveClass('hidden');
      expect(desktopSidebar).toHaveClass('md:flex');
    });

    it('tidak merender mobile drawer dan backdrop pada sidebar (eksklusif bottom navbar)', () => {
      useUIStore.setState({ isMobileMenuOpen: true });
      render(
        <MemoryRouter>
          <AdminSidebar />
        </MemoryRouter>
      );

      expect(screen.queryByTestId('admin-mobile-sidebar')).not.toBeInTheDocument();
      expect(screen.queryByTestId('admin-mobile-backdrop')).not.toBeInTheDocument();
    });
  });

  describe('4. EmployeeShell Multi-Device Layout (Mobile, Tablet/iPad, Desktop)', () => {
    it('merender desktop sidebar dan container responsif w-full (kompatibel layar lebar >14 inch) pada tampilan desktop (>= 768px)', () => {
      useAuthStore.getState().setMockSession(
        pegawaiFixture.profile,
        pegawaiFixture.roles,
        pegawaiFixture.targetInstitution
      );

      // Default in JSDOM: innerWidth = 1024 (desktop)
      window.innerWidth = 1024;
      window.dispatchEvent(new Event('resize'));

      const { container } = render(
        <MemoryRouter>
          <EmployeeShell />
        </MemoryRouter>
      );

      // Verifikasi desktop sidebar menu terpasang dan bottom dock tidak menutupi desktop
      const desktopSidebar = screen.getByTestId('employee-sidebar');
      expect(desktopSidebar).toBeInTheDocument();
      expect(desktopSidebar).toHaveClass('hidden');
      expect(desktopSidebar).toHaveClass('md:flex');
      expect(screen.queryByTestId('employee-bottom-nav')).not.toBeInTheDocument();

      const mainElement = container.querySelector('main');
      expect(mainElement).toBeInTheDocument();
      expect(mainElement).toHaveClass('w-full');
      expect(mainElement?.parentElement).toBeInTheDocument();

      // Verifikasi container konten membentang penuh (w-full) tanpa batas sempit max-w-5xl
      const contentContainer = mainElement?.querySelector('div');
      expect(contentContainer).toHaveClass('w-full');
      expect(contentContainer).not.toHaveClass('max-w-5xl');

      const navElement = container.querySelector('nav');
      expect(navElement).toBeInTheDocument();
    });

    it('merender mobile bottom navbar dan tanpa sidebar menu/hamburger pada tampilan mobile (< 768px)', () => {
      useAuthStore.getState().setMockSession(
        pegawaiFixture.profile,
        pegawaiFixture.roles,
        pegawaiFixture.targetInstitution
      );

      // Switch viewport to mobile
      window.innerWidth = 375;
      window.dispatchEvent(new Event('resize'));

      render(
        <MemoryRouter>
          <EmployeeShell />
        </MemoryRouter>
      );

      // Verifikasi mobile bottom nav aktif dan desktop sidebar tidak ada
      const bottomNav = screen.getByTestId('employee-bottom-nav');
      expect(bottomNav).toBeInTheDocument();
      expect(screen.queryByTestId('employee-sidebar')).not.toBeInTheDocument();

      // Verifikasi tombol hamburger trigger dan mobile drawer tidak ada
      expect(screen.queryByTestId('employee-mobile-menu-trigger')).not.toBeInTheDocument();
      expect(screen.queryByTestId('employee-mobile-sidebar')).not.toBeInTheDocument();

      // Reset width back to desktop
      window.innerWidth = 1024;
      window.dispatchEvent(new Event('resize'));
    });

    it('menyediakan seluruh 5 item navigasi esensial pegawai', () => {
      window.innerWidth = 1024;
      window.dispatchEvent(new Event('resize'));

      render(
        <MemoryRouter>
          <EmployeeShell />
        </MemoryRouter>
      );

      expect(screen.getByText('Beranda')).toBeInTheDocument();
      expect(screen.getByText('Cuti')).toBeInTheDocument();
      expect(screen.getByText('Paycheck')).toBeInTheDocument();
      expect(screen.getByText('Dokumen')).toBeInTheDocument();
      expect(screen.getByText('Profil')).toBeInTheDocument();
    });

    it('merender floating bottom navbar dengan tepat 5 menu pada mobile view termasuk menu Lainnya', () => {
      window.innerWidth = 390;
      window.dispatchEvent(new Event('resize'));

      render(
        <MemoryRouter initialEntries={['/']}>
          <EmployeeShell />
        </MemoryRouter>
      );

      const bottomNav = screen.getByTestId('employee-bottom-nav');
      expect(bottomNav).toBeInTheDocument();

      // Memastikan tepat 5 tombol link pada bottom navigation bar
      const links = bottomNav.querySelectorAll('a');
      expect(links).toHaveLength(5);

      // Verifikasi label kelima menu
      expect(within(bottomNav).getByText('Beranda')).toBeInTheDocument();
      expect(within(bottomNav).getByText('Cuti')).toBeInTheDocument();
      expect(within(bottomNav).getByText('Izin')).toBeInTheDocument();
      expect(within(bottomNav).getByText('Paycheck')).toBeInTheDocument();
      expect(within(bottomNav).getByText('Lainnya')).toBeInTheDocument();

      // Reset width back to desktop
      window.innerWidth = 1024;
      window.dispatchEvent(new Event('resize'));
    });
  });

  describe('5. AdminShell Multi-Device Container Padding and Full-Width Layout', () => {
    it('merender AdminShell dengan padding responsif dan container w-full bebas batasan sempit max-w-7xl', () => {
      const { container } = render(
        <MemoryRouter>
          <AdminShell />
        </MemoryRouter>
      );

      const mainElement = container.querySelector('main');
      expect(mainElement).toBeInTheDocument();
      expect(mainElement).toHaveClass('p-3');
      expect(mainElement).toHaveClass('sm:p-5');
      expect(mainElement).toHaveClass('md:p-8');
      expect(mainElement).toHaveClass('w-full');

      const contentContainer = mainElement?.querySelector('div');
      expect(contentContainer).toHaveClass('w-full');
      expect(contentContainer).not.toHaveClass('max-w-7xl');
    });

    it('merender floating bottom navbar dengan 5 menu pada AdminShell di mobile view (< 768px)', () => {
      window.innerWidth = 390;
      window.dispatchEvent(new Event('resize'));

      render(
        <MemoryRouter initialEntries={['/']}>
          <AdminShell />
        </MemoryRouter>
      );

      const bottomNav = screen.getByTestId('admin-bottom-nav');
      expect(bottomNav).toBeInTheDocument();

      const links = bottomNav.querySelectorAll('a');
      expect(links).toHaveLength(5);

      expect(within(bottomNav).getByText('Dashboard')).toBeInTheDocument();
      expect(within(bottomNav).getByText('Pegawai')).toBeInTheDocument();
      expect(within(bottomNav).getByText('Cuti')).toBeInTheDocument();
      expect(within(bottomNav).queryByText('Persetujuan Cuti')).not.toBeInTheDocument();
      expect(within(bottomNav).getByText('Dokumen')).toBeInTheDocument();
      expect(within(bottomNav).getByText('Lainnya')).toBeInTheDocument();

      // Reset width back to desktop
      window.innerWidth = 1024;
      window.dispatchEvent(new Event('resize'));
    });
  });

  describe('6. EmployeeMenuPage (Menu Lainnya)', () => {
    it('menampilkan seluruh menu tambahan dan preferensi yang tidak termuat pada bottom navigation bar', () => {
      render(
        <MemoryRouter>
          <EmployeeMenuPage />
        </MemoryRouter>
      );

      // Header halaman
      expect(screen.getByText('Menu Lainnya')).toBeInTheDocument();

      // Kartu status kepegawaian
      expect(screen.getByText('Status Kepegawaian')).toBeInTheDocument();
      expect(screen.getByText('Pegawai Aktif')).toBeInTheDocument();
      expect(screen.getByText('Lihat & Kelola Profil Lengkap')).toBeInTheDocument();

      // Menu-menu layanan tambahan
      expect(screen.getByText('Profil Pegawai')).toBeInTheDocument();
      expect(screen.getByText('Penilaian Kinerja')).toBeInTheDocument();
      expect(screen.getByText('Pengumuman & Siaran')).toBeInTheDocument();
      expect(screen.getByText('Presensi Mandiri')).toBeInTheDocument();
      expect(screen.getByText('Struktur Organisasi')).toBeInTheDocument();

      // Preferensi dan Akun
      expect(screen.getByText('Pengaturan & Preferensi')).toBeInTheDocument();
      expect(screen.getByText('Bahasa Tampilan')).toBeInTheDocument();
      expect(screen.getByText('Tema Tampilan')).toBeInTheDocument();
      expect(screen.getByText('Keluar dari Akun')).toBeInTheDocument();

      // Fitur Peta Situs Aplikasi telah dihapus dari Menu Lainnya
      expect(screen.queryByTestId('toggle-menu-sitemap')).not.toBeInTheDocument();
      expect(screen.queryByTestId('sitemap-index')).not.toBeInTheDocument();
      expect(screen.queryByText(/Peta Situs Aplikasi/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/عرض خريطة صفحات التطبيق/)).not.toBeInTheDocument();
    });

    it('menjamin paritas penuh antara Desktop Sidebar EmployeeShell dan Mobile EmployeeMenuPage untuk akun pegawai (tanpa menu admin-only yang diblokir ScopeGuard)', () => {
      useAuthStore.getState().setMockSession(
        pegawaiFixture.profile,
        pegawaiFixture.roles,
        pegawaiFixture.targetInstitution
      );
      useUIStore.setState({ activeViewMode: 'employee' });

      // 1. Desktop sidebar
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 1280,
      });
      window.dispatchEvent(new Event('resize'));

      render(
        <MemoryRouter initialEntries={['/']}>
          <EmployeeShell />
        </MemoryRouter>
      );

      const desktopSidebar = screen.getByTestId('employee-sidebar');
      const desktopPaths = Array.from(desktopSidebar.querySelectorAll('a[href]')).map(
        (anchor) => anchor.getAttribute('href')
      );

      expect(desktopPaths).toContain('/performance');
      expect(desktopPaths).toContain('/announcements');
      expect(desktopPaths).not.toContain('/attendance');
      expect(desktopPaths).not.toContain('/organization');
      cleanup();

      // 2. Mobile EmployeeMenuPage (/menu)
      const menuRender = render(
        <MemoryRouter initialEntries={['/menu']}>
          <EmployeeMenuPage />
        </MemoryRouter>
      );

      // Penilaian Kinerja & Pengumuman tetap ada dan selaras dengan desktop sidebar
      expect(screen.getByText('Penilaian Kinerja')).toBeInTheDocument();
      expect(screen.getByText('Pengumuman & Siaran')).toBeInTheDocument();

      // Modul Admin-only tidak muncul di menu pegawai mobile agar identik dengan desktop view
      expect(screen.queryByText('Presensi Mandiri')).not.toBeInTheDocument();
      expect(screen.queryByText('Struktur Organisasi')).not.toBeInTheDocument();

      // Setiap rute kartu layanan di EmployeeMenuPage harus memiliki padanan di Desktop Sidebar
      const menuRoutes = Array.from(menuRender.container.querySelectorAll('a[href]')).map(
        (anchor) => anchor.getAttribute('href')
      );
      menuRoutes.forEach((routePath) => {
        expect(desktopPaths).toContain(routePath);
      });
    });
  });
});
