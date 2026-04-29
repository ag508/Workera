'use client';

import { useEffect, useMemo, useState } from 'react';
import { notFound, useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import {
  Upload,
  Linkedin,
  FileText,
  Sparkles,
  Loader2,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  AlertCircle,
  User,
  Briefcase,
  GraduationCap,
  CircleCheck,
} from 'lucide-react';

type FormField = {
  id: string;
  label: string;
  type: string;
  required?: boolean;
  options?: string[];
  order?: number;
};

type ApplicationForm = {
  id: string;
  title: string;
  description?: string;
  jobId?: string;
  job?: { id: string; title: string; location?: string; company?: string };
  fields: FormField[];
  welcomeMessage?: string;
  thankYouMessage?: string;
  settings?: { collectResume?: boolean; collectCoverLetter?: boolean };
};

type ParsedResume = {
  personalInfo?: Record<string, any>;
  summary?: string;
  totalYearsOfExperience?: number;
  experience?: any[];
  education?: any[];
  skills?: { technical?: string[]; soft?: string[]; tools?: string[]; languages?: string[] };
  certifications?: any[];
  projects?: any[];
};

const STEPS = [
  { id: 'resume', title: 'Resume & profile', icon: Sparkles },
  { id: 'personal', title: 'Personal info', icon: User },
  { id: 'history', title: 'Experience & education', icon: Briefcase },
  { id: 'questions', title: 'Job-specific questions', icon: FileText },
  { id: 'review', title: 'Review & submit', icon: CircleCheck },
];

export default function PublicApplyPage({ params }: { params: { slug: string } }) {
  const router = useRouter();
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;

  const [form, setForm] = useState<ApplicationForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFoundErr, setNotFoundErr] = useState(false);

  const [step, setStep] = useState(0);
  const [parsed, setParsed] = useState<ParsedResume | null>(null);
  const [parsing, setParsing] = useState(false);
  const [resumeUrl, setResumeUrl] = useState<string>('');
  const [coverLetter, setCoverLetter] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [resumeFileName, setResumeFileName] = useState('');

  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const coreFieldIds = new Set([
    'firstName',
    'lastName',
    'email',
    'phone',
    'location',
    'linkedinUrl',
    'yearsExperience',
    'workAuthorization',
    'relocate',
    'coverLetter',
  ]);

  const [customFields, coreFields] = useMemo(() => {
    const all = (form?.fields || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return [
      all.filter((f) => !coreFieldIds.has(f.id)),
      all.filter((f) => coreFieldIds.has(f.id)),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${apiUrl}/integrations/forms/slug/${params.slug}`);
        if (res.ok) {
          const body = await res.json();
          setForm(body);
        } else {
          setNotFoundErr(true);
        }
      } catch {
        setNotFoundErr(true);
      } finally {
        setLoading(false);
      }
    })();
  }, [apiUrl, params.slug]);

  async function uploadResume(file: File) {
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = (reader.result as string).split(',')[1];
      setParsing(true);
      try {
        const res = await fetch(`${apiUrl}/integrations/candidate/resume/parse`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: { type: 'pdf', content: base64 },
          }),
        });
        if (!res.ok) throw new Error('Resume parse failed');
        const data: ParsedResume = await res.json();
        setParsed(data);
        setResumeFileName(file.name);
        // Naive temp URL — a real integration would upload to S3/GCS first.
        setResumeUrl(`local://${encodeURIComponent(file.name)}`);
        prefillAnswersFromParsed(data);
        toast.success('Resume parsed — we pre-filled the form.');
      } catch (err) {
        toast.error('Could not parse resume', { description: (err as Error).message });
      } finally {
        setParsing(false);
      }
    };
    reader.readAsDataURL(file);
  }

  async function parseLinkedIn() {
    if (!linkedinUrl.trim()) return;
    setParsing(true);
    try {
      const res = await fetch(`${apiUrl}/integrations/candidate/resume/parse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: { type: 'linkedin', content: linkedinUrl.trim() },
        }),
      });
      if (!res.ok) throw new Error('LinkedIn parse failed');
      const data: ParsedResume = await res.json();
      setParsed(data);
      prefillAnswersFromParsed(data);
      toast.success('LinkedIn profile imported');
    } catch (err) {
      toast.error('Could not import LinkedIn profile', { description: (err as Error).message });
    } finally {
      setParsing(false);
    }
  }

  function prefillAnswersFromParsed(data: ParsedResume) {
    const pi = data.personalInfo || {};
    const skills =
      data.skills?.technical?.join(', ') ||
      (Array.isArray((data as any).skills) ? (data as any).skills.join(', ') : '');
    setAnswers((prev) => ({
      ...prev,
      firstName: prev.firstName || pi.firstName || '',
      lastName: prev.lastName || pi.lastName || '',
      email: prev.email || pi.email || '',
      phone: prev.phone || pi.phone || '',
      location: prev.location || pi.location || '',
      linkedinUrl: prev.linkedinUrl || pi.linkedinUrl || linkedinUrl || '',
      yearsExperience:
        prev.yearsExperience ?? data.totalYearsOfExperience ?? undefined,
      skills,
    }));
  }

  function setAnswer(id: string, value: any) {
    setAnswers((prev) => ({ ...prev, [id]: value }));
  }

  const missingRequired = (fields: FormField[]) =>
    fields.filter((f) => f.required && !answers[f.id] && answers[f.id] !== 0);

  function next() {
    if (step === 1) {
      const miss = missingRequired(
        coreFields.filter((f) => ['firstName', 'lastName', 'email'].includes(f.id)),
      );
      if (miss.length) {
        toast.error(`Please fill: ${miss.map((m) => m.label).join(', ')}`);
        return;
      }
    }
    if (step === 3) {
      const miss = missingRequired(customFields);
      if (miss.length) {
        toast.error(`Please fill: ${miss.map((m) => m.label).join(', ')}`);
        return;
      }
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }
  function back() {
    setStep((s) => Math.max(0, s - 1));
  }

  async function submit() {
    if (!form) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${apiUrl}/integrations/forms/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formId: form.id,
          data: answers,
          resumeUrl: resumeUrl || undefined,
          coverLetter: coverLetter || answers.coverLetter || undefined,
        }),
      });
      if (!res.ok) throw new Error('Submission failed');
      setSubmitted(true);
    } catch (err) {
      toast.error('Failed to submit', { description: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-gray-500">
        <Loader2 className="h-6 w-6 animate-spin mr-2" /> Loading application…
      </div>
    );
  }
  if (notFoundErr || !form) return notFound();

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-6">
        <div className="max-w-lg w-full bg-white rounded-2xl p-10 shadow-sm border border-gray-100 text-center">
          <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-emerald-50 flex items-center justify-center">
            <CheckCircle2 className="h-7 w-7 text-emerald-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">Application submitted</h1>
          <p className="text-gray-600 mb-6">
            {form.thankYouMessage ||
              'Thanks for applying. We will review your profile and get back to you shortly.'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Link
              href="/portal/register"
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Create candidate account
            </Link>
            <Link
              href="/portal/jobs"
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90"
            >
              Browse other open roles
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-100 bg-white">
        <div className="max-w-4xl mx-auto px-6 py-6">
          <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">
            {form.job?.company || 'Workera careers'}
          </p>
          <h1 className="text-2xl font-bold text-gray-900">{form.job?.title || form.title}</h1>
          {form.job?.location && (
            <p className="text-sm text-gray-500">{form.job.location}</p>
          )}
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-6 py-8">
        {/* Stepper */}
        <nav className="mb-8 grid grid-cols-5 gap-2">
          {STEPS.map((s, i) => {
            const active = i === step;
            const done = i < step;
            return (
              <div
                key={s.id}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                  active
                    ? 'border-primary bg-primary/5 text-primary'
                    : done
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-gray-200 bg-white text-gray-500'
                }`}
              >
                <s.icon className="h-4 w-4" />
                <span className="hidden sm:inline font-medium">{s.title}</span>
                <span className="sm:hidden font-medium">Step {i + 1}</span>
              </div>
            );
          })}
        </nav>

        <div className="bg-white border border-gray-100 rounded-2xl shadow-sm">
          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.2 }}
              className="p-8"
            >
              {step === 0 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">
                      Start with your resume
                    </h2>
                    <p className="text-sm text-gray-500">
                      Upload a PDF resume, paste a LinkedIn URL, or skip to fill the form manually. We&apos;ll use AI to pre-fill the rest.
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <label className="relative rounded-xl border-2 border-dashed border-gray-200 p-6 text-center cursor-pointer hover:border-primary hover:bg-primary/5 transition">
                      <input
                        type="file"
                        accept="application/pdf"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) uploadResume(file);
                        }}
                      />
                      <Upload className="h-6 w-6 mx-auto text-gray-400 mb-2" />
                      <p className="text-sm font-medium text-gray-700">Upload PDF resume</p>
                      <p className="text-xs text-gray-500">AI will parse your sections automatically</p>
                      {resumeFileName && (
                        <p className="mt-2 text-[11px] text-primary truncate">
                          {resumeFileName}
                        </p>
                      )}
                    </label>

                    <div className="rounded-xl border border-gray-200 p-6">
                      <Linkedin className="h-6 w-6 text-gray-400 mb-2" />
                      <p className="text-sm font-medium text-gray-700">Import from LinkedIn</p>
                      <input
                        type="url"
                        placeholder="https://linkedin.com/in/your-profile"
                        value={linkedinUrl}
                        onChange={(e) => setLinkedinUrl(e.target.value)}
                        className="mt-2 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={parseLinkedIn}
                        disabled={parsing || !linkedinUrl.trim()}
                        className="mt-2 inline-flex items-center gap-2 rounded-lg bg-gray-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50 hover:bg-gray-800"
                      >
                        {parsing ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        Parse profile
                      </button>
                    </div>
                  </div>

                  {parsed && (
                    <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        <p className="text-sm font-semibold text-emerald-800">
                          Resume parsed
                        </p>
                      </div>
                      <ul className="text-xs text-emerald-700 space-y-1">
                        <li>Name: {parsed.personalInfo?.firstName} {parsed.personalInfo?.lastName}</li>
                        <li>
                          Experience:{' '}
                          {typeof parsed.totalYearsOfExperience === 'number'
                            ? `${parsed.totalYearsOfExperience} yrs`
                            : 'not detected'}
                        </li>
                        <li>
                          Detected skills:{' '}
                          {parsed.skills?.technical?.slice(0, 6).join(', ') || '—'}
                        </li>
                      </ul>
                    </div>
                  )}

                  <div className="flex items-center gap-2 text-xs text-gray-500">
                    <AlertCircle className="h-3 w-3" />
                    You can also skip parsing and fill the form manually.
                  </div>
                </div>
              )}

              {step === 1 && (
                <StepCoreFields
                  fields={coreFields}
                  answers={answers}
                  setAnswer={setAnswer}
                  title="Personal information"
                  subtitle="Confirm or edit the details we pulled from your resume."
                  ids={['firstName', 'lastName', 'email', 'phone', 'location', 'linkedinUrl', 'workAuthorization', 'relocate']}
                />
              )}

              {step === 2 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">Experience & education</h2>
                    <p className="text-sm text-gray-500">
                      Based on your resume, here&apos;s what we detected. You can adjust the years of experience.
                    </p>
                  </div>
                  {coreFields.some((f) => f.id === 'yearsExperience') && (
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">
                        Years of experience
                      </label>
                      <input
                        type="number"
                        value={answers.yearsExperience ?? ''}
                        onChange={(e) => setAnswer('yearsExperience', Number(e.target.value))}
                        className="w-40 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                      />
                    </div>
                  )}

                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-gray-100 p-4">
                      <div className="flex items-center gap-2 mb-3">
                        <Briefcase className="h-4 w-4 text-gray-400" />
                        <h3 className="text-sm font-semibold text-gray-900">Work history</h3>
                      </div>
                      {parsed?.experience?.length ? (
                        <ul className="space-y-3 text-sm">
                          {parsed.experience.slice(0, 5).map((e: any, i: number) => (
                            <li key={i} className="border-l-2 border-primary/30 pl-3">
                              <p className="font-medium text-gray-900">{e.position}</p>
                              <p className="text-xs text-gray-500">{e.company}</p>
                              <p className="text-xs text-gray-400">
                                {e.startDate} – {e.isCurrent ? 'Present' : e.endDate}
                              </p>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-gray-400">
                          No parsed work history. We&apos;ll pull this from your resume or you can skip.
                        </p>
                      )}
                    </div>
                    <div className="rounded-xl border border-gray-100 p-4">
                      <div className="flex items-center gap-2 mb-3">
                        <GraduationCap className="h-4 w-4 text-gray-400" />
                        <h3 className="text-sm font-semibold text-gray-900">Education</h3>
                      </div>
                      {parsed?.education?.length ? (
                        <ul className="space-y-3 text-sm">
                          {parsed.education.map((e: any, i: number) => (
                            <li key={i}>
                              <p className="font-medium text-gray-900">{e.degree}</p>
                              <p className="text-xs text-gray-500">{e.institution}</p>
                              <p className="text-xs text-gray-400">
                                {e.startYear} – {e.endYear}
                              </p>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-gray-400">None detected.</p>
                      )}
                    </div>
                  </div>

                  {form.settings?.collectCoverLetter !== false && (
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">
                        Cover letter (optional)
                      </label>
                      <textarea
                        value={coverLetter}
                        onChange={(e) => setCoverLetter(e.target.value)}
                        rows={4}
                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm resize-none"
                      />
                    </div>
                  )}
                </div>
              )}

              {step === 3 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">Job-specific questions</h2>
                    <p className="text-sm text-gray-500">
                      These were added by the hiring team for this role.
                    </p>
                  </div>
                  {customFields.length === 0 ? (
                    <p className="text-sm text-gray-500">No additional questions for this role.</p>
                  ) : (
                    <div className="space-y-5">
                      {customFields.map((f) => (
                        <FieldInput
                          key={f.id}
                          field={f}
                          value={answers[f.id]}
                          onChange={(v) => setAnswer(f.id, v)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {step === 4 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold text-gray-900">Review & submit</h2>
                    <p className="text-sm text-gray-500">
                      Double-check the details below before sending your application.
                    </p>
                  </div>
                  <div className="space-y-3">
                    {[...coreFields, ...customFields].map((f) => (
                      <div key={f.id} className="flex justify-between border-b border-gray-100 py-2 text-sm gap-4">
                        <span className="text-gray-500">{f.label}</span>
                        <span className="font-medium text-gray-900 text-right break-words max-w-[60%]">
                          {Array.isArray(answers[f.id])
                            ? answers[f.id].join(', ') || '—'
                            : answers[f.id] || '—'}
                        </span>
                      </div>
                    ))}
                    {resumeFileName && (
                      <div className="flex justify-between border-b border-gray-100 py-2 text-sm">
                        <span className="text-gray-500">Resume</span>
                        <span className="font-medium text-gray-900">{resumeFileName}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="border-t border-gray-100 px-8 py-4 flex items-center justify-between">
            <button
              type="button"
              onClick={back}
              disabled={step === 0}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> Back
            </button>
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={next}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90"
              >
                Continue <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Submit application
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StepCoreFields({
  fields,
  answers,
  setAnswer,
  title,
  subtitle,
  ids,
}: {
  fields: FormField[];
  answers: Record<string, any>;
  setAnswer: (id: string, value: any) => void;
  title: string;
  subtitle: string;
  ids: string[];
}) {
  const shown = ids
    .map((id) => fields.find((f) => f.id === id))
    .filter(Boolean) as FormField[];
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        <p className="text-sm text-gray-500">{subtitle}</p>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        {shown.map((f) => (
          <FieldInput
            key={f.id}
            field={f}
            value={answers[f.id]}
            onChange={(v) => setAnswer(f.id, v)}
          />
        ))}
      </div>
    </div>
  );
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: FormField;
  value: any;
  onChange: (v: any) => void;
}) {
  const base =
    'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary';
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">
        {field.label}
        {field.required && <span className="text-red-500"> *</span>}
      </label>
      {field.type === 'textarea' ? (
        <textarea
          rows={4}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          className={`${base} resize-none`}
        />
      ) : field.type === 'select' ? (
        <select value={value || ''} onChange={(e) => onChange(e.target.value)} className={base}>
          <option value="">Select…</option>
          {field.options?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : field.type === 'multiselect' ? (
        <div className="flex flex-wrap gap-2">
          {(field.options || []).map((o) => {
            const arr: string[] = Array.isArray(value) ? value : [];
            const active = arr.includes(o);
            return (
              <button
                type="button"
                key={o}
                onClick={() =>
                  onChange(active ? arr.filter((v) => v !== o) : [...arr, o])
                }
                className={`px-3 py-1 text-xs rounded-full border transition ${
                  active
                    ? 'bg-primary text-white border-primary'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                }`}
              >
                {o}
              </button>
            );
          })}
        </div>
      ) : field.type === 'checkbox' ? (
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={!!value}
            onChange={(e) => onChange(e.target.checked)}
            className="rounded border-gray-300"
          />
          {field.label}
        </label>
      ) : field.type === 'number' ? (
        <input
          type="number"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
          className={base}
        />
      ) : (
        <input
          type={field.type === 'phone' ? 'tel' : field.type}
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          className={base}
        />
      )}
    </div>
  );
}
