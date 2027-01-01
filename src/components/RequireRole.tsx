import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { homeRouteForRole, useAuth, type UserRole } from '../auth/AuthContext';
import { ErrorState, LoadingState } from './States';

interface RequireRoleProps {
  allowedRoles: UserRole[];
  children: ReactNode;
}

export function RequireRole({ allowedRoles, children }: RequireRoleProps) {
  const { user, loading, apiUnavailable, refreshSession } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <LoadingState label="Checking your session..." />
      </div>
    );
  }

  if (apiUnavailable) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <ErrorState
          title="Worker API unavailable"
          description="This preview cannot run the Cloudflare Worker or D1 database. Use Wrangler locally (npm run worker:dev) or open the deployed Worker URL to test sign-in and role protection."
          onRetry={() => {
            void refreshSession();
          }}
        />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    const home = homeRouteForRole(user.role);
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <ErrorState
          title="Access denied"
          description={`Your account (${user.role}) does not have permission to view this section.`}
        />
        <div className="mt-4 flex justify-center">
          <Link
            to={home}
            className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            Go to your workspace
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
