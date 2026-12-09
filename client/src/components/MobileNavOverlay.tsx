import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { Logo } from './Logo';

interface MobileNavOverlayProps {
  menuOpen: boolean;
  onClose: () => void;
  isAuthenticated: boolean;
}

const navItems = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Features', to: '/features' },
  { label: 'How it works', to: '/how-it-works' },
  { label: 'Contact', to: '/contact' },
];

export const MobileNavOverlay: React.FC<MobileNavOverlayProps> = ({
  menuOpen,
  onClose,
  isAuthenticated,
}) => {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen, onClose]);

  if (!menuOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mobile Navigation"
      className="fixed inset-0 z-[400] dose-paper-grain text-ink flex flex-col justify-between px-6 py-6"
    >
      <div className="flex items-center justify-between border-b border-rule pb-4">
        <Logo surface="light" size="sm" />
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          className="inline-flex items-center justify-center rounded-input border border-rule bg-surface p-2.5 text-ink hover:bg-paper-2 transition-colors duration-micro"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex flex-col gap-3 my-auto" aria-label="Mobile Menu Links">
        {navItems.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            onClick={onClose}
            className="font-display text-3xl font-bold tracking-[-0.03em] text-ink hover:text-accent py-1.5 transition-colors duration-micro"
          >
            {item.label}
          </Link>
        ))}

        <div className="pt-5 space-y-2.5">
          <Link
            to={isAuthenticated ? '/app/dashboard' : '/login'}
            onClick={onClose}
            className="dose-btn dose-btn--primary w-full justify-center"
          >
            {isAuthenticated ? 'Open Care Workspace' : 'Staff Sign In'}
          </Link>
          <Link
            to="/resident-login"
            onClick={onClose}
            className="dose-btn dose-btn--secondary w-full justify-center"
          >
            Resident Health Portal
          </Link>
        </div>
      </nav>

      <div className="border-t border-rule pt-4 text-xs text-muted flex flex-col gap-1">
        <span>Caring for every dose, protecting every life.</span>
        <span className="text-ink-2">Senior-care medication operations</span>
      </div>
    </div>
  );
};
