import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, ensureCsrfToken } from './api';

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  dailyWordLimit: number;
  wordsUsed: number;
}

interface AuthContextValue {
  user: AuthUser | null;
  authenticated: boolean;
  loading: boolean;
  remainingWords: number;
  totalWords: number;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, confirm: string, marketing: boolean) => Promise<void>;
  logout: () => Promise<void>;
  refreshQuota: () => Promise<void>;
  setRemainingWords: (n: number) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [remainingWords, setRemainingWords] = useState(50000);
  const [totalWords, setTotalWords] = useState(50000);

  const refreshQuota = useCallback(async () => {
    try {
      await ensureCsrfToken();
      await apiFetch('/fingerprint-init', { method: 'POST', body: '{}' });
      const me = await apiFetch<{ authenticated: boolean; user: AuthUser | null; quota?: { remaining: number; total: number } }>('/api/auth/me');
      setUser(me.authenticated ? me.user : null);
      if (me.quota) {
        setRemainingWords(me.quota.remaining);
        setTotalWords(me.quota.total);
      } else {
        const ql = await apiFetch<{ limit: number; total: number }>('/get-guest-limit', { method: 'POST', body: '{}' });
        setRemainingWords(ql.limit);
        setTotalWords(ql.total);
      }
    } catch {
      // Offline / initial boot resilience
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshQuota();
  }, [refreshQuota]);

  const login = async (email: string, password: string) => {
    await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    await refreshQuota();
  };

  const register = async (email: string, password: string, password_confirmation: string, marketing_emails_consent: boolean) => {
    await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        password_confirmation,
        terms_accepted: true,
        marketing_emails_consent,
      }),
    });
    await refreshQuota();
  };

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' });
    setUser(null);
    await refreshQuota();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authenticated: Boolean(user),
        loading,
        remainingWords,
        totalWords,
        login,
        register,
        logout,
        refreshQuota,
        setRemainingWords,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

