import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  Button,
  Input,
  Badge,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../components/ui';

describe('shadcn UI Architecture & Components Suite', () => {
  const rootDir = path.resolve(__dirname, '../../');

  describe('1. Configuration & Tooling (components.json & Tailwind)', () => {
    it('provides valid components.json configured for Vite, React, and Full Minimalism', () => {
      const componentsJsonPath = path.join(rootDir, 'components.json');
      expect(fs.existsSync(componentsJsonPath)).toBe(true);

      const config = JSON.parse(fs.readFileSync(componentsJsonPath, 'utf-8'));
      expect(config.style).toBe('default');
      expect(config.rsc).toBe(false);
      expect(config.tsx).toBe(true);
      expect(config.tailwind.config).toBe('tailwind.config.js');
      expect(config.tailwind.css).toBe('src/index.css');
      expect(config.aliases.components).toBe('@/components');
      expect(config.aliases.ui).toBe('@/components/ui');
      expect(config.aliases.utils).toBe('@/utils/cn');
    });

    it('verifies tailwind.config.js contains tailwindcss-animate plugin', () => {
      const tailwindConfigPath = path.join(rootDir, 'tailwind.config.js');
      const content = fs.readFileSync(tailwindConfigPath, 'utf-8');
      expect(content).toContain('tailwindcssAnimate');
      expect(content).toContain('plugins: [tailwindcssAnimate]');
    });
  });

  describe('2. Core Primitive Components Rendering & Variants', () => {
    it('renders Button with variants and sizes', () => {
      render(
        <div>
          <Button variant="default">Simpan</Button>
          <Button variant="destructive">Hapus</Button>
          <Button variant="outline">Batal</Button>
          <Button variant="secondary">Ekspor</Button>
          <Button variant="ghost">Bantuan</Button>
          <Button size="sm">Kecil</Button>
          <Button size="lg">Besar</Button>
        </div>
      );

      const defaultBtn = screen.getByText('Simpan');
      expect(defaultBtn).toBeInTheDocument();
      expect(defaultBtn.className).toContain('bg-[var(--nx-ink)]');

      const destBtn = screen.getByText('Hapus');
      expect(destBtn.className).toContain('bg-[var(--nx-danger)]');

      const outlineBtn = screen.getByText('Batal');
      expect(outlineBtn.className).toContain('border-[var(--nx-hairline-strong)]');
    });

    it('renders Input with flat pill-like field styling and accessible focus', () => {
      render(<Input placeholder="Cari data pegawai..." defaultValue="Ustadz" />);
      const input = screen.getByPlaceholderText('Cari data pegawai...') as HTMLInputElement;

      expect(input).toBeInTheDocument();
      expect(input.value).toBe('Ustadz');
      expect(input.className).toContain('bg-[var(--nx-field)]');
      expect(input.className).toContain('rounded-[20px]');

      fireEvent.change(input, { target: { value: 'Ahmad' } });
      expect(input.value).toBe('Ahmad');
    });

    it('renders Badge with high-contrast semantic variants', () => {
      render(
        <div>
          <Badge variant="default">Utama</Badge>
          <Badge variant="success">Aktif</Badge>
          <Badge variant="destructive">Ditolak</Badge>
          <Badge variant="warning">Menunggu</Badge>
          <Badge variant="info">Info</Badge>
        </div>
      );

      expect(screen.getByText('Utama')).toBeInTheDocument();
      expect(screen.getByText('Aktif').className).toContain('text-feedback-success');
      expect(screen.getByText('Ditolak').className).toContain('text-feedback-danger');
      expect(screen.getByText('Menunggu').className).toContain('text-feedback-warning');
      expect(screen.getByText('Info').className).toContain('text-feedback-info');
    });

    it('renders Card with Header, Title, Description, Content, and Footer', () => {
      render(
        <Card data-testid="test-card">
          <CardHeader>
            <CardTitle>Ringkasan Presensi</CardTitle>
            <CardDescription>Rekapitulasi kehadiran cabang Ikhwan</CardDescription>
          </CardHeader>
          <CardContent>
            <p>Tingkat kehadiran: 98.5%</p>
          </CardContent>
          <CardFooter>
            <Button size="sm">Lihat Detail</Button>
          </CardFooter>
        </Card>
      );

      expect(screen.getByTestId('test-card')).toBeInTheDocument();
      expect(screen.getByText('Ringkasan Presensi')).toBeInTheDocument();
      expect(screen.getByText('Rekapitulasi kehadiran cabang Ikhwan')).toBeInTheDocument();
      expect(screen.getByText('Tingkat kehadiran: 98.5%')).toBeInTheDocument();
      expect(screen.getByText('Lihat Detail')).toBeInTheDocument();
    });

    it('renders Table structure with headers and rows', () => {
      render(
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nama</TableHead>
              <TableHead>Cabang</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Ustadz Zaid</TableCell>
              <TableCell>Ikhwan</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      );

      expect(screen.getByText('Nama')).toBeInTheDocument();
      expect(screen.getByText('Cabang')).toBeInTheDocument();
      expect(screen.getByText('Ustadz Zaid')).toBeInTheDocument();
      expect(screen.getByText('Ikhwan')).toBeInTheDocument();
    });

    it('renders Tabs and handles active tab switching', () => {
      render(
        <Tabs defaultValue="ikhwan">
          <TabsList>
            <TabsTrigger value="ikhwan">Kampus Ikhwan</TabsTrigger>
            <TabsTrigger value="akhwat">Kampus Akhwat</TabsTrigger>
          </TabsList>
          <TabsContent value="ikhwan">Konten Kampus Ikhwan</TabsContent>
          <TabsContent value="akhwat">Konten Kampus Akhwat</TabsContent>
        </Tabs>
      );

      expect(screen.getByText('Kampus Ikhwan')).toBeInTheDocument();
      expect(screen.getByText('Konten Kampus Ikhwan')).toBeInTheDocument();

      const akhwatTrigger = screen.getByText('Kampus Akhwat');
      fireEvent.pointerDown(akhwatTrigger, { button: 0 });
      fireEvent.pointerUp(akhwatTrigger, { button: 0 });
      fireEvent.click(akhwatTrigger);
      fireEvent.keyDown(akhwatTrigger, { key: ' ' });

      expect(akhwatTrigger).toHaveAttribute('data-state', 'active');
    });

    it('renders Dialog with trigger and modal content', () => {
      render(
        <Dialog>
          <DialogTrigger asChild>
            <Button>Buka Dialog</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Konfirmasi Tindakan</DialogTitle>
              <DialogDescription>Apakah Anda yakin ingin melanjutkan?</DialogDescription>
            </DialogHeader>
          </DialogContent>
        </Dialog>
      );

      const trigger = screen.getByText('Buka Dialog');
      expect(trigger).toBeInTheDocument();

      fireEvent.click(trigger);
      expect(screen.getByText('Konfirmasi Tindakan')).toBeInTheDocument();
      expect(screen.getByText('Apakah Anda yakin ingin melanjutkan?')).toBeInTheDocument();
    });
  });
});
