import { useState, useEffect } from 'react';
import {
  ShieldAlert,
  X,
  CheckCircle2,
  SlidersHorizontal,
  Building2,
  GitBranch,
} from 'lucide-react';
import { RiUserSettingsLine } from '@remixicon/react';
import { DEMO_USERS, type DemoUserFixture } from '../../modules/auth/demoUsers';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';
import { cn } from '../../utils/cn';
import { ModalPortal } from '@/components/common';

export function DevRoleFixtureModal() {
  // STRICT GUARD: Render NOTHING in production or non-DEV builds
  if (!import.meta.env.DEV) {
    return null;
  }

  const [isOpen, setIsOpen] = useState(false);
  const [filterBranch, setFilterBranch] = useState<'all' | 'ikhwan' | 'akhwat'>('all');
  const { profile, setMockSession } = useAuthStore();
  const { locale } = useUIStore();
  const isAr = locale === 'ar';

  // Keyboard shortcut: Alt + D to toggle Dev Fixture Modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleSelectUser = (user: DemoUserFixture) => {
    setMockSession(user.profile, user.roles, user.targetInstitution);
    setIsOpen(false);
  };

  const filteredUsers = DEMO_USERS.filter((u) => {
    if (filterBranch === 'all') return true;
    return u.branch === filterBranch;
  });

  return (
    <>
      {/* Discreet Floating Trigger Pill (Positioned at bottom edge in admin mode, elevated in employee mode) */}
      <div
        className={cn(
          'fixed end-3 sm:end-4 z-40 print:hidden transition-all duration-200',
          'bottom-24 md:bottom-4'
        )}
      >
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="px-3 py-1.5 rounded-full flex items-center gap-2 text-xs font-medium text-[var(--nx-ink)] bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] transition-colors group cursor-pointer select-none"
          title="Buka Selector Fixture Role Dev (Shortcut: Alt+D)"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--nx-ink)] shrink-0" />
          <span className="text-[11px] sm:text-xs">Dev Role Matrix</span>
          <span className="text-[10px] font-mono text-[var(--nx-ink)] font-bold">
            DEV
          </span>
        </button>
      </div>

      {/* Modal Dialog */}
      {isOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dev-role-modal-title"
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/45 animate-in fade-in duration-150 overflow-y-auto"
          >
          <div className="bg-[var(--nx-surface)] text-[var(--nx-ink)] rounded-[28px] max-w-3xl w-full max-h-[90dvh] flex flex-col border border-[var(--nx-hairline)] shadow-[var(--nx-shadow-menu)] overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-[var(--nx-hairline)] flex items-center justify-between bg-[var(--nx-field)]">
              <div className="flex items-center gap-3">
                <RiUserSettingsLine className="w-6 h-6 text-[var(--nx-ink)] shrink-0" />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 id="dev-role-modal-title" className="text-base font-semibold text-[var(--nx-ink)]">
                      {isAr ? 'مصفوفة أدوار التطوير' : 'Dev Role & Scope Matrix Selector'}
                    </h2>
                    <span className="text-[10px] font-mono font-medium text-[var(--nx-ink)] uppercase">
                      • Dev Only • {DEMO_USERS.length} Roles
                    </span>
                  </div>
                  <p className="text-xs text-[var(--nx-ink)] mt-0.5">
                    {isAr
                      ? 'اختر مستخدماً لاختبار لوحات التحكم والصلاحيات (Shortcut: Alt+D)'
                      : 'Pilih profil untuk menguji resolusi dashboard, shell, dan navigasi peran (Shortcut: Alt+D)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--nx-ink)] hover:opacity-80 hover:bg-[var(--nx-surface)] transition-colors cursor-pointer"
                title="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Branch Filter Tabs */}
            <div className="px-5 py-2.5 bg-[var(--nx-canvas)] border-b border-[var(--nx-hairline)] flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-medium" role="tablist">
                <span className="text-[var(--nx-ink)] me-1">Filter Cabang:</span>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterBranch === 'all'}
                  onClick={() => setFilterBranch('all')}
                  className={`px-3 py-1 rounded-full text-xs transition-colors cursor-pointer font-semibold ${
                    filterBranch === 'all'
                      ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                      : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                  }`}
                >
                  Semua ({DEMO_USERS.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterBranch === 'ikhwan'}
                  onClick={() => setFilterBranch('ikhwan')}
                  className={`px-3 py-1 rounded-full text-xs transition-colors cursor-pointer font-semibold ${
                    filterBranch === 'ikhwan'
                      ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                      : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                  }`}
                >
                  Ikhwan
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterBranch === 'akhwat'}
                  onClick={() => setFilterBranch('akhwat')}
                  className={`px-3 py-1 rounded-full text-xs transition-colors cursor-pointer font-semibold ${
                    filterBranch === 'akhwat'
                      ? 'bg-[#064e3b] dark:bg-emerald-600 text-white'
                      : 'text-[var(--nx-ink)] hover:bg-[var(--nx-field)]'
                  }`}
                >
                  Akhwat
                </button>
              </div>

              <div className="text-[11px] text-[var(--nx-ink)]">
                Aktif: <strong className="text-[var(--nx-ink)]">{profile?.full_name || 'Belum Login'}</strong>
              </div>
            </div>

            {/* List of Role Fixtures */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-2.5 flex-1">
              {filteredUsers.map((user) => {
                const isCurrent = profile?.id === user.profile.id;
                const primaryRole = user.roles[0];
                const scopeType = primaryRole?.scope_type || 'institution';

                return (
                  <div
                    key={user.id}
                    onClick={() => handleSelectUser(user)}
                    className={`group p-3.5 rounded-[20px] border transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isCurrent
                        ? 'border-2 border-[var(--nx-ink)] bg-[var(--nx-surface)]'
                        : 'border-[var(--nx-hairline)] bg-[var(--nx-surface)] hover:bg-[var(--nx-field)] hover:border-[var(--nx-hairline-strong)]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="font-semibold text-sm text-[var(--nx-ink)] transition-colors">
                          {user.label}
                        </span>
                        <span className="text-[11px] font-mono font-semibold uppercase text-[var(--nx-ink)]">
                          • {user.roleCode}
                        </span>
                        <span className="text-[11px] font-medium uppercase text-[var(--nx-ink)]">
                          • {user.branch}
                        </span>
                        <span className="text-[11px] font-medium text-[var(--nx-ink)]">
                          • Scope: {scopeType}
                        </span>
                      </div>

                      <div className="text-xs text-[var(--nx-ink)]">
                        <strong className="text-[var(--nx-ink)]">{user.profile.full_name}</strong> • {user.description}
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-[var(--nx-ink)] pt-0.5">
                        <span className="flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-[var(--nx-ink)]" />
                          {user.targetInstitution.name}
                        </span>
                        {primaryRole?.scope_id && (
                          <span className="flex items-center gap-1 font-mono text-[10px]">
                            <GitBranch className="w-3 h-3 text-[var(--nx-ink)]" />
                            Target: {primaryRole.scope_id.substring(0, 8)}...
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      {isCurrent ? (
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--nx-ink)]">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Sedang Aktif</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectUser(user);
                          }}
                          className="text-xs font-medium px-3.5 py-1.5 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-hairline-strong)] text-[var(--nx-ink)] hover:bg-[var(--nx-ink)] hover:text-[var(--nx-on-ink)] transition-colors cursor-pointer"
                        >
                          Pilih Role Ini
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Security Notice & Hygiene Footer */}
            <div className="p-3.5 bg-[var(--nx-field)] border-t border-[var(--nx-hairline)] flex items-start gap-2 text-[11px] text-[var(--nx-ink)]">
              <ShieldAlert className="w-4 h-4 shrink-0 text-[var(--nx-ink)] mt-0.5" />
              <div>
                <strong>Batas Keamanan Lingkungan:</strong> Pergantian role melalui komponen ini murni
                mensimulasikan sesi in-memory (<code className="font-mono">setMockSession</code>) pada browser dev.
                Komponen ini hanya dirender jika <code className="font-mono">import.meta.env.DEV === true</code> dan
                otomatis di-strip dari bundle production. Komponen ini tidak dapat mengubah atau melewati PostgreSQL RLS di server.
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </>
  );
}
