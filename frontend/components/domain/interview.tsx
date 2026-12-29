'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, ButtonLink } from '@/components/ui/button';
import { Facts, Prose, Status } from '@/components/ui/display';
import { Form, Input, Select, Textarea } from '@/components/ui/form';
import { Dialog, Menu } from '@/components/ui/overlay';
import { team } from '@/lib/api/team';
import type { Interview, InterviewStatus } from '@/lib/api/types';
import { choices, people } from '@/lib/forms';
import { formatDateTime, fullName, isPast, splitList, toLocalInput, words } from '@/lib/format';
import { INTERVIEW, INTERVIEW_TYPE } from '@/lib/labels';
import { useAction } from '@/lib/query';
import { useCan, useMe } from '@/lib/session';

const RECOMMENDATIONS = ['Strong yes', 'Yes', 'Undecided', 'No'];
const nextHour = () => toLocalInput(new Date(Math.ceil((Date.now() + 86_400_000) / 3_600_000) * 3_600_000));

export function ScheduleDialog({ applicationId, open, onClose }: { applicationId: string; open: boolean; onClose: () => void }) {
  const me = useMe().data;
  const users = useQuery({ queryKey: ['users'], queryFn: team.users.list, enabled: open });
  const connections = useQuery({ queryKey: ['connections'], queryFn: team.connections.status, enabled: open });
  const [place, setPlace] = useState('own');
  const linked = (provider: string) => connections.data?.some((c) => c.provider === provider && c.connected);
  const schedule = useAction((body: object) => team.interviews.schedule(body), { quiet: true });

  return (
    <Dialog open={open} onClose={onClose} title="Schedule an interview">
      <Form
        submit="Schedule and invite"
        onSubmit={async (v) => {
          const { warning } = await schedule.mutateAsync({
            applicationId,
            type: v.type,
            scheduledAt: new Date(v.scheduledAt).toISOString(),
            durationMinutes: Number(v.durationMinutes),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            interviewerId: v.interviewerId || undefined,
            videoPlatform: place === 'own' ? undefined : place,
            meetingLink: v.meetingLink || undefined,
            location: v.location || undefined,
            notes: v.notes || undefined,
          });
          if (warning) toast.warning(warning);
          else toast.success('Interview scheduled');
          onClose();
        }}
      >
        <Select label="Kind" name="type" defaultValue="video" choices={choices(INTERVIEW_TYPE)} />
        <div className="grid gap-5 sm:grid-cols-[1fr_9rem]">
          <Input label="When" name="scheduledAt" type="datetime-local" defaultValue={nextHour()} min={toLocalInput(new Date())} />
          <Select label="Length" name="durationMinutes" defaultValue="60" choices={['15', '30', '45', '60', '90', '120'].map((m) => ({ value: m, label: `${m} minutes` }))} />
        </div>
        <Select key={users.dataUpdatedAt} label="Interviewer" name="interviewerId" defaultValue={me?.id} choices={people(users.data)} />
        <Select
          label="Where"
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          choices={[
            ...(linked('googleCalendar') ? [{ value: 'google_meet', label: 'Google Meet, link created for you' }] : []),
            ...(linked('zoom') ? [{ value: 'zoom', label: 'Zoom, link created for you' }] : []),
            { value: 'own', label: 'A video link I paste, or a phone call' },
            { value: 'in_person', label: 'In person' },
          ]}
        />
        {place === 'own' && <Input label="Meeting link" name="meetingLink" type="url" optional placeholder="https://" />}
        {place === 'in_person' && <Input label="Address" name="location" />}
        <Textarea label="Notes for the interviewer" name="notes" optional rows={3} />
      </Form>
    </Dialog>
  );
}

function FeedbackDialog({ interview, open, onClose }: { interview: Interview; open: boolean; onClose: () => void }) {
  const save = useAction((body: object) => team.interviews.feedback(interview.id, body), { done: 'Feedback saved', quiet: true });
  const f = interview.feedback;
  return (
    <Dialog open={open} onClose={onClose} title="Interview feedback">
      <Form
        submit="Save feedback"
        onSubmit={async (v) => {
          await save.mutateAsync({ rating: Number(v.rating), recommendation: v.recommendation, strengths: splitList(v.strengths), concerns: splitList(v.concerns), comments: v.comments });
          onClose();
        }}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label="Rating" name="rating" defaultValue={String(f?.rating || 3)} choices={['5', '4', '3', '2', '1'].map((n) => ({ value: n, label: `${n} of 5` }))} />
          <Select label="Would you hire them?" name="recommendation" defaultValue={f?.recommendation || 'Undecided'} choices={f?.recommendation && !RECOMMENDATIONS.includes(f.recommendation) ? [f.recommendation, ...RECOMMENDATIONS] : RECOMMENDATIONS} />
        </div>
        <Textarea label="Strengths" name="strengths" optional rows={2} hint="One per line" defaultValue={f?.strengths?.join('\n')} />
        <Textarea label="Concerns" name="concerns" optional rows={2} hint="One per line" defaultValue={f?.concerns?.join('\n')} />
        <Textarea label="Comments" name="comments" optional rows={4} defaultValue={f?.comments} />
      </Form>
    </Dialog>
  );
}

export function InterviewItem({ interview: i, who }: { interview: Interview; who?: React.ReactNode }) {
  const can = useCan();
  const [dialog, setDialog] = useState<'feedback' | 'time' | 'details'>();
  const setStatus = useAction((status: InterviewStatus) => team.interviews.setStatus(i.id, status), { done: (_, s) => `Interview marked ${INTERVIEW[s].label.toLowerCase()}` });
  const reschedule = useAction((time: string) => team.interviews.reschedule(i.id, time), { done: 'New time sent to the candidate', quiet: true });
  const update = useAction((body: object) => team.interviews.update(i.id, body), { done: 'Details saved', quiet: true });
  const remind = useAction(() => team.interviews.remind(i.id), { done: 'Reminder sent' });
  const open = i.status !== 'cancelled' && i.status !== 'completed';
  const started = isPast(i.scheduledAt);
  const f = i.feedback;

  return (
    <div className="py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {who || <p className="font-semibold">{INTERVIEW_TYPE[i.type]}</p>}
          <p className="text-slate">{who && `${INTERVIEW_TYPE[i.type]}, `}{formatDateTime(i.scheduledAt)}, {i.durationMinutes} minutes{i.interviewer && ` with ${fullName(i.interviewer)}`}</p>
          {i.location && <p className="text-slate">{i.location}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Status tone={INTERVIEW[i.status].tone}>{INTERVIEW[i.status].label}</Status>
          {open && !started && i.meetingLink && <ButtonLink size="sm" look="secondary" href={i.meetingLink} external>Join</ButtonLink>}
          {i.status !== 'cancelled' && started && !f && <Button size="sm" onClick={() => setDialog('feedback')}>Give feedback</Button>}
          <Menu
            trigger={<Button size="sm" look="quiet">More</Button>}
            items={[
              { label: f ? 'Edit feedback' : 'Give feedback', hidden: i.status === 'cancelled' || (!f && started), onSelect: () => setDialog('feedback') },
              { label: 'Send a reminder', hidden: !can.write || !open || started, onSelect: () => remind.mutate() },
              { label: 'Change the time', hidden: !can.write || !open, onSelect: () => setDialog('time') },
              { label: 'Edit link and notes', hidden: !can.write || !open, onSelect: () => setDialog('details') },
              { label: 'Mark as confirmed', hidden: !can.write || !open || i.status === 'confirmed', onSelect: () => setStatus.mutate('confirmed') },
              { label: 'Mark as completed', hidden: !can.write || !open || !started, onSelect: () => setStatus.mutate('completed') },
              { label: 'Cancel interview', danger: true, hidden: !can.write || !open, onSelect: () => setStatus.mutate('cancelled') },
            ]}
          />
        </div>
      </div>
      {i.notes && <Prose className="mt-2 text-sm text-slate">{i.notes}</Prose>}
      {f && (
        <div className="mt-3 rounded-md bg-mist p-4">
          <Facts items={[['Rating', f.rating ? `${f.rating} of 5` : null], ['Would hire', f.recommendation && words(f.recommendation)], ['Strengths', f.strengths?.join(', ')], ['Concerns', f.concerns?.join(', ')]]} />
          {f.comments && <Prose className="mt-3 text-sm">{f.comments}</Prose>}
        </div>
      )}
      <FeedbackDialog interview={i} open={dialog === 'feedback'} onClose={() => setDialog(undefined)} />
      <Dialog open={dialog === 'time'} onClose={() => setDialog(undefined)} title="Change the time">
        <Form submit="Save and tell the candidate" onSubmit={async (v) => { await reschedule.mutateAsync(new Date(v.newTime).toISOString()); setDialog(undefined); }}>
          <Input label="New time" name="newTime" type="datetime-local" defaultValue={toLocalInput(i.scheduledAt)} min={toLocalInput(new Date())} />
        </Form>
      </Dialog>
      <Dialog open={dialog === 'details'} onClose={() => setDialog(undefined)} title="Link and notes">
        <Form submit="Save" onSubmit={async (v) => { await update.mutateAsync({ meetingLink: v.meetingLink || undefined, location: v.location, notes: v.notes }); setDialog(undefined); }}>
          <Input label="Meeting link" name="meetingLink" type="url" optional defaultValue={i.meetingLink || ''} />
          <Input label="Address" name="location" optional defaultValue={i.location || ''} />
          <Textarea label="Notes for the interviewer" name="notes" optional defaultValue={i.notes || ''} />
        </Form>
      </Dialog>
    </div>
  );
}
