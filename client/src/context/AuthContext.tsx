import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, clearStoredToken, getStoredToken, setStoredToken } from '../api/client';
import { StaffUser } from '../types';

interface AuthContextValue {
  user: StaffUser | null;
  loading: boolean;
  login: (identifier: string, password: string, rememberMe: boolean) => Promise<StaffUser>;
  loginResident: (params: {
    residentCode?: string;
    qrChallengeToken?: string;
    pin: string;
    rememberMe?: boolean;
  }) => Promise<StaffUser>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get<{ user: StaffUser }>('/auth/me');
      setUser(data.user);
    } catch {
      clearStoredToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (identifier: string, password: string, rememberMe: boolean) => {
    const { data } = await api.post<{ token: string; user: StaffUser }>('/auth/login', {
      identifier,
      password,
      rememberMe,
    });
    setStoredToken(data.token, rememberMe);
    setUser(data.user);
    return data.user;
  };

  const loginResident = async ({
    residentCode,
    qrChallengeToken,
    pin,
    rememberMe = false,
  }: {
    residentCode?: string;
    qrChallengeToken?: string;
    pin: string;
    rememberMe?: boolean;
  }) => {
    const { data } = await api.post<{ token: string; user: StaffUser }>('/resident-auth/login', {
      residentCode,
      qrChallengeToken,
      pin,
    });
    setStoredToken(data.token, rememberMe);
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    clearStoredToken();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, loginResident, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
