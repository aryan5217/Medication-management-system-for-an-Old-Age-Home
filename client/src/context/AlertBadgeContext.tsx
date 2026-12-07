import React, { createContext, useCallback, useContext, useState } from 'react';
import { api } from '../api/client';

interface AlertBadgeContextValue {
  unreadCount: number;
  facilityName: string;
  refreshMeta: () => Promise<void>;
}

const AlertBadgeContext = createContext<AlertBadgeContextValue | undefined>(undefined);

export const AlertBadgeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [unreadCount, setUnreadCount] = useState(0);
  const [facilityName, setFacilityName] = useState('Oakridge Senior Living');

  const refreshMeta = useCallback(async () => {
    try {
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
  }, []);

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
