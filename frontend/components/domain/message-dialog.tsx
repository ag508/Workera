'use client';

import { Dialog } from '@/components/ui/overlay';
import { Form, Input, Textarea } from '@/components/ui/form';
import { team } from '@/lib/api/team';
import { useAction } from '@/lib/query';

export function MessageDialog({ to, name, jobTitle, open, onClose }: { to?: string; name?: string; jobTitle?: string; open: boolean; onClose: () => void }) {
  const send = useAction(team.messages.send, { done: 'Message sent', quiet: true });
  return (
    <Dialog open={open} onClose={onClose} title={name ? `Write to ${name}` : 'New message'}>
      <Form
        submit="Send message"
        onSubmit={async (v) => {
          await send.mutateAsync({ to: to || v.to, subject: v.subject, content: v.content, jobTitle });
          onClose();
        }}
      >
        {!to && <Input label="To" name="to" type="email" placeholder="Email of a candidate or colleague" />}
        <Input label="Subject" name="subject" maxLength={200} defaultValue={jobTitle && `Your application for ${jobTitle}`} />
        <Textarea label="Message" name="content" rows={8} hint="Candidates can answer in their portal or by email. Answers by email appear here when a mailbox is connected in Settings, and otherwise go to your own address." />
      </Form>
    </Dialog>
  );
}
