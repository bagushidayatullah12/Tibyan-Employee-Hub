import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { motion, MotionConfig } from 'motion/react';
import { animate, createTimeline, stagger } from 'animejs';
import { RiHome5Fill, RiHome5Line } from '@remixicon/react';
import {
  AnimatedNumber,
  AnimatedRouteStage,
  TibyanMotionProvider,
} from '@/components/motion/TibyanMotionPrimitives';
import {
  NX_MOTION_SPRINGS,
  NX_MOTION_VARIANTS,
  runAnimeButtonRelease,
  runAnimeLoadingCrestTimeline,
  runAnimeModalEntrance,
  runAnimeNumberTween,
  runAnimeStaggerCascade,
  runAnimeSvgArcDraw,
  runAnimeTabReveal,
  shouldReduceMotion,
} from '@/utils/motionEngine';
import { Button, Card, CardContent, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui';
import {
  Elevated,
  MobileCardList,
  PageHeader,
  Surface,
  SurfaceSolid,
} from '@/components/common';
import { AppAuthLoader, EmptyState, NativeModal, PageLoadingSkeleton } from '@/components/feedback';
import { ProgressArc } from '@/components/layout/ProgressArc';
import { FloatingBottomNav } from '@/components/layout/FloatingBottomNav';
import { DynamicBreadcrumbs } from '@/components/ux/DynamicBreadcrumbs';
import { showNativeAlert, useNativeModalStore } from '@/stores/useNativeModalStore';
import { useUIStore } from '@/stores/useUIStore';

describe('Integrasi motion.dev & anime.js di Tibyan Employee Hub', () => {
  beforeEach(() => {
    cleanup();
    delete window.__TIBYAN_FORCE_MOTION__;
    document.documentElement.removeAttribute('data-reduced-motion');
    act(() => {
      useUIStore.setState({ locale: 'id', theme: 'light' });
      useNativeModalStore.getState().closeModal();
    });
  });

  afterEach(() => {
    cleanup();
    delete window.__TIBYAN_FORCE_MOTION__;
    document.documentElement.removeAttribute('data-reduced-motion');
    vi.restoreAllMocks();
  });

  it('mengekspor API resmi motion/react & animejs serta mengkonfigurasi chunk motion di vite.config.ts', () => {
    expect(motion).toBeDefined();
    expect(MotionConfig).toBeDefined();
    expect(typeof animate).toBe('function');
    expect(typeof createTimeline).toBe('function');
    expect(typeof stagger).toBe('function');

    expect(NX_MOTION_SPRINGS.snappyTap.type).toBe('spring');
    expect(NX_MOTION_SPRINGS.gentleSpring.type).toBe('spring');
    expect(NX_MOTION_VARIANTS.pageStageVariants.visible.opacity).toBe(1);

    const rootDir = path.resolve(__dirname, '../../');
    const viteConfigSrc = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf-8');
    expect(viteConfigSrc).toContain("motion: ['motion', 'animejs']");
  });

  it('menghormati mode test/reduced-motion default dan mendukung orkestrasi penuh saat motion diaktifkan', () => {
    // Default di runtime test: aman tanpa RAF bocor
    expect(shouldReduceMotion()).toBe(true);

    const host = document.createElement('div');
    const cardA = document.createElement('div');
    cardA.setAttribute('data-nx-motion-item', 'card');
    const cardB = document.createElement('div');
    cardB.setAttribute('data-nx-motion-item', 'card');
    host.appendChild(cardA);
    host.appendChild(cardB);
    document.body.appendChild(host);

    const numSpan = document.createElement('span');
    host.appendChild(numSpan);
    const noopNum = runAnimeNumberTween(numSpan, 84, (v) => `${Math.round(v)}%`, 0);
    expect(numSpan.textContent).toBe('84%');
    noopNum();

    // Aktifkan mode motion penuh untuk menguji eksekusi timeline & cleanup animejs
    window.__TIBYAN_FORCE_MOTION__ = true;
    expect(shouldReduceMotion()).toBe(false);

    const cancelStagger = runAnimeStaggerCascade(host, '[data-nx-motion-item]');
    const cancelBtn = runAnimeButtonRelease(cardA);
    const cancelTab = runAnimeTabReveal(cardB);
    const cancelModal = runAnimeModalEntrance(host, cardA);
    const cancelActiveNum = runAnimeNumberTween(numSpan, 95, (v) => `${Math.round(v)}%`, 84, 180);

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const svgPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svgPath.setAttribute('stroke-dasharray', '120');
    const svgTip = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    svg.appendChild(svgPath);
    svg.appendChild(svgTip);
    host.appendChild(svg);

    const cancelArc = runAnimeSvgArcDraw(svgPath, svgTip, 36, 120);

    const crestHost = document.createElement('div');
    const badge = document.createElement('div');
    badge.className = 'nx-loading-logo-pulse';
    const title = document.createElement('p');
    title.setAttribute('data-testid', 'loading-brand-title');
    crestHost.appendChild(badge);
    crestHost.appendChild(title);
    host.appendChild(crestHost);

    const cancelCrest = runAnimeLoadingCrestTimeline(crestHost);

    expect(typeof cancelStagger).toBe('function');
    expect(typeof cancelBtn).toBe('function');
    expect(typeof cancelTab).toBe('function');
    expect(typeof cancelModal).toBe('function');
    expect(typeof cancelActiveNum).toBe('function');
    expect(typeof cancelArc).toBe('function');
    expect(typeof cancelCrest).toBe('function');

    cancelStagger();
    cancelBtn();
    cancelTab();
    cancelModal();
    cancelActiveNum();
    cancelArc();
    cancelCrest();
    host.remove();
  });

  it('merender primitif motion, rute, kartu, navigasi, ProgressArc, tabs, loader, dan NativeModal dengan atribut motion', async () => {
    const onPointerUpSpy = vi.fn();
    const { container } = render(
      <MemoryRouter initialEntries={['/employees']}>
        <TibyanMotionProvider>
          <AnimatedRouteStage routeKey="test:/employees">
            <PageHeader eyebrow="SDM" title="Direktori Pegawai" />
            <DynamicBreadcrumbs />
            <Card data-testid="motion-card">
              <CardContent>
                <AnimatedNumber value={142} formatter={(v) => `${Math.round(v)} pegawai`} />
              </CardContent>
            </Card>
            <Surface data-testid="motion-surface">Surface</Surface>
            <SurfaceSolid data-testid="motion-surface-solid">Solid</SurfaceSolid>
            <Elevated data-testid="motion-elevated">Elevated</Elevated>
            <MobileCardList
              items={[{ id: '1', name: 'Pegawai Uji' }]}
              renderItem={(item) => <span>{item.name}</span>}
              getKey={(item) => item.id}
            />
            <Button onPointerUp={onPointerUpSpy}>Simpan Perubahan</Button>
            <Tabs defaultValue="t1">
              <TabsList>
                <TabsTrigger value="t1">Tab 1</TabsTrigger>
                <TabsTrigger value="t2">Tab 2</TabsTrigger>
              </TabsList>
              <TabsContent value="t1">Isi Tab 1</TabsContent>
              <TabsContent value="t2">Isi Tab 2</TabsContent>
            </Tabs>
            <ProgressArc value={75} label="Kelengkapan" />
            <EmptyState title="Belum ada catatan" />
            <PageLoadingSkeleton />
            <AppAuthLoader />
            <FloatingBottomNav
              items={[
                {
                  path: '/',
                  labelId: 'Beranda',
                  labelAr: 'الرئيسية',
                  icon: RiHome5Line,
                  activeIcon: RiHome5Fill,
                  end: true,
                },
              ]}
              activeIndex={0}
              isAr={false}
              ariaLabel="Navigasi Test"
              testId="motion-bottom-nav"
            />
            <NativeModal />
          </AnimatedRouteStage>
        </TibyanMotionProvider>
      </MemoryRouter>
    );

    const routeStage = screen.getByTestId('nx-animated-route-stage');
    expect(routeStage).toHaveAttribute('data-motion-engine', 'motion-dev-animejs');

    expect(screen.getByTestId('motion-card')).toHaveAttribute('data-nx-motion-item', 'card');
    expect(screen.getByTestId('motion-surface')).toHaveAttribute('data-nx-motion-item', 'card');
    expect(screen.getByTestId('motion-surface-solid')).toHaveAttribute('data-nx-motion-item', 'card');
    expect(screen.getByTestId('motion-elevated')).toHaveAttribute('data-nx-motion-item', 'card');
    expect(screen.getByText('142 pegawai')).toBeInTheDocument();

    const btn = screen.getByRole('button', { name: 'Simpan Perubahan' });
    fireEvent.pointerUp(btn);
    expect(onPointerUpSpy).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('img', { name: 'Kelengkapan: 75%' })).toBeInTheDocument();
    expect(screen.getByTestId('page-loading-skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('app-auth-loader')).toBeInTheDocument();
    expect(screen.getByTestId('motion-bottom-nav')).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('animate-bounce');

    // Uji NativeModal tetap terbuka & tertutup bersih dengan animasi aktif
    window.__TIBYAN_FORCE_MOTION__ = true;
    act(() => {
      void showNativeAlert('Pesan dengan animasi motion', { title: 'Info Motion' });
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await act(async () => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
