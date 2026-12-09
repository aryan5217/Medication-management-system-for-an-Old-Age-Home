import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { Logo } from './Logo';
import { MobileNavOverlay } from './MobileNavOverlay';
import { useAuth } from '../context/AuthContext';

interface LandingLayoutProps {
  children: React.ReactNode;
  showWindowLight?: boolean;
}

const navLinks = [
  { label: 'About', to: '/about' },
  { label: 'Features', to: '/features' },
  { label: 'How it works', to: '/how-it-works' },
  { label: 'Contact', to: '/contact' },
];

export const LandingLayout: React.FC<LandingLayoutProps> = ({
  children,
  showWindowLight = true,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user } = useAuth();
  const location = useLocation();

  return (
    <div className="relative min-h-[100dvh] w-full dose-paper-grain text-ink flex flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[500] focus:rounded-input focus:bg-ink focus:text-paper focus:px-4 focus:py-2.5 focus:text-xs focus:font-medium"
      >
        Skip to content
      </a>

      {showWindowLight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[760px] dose-window-light z-0"
        />
      )}

      {/* Edge-aligned top navigation bar */}
      <header className="relative z-10 border-b border-rule/70 bg-paper">
        <div className="container h-[72px] flex items-center justify-between gap-6">
          <Link
            to="/"
            aria-label="MedAlert Home"
            className="hover:opacity-85 transition-opacity duration-micro shrink-0"
          >
            <Logo surface="light" size="sm" />
          </Link>

          <nav className="hidden lg:flex items-center gap-7 text-sm" aria-label="Main Navigation">
            {navLinks.map((link) => {
              const active = location.pathname === link.to;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`whitespace-nowrap transition-colors duration-micro ${
                    active
                      ? 'text-accent font-medium underline underline-offset-4 decoration-2'
                      : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            <Link
              to="/resident-login"
              className="inline-flex items-center justify-center min-h-[40px] rounded-input border border-rule bg-paper-2 px-3.5 text-xs font-medium text-ink hover:bg-paper-3 transition-colors duration-micro whitespace-nowrap"
            >
              Resident Portal
            </Link>
            <Link
              to={user ? (user.role === 'Resident' ? '/app/resident' : '/app/dashboard') : '/login'}
              className="inline-flex items-center justify-center min-h-[40px] rounded-input border border-rule bg-surface px-4 text-xs font-medium text-ink shadow-[inset_0_1px_0_var(--glint),0_2px_0_var(--color-rule)] hover:bg-paper-2 active:translate-y-[2px] active:shadow-none transition-[background-color,transform] duration-micro whitespace-nowrap"
            >
              {user ? 'Open workspace' : 'Staff sign in'}
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="lg:hidden inline-flex items-center justify-center rounded-input border border-rule bg-surface p-2.5 text-ink hover:bg-paper-2 transition-colors duration-micro"
            aria-label="Open navigation menu"
            aria-expanded={menuOpen}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main id="main" className="relative z-10 flex-1 flex flex-col">
        {children}
      </main>

      {/* Letter Close Footer */}
      <footer className="relative z-10 border-t border-rule bg-paper-2/50">
        <div className="container py-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-md">
            <Logo surface="light" size="sm" />
            <p className="text-sm text-ink-2 leading-relaxed">
              Built for nurses, caregivers, and senior-living care teams who verify every dose by hand and record.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-7 text-xs text-muted">
            <div className="flex flex-wrap items-center gap-5">
              {navLinks.map((link) => (
                <Link key={link.to} to={link.to} className="hover:text-ink transition-colors duration-micro whitespace-nowrap">
                  {link.label}
                </Link>
              ))}
              <Link to="/login" className="hover:text-ink font-medium text-ink transition-colors duration-micro whitespace-nowrap">
                Staff portal
              </Link>
            </div>
            <span className="font-mono text-muted">careteam@oakridge-medicare.org</span>
          </div>
        </div>
      </footer>

      <MobileNavOverlay
        menuOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        isAuthenticated={Boolean(user)}
      />
    </div>
  );
};
