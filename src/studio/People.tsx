import { useCallback, useEffect, useState } from 'react';
import { Building2, KeyRound, Loader2, Pencil, Plus, Trash2, UserPlus } from 'lucide-react';
import { api, ApiError, messageFor, type Client, type User } from '../lib/api';
import { absoluteUrl, navigate } from '../router';
import type { Brand } from '../goal/brand';
import { assetUrl } from '../goal/theme';
import { isStudioRole, ROLE_HINTS, ROLE_NAMES, useMe } from './session';
import { buttonClass, CopyButton, Dialog, Field, inputClass, PageHeader, Toggle } from './ui';

type Editing = Partial<User>;

/** Accounts (and, for the studio, clients). A client's representative manages their own score recorders here. */
export default function People({ token, onUnauthorized }: { token: string; onUnauthorized: () => void }) {
  const me = useMe();
  const studio = isStudioRole(me.role);
  const [users, setUsers] = useState<User[] | null>(null);
  const [roles, setRoles] = useState<User['role'][]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [client, setClient] = useState<Partial<Client> | null>(null);
  const [invite, setInvite] = useState<{ name: string; url: string } | null>(null);
  const [error, setError] = useState('');

  const handle = useCallback((err: unknown) => (err instanceof ApiError && err.code === 'unauthorized' ? onUnauthorized() : setError(messageFor(err))), [onUnauthorized]);

  const load = useCallback(async () => {
    try {
      const [u, c] = await Promise.all([api.listUsers(token), studio ? api.listClients(token) : { clients: [] }]);
      setUsers(u.users);
      setRoles(u.roles);
      setClients(c.clients);
    } catch (err) {
      handle(err);
    }
  }, [token, studio, handle]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    setError('');
    try {
      await action();
      await load();
    } catch (err) {
      handle(err);
    }
  };
  const showInvite = (user: User, code: string) => setInvite({ name: user.name, url: absoluteUrl({ kind: 'invite', token: code }) });
  const clientName = (id: number | null) => clients.find((c) => c.id === id)?.name ?? (id === me.clientId ? me.clientName : null);
  const icon = `${buttonClass.ghost} !px-2.5 !py-2`;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <PageHeader title={studio ? 'کاربران و مشتریان' : 'کاربران'} description={studio ? 'هر نفر حساب خودش را دارد و کارهایش با نام خودش ثبت می‌شود.' : 'افرادی که می‌توانند برای صفحه‌های شما امتیاز ثبت کنند.'} onBack={() => navigate({ kind: 'studio' })}>
        <button className={buttonClass.primary} onClick={() => setEditing({ role: studio ? 'designer' : 'editor', clientId: me.clientId })}>
          <UserPlus size={16} /> کاربر جدید
        </button>
        {studio && (
          <button className={buttonClass.ghost} onClick={() => setClient({})}>
            <Plus size={16} /> مشتری جدید
          </button>
        )}
      </PageHeader>
      {error && (
        <p className="text-sm text-st-danger" role="alert">
          {error}
        </p>
      )}
      {!users && !error && <Loader2 className="animate-spin text-st-muted mx-auto" />}

      {users && (
        <section className="space-y-3">
          <h2 className="font-bold">کاربران</h2>
          {users.length === 0 && <p className="glass rounded-2xl p-6 text-sm text-st-muted text-center">هنوز کاربری اضافه نشده است.</p>}
          <ul className="glass rounded-2xl divide-y divide-st-line/10 empty:hidden">
            {users.map((u) => (
              <li key={u.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 ${u.disabled ? 'opacity-60' : ''}`}>
                <div className="flex-1 min-w-[12rem]">
                  <b className="text-sm">{u.name}</b>{' '}
                  <span className="text-xs text-st-muted font-mono" dir="ltr">
                    {u.username}
                  </span>
                  <p className="text-xs text-st-muted">
                    {[ROLE_NAMES[u.role], clientName(u.clientId), u.disabled ? 'غیرفعال' : !u.active && 'هنوز رمز انتخاب نکرده'].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <button className={`${icon} !text-xs`} onClick={() => run(async () => showInvite(u, (await api.inviteUser(token, u.id)).invite))}>
                  <KeyRound size={15} /> لینک تعیین رمز
                </button>
                <button className={icon} onClick={() => setEditing(u)} aria-label={`ویرایش ${u.name}`}>
                  <Pencil size={15} />
                </button>
                <button
                  className={`${buttonClass.danger} !px-2.5`}
                  aria-label={`حذف ${u.name}`}
                  onClick={() => window.confirm(`حساب «${u.name}» حذف شود؟ ثبت‌های قبلی با نام او باقی می‌ماند.`) && run(() => api.deleteUser(token, u.id))}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {studio && users && (
        <section className="space-y-3">
          <h2 className="font-bold">مشتریان</h2>
          {clients.length === 0 && (
            <p className="glass rounded-2xl p-6 text-sm text-st-muted text-center leading-relaxed">با تعریف مشتری، صفحه‌ها دسته‌بندی می‌شوند، رنگ و لوگوی هر مشتری ذخیره می‌ماند و افراد او فقط صفحه‌های خودشان را می‌بینند.</p>
          )}
          <ul className="grid sm:grid-cols-2 gap-3">
            {clients.map((c) => {
              const brand = c.brand as Brand | null;
              const p = brand?.theme?.palettes?.[brand.theme.mode === 'light' ? 'light' : 'dark'];
              const people = users.filter((u) => u.clientId === c.id).length;
              return (
                <li key={c.id} className="glass rounded-2xl p-4 flex items-center gap-3">
                  <span className="shrink-0 w-11 h-11 rounded-xl flex items-center justify-center overflow-hidden border border-st-line/15" style={p ? { background: p.bg, color: p.primary } : undefined}>
                    {brand?.logo ? <img src={assetUrl(brand.logo)} alt="" className="max-w-9 max-h-9 object-contain" /> : <Building2 size={18} />}
                  </span>
                  <div className="flex-1 min-w-0">
                    <b className="block text-sm truncate">{c.name}</b>
                    <span className="text-xs text-st-muted">
                      {brand ? 'برند ذخیره شده' : 'بدون برند'} · {people.toLocaleString('fa-IR')} کاربر
                    </span>
                  </div>
                  <button className={icon} onClick={() => setClient(c)} aria-label={`ویرایش ${c.name}`}>
                    <Pencil size={15} />
                  </button>
                  <button className={`${buttonClass.danger} !px-2.5`} aria-label={`حذف ${c.name}`} onClick={() => window.confirm(`مشتری «${c.name}» حذف شود؟`) && run(() => api.deleteClient(token, c.id))}>
                    <Trash2 size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {editing && (
        <UserDialog
          user={editing}
          roles={roles}
          clients={studio ? clients : []}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            const { user, invite: code } = await api.saveUser(token, input);
            setEditing(null);
            if (code) showInvite(user, code);
            load();
          }}
        />
      )}
      {client && (
        <ClientDialog
          client={client}
          onClose={() => setClient(null)}
          onSave={async (input) => {
            await api.saveClient(token, input);
            setClient(null);
            load();
          }}
        />
      )}
      {invite && (
        <Dialog title={`لینک تعیین رمز برای ${invite.name}`} onClose={() => setInvite(null)}>
          <p className="text-sm text-st-muted leading-relaxed">این لینک را فقط برای خودش بفرستید. با آن رمزش را انتخاب می‌کند و وارد می‌شود. یک بار کار می‌کند و تا ۷ روز معتبر است.</p>
          <p className="studio-field rounded-xl p-3 text-xs break-all" dir="ltr">
            {invite.url}
          </p>
          <CopyButton text={invite.url} label="کپی لینک" />
        </Dialog>
      )}
    </div>
  );
}

function UserDialog({ user, roles, clients, onSave, onClose }: { user: Editing; roles: User['role'][]; clients: Client[]; onSave: (u: Editing) => Promise<void>; onClose: () => void }) {
  const [draft, setDraft] = useState<Editing>(user);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Editing) => setDraft((d) => ({ ...d, ...patch }));
  const role = draft.role ?? 'editor';
  const needsClient = role === 'manager' || role === 'editor';

  return (
    <Dialog title={user.id ? `ویرایش ${user.name}` : 'کاربر جدید'} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await onSave(draft);
          } catch (err) {
            setError(messageFor(err));
            setBusy(false);
          }
        }}
      >
        <Field label="نام">
          <input className={inputClass} value={draft.name ?? ''} onChange={(e) => set({ name: e.target.value })} maxLength={80} autoFocus required />
        </Field>
        <Field label="نام کاربری" hint="حروف انگلیسی، عدد، نقطه و خط تیره؛ حداقل ۳ کاراکتر">
          <input className={inputClass} value={draft.username ?? ''} onChange={(e) => set({ username: e.target.value.toLowerCase() })} maxLength={40} dir="ltr" autoCapitalize="none" autoComplete="off" required />
        </Field>
        {roles.length > 1 && (
          <Field label="نقش" hint={ROLE_HINTS[role]}>
            <select className={inputClass} value={role} onChange={(e) => set({ role: e.target.value as User['role'] })}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_NAMES[r]}
                </option>
              ))}
            </select>
          </Field>
        )}
        {needsClient && roles.length > 1 && (
          <Field label="مشتری" hint={clients.length ? undefined : 'اول یک مشتری بسازید.'}>
            <select className={inputClass} value={draft.clientId ?? ''} onChange={(e) => set({ clientId: Number(e.target.value) || null })} required>
              <option value="">انتخاب کنید</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {user.id && <Toggle checked={!draft.disabled} onChange={(v) => set({ disabled: !v })} label="حساب فعال است" description="با خاموش کردن، همین حالا از همهٔ دستگاه‌ها خارج می‌شود" />}
        {error && (
          <p className="text-sm text-st-danger" role="alert">
            {error}
          </p>
        )}
        <button className={buttonClass.primary} disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" />}
          {user.id ? 'ذخیره' : 'ساخت حساب'}
        </button>
      </form>
    </Dialog>
  );
}

function ClientDialog({ client, onSave, onClose }: { client: Partial<Client>; onSave: (c: Partial<Client>) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(client.name ?? '');
  const [removeBrand, setRemoveBrand] = useState(false);
  const [error, setError] = useState('');
  return (
    <Dialog title={client.id ? `ویرایش ${client.name}` : 'مشتری جدید'} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ id: client.id, name, ...(removeBrand ? { brand: null } : {}) }).catch((err) => setError(messageFor(err)));
        }}
      >
        <Field label="نام مشتری">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus required />
        </Field>
        <p className="text-xs text-st-muted leading-relaxed">رنگ، فونت، لوگو و پس‌زمینهٔ مشتری را هنگام طراحی یکی از صفحه‌هایش، در مرحلهٔ «ظاهر» ذخیره کنید؛ صفحه‌های بعدی با همان شروع می‌شوند.</p>
        {client.brand ? <Toggle checked={removeBrand} onChange={setRemoveBrand} label="پاک کردن برند ذخیره‌شده" /> : null}
        {error && (
          <p className="text-sm text-st-danger" role="alert">
            {error}
          </p>
        )}
        <button className={buttonClass.primary} disabled={!name.trim()}>
          ذخیره
        </button>
      </form>
    </Dialog>
  );
}
