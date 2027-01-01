import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { homeRouteForRole, useAuth, type UserRole } from '../auth/AuthContext';
import { ErrorState, LoadingState } from '../components/States';

function resolveRedirectTarget(from: unknown, role: UserRole): string {
  const defaultTarget = homeRouteForRole(role);
  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//')) {
    return defaultTarget;
  }
  if (from.startsWith('/admin')) {
    return role === 'admin' ? from : defaultTarget;
  }
  if (from.startsWith('/vendor')) {
    return role === 'vendor' ? from : defaultTarget;
  }
  if (from === '/rfqs' || from === '/orders') {
    return role === 'buyer' ? from : defaultTarget;
  }
  return from === '/login' ? defaultTarget : from;
}

export function LoginPage() {
  const { user, loading, apiUnavailable, login, logout, refreshSession } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (loading) {
    return <LoadingState label="Checking your session..." />;
  }

  if (apiUnavailable) {
    return (
      <section className="mx-auto max-w-md space-y-6 py-4">
        <div className="border-b border-line pb-5">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Sign in</h1>
          <p className="mt-1.5 text-sm leading-6 text-muted">
            Accounts are created by admin invitation only.
          </p>
        </div>
        <ErrorState
          title="Worker API unavailable"
          description="Sign-in requires the Cloudflare Worker and D1 database, which cannot run in this static preview. Run npm run worker:dev locally or open the deployed Worker URL."
          onRetry={() => {
            void refreshSession();
          }}
        />
      </section>
    );
  }

  if (user) {
    const home = homeRouteForRole(user.role);
    return (
      <section className="mx-auto max-w-md space-y-6 py-4">
        <div className="border-b border-line pb-5">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Signed in</h1>
          <p className="mt-1.5 text-sm leading-6 text-muted">
            {user.name} · {user.role}
          </p>
        </div>

        <div className="rounded-lg border border-line bg-surface p-6">
          <p className="text-sm text-muted">
            You are currently signed in as <span className="font-medium text-ink">{user.username}</span>.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={home}
              className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
            >
              Open workspace
            </Link>
            <button
              type="button"
              onClick={() => {
                void logout();
              }}
              className="inline-flex rounded-md border border-line bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-primary/40"
            >
              Sign out
            </button>
          </div>
        </div>
      </section>
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setFormError('Enter both your username and password.');
      return;
    }

    setSubmitting(true);
    try {
      const signedInUser = await login(trimmedUsername, password);
      const from = (location.state as { from?: unknown } | null)?.from;
      navigate(resolveRedirectTarget(from, signedInUser.role), { replace: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-md space-y-6 py-4">
      <div className="border-b border-line pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Sign in</h1>
        <p className="mt-1.5 text-sm leading-6 text-muted">
          Use the username and password issued by your administrator.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4 rounded-lg border border-line bg-surface p-6"
      >
        {formError ? (
          <div
            role="alert"
            className="rounded-md border border-accent/40 bg-canvas px-3.5 py-2.5 text-sm text-ink"
          >
            {formError}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label htmlFor="login-username" className="block text-sm font-medium text-ink">
            Username
          </label>
          <input
            id="login-username"
            name="username"
            type="text"
            autoComplete="username"
            required
            maxLength={128}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={submitting}
            className="w-full rounded-md border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-primary focus:outline-none disabled:opacity-60"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="login-password" className="block text-sm font-medium text-ink">
            Password
          </label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={256}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={submitting}
            className="w-full rounded-md border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-primary focus:outline-none disabled:opacity-60"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:opacity-60"
        >
          {submitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </section>
  );
}
