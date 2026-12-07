import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Bell, CheckCheck, Clock, Package } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useAlertBadge } from '../context/AlertBadgeContext';
import { NotificationItem } from '../types';
import { TableSkeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';

interface NotificationsPayload {
  notifications: NotificationItem[];
  liveAlerts: {
    overdueDoses: Array<{
      id: number;
      medicine_name: string;
      dosage: string;
      scheduled_time: string;
      resident_name: string;
      room_number: string;
    }>;
    upcomingDoses: Array<{
      id: number;
      medicine_name: string;
      dosage: string;
      scheduled_time: string;
      resident_name: string;
      room_number: string;
    }>;
    stockAlerts: Array<{
      id: number;
      med_code: string;
      name: string;
      strength: string;
      quantity: number;
      reorder_level: number;
      unit: string;
      expiry_date: string;
    }>;
  };
}

export const NotificationsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { refreshMeta } = useAlertBadge();
  const canResolveAlerts = user?.role === 'Administrator' || user?.role === 'Manager' || user?.role === 'Nurse';
  const [data, setData] = useState<NotificationsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<NotificationsPayload>('/notifications');
      setData(res.data);
    } catch {
      showToast('error', 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const markRead = async (id: number) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      refreshMeta();
      loadNotifications();
    } catch {
      showToast('error', 'Could not update notification');
    }
  };

  const markAllRead = async () => {
    try {
      await api.post('/notifications/mark-all-read');
      showToast('success', 'All notifications marked read');
      refreshMeta();
      loadNotifications();
    } catch {
      showToast('error', 'Could not mark notifications read');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-ink">Notifications &amp; Alerts</h1>
          <p className="text-sm text-muted">
            Real-time missed dose escalations, upcoming medication reminders, and stock warnings.
          </p>
        </div>
        {canResolveAlerts && (
          <Button variant="secondary" size="sm" onClick={markAllRead} className="self-start">
            <CheckCheck className="h-4 w-4 text-accent" />
            <span>Mark all read</span>
          </Button>
        )}
      </div>

      {loading || !data ? (
        <TableSkeleton />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-card border border-rule bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-ink flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-error" />
                  <span>Overdue doses ({data.liveAlerts.overdueDoses.length})</span>
                </h2>
                <Link to="/app/administration" className="text-xs font-medium text-accent hover:underline">
                  Resolve in MAR
                </Link>
              </div>
              {data.liveAlerts.overdueDoses.length === 0 ? (
                <p className="text-xs text-muted">No overdue doses at this moment.</p>
              ) : (
                <div className="space-y-2">
                  {data.liveAlerts.overdueDoses.map((d) => (
                    <div key={d.id} className="rounded-input border border-error/35 bg-error-soft p-3 text-xs">
                      <div className="flex justify-between font-medium text-error-ink">
                        <span>{d.resident_name} (Rm {d.room_number})</span>
                        <span className="font-mono">{d.scheduled_time}</span>
                      </div>
                      <p className="text-ink mt-0.5">{d.medicine_name} ({d.dosage})</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-card border border-rule bg-surface p-5 space-y-3">
              <h2 className="font-display text-sm font-bold text-ink flex items-center gap-2">
                <Clock className="h-4 w-4 text-accent" />
                <span>Due within 60 minutes ({data.liveAlerts.upcomingDoses.length})</span>
              </h2>
              {data.liveAlerts.upcomingDoses.length === 0 ? (
                <p className="text-xs text-muted">No doses in the immediate 60-minute window.</p>
              ) : (
                <div className="space-y-2">
                  {data.liveAlerts.upcomingDoses.map((d) => (
                    <div key={d.id} className="rounded-input border border-rule bg-paper-2 p-3 text-xs flex justify-between items-center gap-2">
                      <div>
                        <p className="font-medium text-ink">{d.resident_name} (Rm {d.room_number})</p>
                        <p className="text-muted">{d.medicine_name}</p>
                      </div>
                      <span className="font-mono font-medium text-accent shrink-0">{d.scheduled_time}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-card border border-rule bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-ink flex items-center gap-2">
                  <Package className="h-4 w-4 text-warning" />
                  <span>Inventory &amp; expiry alerts ({data.liveAlerts.stockAlerts.length})</span>
                </h2>
                <Link to="/app/inventory" className="text-xs font-medium text-accent hover:underline">
                  Inventory
                </Link>
              </div>
              {data.liveAlerts.stockAlerts.length === 0 ? (
                <p className="text-xs text-muted">All medicine inventory levels and expiry dates are healthy.</p>
              ) : (
                <div className="space-y-2">
                  {data.liveAlerts.stockAlerts.map((item) => (
                    <div key={item.id} className="rounded-input border border-warning/35 bg-warning-soft p-3 text-xs">
                      <div className="flex justify-between font-medium text-ink">
                        <span>{item.name} {item.strength}</span>
                        <span className="font-mono text-warning-ink">{item.med_code}</span>
                      </div>
                      <p className="text-ink-2 mt-0.5">
                        Stock: {item.quantity} {item.unit} (reorder {item.reorder_level}), Exp: {item.expiry_date}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-card border border-rule bg-surface overflow-hidden">
            <div className="px-5 py-4 border-b border-rule bg-paper-2 flex items-center gap-2">
              <Bell className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-bold text-ink">System notification log</h2>
            </div>

            {data.notifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted">No logged notifications yet.</div>
            ) : (
              <div className="divide-y divide-rule">
                {data.notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-4 flex items-start justify-between gap-4 ${
                      n.is_read ? 'bg-surface' : 'bg-paper-2'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            n.severity === 'critical'
                              ? 'bg-error'
                              : n.severity === 'warning'
                              ? 'bg-warning'
                              : 'bg-accent'
                          }`}
                        />
                        <p className="text-sm font-medium text-ink">{n.title}</p>
                      </div>
                      <p className="text-xs text-ink-2">{n.message}</p>
                      <p className="font-mono text-xs text-muted">{n.created_at}</p>
                    </div>
                    {canResolveAlerts && !n.is_read && (
                      <Button variant="secondary" size="sm" onClick={() => markRead(n.id)}>
                        Mark read
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
