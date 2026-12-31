import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { api, ApiError, clearToken, loadToken, messageFor, type Me } from '../lib/api';
import type { Route } from '../router';
import Credit from '../components/Credit';
import { STUDIO_MODE_KEY, useColorMode } from '../lib/colorMode';
import Activity from './Activity';
import ClientHome from './ClientHome';
import Dashboard from './Dashboard';
import Invite from './Invite';
import Login from './Login';
import { StudioModeContext } from './mode';
import People from './People';
import Report from './Report';
import { isAdminRole, isStudioRole, SessionContext } from './session';
import Settings from './Settings';
import { buttonClass } from './ui';
import Wizard from './Wizard';

export default function Studio({ route }: { route: Exclude<Route, { kind: 'goal' } | { kind: 'preview' }> }) {
  const [token, setToken] = useState<string | null>(() => loadToken('platform'));
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [mode, setMode] = useColorMode(STUDIO_MODE_KEY);
  // Session expired mid-work: ask for the password in a dialog over the current
  // screen instead of unmounting it, so nothing the person was doing is lost.
  const [reauth, setReauth] = useState(false);

  useEffect(() => {
    document.title = 'استودیو هدف‌گذاری';
  }, [route.kind]);

  // Keep the page behind the app (overscroll, browser UI) in the studio's colours.
  useEffect(() => {
    document.documentElement.className = mode === 'light' ? 'studio-boot studio-boot-light' : 'studio-boot';
    document.documentElement.style.background = '';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', mode === 'light' ? '#f3f0ff' : '#0a0718');
  }, [mode]);

  const logout = useCallback(() => {
    clearToken('platform');
    setToken(null);
    setMe(null);
    setReauth(false);
  }, []);

  const requestReauth = useCallback(() => {
    clearToken('platform');
    setReauth(true);
  }, []);

  const loadMe = useCallback(() => {
    if (!token) return;
    setError('');
    api.me(token).then(setMe, (err) => {
      if (err instanceof ApiError && err.code === 'unauthorized') logout();
      else setError(messageFor(err));
    });
  }, [token, logout]);
  useEffect(loadMe, [loadMe]);

  // Reports also open with the shared score password of that goal.
  const [goalToken, setGoalToken] = useState(() => (route.kind === 'report' ? loadToken(route.slug) : null));
  const reportToken = token ?? goalToken;
  const reportLoginNeeded = useCallback(() => {
    if (token) return requestReauth();
    if (route.kind === 'report') clearToken(route.slug);
    setGoalToken(null);
  }, [token, route, requestReauth]);

  const center = (children: ReactNode) => <div className="min-h-[100dvh] flex flex-col gap-4 items-center justify-center p-6">{children}</div>;

  const screen = () => {
    if (route.kind === 'invite') return center(<Invite invite={route.token} onLogin={setToken} />);
    if (route.kind === 'report' && reportToken) return <Report slug={route.slug} token={reportToken} onUnauthorized={reportLoginNeeded} />;
    if (!token) return center(<Login onLogin={setToken} />);
    if (!me) {
      return center(
        error ? (
          <>
            <p className="text-sm text-st-danger">{error}</p>
            <button className={buttonClass.ghost} onClick={loadMe}>
              تلاش دوباره
            </button>
          </>
        ) : (
          <Loader2 className="animate-spin text-st-muted" />
        ),
      );
    }
    const props = { token, onUnauthorized: requestReauth };
    if (route.kind === 'people' && me.role !== 'editor') return <People {...props} />;
    if (!isStudioRole(me.role)) return <ClientHome {...props} onLogout={logout} />;
    if (route.kind === 'wizard') return <Wizard key={route.slug ?? 'new'} {...props} slug={route.slug} />;
    if (route.kind === 'settings' && isAdminRole(me.role)) return <Settings {...props} />;
    if (route.kind === 'activity') return <Activity {...props} />;
    return <Dashboard {...props} onLogout={logout} />;
  };

  return (
    <StudioModeContext.Provider value={{ mode, setMode }}>
      <SessionContext.Provider value={me}>
        <div dir="rtl" lang="fa" data-mode={mode} className="studio-shell relative min-h-[100dvh] font-vazirmatn pb-20">
          <div className="studio-aurora" aria-hidden>
            <span />
            <span />
            <span />
            <span />
          </div>
          {screen()}
          {token && reauth && (
            <div className="fixed inset-0 z-[80] bg-[var(--studio-overlay)] backdrop-blur-md flex items-center justify-center p-6" role="dialog" aria-modal="true">
              <Login
                reauth
                onLogin={(t) => {
                  setToken(t);
                  setReauth(false);
                }}
                onCancel={logout}
              />
            </div>
          )}
          <Credit mode={mode} tone="studio" />
        </div>
      </SessionContext.Provider>
    </StudioModeContext.Provider>
  );
}
