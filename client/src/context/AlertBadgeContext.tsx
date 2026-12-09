import React, { createContext, useCallback, useContext, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from './AuthContext';

interface AlertBadgeContextValue {
  unreadCount: number;
  facilityName: string;
  refreshMeta: () => Promise<void>;
}

const AlertBadgeContext = createContext<AlertBadgeContextValue | undefined>(undefined);

export const AlertBadgeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [facilityName, setFacilityName] = useState('Oakridge Senior Living');

  const refreshMeta = useCallback(async () => {
    if (!user) return;
    try {
      if (user.role === 'Resident') {
        const resPortal = await api.get<{ summary: { missedCount: number }; activeSos: unknown[] }>('/resident-portal/overview');
        setUnreadCount((resPortal.data.activeSos?.length || 0) + (resPortal.data.summary?.missedCount || 0));
        return;
      }
      if (user.role === 'Family') {
        const famRes = await api.get<{ missedDoses: unknown[] }>('/family/overview');
        setUnreadCount(famRes.data.missedDoses?.length || 0);
        return;
      }
      const [notifRes, settingsRes] = await Promise.all([
        api.get<{
          notifications: Array<{ is_read: number }>;
          liveAlerts: { overdueDoses: unknown[]; stockAlerts: unknown[] };
        }>('/notifications'),
        api.get<{ settings: Record<string, string> }>('/settings'),
      ]);
      const unread = notifRes.data.notifications.filter((n) => !n.is_read).length;
      const liveCount = notifRes.data.liveAlerts.overdueDoses.length + notifRes.data.liveAlerts.stockAlerts.length;
      setUnreadCount(unread + liveCount);
      if (settingsRes.data.settings?.facility_name) {
        setFacilityName(settingsRes.data.settings.facility_name);
      }
    } catch {
      // Ignore transient background meta fetch failure
    }
  }, [user]);

  return (
    <AlertBadgeContext.Provider value={{ unreadCount, facilityName, refreshMeta }}>
      {children}
    </AlertBadgeContext.Provider>
  );
};

export function useAlertBadge() {
  const ctx = useContext(AlertBadgeContext);
  if (!ctx) throw new Error('useAlertBadge must be used inside AlertBadgeProvider');
  return ctx;
}
