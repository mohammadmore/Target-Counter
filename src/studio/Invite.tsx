import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api, messageFor, storeToken } from '../lib/api';
import { navigate } from '../router';
import { LoginCard } from './Login';
import { buttonClass, Field, inputClass } from './ui';

/** Opened from an invitation link: choose a password for a new (or reset) account. */
export default function Invite({ invite, onLogin }: { invite: string; onLogin: (token: string) => void }) {
  const [info, setInfo] = useState<{ name: string; username: string } | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.inviteInfo(invite).then(setInfo, (err) => setError(messageFor(err)));
  }, [invite]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await api.acceptInvite(invite, password);
      storeToken('platform', result, true);
      onLogin(result.token);
      navigate({ kind: 'studio' });
    } catch (err) {
      setError(messageFor(err));
      setBusy(false);
    }
  };

  return (
    <LoginCard title={info ? `${info.name}، خوش آمدید` : 'تعیین رمز عبور'}>
      {!info && !error && <Loader2 className="animate-spin text-st-muted" />}
      {info && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <p className="text-sm text-st-muted leading-relaxed">
            یک رمز برای حساب خود انتخاب کنید. دفعه‌های بعد با این نام کاربری وارد می‌شوید:{' '}
            <b className="text-st-fg" dir="ltr">
              {info.username}
            </b>
          </p>
          <input type="hidden" name="username" autoComplete="username" value={info.username} />
          <Field label="رمز عبور جدید" hint="حداقل ۸ کاراکتر">
            <input type="password" autoFocus autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} dir="auto" />
          </Field>
          <button type="submit" className={`${buttonClass.primary} w-full`} disabled={busy || password.length < 8}>
            {busy && <Loader2 size={16} className="animate-spin" />}
            ثبت رمز و ورود
          </button>
        </form>
      )}
      {error && (
        <p className="text-sm text-st-danger leading-relaxed" role="alert">
          {error}
        </p>
      )}
    </LoginCard>
  );
}
