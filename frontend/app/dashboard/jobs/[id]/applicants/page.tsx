'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Sparkles,
  Filter,
  Search,
  Loader2,
  Bookmark,
  BookmarkCheck,
  Send,
  CalendarPlus,
  ExternalLink,
  Briefcase,
  MapPin,
  GraduationCap,
  Clock,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { getTenantId } from '@/lib/utils';

interface RankedApplicant {
  applicationId: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  location?: string;
  skills: string[];
  experienceYears?: number;
  status: string;
  nlpScore: number;
  ragScore?: number;
  matchScore: number;
  reasoning?: string;
  strengths?: string[];
  gaps?: string[];
  source?: string;
}

interface JobDetail {
  id: string;
  title: string;
  description: string;
  location?: string;
  department?: string;
  skills?: string[];
  experienceMinYears?: number;
  experienceMaxYears?: number;
  status?: string;
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? '')
      .join('') || 'U'
  );
}

export default function ApplicantsPage() {
  const params = useParams<{ id: string }>();
  const jobId = params?.id as string;
  const router = useRouter();
  const tenantId = getTenantId();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;

  const [job, setJob] = useState<JobDetail | null>(null);
  const [loadingJob, setLoadingJob] = useState(true);
  const [applicants, setApplicants] = useState<RankedApplicant[]>([]);
  const [searching, setSearching] = useState(false);
  const [totals, setTotals] = useState({ total: 0, preFiltered: 0, llmRanked: 0 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bookmarked, setBookmarked] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [prompt, setPrompt] = useState('');
  const [minExp, setMinExp] = useState<string>('');
  const [maxExp, setMaxExp] = useState<string>('');
  const [location, setLocation] = useState('');
  const [requiredSkills, setRequiredSkills] = useState('');
  const [education, setEducation] = useState('');
  const [topN, setTopN] = useState(10);
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    if (!jobId) return;
    (async () => {
      try {
        const res = await fetch(`${apiUrl}/jobs/${jobId}?tenantId=${tenantId}`);
        if (res.ok) {
          const body = await res.json();
          setJob(body.data || body);
        }
      } finally {
        setLoadingJob(false);
      }
    })();
  }, [jobId, apiUrl, tenantId]);

  useEffect(() => {
    if (!jobId) return;
    runSearch();
    try {
      const raw = localStorage.getItem(`shortlist:${jobId}`);
      if (raw) setBookmarked(new Set(JSON.parse(raw)));
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  function saveBookmarks(next: Set<string>) {
    setBookmarked(next);
    try {
      localStorage.setItem(`shortlist:${jobId}`, JSON.stringify(Array.from(next)));
    } catch {
      /* ignore */
    }
  }

  async function runSearch() {
    if (!jobId) return;
    setSearching(true);
    try {
      const payload: any = {
        prompt: prompt.trim() || undefined,
        topN,
        preFilterMax: 120,
        filters: {
          minExperience: minExp ? Number(minExp) : undefined,
          maxExperience: maxExp ? Number(maxExp) : undefined,
          location: location.trim() || undefined,
          requiredSkills: requiredSkills
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          education: education.trim() || undefined,
          statuses: statusFilter === 'all' ? undefined : [statusFilter],
        },
      };
      const res = await fetch(
        `${apiUrl}/jobs/${jobId}/applicants/ai-search?tenantId=${tenantId}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) throw new Error('Search failed');
      const body = await res.json();
      const data = body.data;
      setApplicants(data?.results || []);
      setTotals({
        total: data?.totalApplicants || 0,
        preFiltered: data?.preFiltered || 0,
        llmRanked: data?.llmRanked || 0,
      });
    } catch (err) {
      toast.error('AI search failed', { description: (err as Error).message });
    } finally {
      setSearching(false);
    }
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleBookmark(candidateId: string) {
    const next = new Set(bookmarked);
    if (next.has(candidateId)) next.delete(candidateId);
    else next.add(candidateId);
    saveBookmarks(next);
  }

  async function bulkMessage() {
    const targets = applicants.filter((a) => selected.has(a.applicationId));
    if (targets.length === 0) {
      toast.error('Select at least one candidate');
      return;
    }
    const message = window.prompt(
      `Send a message to ${targets.length} candidate(s):`,
      `Hi, we'd love to learn more about your application for ${job?.title}.`,
    );
    if (!message) return;
    let senderName = 'Recruiter';
    let senderEmail = 'recruiter@workera.ai';
    try {
      const raw = localStorage.getItem('recruiter_user');
      if (raw) {
        const u = JSON.parse(raw);
        senderName = [u.firstName, u.lastName].filter(Boolean).join(' ') || senderName;
        senderEmail = u.email || senderEmail;
      }
    } catch {
      /* ignore */
    }
    try {
      await Promise.all(
        targets.map((a) =>
          fetch(`${apiUrl}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tenantId,
              senderName,
              senderEmail,
              to: a.candidateEmail,
              toName: a.candidateName,
              candidateId: a.candidateId,
              jobTitle: job?.title,
              subject: `Regarding your application for ${job?.title}`,
              content: message,
              sendEmailNotification: true,
            }),
          }),
        ),
      );
      toast.success(`Message sent to ${targets.length} candidate(s)`);
      setSelected(new Set());
    } catch {
      toast.error('Some messages failed to send');
    }
  }

  function bulkSchedule() {
    const targets = applicants.filter((a) => selected.has(a.applicationId));
    if (targets.length === 0) {
      toast.error('Select at least one candidate');
      return;
    }
    router.push(
      `/dashboard/interviews?action=schedule&jobId=${jobId}&applications=${targets
        .map((a) => a.applicationId)
        .join(',')}`,
    );
  }

  const bucket = (score: number) => {
    if (score >= 85) return 'bg-emerald-100 text-emerald-700';
    if (score >= 70) return 'bg-blue-100 text-blue-700';
    if (score >= 50) return 'bg-amber-100 text-amber-700';
    return 'bg-gray-100 text-gray-600';
  };

  const statusOptions = useMemo(
    () => ['all', 'applied', 'screening', 'shortlisted', 'interview', 'offer', 'hired'],
    [],
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/jobs" className="p-2 rounded-lg hover:bg-gray-100 text-gray-500">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              {loadingJob ? 'Loading…' : job?.title || 'Applicants'}
            </h1>
            <p className="text-sm text-gray-500">
              {totals.total} total · {totals.preFiltered} after NLP · {totals.llmRanked} LLM-ranked
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={bulkMessage}
            disabled={selected.size === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-white disabled:opacity-40 hover:bg-primary/90"
          >
            <Send className="h-4 w-4" /> Message ({selected.size})
          </button>
          <button
            onClick={bulkSchedule}
            disabled={selected.size === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 disabled:opacity-40 hover:bg-gray-50"
          >
            <CalendarPlus className="h-4 w-4" /> Schedule
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6">
        <aside className="space-y-4">
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Briefcase className="h-4 w-4 text-gray-500" />
              <h3 className="text-sm font-semibold text-gray-900">Job description</h3>
            </div>
            {loadingJob ? (
              <div className="h-24 bg-gray-100 animate-pulse rounded" />
            ) : (
              <>
                <div className="flex flex-wrap gap-2 text-xs text-gray-500 mb-3">
                  {job?.department && <span>{job.department}</span>}
                  {job?.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> {job.location}
                    </span>
                  )}
                  {typeof job?.experienceMinYears === 'number' && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {job.experienceMinYears}
                      {typeof job?.experienceMaxYears === 'number'
                        ? `-${job.experienceMaxYears}`
                        : '+'}{' '}
                      yrs
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-600 whitespace-pre-wrap line-clamp-[14]">
                  {job?.description || 'No description provided.'}
                </p>
              </>
            )}
          </div>

          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Filter className="h-4 w-4 text-gray-500" />
              <h3 className="text-sm font-semibold text-gray-900">Filters</h3>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Experience range (yrs)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    placeholder="Min"
                    value={minExp}
                    onChange={(e) => setMinExp(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                  />
                  <span className="text-xs text-gray-400">to</span>
                  <input
                    type="number"
                    placeholder="Max"
                    value={maxExp}
                    onChange={(e) => setMaxExp(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Location</label>
                <input
                  type="text"
                  placeholder="San Francisco, Remote…"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Required skills (comma-sep)
                </label>
                <input
                  type="text"
                  placeholder="React, TypeScript, AWS"
                  value={requiredSkills}
                  onChange={(e) => setRequiredSkills(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Education</label>
                <input
                  type="text"
                  placeholder="Bachelor, Master, PhD…"
                  value={education}
                  onChange={(e) => setEducation(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Status</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm capitalize"
                >
                  {statusOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Return top N</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={topN}
                  onChange={(e) => setTopN(Math.max(1, Number(e.target.value) || 10))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/5 to-emerald-600/5 p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-semibold text-gray-900">AI guidance</h3>
            </div>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder="Prefer candidates with fintech background, weigh system-design > framework familiarity…"
              className="w-full rounded-lg border border-gray-200 bg-white/70 px-3 py-2 text-sm resize-none"
            />
            <button
              onClick={runSearch}
              disabled={searching}
              className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-60"
            >
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Run AI search
            </button>
            <p className="text-[11px] text-gray-500 mt-2">
              NLP pre-filters eligible applicants, then the LLM re-ranks the top matches.
            </p>
          </div>
        </aside>

        <section>
          {searching && applicants.length === 0 ? (
            <div className="py-20 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto mb-3" />
              <p className="text-sm text-gray-500">Scoring applicants…</p>
            </div>
          ) : applicants.length === 0 ? (
            <div className="py-20 text-center rounded-2xl border border-dashed border-gray-200 bg-white">
              <Search className="h-8 w-8 text-gray-300 mx-auto mb-3" />
              <p className="text-sm text-gray-500">No applicants match your filters yet.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {applicants.map((a, i) => {
                const expanded = expandedId === a.applicationId;
                return (
                  <motion.li
                    key={a.applicationId}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.02 }}
                    className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden"
                  >
                    <div className="p-5 flex items-start gap-4">
                      <input
                        type="checkbox"
                        checked={selected.has(a.applicationId)}
                        onChange={() => toggleSelect(a.applicationId)}
                        className="mt-2"
                      />
                      <div className="h-11 w-11 rounded-full bg-gradient-to-br from-primary/80 to-emerald-600 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                        {initials(a.candidateName)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-semibold text-gray-900 truncate">
                                {a.candidateName}
                              </p>
                              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${bucket(a.matchScore)}`}>
                                {a.matchScore}%
                              </span>
                              {a.source && (
                                <span className="text-[10px] font-medium text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                                  {a.source}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-3 text-xs text-gray-500">
                              {a.location && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3 w-3" /> {a.location}
                                </span>
                              )}
                              {typeof a.experienceYears === 'number' && (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" /> {a.experienceYears} yrs
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 capitalize">
                                <GraduationCap className="h-3 w-3" /> {a.status}
                              </span>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1">
                              {a.skills.slice(0, 6).map((s) => (
                                <span
                                  key={s}
                                  className="text-[10px] font-medium text-gray-700 bg-gray-100 px-2 py-0.5 rounded-full"
                                >
                                  {s}
                                </span>
                              ))}
                              {a.skills.length > 6 && (
                                <span className="text-[10px] text-gray-400">
                                  +{a.skills.length - 6}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              onClick={() => toggleBookmark(a.candidateId)}
                              className="p-2 rounded-lg hover:bg-gray-100 text-gray-500"
                              aria-label="Bookmark"
                            >
                              {bookmarked.has(a.candidateId) ? (
                                <BookmarkCheck className="h-4 w-4 text-primary" />
                              ) : (
                                <Bookmark className="h-4 w-4" />
                              )}
                            </button>
                            <Link
                              href={`/dashboard/candidates/${a.candidateId}`}
                              className="p-2 rounded-lg hover:bg-gray-100 text-gray-500"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </Link>
                            <button
                              onClick={() =>
                                setExpandedId(expanded ? null : a.applicationId)
                              }
                              className="text-xs text-primary font-medium hover:underline px-2"
                            >
                              {expanded ? 'Hide' : 'Why?'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                    {expanded && (
                      <div className="border-t border-gray-100 bg-gray-50 p-5 space-y-3 text-sm">
                        {a.reasoning && <p className="text-gray-700">{a.reasoning}</p>}
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <h4 className="text-xs font-semibold text-emerald-700 mb-1 flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" /> Strengths
                            </h4>
                            <ul className="text-xs text-gray-600 space-y-1 list-disc pl-4">
                              {(a.strengths || []).map((s) => (
                                <li key={s}>{s}</li>
                              ))}
                              {!a.strengths?.length && <li className="list-none text-gray-400">—</li>}
                            </ul>
                          </div>
                          <div>
                            <h4 className="text-xs font-semibold text-red-700 mb-1 flex items-center gap-1">
                              <XCircle className="h-3 w-3" /> Gaps
                            </h4>
                            <ul className="text-xs text-gray-600 space-y-1 list-disc pl-4">
                              {(a.gaps || []).map((s) => (
                                <li key={s}>{s}</li>
                              ))}
                              {!a.gaps?.length && <li className="list-none text-gray-400">—</li>}
                            </ul>
                          </div>
                        </div>
                        <div className="flex items-center gap-4 text-[11px] text-gray-500">
                          <span>NLP {a.nlpScore}%</span>
                          {typeof a.ragScore === 'number' && <span>LLM {a.ragScore}%</span>}
                          <span>Final {a.matchScore}%</span>
                        </div>
                      </div>
                    )}
                  </motion.li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
