import { useState, type ReactNode } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { api, ApiError, isDevStorage, messageFor, storeToken } from '../lib/api';
import { buttonClass, inputClass } from './ui';
import { ModeToggle } from './mode';

const USERNAME_KEY = 'studio_username';

export function LoginCard({ title, children, toggle = true }: { title: string; children: ReactNode; toggle?: boolean }) {
  return (
    <div className="glass-strong relative w-full max-w-sm rounded-3xl p-7 space-y-4">
      {toggle && <ModeToggle className="absolute top-5 left-5" />}
      <div className="aurora-gradient w-11 h-11 rounded-2xl shadow-[0_8px_24px_-6px_rgba(168,85,247,0.8)] flex items-center justify-center">
        <Sparkles size={20} className="text-[#fff]" />
      </div>
      <h1 className="text-xl font-extrabold text-aurora">{title}</h1>
      {children}
    </div>
  );
}

export default function Login({ onLogin, reauth = false, onCancel }: { onLogin: (token: string) => void; reauth?: boolean; onCancel?: () => void }) {
  const [username, setUsername] = useState(() => localStorage.getItem(USERNAME_KEY) ?? '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!password || busy) return;
    setBusy(true);
    setError('');
    try {
      const name = username.trim();
      const result = await api.login(password, { remember, ...(name ? { username: name } : {}) });
      if (result.scope !== 'platform') throw new ApiError('invalid_password');
      if (name) localStorage.setItem(USERNAME_KEY, name);
      else localStorage.removeItem(USERNAME_KEY);
      storeToken('platform', result, remember);
      onLogin(result.token);
    } catch (err) {
      setError(messageFor(err));
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <LoginCard title={reauth ? 'نشست شما منقضی شده است' : 'استودیو هدف‌گذاری'} toggle={!reauth}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-sm text-st-muted leading-relaxed">
          {reauth ? 'برای ادامه دوباره وارد شوید. کارهایی که انجام داده‌اید حفظ شده‌اند و ذخیره‌ی نیمه‌کاره خودکار ادامه پیدا می‌کند.' : 'با حساب خودتان وارد شوید. مدیر اصلی نام کاربری را خالی می‌گذارد.'}
        </p>
        <input value={username} onChange={(e) => setUsername(e.target.value)} className={inputClass} placeholder="نام کاربری" aria-label="نام کاربری" autoComplete="username" autoCapitalize="none" dir="auto" />
        <input type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} placeholder="رمز عبور" aria-label="رمز عبور" dir="auto" />
        <label className="flex items-center gap-2 text-sm text-st-muted cursor-pointer">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="w-4 h-4 accent-fuchsia-500" />
          مرا در این دستگاه به خاطر بسپار (۳۰ روز)
        </label>
        {error && (
          <p className="text-sm text-st-danger" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className={`${buttonClass.primary} w-full`} disabled={busy || !password}>
          {busy && <Loader2 size={16} className="animate-spin" />}
          ورود
        </button>
        <p className="text-xs text-st-muted leading-relaxed">رمز را فراموش کرده‌اید؟ از مدیر استودیو بخواهید لینک تعیین رمز تازه بفرستد.</p>
        {onCancel && (
          <button type="button" onClick={onCancel} className="block w-full text-center text-xs text-st-muted/80 hover:text-st-fg">
            خروج کامل
          </button>
        )}
        {isDevStorage() && <p className="text-[0.7rem] text-st-muted/80">حالت توسعه: هر رمزی پذیرفته می‌شود.</p>}
      </form>
    </LoginCard>
  );
}
