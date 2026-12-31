import { useCallback, useRef, useState } from 'react';
import { leave } from './auth';
import { useLocation, useNavigate } from './router';

/** Sign out, wait until Firebase confirms it, then show the sign-in page with “You are signed out.” */
export function useSignOut() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const running = useRef(false);
  const signOut = useCallback(async () => {
    if (running.current) return false;
    running.current = true;
    setState('busy');
    try {
      await leave();
      setState('idle');
      if (pathname !== '/sign-in') navigate('/sign-in', { replace: pathname === '/dashboard' || pathname === '/create-account' });
      return true;
    } catch {
      setState('failed');
      return false;
    } finally {
      running.current = false;
    }
  }, [pathname, navigate]);
  return { state, signOut };
}
