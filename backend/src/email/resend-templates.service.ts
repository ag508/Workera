import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { render } from '@react-email/render';
import * as React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { EMAIL_TEMPLATES, EmailTemplateId } from './email-templates';
import { REACT_EMAIL_TEMPLATES } from './react-templates';

interface CachedTemplate {
  id: string;
  contentHash: string;
  subjectHash: string;
  variables: string[];
}

type Cache = Record<string, CachedTemplate>;

/**
 * Syncs our local HTML templates to Resend Templates on startup.
 *
 * Our templates use {{var}} mustache. Resend uses {{{VAR}}} for unescaped
 * interpolation. We rewrite during sync so recipient-side rendering works.
 *
 * Results are cached in `data/resend-templates.json` keyed by our internal
 * template key (e.g. OTP_VERIFICATION). If a template's content or variables
 * change we push an update and publish; otherwise we reuse the existing ID.
 */
@Injectable()
export class ResendTemplatesService implements OnModuleInit {
  private readonly logger = new Logger(ResendTemplatesService.name);
  private resend: Resend | null = null;
  private cache: Cache = {};
  private readonly cachePath: string;
  private ready = false;

  constructor(private readonly configService: ConfigService) {
    const dir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    this.cachePath = path.join(dir, 'resend-templates.json');
  }

  async onModuleInit() {
    const apiKey = this.configService.get<string>('RESEND_API_KEY');
    if (!apiKey) {
      this.logger.log('Resend API key not set; template sync skipped.');
      return;
    }
    this.resend = new Resend(apiKey);
    this.loadCache();
    await this.syncAll();
    this.ready = true;
  }

  isReady(): boolean {
    return this.ready;
  }

  getTemplateId(key: EmailTemplateId): string | null {
    return this.cache[key]?.id || null;
  }

  /** Our {{var}} -> Resend {{{VAR}}}. Keep the original variable name casing. */
  private rewriteVarsForResend(content: string): string {
    return content.replace(/\{\{\s*([#/]?[A-Za-z0-9_\.]+)\s*\}\}/g, (match, name) => {
      // Leave handlebars-style conditionals ({{#if var}} / {{/if}}) alone —
      // Resend won't process them, but they'll render as empty after our
      // variable substitution pass on the server if we were doing it. For
      // templates that rely on {{#if}}, the block text will appear literally
      // — those templates should stay on the local-render path via
      // getTemplateId() returning null (we guard by detecting {{#).
      if (name.startsWith('#') || name.startsWith('/')) return match;
      return `{{{${name}}}}`;
    });
  }

  private hash(s: string): string {
    return crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
  }

  private loadCache(): void {
    try {
      if (fs.existsSync(this.cachePath)) {
        this.cache = JSON.parse(fs.readFileSync(this.cachePath, 'utf-8'));
      }
    } catch (err) {
      this.logger.warn(`Could not load template cache: ${(err as Error).message}`);
      this.cache = {};
    }
  }

  private saveCache(): void {
    try {
      fs.writeFileSync(this.cachePath, JSON.stringify(this.cache, null, 2));
    } catch (err) {
      this.logger.warn(`Could not save template cache: ${(err as Error).message}`);
    }
  }

  /** Extract every {{{var}}} / {{var}} referenced in a template body. */
  private extractVariables(html: string, subject: string): string[] {
    const found = new Set<string>();
    const re = /\{\{\{?\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}?\}\}/g;
    for (const source of [html, subject]) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(source)) !== null) {
        found.add(m[1]);
      }
    }
    return Array.from(found);
  }

  private delay(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  private async syncAll(): Promise<void> {
    if (!this.resend) return;
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let unsupported = 0;
    let keyPermissionBlocked = false;
    // Resend limits us to 2 req/s. A create+publish is 2 calls, so keep this
    // conservative — ~400ms between every individual API call.
    const perRequestDelayMs = 450;

    for (const [key, legacy] of Object.entries(EMAIL_TEMPLATES) as Array<[
      EmailTemplateId,
      (typeof EMAIL_TEMPLATES)[EmailTemplateId],
    ]>) {
      // Prefer the React-Email branded template when one exists for this key.
      // Fall back to the legacy HTML template otherwise.
      const reactTmpl = (REACT_EMAIL_TEMPLATES as any)[key];

      let html: string;
      let subject: string;
      let declared: string[];

      if (reactTmpl) {
        try {
          const rendered = await render(
            React.createElement(reactTmpl.Component, {}),
            { pretty: false },
          );
          html = this.rewriteVarsForResend(rendered);
          subject = reactTmpl.subject;
          declared = reactTmpl.variables;
        } catch (err) {
          this.logger.warn(
            `React render failed for ${key}, falling back to legacy HTML: ${(err as Error).message}`,
          );
          if (legacy.htmlContent.includes('{{#')) {
            unsupported += 1;
            continue;
          }
          html = this.rewriteVarsForResend(legacy.htmlContent);
          subject = legacy.subject;
          declared = (legacy as any).variables || [];
        }
      } else {
        if (legacy.htmlContent.includes('{{#')) {
          unsupported += 1;
          continue;
        }
        html = this.rewriteVarsForResend(legacy.htmlContent);
        subject = legacy.subject;
        declared = (legacy as any).variables || [];
      }
      const contentHash = this.hash(html);
      const subjectHash = this.hash(subject);
      const cached = this.cache[key];

      // Resend validates strictly: every {{{var}}} in the HTML must be declared.
      // Extract from the rewritten HTML + subject and union with template's
      // declared list.
      const discovered = this.extractVariables(html, subject);
      const allVarKeys = Array.from(new Set([...declared, ...discovered]));
      const variables = allVarKeys.map((v: string) => ({
        key: v,
        type: 'string' as const,
        fallbackValue: '',
      }));

      try {
        await this.delay(perRequestDelayMs);
        if (!cached) {
          const res: any = await (this.resend.templates as any).create({
            name: `workera-${(legacy as any).id || key.toLowerCase()}`,
            html,
            variables,
          });
          if (res?.error) {
            const msg = (res.error.message || JSON.stringify(res.error)).toString();
            // Sending-only keys can't touch the templates API. Log once and
            // stop iterating — every subsequent call will fail identically.
            if (/restricted|permission|full access/i.test(msg)) {
              keyPermissionBlocked = true;
              break;
            }
            this.logger.warn(`Resend create failed for ${key}: ${msg}`);
            continue;
          }
          const id = res?.data?.id || res?.id || res?.data?.data?.id;
          if (!id) {
            this.logger.warn(
              `Resend create returned no id for ${key}. Raw response: ${JSON.stringify(res).slice(0, 400)}`,
            );
            continue;
          }
          await this.delay(perRequestDelayMs);
          await (this.resend.templates as any).publish(id).catch(() => undefined);
          this.cache[key] = {
            id,
            contentHash,
            subjectHash,
            variables: allVarKeys,
          };
          created += 1;
        } else if (cached.contentHash !== contentHash || cached.subjectHash !== subjectHash) {
          await (this.resend.templates as any).update(cached.id, { html, variables });
          await this.delay(perRequestDelayMs);
          await (this.resend.templates as any).publish(cached.id).catch(() => undefined);
          this.cache[key] = {
            ...cached,
            contentHash,
            subjectHash,
            variables: allVarKeys,
          };
          updated += 1;
        } else {
          skipped += 1;
        }
      } catch (err) {
        this.logger.warn(`Failed to sync ${key}: ${(err as Error).message}`);
      }
    }

    this.saveCache();
    if (keyPermissionBlocked) {
      this.logger.warn(
        'Resend API key is sending-only — template sync skipped. All emails will still go through Resend using local HTML rendering. To sync templates to the Resend dashboard, create a Full-access key at https://resend.com/api-keys and replace RESEND_API_KEY in .env.',
      );
      return;
    }
    this.logger.log(
      `Resend templates synced: ${created} created, ${updated} updated, ${skipped} up-to-date, ${unsupported} left local (conditionals).`,
    );
  }

  /** Simple {{var}} substitution for subject lines and fallback HTML. */
  interpolate(text: string, data: Record<string, any>): string {
    return text.replace(/\{\{\s*([A-Za-z0-9_\.]+)\s*\}\}/g, (_m, key) =>
      data[key] !== undefined && data[key] !== null ? String(data[key]) : '',
    );
  }
}
