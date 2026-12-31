import { useState } from 'react';
import { KeyRound, Loader2, LogOut } from 'lucide-react';
import { api, messageFor, storeToken } from '../lib/api';
import { ModeToggle } from './mode';
import { ROLE_NAMES, useMe } from './session';
import { buttonClass, Dialog, Field, inputClass } from './ui';

/** Who is signed in, password change, light/dark and sign-out. */
export default function AccountMenu({ token, onLogout }: { token: string; onLogout: () => void }) {
  const me = useMe();
  const [open, setOpen] = useState(false);
  return (
    <>
      <span className="self-center text-xs text-st-muted leading-tight max-w-[9rem] truncate" title={me.name}>
        <b className="block text-st-fg truncate">{me.name}</b>
        {me.role !== 'owner' && ROLE_NAMES[me.role]}
      </span>
      {me.role !== 'owner' && (
        <button className={`${buttonClass.ghost} !px-2.5`} onClick={() => setOpen(true)} title="تغییر رمز" aria-label="تغییر رمز">
          <KeyRound size={16} />
        </button>
      )}
      <ModeToggle />
      <button className={`${buttonClass.ghost} !px-2.5`} onClick={onLogout} title="خروج" aria-label="خروج">
        <LogOut size={16} />
      </button>
      {open && <PasswordDialog token={token} onClose={() => setOpen(false)} />}
    </>
  );
}

function PasswordDialog({ token, onClose }: { token: string; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const remembered = localStorage.getItem('goal_token_platform') !== null;
      storeToken('platform', await api.changePassword(token, current, password), remembered);
      window.location.reload(); // the old token stopped working everywhere
    } catch (err) {
      setError(messageFor(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title="تغییر رمز عبور" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="رمز فعلی">
          <input type="password" autoComplete="current-password" className={inputClass} value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="رمز جدید" hint="حداقل ۸ کاراکتر. دستگاه‌های دیگر از حساب خارج می‌شوند.">
          <input type="password" autoComplete="new-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && (
          <p className="text-sm text-st-danger" role="alert">
            {error}
          </p>
        )}
        <button className={buttonClass.primary} disabled={busy || !current || password.length < 8}>
          {busy && <Loader2 size={16} className="animate-spin" />}
          ذخیرهٔ رمز
        </button>
      </form>
    </Dialog>
  );
}
