'use client';

import { useState } from 'react';
import { Button } from './button';

export function CopyLine({ label, value, note }: { label: string; value: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <p className="font-semibold">{label}</p>
        <p className="truncate text-slate" title={value}>{note || value}</p>
      </div>
      <Button
        look="secondary"
        size="sm"
        aria-label={`Copy link: ${label}`}
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? 'Copied' : 'Copy link'}
      </Button>
    </div>
  );
}
