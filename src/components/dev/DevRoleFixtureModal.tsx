import { useState, useEffect } from 'react';
import {
  ShieldAlert,
  X,
  CheckCircle2,
  SlidersHorizontal,
  Building2,
  GitBranch,
  Sparkles,
} from 'lucide-react';
import { DEMO_USERS, type DemoUserFixture } from '../../modules/auth/demoUsers';
import { useAuthStore } from '../../stores/useAuthStore';
import { useUIStore } from '../../stores/useUIStore';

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
      {/* Discreet Floating Trigger Pill (Bottom Right) */}
      <div className="fixed bottom-4 right-4 z-40 print:hidden">
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="neu-button px-3 py-1.5 rounded-full flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 shadow-lg backdrop-blur-md transition-all group"
          title="Buka Selector Fixture Role Dev (Shortcut: Alt+D)"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 group-hover:rotate-45 transition-transform" />
          <span>Dev Role Matrix</span>
          <span className="text-[10px] font-mono bg-amber-500/20 text-amber-800 dark:text-amber-300 px-1.5 py-0.2 rounded">
            DEV
          </span>
        </button>
      </div>

      {/* Modal Dialog */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dev-role-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
        >
          <div className="neu-surface max-w-3xl w-full max-h-[90vh] flex flex-col rounded-2xl border border-amber-500/30 shadow-2xl overflow-hidden bg-background dark:bg-background-dark">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-gray-200/70 dark:border-surface-darkElevated/70 flex items-center justify-between bg-amber-500/5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 id="dev-role-modal-title" className="text-base font-bold text-appText dark:text-appText-dark">
                      {isAr ? 'مصفوفة أدوار التطوير' : 'Dev Role & Scope Matrix Selector'}
                    </h2>
                    <span className="text-[10px] font-mono font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-full uppercase">
                      Dev Only • 10 Roles
                    </span>
                  </div>
                  <p className="text-xs text-appText-muted dark:text-appText-darkMuted mt-0.5">
                    {isAr
                      ? 'اختر مستخدماً لاختبار لوحات التحكم والصلاحيات (Shortcut: Alt+D)'
                      : 'Pilih profil untuk menguji resolusi dashboard, shell, dan navigasi peran (Shortcut: Alt+D)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-appText-muted hover:text-appText hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                title="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Branch Filter Tabs */}
            <div className="px-5 py-2.5 bg-black/[0.02] dark:bg-white/[0.02] border-b border-gray-200/50 dark:border-surface-darkElevated/50 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <span className="text-appText-muted mr-1">Filter Cabang:</span>
                <button
                  type="button"
                  onClick={() => setFilterBranch('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs transition-colors ${
                    filterBranch === 'all'
                      ? 'bg-primary text-white font-bold'
                      : 'text-appText-muted hover:text-appText bg-transparent'
                  }`}
                >
                  Semua ({DEMO_USERS.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterBranch('ikhwan')}
                  className={`px-2.5 py-1 rounded-lg text-xs transition-colors ${
                    filterBranch === 'ikhwan'
                      ? 'bg-primary text-white font-bold'
                      : 'text-appText-muted hover:text-appText bg-transparent'
                  }`}
                >
                  Ikhwan
                </button>
                <button
                  type="button"
                  onClick={() => setFilterBranch('akhwat')}
                  className={`px-2.5 py-1 rounded-lg text-xs transition-colors ${
                    filterBranch === 'akhwat'
                      ? 'bg-primary text-white font-bold'
                      : 'text-appText-muted hover:text-appText bg-transparent'
                  }`}
                >
                  Akhwat
                </button>
              </div>

              <div className="text-[11px] text-appText-muted">
                Aktif: <strong className="text-primary">{profile?.full_name || 'Belum Login'}</strong>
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
                    className={`group p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isCurrent
                        ? 'border-primary bg-primary/5 dark:bg-primary/10 shadow-sm'
                        : 'border-gray-200/80 dark:border-surface-darkElevated/80 hover:border-primary/50 hover:bg-black/[0.02] dark:hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="font-bold text-sm text-appText dark:text-appText-dark group-hover:text-primary transition-colors">
                          {user.label}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold uppercase bg-gray-200 dark:bg-surface-darkElevated text-appText dark:text-appText-dark">
                          {user.roleCode}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                            user.branch === 'ikhwan'
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {user.branch}
                        </span>
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20">
                          Scope: {scopeType}
                        </span>
                      </div>

                      <div className="text-xs text-appText-muted dark:text-appText-darkMuted">
                        <strong>{user.profile.full_name}</strong> • {user.description}
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-appText-muted dark:text-appText-darkMuted pt-0.5">
                        <span className="flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-appText-muted" />
                          {user.targetInstitution.name}
                        </span>
                        {primaryRole?.scope_id && (
                          <span className="flex items-center gap-1 font-mono text-[10px]">
                            <GitBranch className="w-3 h-3 text-appText-muted" />
                            Target: {primaryRole.scope_id.substring(0, 8)}...
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      {isCurrent ? (
                        <div className="flex items-center gap-1 text-xs font-bold text-feedback-success px-3 py-1.5 rounded-lg bg-feedback-success/10">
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
                          className="btn-secondary text-xs px-3 py-1.5 rounded-lg group-hover:btn-primary transition-all"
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
            <div className="p-3.5 bg-black/[0.03] dark:bg-white/[0.03] border-t border-gray-200/70 dark:border-surface-darkElevated/70 flex items-start gap-2 text-[11px] text-appText-muted dark:text-appText-darkMuted">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
              <div>
                <strong>Batas Keamanan Lingkungan:</strong> Pergantian role melalui komponen ini murni
                mensimulasikan sesi in-memory (<code className="font-mono">setMockSession</code>) pada browser dev.
                Komponen ini hanya dirender jika <code className="font-mono">import.meta.env.DEV === true</code> dan
                otomatis di-strip dari bundle production. Komponen ini tidak dapat mengubah atau melewati PostgreSQL RLS di server.
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
