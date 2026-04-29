'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  TrendingUp,
  Users,
  Briefcase,
  Clock,
  ArrowUpRight,
  Sparkles,
  Bell,
  Check,
  AlertCircle,
  UserPlus,
  Calendar,
  RefreshCw,
  ArrowRight,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { getTenantId } from '@/lib/utils';

interface AppNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
}

interface QuickStat {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  href: string;
}

interface CandidateSuggestion {
  id: string;
  name: string;
  initials: string;
  match: number;
}

interface JobSuggestions {
  jobId: string;
  jobTitle: string;
  applicants: number;
  candidates: CandidateSuggestion[];
}

const typeIcon: Record<string, React.ComponentType<{ className?: string }>> = {
  application: UserPlus,
  interview: Calendar,
  approval: Check,
  message: Bell,
  default: AlertCircle,
};

const typeColor: Record<string, string> = {
  application: 'bg-blue-500',
  interview: 'bg-purple-500',
  approval: 'bg-emerald-500',
  message: 'bg-amber-500',
  default: 'bg-gray-500',
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? '')
    .join('') || 'U';
}

export function RightPanel() {
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [stats, setStats] = useState<QuickStat[]>([]);
  const [suggestions, setSuggestions] = useState<JobSuggestions[]>([]);
  const tenantId = getTenantId();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [dashRes, notifRes, jobsRes] = await Promise.all([
        fetch(`${apiUrl}/analytics/dashboard?tenantId=${tenantId}`).catch(() => null),
        fetch(`${apiUrl}/notifications?tenantId=${tenantId}&limit=6`).catch(() => null),
        fetch(`${apiUrl}/jobs?tenantId=${tenantId}`).catch(() => null),
      ]);

      if (dashRes?.ok) {
        const { data } = await dashRes.json();
        setStats([
          { label: 'Active Jobs', value: String(data.activeJobs ?? 0), icon: Briefcase, color: 'bg-blue-500', href: '/dashboard/jobs' },
          { label: 'New Applicants', value: String(data.totalApplications ?? 0), icon: Users, color: 'bg-emerald-500', href: '/dashboard/jobs' },
          { label: 'Interviews', value: String(data.upcomingInterviews ?? 0), icon: Clock, color: 'bg-amber-500', href: '/dashboard/interviews' },
        ]);
      }

      if (notifRes?.ok) {
        const body = await notifRes.json();
        const items = (body.data as any[]) || [];
        setNotifications(
          items.map((n: any) => ({
            id: n.id,
            type: (n.type || 'default').toString().toLowerCase(),
            title: n.title || 'Notification',
            message: n.message || '',
            createdAt: n.createdAt || new Date().toISOString(),
            read: !!(n.isRead ?? n.read),
          })),
        );
      }

      if (jobsRes?.ok) {
        const body = await jobsRes.json();
        const list: any[] = Array.isArray(body) ? body : body.data || [];
        const posted = list
          .filter((j) => (j.status || '').toString().toLowerCase() === 'posted')
          .slice(0, 2);

        const results: JobSuggestions[] = await Promise.all(
          posted.map(async (job) => {
            const aiRes = await fetch(
              `${apiUrl}/semantic-search/candidates-for-job`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  jobDescription: `${job.title}\n${job.description || ''}`,
                  tenantId,
                  topK: 3,
                }),
              },
            ).catch(() => null);

            let candidates: CandidateSuggestion[] = [];
            if (aiRes?.ok) {
              const data = await aiRes.json();
              const results = data?.data?.results || data?.results || [];
              candidates = results.slice(0, 3).map((r: any) => {
                const name = r?.metadata?.name || r?.metadata?.firstName
                  ? `${r?.metadata?.firstName ?? ''} ${r?.metadata?.lastName ?? ''}`.trim() || r?.metadata?.name
                  : 'Candidate';
                return {
                  id: r.id,
                  name,
                  initials: initials(name),
                  match: Math.round((r.score || 0) * 100),
                };
              });
            }
            return {
              jobId: job.id,
              jobTitle: job.title,
              applicants: job.applications?.length ?? job.applicantCount ?? 0,
              candidates,
            };
          }),
        );
        setSuggestions(results);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="fixed inset-y-0 right-0 hidden w-[360px] flex-col border-l border-gray-100 bg-gray-50/50 xl:flex overflow-y-auto">
      <div className="p-6 space-y-6">
        {/* Quick Stats */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              At a glance
            </h3>
            <button
              onClick={fetchAll}
              className="p-1 hover:bg-gray-100 rounded-md transition-colors"
              title="Refresh"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-gray-400 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="space-y-2">
            {(loading && stats.length === 0 ? Array.from({ length: 3 }) : stats).map((stat, i) =>
              stat ? (
                <Link
                  href={(stat as QuickStat).href}
                  key={(stat as QuickStat).label}
                  className="flex items-center justify-between rounded-xl bg-white p-4 border border-gray-100 shadow-sm hover:shadow-md hover:border-primary/20 transition-all group"
                >
                  <div className="flex items-center gap-3">
                    <div className={`h-10 w-10 rounded-xl ${(stat as QuickStat).color} flex items-center justify-center`}>
                      {(() => {
                        const Icon = (stat as QuickStat).icon;
                        return <Icon className="h-5 w-5 text-white" />;
                      })()}
                    </div>
                    <div>
                      <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">
                        {(stat as QuickStat).label}
                      </p>
                      <p className="text-xl font-bold text-gray-900 leading-tight">
                        {(stat as QuickStat).value}
                      </p>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-gray-400 group-hover:text-primary group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-all" />
                </Link>
              ) : (
                <div key={i} className="rounded-xl bg-white p-4 border border-gray-100 animate-pulse h-[68px]" />
              ),
            )}
          </div>
        </div>

        {/* Notifications */}
        <div className="rounded-2xl bg-white p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-gray-500" />
              <h3 className="text-sm font-semibold text-gray-900">Notifications</h3>
              {unreadCount > 0 && (
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </div>
            <Link
              href="/dashboard/notifications"
              className="text-xs font-medium text-primary hover:underline"
            >
              View all
            </Link>
          </div>
          <div className="space-y-2 max-h-[300px] overflow-y-auto">
            {loading && notifications.length === 0 ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="flex gap-3 p-3 rounded-xl bg-gray-50 animate-pulse h-[68px]"
                />
              ))
            ) : notifications.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-6">
                You&apos;re all caught up.
              </p>
            ) : (
              notifications.map((n, i) => {
                const Icon = typeIcon[n.type] || typeIcon.default;
                const color = typeColor[n.type] || typeColor.default;
                return (
                  <motion.div
                    key={n.id}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className={`flex gap-3 p-3 rounded-xl transition-colors cursor-pointer ${
                      n.read
                        ? 'bg-gray-50 hover:bg-gray-100'
                        : 'bg-primary/5 hover:bg-primary/10'
                    }`}
                  >
                    <div
                      className={`h-8 w-8 rounded-lg ${color} flex items-center justify-center flex-shrink-0`}
                    >
                      <Icon className="h-4 w-4 text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-sm font-medium ${n.read ? 'text-gray-700' : 'text-gray-900'}`}
                      >
                        {n.title}
                      </p>
                      <p className="text-xs text-gray-500 line-clamp-2">{n.message}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {timeAgo(n.createdAt)}
                      </p>
                    </div>
                    {!n.read && (
                      <div className="h-2 w-2 rounded-full bg-primary flex-shrink-0 mt-2" />
                    )}
                  </motion.div>
                );
              })
            )}
          </div>
        </div>

        {/* AI Candidate Suggestions */}
        <div className="rounded-2xl bg-white p-5 border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="h-6 w-6 rounded-lg bg-gradient-to-br from-primary to-emerald-600 flex items-center justify-center">
                <Sparkles className="h-3 w-3 text-white" />
              </div>
              <h3 className="text-sm font-semibold text-gray-900">AI Suggestions</h3>
            </div>
            <span className="text-[10px] font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-full">
              Top matches
            </span>
          </div>
          {loading && suggestions.length === 0 ? (
            <div className="space-y-3">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="h-16 rounded-xl bg-gray-50 animate-pulse" />
              ))}
            </div>
          ) : suggestions.length === 0 ? (
            <div className="text-center py-4 text-sm text-gray-500">
              Post a job to see AI-matched candidates here.
              <div className="mt-2">
                <Link
                  href="/dashboard/jobs/create"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Create a job →
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {suggestions.map((job) => (
                <div key={job.jobId} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <Briefcase className="h-3 w-3 text-gray-400 flex-shrink-0" />
                      <span className="text-xs font-medium text-gray-700 truncate">
                        {job.jobTitle}
                      </span>
                    </div>
                    <Link
                      href={`/dashboard/jobs/${job.jobId}/applicants`}
                      className="text-[10px] font-medium text-primary hover:underline flex items-center gap-0.5 flex-shrink-0"
                    >
                      All <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                  <div className="space-y-1.5 pl-5">
                    {job.candidates.length === 0 ? (
                      <p className="text-[11px] text-gray-400">
                        No matching candidates yet.
                      </p>
                    ) : (
                      job.candidates.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between p-2 rounded-lg bg-gray-50 hover:bg-gray-100 transition-colors group"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="h-7 w-7 rounded-full bg-gradient-to-br from-primary/80 to-emerald-600 flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0">
                              {c.initials}
                            </div>
                            <span className="text-sm font-medium text-gray-900 truncate">
                              {c.name}
                            </span>
                          </div>
                          <span className="text-[10px] font-semibold text-primary bg-primary/10 px-1.5 py-0.5 rounded-full flex-shrink-0">
                            {c.match}%
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Hiring Insights */}
        <Link
          href="/dashboard/analytics"
          className="block rounded-2xl bg-gradient-to-br from-primary to-emerald-600 p-5 text-white transition-transform hover:-translate-y-0.5"
        >
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="h-5 w-5" />
            <h3 className="text-sm font-semibold">Hiring Insights</h3>
          </div>
          <p className="text-sm text-emerald-50/90 mb-4">
            Dive into pipeline, source-of-hire, time-to-fill, and recruiter SLAs.
          </p>
          <div className="flex items-center gap-1 text-sm font-medium text-white">
            View Analytics <ArrowUpRight className="h-4 w-4" />
          </div>
        </Link>
      </div>
    </div>
  );
}
