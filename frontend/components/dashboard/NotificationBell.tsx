'use client';

import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { Bell, Check, Calendar, UserPlus, AlertCircle } from 'lucide-react';
import { getTenantId } from '@/lib/utils';

interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
}

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  application: UserPlus,
  interview: Calendar,
  approval: Check,
  message: Bell,
  default: AlertCircle,
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const tenantId = getTenantId();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;

  async function fetchAll() {
    setLoading(true);
    try {
      const res = await fetch(
        `${apiUrl}/notifications?tenantId=${tenantId}&limit=8`,
      );
      if (!res.ok) throw new Error('bad status');
      const body = await res.json();
      const data = (body.data as any[]) || [];
      setItems(
        data.map((n: any) => ({
          id: n.id,
          type: (n.type || 'default').toString().toLowerCase(),
          title: n.title || 'Notification',
          message: n.message || '',
          createdAt: n.createdAt || new Date().toISOString(),
          read: !!(n.isRead ?? n.read),
        })),
      );
      setUnread(typeof body.unreadCount === 'number' ? body.unreadCount : data.filter((n: any) => !(n.isRead ?? n.read)).length);
    } catch {
      // silent; show empty state
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAll();
    const id = setInterval(fetchAll, 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!open) return;
      const target = e.target as Node;
      if (panelRef.current && !panelRef.current.contains(target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  async function markRead(id: string) {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    setUnread((u) => Math.max(0, u - 1));
    try {
      await fetch(`${apiUrl}/notifications/${id}/read?tenantId=${tenantId}`, {
        method: 'PUT',
      });
    } catch {
      /* ignore */
    }
  }

  async function markAllRead() {
    const unreadIds = items.filter((n) => !n.read).map((n) => n.id);
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
    try {
      await fetch(`${apiUrl}/notifications/mark-all-read?tenantId=${tenantId}`, {
        method: 'PUT',
      });
    } catch {
      // best-effort rollback isn't critical
      void unreadIds;
    }
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative p-2 rounded-xl hover:bg-gray-100 transition-colors"
        aria-label="Notifications"
      >
        <Bell className="h-5 w-5 text-gray-500" />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-full mt-2 w-[380px] rounded-2xl bg-white border border-gray-100 shadow-xl z-50 overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-gray-500" />
                <h3 className="text-sm font-semibold text-gray-900">Notifications</h3>
                {unread > 0 && (
                  <span className="text-[10px] font-bold text-white bg-primary rounded-full px-2 py-0.5">
                    {unread} new
                  </span>
                )}
              </div>
              {unread > 0 && (
                <button
                  onClick={markAllRead}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-[420px] overflow-y-auto">
              {loading && items.length === 0 ? (
                <div className="p-6 text-center text-sm text-gray-500">Loading…</div>
              ) : items.length === 0 ? (
                <div className="p-8 text-center">
                  <Bell className="h-8 w-8 text-gray-300 mx-auto mb-2" />
                  <p className="text-sm text-gray-500">You&apos;re all caught up.</p>
                </div>
              ) : (
                <ul className="divide-y divide-gray-50">
                  {items.map((n) => {
                    const Icon = iconMap[n.type] || iconMap.default;
                    return (
                      <li
                        key={n.id}
                        className={`px-4 py-3 cursor-pointer transition-colors ${
                          n.read ? 'bg-white hover:bg-gray-50' : 'bg-primary/5 hover:bg-primary/10'
                        }`}
                        onClick={() => markRead(n.id)}
                      >
                        <div className="flex gap-3">
                          <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center flex-shrink-0">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <p className={`text-sm font-medium truncate ${n.read ? 'text-gray-700' : 'text-gray-900'}`}>
                                {n.title}
                              </p>
                              {!n.read && (
                                <span className="h-1.5 w-1.5 rounded-full bg-primary flex-shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-gray-500 line-clamp-2">{n.message}</p>
                            <p className="text-[10px] text-gray-400 mt-0.5">{timeAgo(n.createdAt)}</p>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div className="px-4 py-2 border-t border-gray-100 bg-gray-50">
              <Link
                href="/dashboard/notifications"
                className="block text-center text-xs font-medium text-primary hover:underline"
                onClick={() => setOpen(false)}
              >
                View all notifications
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
