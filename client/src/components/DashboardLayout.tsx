import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  HeartHandshake,
  HeartPulse,
  History,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Shield,
  Stethoscope,
  Sun,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { Logo } from './Logo';
import { Avatar } from './Avatar';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useAlertBadge } from '../context/AlertBadgeContext';
import { StaffRole } from '../types';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: StaffRole[];
  group: 'Rounds' | 'Clinical Records' | 'Dispensary' | 'Facility';
}

const clinicalStaffRoles: StaffRole[] = ['Administrator', 'Manager', 'Nurse', 'Caregiver', 'Doctor'];

const sidebarItems: NavItem[] = [
  { label: 'My Health Home', to: '/app/resident', icon: HeartPulse, roles: ['Resident'], group: 'Rounds' },
  { label: 'Family Portal', to: '/app/family', icon: HeartHandshake, roles: ['Family'], group: 'Rounds' },
  { label: 'Dashboard', to: '/app/dashboard', icon: LayoutDashboard, roles: clinicalStaffRoles, group: 'Rounds' },
  { label: 'Schedule', to: '/app/schedule', icon: CalendarClock, roles: clinicalStaffRoles, group: 'Rounds' },
  { label: 'MAR Queue', to: '/app/administration', icon: CheckSquare, roles: ['Administrator', 'Manager', 'Nurse', 'Caregiver'], group: 'Rounds' },
  { label: 'Escalations', to: '/app/escalations', icon: AlertTriangle, roles: clinicalStaffRoles, group: 'Rounds' },
  { label: 'Residents', to: '/app/residents', icon: Users, roles: clinicalStaffRoles, group: 'Clinical Records' },
  { label: 'Prescriptions', to: '/app/prescriptions', icon: ClipboardList, roles: clinicalStaffRoles, group: 'Clinical Records' },
  { label: 'History', to: '/app/history', icon: History, roles: clinicalStaffRoles, group: 'Clinical Records' },
  { label: 'Inventory', to: '/app/inventory', icon: Package, roles: clinicalStaffRoles, group: 'Dispensary' },
  { label: 'Notifications', to: '/app/notifications', icon: Bell, roles: clinicalStaffRoles, group: 'Dispensary' },
  { label: 'Doctor Reports', to: '/app/doctor-reports', icon: Stethoscope, roles: ['Doctor', 'Administrator', 'Manager', 'Nurse'], group: 'Dispensary' },
  { label: 'Reports', to: '/app/reports', icon: BarChart3, roles: ['Administrator', 'Manager', 'Nurse', 'Doctor'], group: 'Dispensary' },
  { label: 'Meal Schedules', to: '/app/meal-schedules', icon: Utensils, roles: clinicalStaffRoles, group: 'Facility' },
  { label: 'Family Links', to: '/app/family-admin', icon: Link2, roles: ['Administrator', 'Manager'], group: 'Facility' },
  { label: 'Staff', to: '/app/staff', icon: Shield, roles: ['Administrator', 'Manager'], group: 'Facility' },
  { label: 'Settings', to: '/app/settings', icon: Settings, group: 'Facility' },
];

const groups: Array<NavItem['group']> = ['Rounds', 'Clinical Records', 'Dispensary', 'Facility'];

export const DashboardLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { unreadCount, facilityName, refreshMeta } = useAlertBadge();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('medicare_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);

  // Press '/' outside text inputs to focus the active view's search field
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const searchEl = document.querySelector<HTMLInputElement>('[data-search-input]');
      if (searchEl) {
        e.preventDefault();
        searchEl.focus();
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('medicare_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      setAnnouncement(next ? 'Navigation sidebar collapsed' : 'Navigation sidebar expanded');
      return next;
    });
  };

  const handleLogout = () => {
    const isRes = user?.role === 'Resident';
    logout();
    navigate(isRes ? '/resident-login' : '/login');
  };

  const visibleItems = sidebarItems.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role))
  );

  const currentNavItem =
    visibleItems.find((item) => location.pathname.startsWith(item.to)) ||
    sidebarItems.find((item) => location.pathname.startsWith(item.to));

  const todayFormatted = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date());

  const renderSidebar = (collapsed: boolean, isMobileDrawer: boolean) => (
    <div
      className={`flex h-full flex-col bg-sidebar text-sidebar-ink shrink-0 select-none border-r border-sidebar-rule ${
        collapsed ? 'w-[68px]' : 'w-64'
      }`}
    >
      <div
        className={`flex items-center border-b border-sidebar-rule ${
          collapsed ? 'justify-center px-2 py-4' : 'justify-between px-4 py-4'
        }`}
      >
        <Link
          to="/"
          title={collapsed ? 'MedAlert Home' : undefined}
          className="hover:opacity-90 transition-opacity duration-micro"
        >
          {collapsed ? (
            <Logo surface="dark" size="sm" iconOnly />
          ) : (
            <Logo surface="dark" size="sm" />
          )}
        </Link>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden rounded-input p-2 text-sidebar-muted hover:bg-sidebar-2 hover:text-sidebar-ink transition-colors duration-micro"
            aria-label="Close navigation sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {!collapsed && (
        <div className="px-4 py-3 border-b border-sidebar-rule bg-sidebar-2/50">
          <p className="text-xs text-sidebar-muted">Care residence</p>
          <p className="text-xs font-medium text-sidebar-ink truncate mt-0.5">{facilityName}</p>
        </div>
      )}

      <nav
        className={`flex-1 overflow-y-auto py-4 space-y-5 ${collapsed ? 'px-2' : 'px-3'}`}
        aria-label="Application Sidebar"
      >
        {groups.map((group, groupIdx) => {
          const items = visibleItems.filter((i) => i.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} className="space-y-1">
              {collapsed ? (
                groupIdx > 0 && <div aria-hidden="true" className="mx-auto my-2 h-px w-6 bg-sidebar-rule" />
              ) : (
                <p className="px-3 pb-1 text-xs font-medium text-sidebar-muted">{group}</p>
              )}
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={collapsed ? item.label : undefined}
                    aria-label={collapsed ? item.label : undefined}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `relative flex items-center rounded-input py-2 text-xs font-medium transition-colors duration-micro ${
                        collapsed ? 'justify-center px-0' : 'justify-between px-3'
                      } ${
                        isActive
                          ? 'bg-accent text-accent-ink'
                          : 'text-sidebar-muted hover:bg-sidebar-2 hover:text-sidebar-ink'
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!collapsed && item.to === '/app/notifications' && unreadCount > 0 && (
                      <span className="ml-2 rounded-pill bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-success-ink tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                    {collapsed && item.to === '/app/notifications' && unreadCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-error"
                      />
                    )}
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className={`border-t border-sidebar-rule space-y-2 ${collapsed ? 'p-2' : 'p-3'}`}>
        {!collapsed ? (
          <div className="rounded-input bg-sidebar-2 px-3 py-2.5 flex items-center gap-2.5">
            <Avatar name={user?.name || 'Staff'} photoUrl={user?.photo_url} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-sidebar-ink truncate">{user?.name}</p>
              <div className="flex items-center justify-between mt-0.5 text-xs">
                <span className="text-sidebar-muted">{user?.role}</span>
                <span className="font-mono text-sidebar-muted">{user?.staff_code}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex justify-center py-1" title={`${user?.name || 'Staff'} (${user?.role || ''})`}>
            <Avatar name={user?.name || 'Staff'} photoUrl={user?.photo_url} size="sm" />
          </div>
        )}

        <div className={`flex items-center gap-1.5 ${collapsed ? 'flex-col' : ''}`}>
          <button
            type="button"
            onClick={handleLogout}
            title={collapsed ? 'Sign out' : undefined}
            aria-label="Sign out"
            className={`flex items-center gap-2.5 rounded-input py-2 text-xs font-medium text-sidebar-muted hover:bg-error/20 hover:text-sidebar-ink transition-colors duration-micro ${
              collapsed ? 'w-full justify-center px-0' : 'flex-1 px-3'
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>

          {!isMobileDrawer && (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={`hidden lg:inline-flex items-center justify-center rounded-input p-2 text-sidebar-muted hover:bg-sidebar-2 hover:text-sidebar-ink transition-colors duration-micro ${
                collapsed ? 'w-full' : ''
              }`}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div data-scope="app" className="min-h-[100dvh] bg-paper text-ink flex">
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>

      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-[100dvh]">
        {renderSidebar(sidebarCollapsed, false)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Workspace Navigation"
          className="fixed inset-0 z-[400] lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-ink/45"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 h-full">{renderSidebar(false, true)}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-[200] border-b border-rule bg-surface/95 backdrop-blur-sm px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-input border border-rule bg-surface p-2 text-ink hover:bg-paper-2 transition-colors duration-micro"
              aria-label="Open navigation sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>
            <nav aria-label="Breadcrumb" className="hidden sm:flex items-center text-xs text-muted min-w-0">
              <ol className="flex items-center gap-2 min-w-0">
                <li>
                  <Link
                    to={user?.role === 'Resident' ? '/app/resident' : user?.role === 'Family' ? '/app/family' : '/app/dashboard'}
                    className="font-medium text-ink hover:text-accent transition-colors duration-micro whitespace-nowrap"
                  >
                    {user?.role === 'Resident' ? 'Resident Portal' : 'MAR Workspace'}
                  </Link>
                </li>
                {currentNavItem && (
                  <>
                    <li aria-hidden="true" className="text-rule">/</li>
                    <li aria-current="page" className="truncate font-medium text-ink-2">
                      {currentNavItem.label}
                    </li>
                  </>
                )}
                <li aria-hidden="true" className="hidden md:inline text-rule">/</li>
                <li className="hidden md:inline tabular-nums whitespace-nowrap">{todayFormatted}</li>
              </ol>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 rounded-input border border-rule bg-paper-2 px-3 py-2 text-xs font-medium text-ink hover:border-accent/50 transition-colors duration-micro whitespace-nowrap"
              aria-label={theme === 'dark' ? 'Switch to daylight mode' : 'Switch to night-shift dark mode'}
              title={theme === 'dark' ? 'Daylight mode' : 'Night-shift dark mode'}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-accent" />
                  <span className="hidden sm:inline">Daylight</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-accent" />
                  <span className="hidden sm:inline">Night Shift</span>
                </>
              )}
            </button>

            {user?.role !== 'Resident' && (
              <Link
                to="/app/notifications"
                className="relative rounded-input border border-rule bg-paper-2 p-2 text-ink hover:border-accent/50 transition-colors duration-micro"
                aria-label="View notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-pill bg-error px-1 font-mono text-[10px] font-medium text-accent-ink tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </Link>
            )}

            <div className="hidden md:flex items-center gap-2.5 pl-1">
              <Avatar name={user?.name || 'Staff'} photoUrl={user?.photo_url} size="sm" />
              <div className="flex flex-col text-right">
                <span className="text-xs font-medium text-ink">{user?.name}</span>
                <span className="text-xs text-muted">{user?.shift}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
