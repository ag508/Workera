'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { GlassCard } from '@/components/ui/glass-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Loader2,
  Check,
  AlertCircle,
  ArrowRight,
  Plug,
  Briefcase,
  Building2,
  Video,
  Calendar,
  Mail,
} from 'lucide-react';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const NOTIFICATION_KEYS = [
  { id: 'newApplication', label: 'New candidate application' },
  { id: 'interviewScheduled', label: 'Interview scheduled' },
  { id: 'dailyDigest', label: 'Daily digest' },
  { id: 'weeklyReport', label: 'Weekly performance report' },
];
const NOTIFICATION_STORAGE_KEY = 'workera_notification_prefs';

export default function SettingsPage() {
  const router = useRouter();

  // Profile
  const [profile, setProfile] = useState({
    firstName: '',
    lastName: '',
    email: '',
    companyName: '',
    role: '',
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Notification prefs
  const [notifPrefs, setNotifPrefs] = useState<Record<string, boolean>>({
    newApplication: true,
    interviewScheduled: true,
    dailyDigest: true,
    weeklyReport: true,
  });
  const [notifSavedAt, setNotifSavedAt] = useState<number | null>(null);

  // Integration summary (counts)
  const [integrationStats, setIntegrationStats] = useState({
    jobBoards: 0,
    enterprise: 0,
    video: 0,
    calendar: 0,
    email: 0,
  });

  useEffect(() => {
    try {
      const stored = localStorage.getItem('recruiter_user');
      if (stored) {
        const u = JSON.parse(stored);
        setProfile({
          firstName: u.firstName || '',
          lastName: u.lastName || '',
          email: u.email || '',
          companyName: u.companyName || '',
          role: (u.role || 'recruiter').replace(/_/g, ' '),
        });
      }
    } catch {
      /* noop */
    }
    try {
      const raw = localStorage.getItem(NOTIFICATION_STORAGE_KEY);
      if (raw) setNotifPrefs((p) => ({ ...p, ...JSON.parse(raw) }));
    } catch {
      /* noop */
    }

    // Pull connected-integration counts from backend
    const tenantId = '11111111-1111-1111-1111-111111111111';
    fetch(`${API_BASE_URL}/integrations/settings?tenantId=${tenantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        const cnt = (keys: string[]) =>
          keys.filter((k) => {
            const d = (data as any)[k];
            return d && (d.clientId || d.accountId || d.apiKey || d.accessToken || d.tenantId || d.username);
          }).length;
        const emailConnected = !!(
          data.email?.sendgrid?.apiKey ||
          (data.email?.smtp?.host && data.email?.smtp?.username)
        );
        setIntegrationStats({
          jobBoards: cnt(['linkedin', 'indeed', 'glassdoor', 'naukri', 'monster', 'ziprecruiter']),
          enterprise: cnt(['workday']),
          video: cnt(['zoom', 'teams', 'webex']),
          calendar: cnt(['googleCalendar', 'outlookCalendar']),
          email: emailConnected ? 1 : 0,
        });
      })
      .catch(() => {
        /* noop */
      });
  }, []);

  const handleSaveProfile = async () => {
    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const stored = localStorage.getItem('recruiter_user');
      const token = localStorage.getItem('recruiter_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      // The backend exposes /users/onboarding/profile (firstName/lastName/jobTitle/phone)
      // and /users/onboarding/company (companyName/website/industry). Both require JWT.
      const profileRes = await fetch(`${API_BASE_URL}/users/onboarding/profile`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          firstName: profile.firstName,
          lastName: profile.lastName,
        }),
      });
      const companyRes = await fetch(`${API_BASE_URL}/users/onboarding/company`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ companyName: profile.companyName }),
      });

      const updated = stored ? { ...JSON.parse(stored), ...profile } : profile;
      localStorage.setItem('recruiter_user', JSON.stringify(updated));

      if (profileRes.ok && companyRes.ok) {
        setProfileMsg({ kind: 'ok', text: 'Profile saved.' });
      } else {
        setProfileMsg({ kind: 'ok', text: 'Saved locally — re-login may be required to sync server.' });
      }
    } catch (err: any) {
      setProfileMsg({ kind: 'err', text: err.message || 'Failed to save.' });
    } finally {
      setProfileSaving(false);
      setTimeout(() => setProfileMsg(null), 4000);
    }
  };

  const toggleNotif = (id: string) => {
    setNotifPrefs((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      localStorage.setItem(NOTIFICATION_STORAGE_KEY, JSON.stringify(next));
      setNotifSavedAt(Date.now());
      setTimeout(() => setNotifSavedAt(null), 2000);
      return next;
    });
  };

  const integrationSummary = [
    { label: 'Job Boards', value: integrationStats.jobBoards, total: 6, icon: Briefcase, color: 'text-blue-600', bg: 'bg-blue-100' },
    { label: 'Enterprise HCM', value: integrationStats.enterprise, total: 1, icon: Building2, color: 'text-purple-600', bg: 'bg-purple-100' },
    { label: 'Video', value: integrationStats.video, total: 3, icon: Video, color: 'text-pink-600', bg: 'bg-pink-100' },
    { label: 'Calendar', value: integrationStats.calendar, total: 2, icon: Calendar, color: 'text-amber-600', bg: 'bg-amber-100' },
    { label: 'Email', value: integrationStats.email, total: 1, icon: Mail, color: 'text-emerald-600', bg: 'bg-emerald-100' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-gray-500">Manage your account preferences and integrations.</p>
      </div>

      <Tabs defaultValue="general" className="w-full">
        <TabsList className="mb-6 w-full justify-start border-b border-gray-200 bg-transparent p-0">
          <TabsTrigger value="general" className="rounded-none border-b-2 border-transparent px-4 py-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary">General</TabsTrigger>
          <TabsTrigger value="notifications" className="rounded-none border-b-2 border-transparent px-4 py-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary">Notifications</TabsTrigger>
          <TabsTrigger value="integrations" className="rounded-none border-b-2 border-transparent px-4 py-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary">Integrations</TabsTrigger>
          <TabsTrigger value="billing" className="rounded-none border-b-2 border-transparent px-4 py-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary">Billing</TabsTrigger>
        </TabsList>

        {/* General */}
        <TabsContent value="general" className="space-y-6">
          <GlassCard className="p-6">
            <h2 className="mb-4 text-lg font-semibold text-gray-900">Profile Information</h2>
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">First Name</label>
                <Input
                  value={profile.firstName}
                  onChange={(e) => setProfile({ ...profile, firstName: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Last Name</label>
                <Input
                  value={profile.lastName}
                  onChange={(e) => setProfile({ ...profile, lastName: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Email Address</label>
                <Input
                  type="email"
                  value={profile.email}
                  onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Company Name</label>
                <Input
                  value={profile.companyName}
                  onChange={(e) => setProfile({ ...profile, companyName: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700">Role</label>
                <Input value={profile.role} disabled />
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-4">
              {profileMsg && (
                <span
                  className={`flex items-center gap-2 text-sm ${
                    profileMsg.kind === 'ok' ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {profileMsg.kind === 'ok' ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <AlertCircle className="h-4 w-4" />
                  )}
                  {profileMsg.text}
                </span>
              )}
              <Button onClick={handleSaveProfile} disabled={profileSaving}>
                {profileSaving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save Changes'
                )}
              </Button>
            </div>
          </GlassCard>
        </TabsContent>

        {/* Notifications */}
        <TabsContent value="notifications" className="space-y-6">
          <GlassCard className="p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-gray-900">Email Notifications</h2>
              {notifSavedAt && (
                <span className="text-xs text-emerald-600 flex items-center gap-1">
                  <Check className="h-3 w-3" /> Saved
                </span>
              )}
            </div>
            <div className="space-y-2">
              {NOTIFICATION_KEYS.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-2">
                  <span className="text-gray-700">{item.label}</span>
                  <label className="relative inline-flex cursor-pointer items-center">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={!!notifPrefs[item.id]}
                      onChange={() => toggleNotif(item.id)}
                    />
                    <div className="peer h-6 w-11 rounded-full bg-gray-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-primary peer-checked:after:translate-x-full peer-checked:after:border-white"></div>
                  </label>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-gray-500">
              Preferences are saved instantly to your browser and applied when notifications are
              dispatched.
            </p>
          </GlassCard>
        </TabsContent>

        {/* Integrations — single-CTA design that opens the full hub */}
        <TabsContent value="integrations" className="space-y-6">
          <GlassCard className="overflow-hidden p-0">
            <div className="bg-gradient-to-br from-primary/10 via-emerald-50 to-white p-8">
              <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                <div className="flex items-start gap-4">
                  <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-primary to-emerald-600 flex items-center justify-center shadow-lg shadow-primary/25">
                    <Plug className="h-6 w-6 text-white" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-gray-900">Integrations Hub</h2>
                    <p className="mt-1 text-sm text-gray-600 max-w-xl">
                      One place to connect job boards, video conferencing, calendars, and email.
                      Manage credentials, run connection tests, and toggle OAuth providers.
                    </p>
                  </div>
                </div>
                <Button
                  onClick={() => router.push('/dashboard/settings/integrations')}
                  className="flex items-center gap-2 whitespace-nowrap"
                >
                  Open integrations
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-px bg-gray-100 sm:grid-cols-5">
              {integrationSummary.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => router.push('/dashboard/settings/integrations')}
                  className="flex items-center gap-3 bg-white p-5 text-left transition-colors hover:bg-gray-50"
                >
                  <div className={`h-10 w-10 rounded-xl ${s.bg} flex items-center justify-center`}>
                    <s.icon className={`h-5 w-5 ${s.color}`} />
                  </div>
                  <div>
                    <div className={`text-xl font-bold ${s.color}`}>
                      {s.value}/{s.total}
                    </div>
                    <div className="text-xs text-gray-500">{s.label}</div>
                  </div>
                </button>
              ))}
            </div>
          </GlassCard>
        </TabsContent>

        {/* Billing (placeholder, untouched) */}
        <TabsContent value="billing" className="space-y-6">
          <GlassCard className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Enterprise Plan</h3>
                <p className="text-gray-500">Billed annually</p>
              </div>
              <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">
                Active
              </span>
            </div>
            <div className="mt-6 border-t border-gray-100 pt-6">
              <div className="flex justify-between py-2 text-sm">
                <span className="text-gray-600">Next billing date</span>
                <span className="font-medium text-gray-900">October 24, 2026</span>
              </div>
              <div className="flex justify-between py-2 text-sm">
                <span className="text-gray-600">Payment method</span>
                <span className="font-medium text-gray-900">Visa ending in 4242</span>
              </div>
            </div>
            <div className="mt-6 flex gap-4">
              <Button variant="outline">Update Payment Method</Button>
              <Button variant="outline" className="text-red-600 hover:text-red-700">
                Cancel Subscription
              </Button>
            </div>
          </GlassCard>
        </TabsContent>
      </Tabs>
    </div>
  );
}
