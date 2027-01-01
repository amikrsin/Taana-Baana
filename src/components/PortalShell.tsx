import type { ComponentType } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export interface PortalNavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  end?: boolean;
}

interface PortalShellProps {
  portalTitle: string;
  navItems: PortalNavItem[];
}

export function PortalShell({ portalTitle, navItems }: PortalShellProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink md:flex-row">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-line bg-surface md:flex">
        <div className="flex h-14 items-center justify-between border-b border-line px-5">
          <Link
            to="/"
            className="whitespace-nowrap text-base font-semibold tracking-tight text-primary"
          >
            Taana Baana
          </Link>
        </div>

        <div className="px-5 pt-5 pb-2">
          <p className="text-xs font-medium text-muted">{portalTitle}</p>
        </div>

        <nav aria-label={`${portalTitle} navigation`} className="flex flex-1 flex-col gap-1 px-3 py-2">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-primary text-white'
                    : 'text-ink hover:bg-canvas'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="space-y-3 border-t border-line px-5 py-4 text-xs text-muted">
          {user ? (
            <div className="truncate text-ink">
              <span className="font-medium">{user.name}</span>
              <span className="text-muted"> · {user.role}</span>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <Link to="/" className="hover:text-ink">
              Catalogue
            </Link>
            {user ? (
              <button
                type="button"
                onClick={() => {
                  void handleLogout();
                }}
                className="font-medium text-ink hover:text-primary"
              >
                Sign out
              </button>
            ) : null}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-surface px-4 md:hidden">
          <Link to="/" className="whitespace-nowrap text-base font-semibold text-primary">
            Taana Baana
          </Link>
          <div className="flex items-center gap-3">
            <span className="whitespace-nowrap text-xs font-medium text-muted">{portalTitle}</span>
            {user ? (
              <button
                type="button"
                onClick={() => {
                  void handleLogout();
                }}
                className="whitespace-nowrap rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-ink"
              >
                Sign out
              </button>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-20 sm:px-6 md:px-8 md:py-10 md:pb-12">
          <Outlet />
        </main>

        <nav
          aria-label={`Mobile ${portalTitle} navigation`}
          className="fixed inset-x-0 bottom-0 z-20 flex h-14 items-stretch border-t border-line bg-surface md:hidden"
        >
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-primary' : 'text-muted hover:text-ink'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
              <span className="max-w-full truncate">{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
