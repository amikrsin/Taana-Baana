import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, X } from 'lucide-react';
import { useAuth, type UserRole } from '../../auth/AuthContext';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { apiRequestJson, type AdminUserRecord } from '../../lib/catalog';

interface UserFormState {
  mode: 'create' | 'edit';
  id?: string;
  name: string;
  username: string;
  role: UserRole;
  active: boolean;
  password: string;
}

const INITIAL_CREATE_FORM: UserFormState = {
  mode: 'create',
  name: '',
  username: '',
  role: 'vendor',
  active: true,
  password: '',
};

export function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [form, setForm] = useState<UserFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiRequestJson<{ users: AdminUserRecord[] }>('/api/users');
      setUsers(data.users ?? []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const openCreate = () => {
    setFormError(null);
    setNotice(null);
    setForm({ ...INITIAL_CREATE_FORM });
  };

  const openEdit = (record: AdminUserRecord) => {
    setFormError(null);
    setNotice(null);
    setForm({
      mode: 'edit',
      id: record.id,
      name: record.name,
      username: record.username,
      role: record.role,
      active: record.active === 1,
      password: '',
    });
  };

  const closeForm = () => {
    setForm(null);
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;
    setFormError(null);
    setNotice(null);

    const trimmedName = form.name.trim();
    const trimmedUsername = form.username.trim();
    if (!trimmedName) {
      setFormError('Name is required.');
      return;
    }
    if (form.mode === 'create') {
      if (!trimmedUsername) {
        setFormError('Username is required.');
        return;
      }
      if (form.password.length < 8) {
        setFormError('Password must be at least 8 characters.');
        return;
      }
    } else if (form.password.length > 0 && form.password.length < 8) {
      setFormError('New password must be at least 8 characters.');
      return;
    }

    setSaving(true);
    try {
      if (form.mode === 'create') {
        await apiRequestJson<{ user: AdminUserRecord }>('/api/users', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name: trimmedName,
            username: trimmedUsername,
            role: form.role,
            active: form.active ? 1 : 0,
            password: form.password,
          }),
        });
        setNotice(`Created user "${trimmedUsername}".`);
      } else if (form.id) {
        const payload: Record<string, unknown> = {
          name: trimmedName,
          role: form.role,
          active: form.active ? 1 : 0,
        };
        if (form.password.length > 0) {
          payload.password = form.password;
        }
        await apiRequestJson<{ user: AdminUserRecord }>(
          `/api/users/${encodeURIComponent(form.id)}`,
          {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          },
        );
        setNotice(`Updated user "${form.username}".`);
      }

      setForm(null);
      await loadUsers();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save user.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Users</h1>
          <p className="mt-1.5 text-sm leading-6 text-muted">
            Create and manage buyer, vendor, and admin accounts.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add user
        </button>
      </div>

      {notice ? (
        <div
          role="status"
          className="rounded-md border border-primary/30 bg-surface px-4 py-3 text-sm text-ink"
        >
          {notice}
        </div>
      ) : null}

      {form ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-line bg-surface p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-ink">
              {form.mode === 'create' ? 'New user' : `Edit ${form.username}`}
            </h2>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Close form"
              className="rounded-md p-1.5 text-muted hover:bg-canvas hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {formError ? (
            <div
              role="alert"
              className="rounded-md border border-accent/40 bg-canvas px-3.5 py-2.5 text-sm text-ink"
            >
              {formError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="user-name" className="block text-sm font-medium text-ink">
                Full name
              </label>
              <input
                id="user-name"
                type="text"
                required
                maxLength={120}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="user-username" className="block text-sm font-medium text-ink">
                Username
              </label>
              <input
                id="user-username"
                type="text"
                required
                maxLength={64}
                disabled={form.mode === 'edit'}
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-60"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="user-role" className="block text-sm font-medium text-ink">
                Role
              </label>
              <select
                id="user-role"
                value={form.role}
                disabled={form.mode === 'edit' && form.id === currentUser?.id}
                onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-60"
              >
                <option value="buyer">Buyer</option>
                <option value="vendor">Vendor</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="user-password" className="block text-sm font-medium text-ink">
                {form.mode === 'create' ? 'Password (min 8 chars)' : 'Reset password (optional)'}
              </label>
              <input
                id="user-password"
                type="password"
                autoComplete="new-password"
                required={form.mode === 'create'}
                maxLength={256}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={form.active}
              disabled={form.mode === 'edit' && form.id === currentUser?.id}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
              className="h-4 w-4 rounded border-line accent-primary"
            />
            Active account
          </label>

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              {saving ? 'Saving...' : form.mode === 'create' ? 'Create user' : 'Save changes'}
            </button>
            <button
              type="button"
              onClick={closeForm}
              className="rounded-md border border-line bg-canvas px-4 py-2 text-sm font-medium text-ink transition-colors hover:border-primary/40"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {loading ? (
        <LoadingState label="Loading users..." />
      ) : loadError ? (
        <ErrorState
          title="Could not load users"
          description={loadError}
          onRetry={() => {
            void loadUsers();
          }}
        />
      ) : users.length === 0 ? (
        <EmptyState
          title="No users found"
          description="Add a buyer, vendor, or admin account to get started."
        />
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {users.map((record) => (
            <div
              key={record.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-semibold text-ink">{record.name}</span>
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-medium ${
                      record.role === 'admin'
                        ? 'bg-primary text-white'
                        : record.role === 'vendor'
                          ? 'bg-accent/15 text-accent'
                          : 'bg-canvas text-ink'
                    }`}
                  >
                    {record.role}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-medium ${
                      record.active === 1 ? 'bg-primary/10 text-primary' : 'bg-line text-muted'
                    }`}
                  >
                    {record.active === 1 ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="text-xs text-muted">
                  @{record.username}
                  {record.id === currentUser?.id ? ' · You' : ''}
                </p>
              </div>

              <button
                type="button"
                onClick={() => openEdit(record)}
                className="inline-flex items-center justify-center gap-1.5 self-start rounded-md border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-primary/40 sm:self-center"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Edit
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
