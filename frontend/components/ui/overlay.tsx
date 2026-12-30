'use client';

import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button, IconButton } from './button';

/** The browser's own dialog: focus, Escape and the inert page behind come with it. */
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      onClose={onClose}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      className={cn('m-auto max-h-[92dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg bg-white p-0 text-ink shadow-float', wide ? 'max-w-3xl' : 'max-w-lg')}
    >
      {open && (
        <div className="p-6">
          <div className="mb-5 flex items-start justify-between gap-4">
            <h2 id={heading} className="text-xl">{title}</h2>
            <IconButton label="Close" onClick={onClose} className="-mt-1 -mr-2"><X /></IconButton>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** A button that asks first. Use it only where the result cannot be undone. */
export function Confirm({ title, body, confirm, onConfirm, trigger, open: opened = false, onClose }: {
  title: string; body: ReactNode; confirm: string; onConfirm: () => Promise<unknown>;
  trigger?: (open: () => void) => ReactNode;
  /** For a menu item, which cannot hold the dialog itself. */
  open?: boolean; onClose?: () => void;
}) {
  const [own, setOwn] = useState(false);
  const open = own || opened;
  const setOpen = (next: boolean) => {
    setOwn(next);
    if (!next) onClose?.();
  };
  const [busy, setBusy] = useState(false);
  return (
    <>
      {trigger?.(() => setOpen(true))}
      <Dialog open={open} onClose={() => setOpen(false)} title={title}>
        <div className="text-slate">{body}</div>
        <div className="mt-6 flex justify-end gap-2">
          <Button look="secondary" onClick={() => setOpen(false)}>Keep</Button>
          <Button
            look="danger"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              await onConfirm().catch(() => undefined);
              setBusy(false);
              setOpen(false);
            }}
          >
            {confirm}
          </Button>
        </div>
      </Dialog>
    </>
  );
}

export interface MenuItem { label: string; onSelect: () => void; danger?: boolean; hidden?: boolean }

export function Menu({ trigger, items, header }: { trigger: ReactNode; items: MenuItem[]; header?: ReactNode }) {
  const shown = items.filter((i) => !i.hidden);
  if (!shown.length) return null;
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger asChild>{trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={6} className="z-50 max-h-96 min-w-48 overflow-y-auto rounded-md bg-white p-1.5 shadow-float">
          {header && <div className="border-b border-line px-2.5 pt-1.5 pb-2.5 mb-1.5">{header}</div>}
          {shown.map((item) => (
            <Dropdown.Item key={item.label} onSelect={item.onSelect} className={cn('cursor-pointer rounded-sm px-2.5 py-2 text-sm font-medium outline-none data-highlighted:bg-mist', item.danger && 'text-red')}>
              {item.label}
            </Dropdown.Item>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
