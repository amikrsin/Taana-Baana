import { FileText, Grid2X2, Package } from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { homeRouteForRole, useAuth } from '../auth/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Catalogue', icon: Grid2X2, end: true },
  { to: '/rfqs', label: 'My RFQs', icon: FileText, end: false },
  { to: '/orders', label: 'My Orders', icon: Package, end: false },
];

export function BuyerShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <Link
            to="/"
            className="whitespace-nowrap shrink-0 text-base font-semibold tracking-tight text-primary"
          >
            Taana Baana
          </Link>

          <nav
            aria-label="Buyer navigation"
            className="hidden items-center gap-6 md:flex"
          >
            {NAV_ITEMS.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 text-sm font-medium transition-colors ${
                    isActive
                      ? 'text-primary underline decoration-accent decoration-2 underline-offset-8'
                      : 'text-muted hover:text-ink'
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>

          {user ? (
            <div className="flex items-center gap-3 shrink-0">
              {user.role !== 'buyer' ? (
                <Link
                  to={homeRouteForRole(user.role)}
                  className="hidden whitespace-nowrap text-xs font-medium text-primary hover:underline sm:inline"
                >
                  {user.role === 'admin' ? 'Admin' : 'Vendor'}
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  void handleLogout();
                }}
                className="whitespace-nowrap shrink-0 rounded-md border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-primary/40"
              >
                Sign out
              </button>
            </div>
          ) : (
            <Link
              to="/login"
              className="whitespace-nowrap shrink-0 rounded-md bg-primary px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-primary-hover"
            >
              Sign in
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-20 sm:px-6 md:py-10 md:pb-12">
        <Outlet />
      </main>

      <footer className="hidden border-t border-line bg-canvas md:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5 text-xs text-muted">
          <span>Taana Baana · Sample catalogue demo</span>
          <div className="flex items-center gap-5">
            <Link to="/vendor" className="hover:text-ink">
              Vendor portal
            </Link>
            <Link to="/admin" className="hover:text-ink">
              Admin portal
            </Link>
          </div>
        </div>
      </footer>

      <nav
        aria-label="Mobile buyer navigation"
        className="fixed inset-x-0 bottom-0 z-20 grid h-14 grid-cols-3 border-t border-line bg-surface md:hidden"
      >
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                isActive ? 'text-primary' : 'text-muted hover:text-ink'
              }`
            }
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span className="whitespace-nowrap">{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
