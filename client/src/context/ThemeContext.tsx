import React, { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

export type ThemeMode = 'light' | 'dark';

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('medicare_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const isAppRoute = location.pathname.startsWith('/app');

  useEffect(() => {
    const root = document.documentElement;
    const applyDark = isAppRoute && theme === 'dark';

    if (applyDark) {
      root.classList.add('dark');
      root.dataset.mode = 'dark';
    } else {
      root.classList.remove('dark');
      root.dataset.mode = 'light';
    }
    localStorage.setItem('medicare_theme', theme);
  }, [theme, isAppRoute]);

  const setTheme = (mode: ThemeMode) => setThemeState(mode);
  const toggleTheme = () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
