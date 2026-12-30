import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AiService } from '../ai/ai.service';
import { isSealed, seal, unseal } from '../common/secrets';
import { Tenant } from '../database/entities/tenant.entity';
import { WorkeraEmailService } from '../email/workera-email.service';

export interface ZoomConnection {
  accountId?: string;
  clientId?: string;
  clientSecret?: string;
}

export interface GoogleConnection {
  clientId?: string;
  clientSecret?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: string;
  /** The calendar that was connected, usually an email address. */
  account?: string;
}

export interface Connections {
  zoom?: ZoomConnection;
  googleCalendar?: GoogleConnection;
}

export type Provider = keyof Connections;

const MASK = '********';
const SECRETS = ['clientSecret', 'accessToken', 'refreshToken'];

/** Changes every secret of every connection and leaves the rest as it is. */
const eachSecret = (connections: Connections, change: (value: string) => string): Connections =>
  Object.fromEntries(
    Object.entries(connections).map(([provider, connection]) => [
      provider,
      Object.fromEntries(
        Object.entries(connection || {}).map(([key, v]) => [key, v && SECRETS.includes(key) ? change(String(v)) : v]),
      ),
    ]),
  );

/** What a company connected, stored in its settings. Secrets are stored encrypted and never leave the server. */
@Injectable()
export class ConnectionsService implements OnModuleInit {
  private readonly logger = new Logger(ConnectionsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly email: WorkeraEmailService,
    private readonly ai: AiService,
  ) {}

  /** Encrypts what was stored before secrets were encrypted. */
  async onModuleInit() {
    const tenants = await this.dataSource.manager
      .createQueryBuilder(Tenant, 'tenant')
      .where(`tenant.settings::jsonb -> 'integrations' IS NOT NULL`)
      .getMany();
    for (const { id, settings } of tenants) {
      let open = false;
      eachSecret(settings.integrations, (v) => {
        open ||= !isSealed(v);
        return v;
      });
      if (!open) continue;
      await this.update(id, (current) => current);
      this.logger.log(`Encrypted the stored connections of company ${id}`);
    }
  }

  async stored(tenantId: string): Promise<Connections> {
    const { settings } = await this.dataSource.manager.findOneByOrFail(Tenant, { id: tenantId });
    return eachSecret(settings?.integrations || {}, unseal);
  }

  async masked(tenantId: string): Promise<Connections> {
    const { zoom = {}, googleCalendar = {} } = await this.stored(tenantId);
    const mask = (connection: object) =>
      Object.fromEntries(
        Object.entries(connection).map(([key, v]) => [key, v && SECRETS.includes(key) ? MASK : v]),
      );
    return { zoom: mask(zoom), googleCalendar: mask(googleCalendar) };
  }

  /** The company's own Zoom app, or the one the server was set up with. */
  async zoom(tenantId: string): Promise<Required<ZoomConnection> | null> {
    const own = (await this.stored(tenantId)).zoom || {};
    const { ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET } = process.env;
    const used = own.clientId
      ? own
      : { accountId: ZOOM_ACCOUNT_ID, clientId: ZOOM_CLIENT_ID, clientSecret: ZOOM_CLIENT_SECRET };
    return used.accountId && used.clientId && used.clientSecret
      ? (used as Required<ZoomConnection>)
      : null;
  }

  async google(tenantId: string): Promise<GoogleConnection> {
    const own = (await this.stored(tenantId)).googleCalendar || {};
    if (own.clientId) return own;
    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
    return { ...own, clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET };
  }

  /** Merges what the settings page sends. A mask that comes back means "unchanged". */
  async save(tenantId: string, changes: Connections): Promise<Connections> {
    await this.update(tenantId, (current) => {
      for (const provider of ['zoom', 'googleCalendar'] as const) {
        const given = Object.fromEntries(
          Object.entries(changes[provider] || {}).filter(([, v]) => v !== undefined && v !== MASK),
        );
        const before = current[provider] || {};
        const after: GoogleConnection = { ...before, ...given };
        if (provider === 'googleCalendar' && after.clientId !== before.clientId) {
          // Tokens belong to the app they were issued to.
          for (const key of ['accessToken', 'refreshToken', 'expiresAt', 'account']) delete after[key];
        }
        current[provider] = after;
      }
      return current;
    });
    return this.masked(tenantId);
  }

  saveGoogleTokens(tenantId: string, tokens: GoogleConnection): Promise<void> {
    return this.update(tenantId, (current) => ({
      ...current,
      googleCalendar: { ...current.googleCalendar, ...tokens },
    }));
  }

  /** Forgets everything, including the app credentials. */
  disconnect(tenantId: string, provider: Provider): Promise<void> {
    return this.update(tenantId, ({ [provider]: _removed, ...rest }) => rest);
  }

  async status(tenantId: string) {
    const google = await this.google(tenantId);
    return [
      {
        provider: 'googleCalendar',
        name: 'Google Calendar and Meet',
        managedBy: 'company',
        connected: !!google.refreshToken,
        /** Whether "Connect" can be offered without entering app credentials first. */
        ready: !!(google.clientId && google.clientSecret),
        account: google.account || null,
      },
      {
        provider: 'zoom',
        name: 'Zoom',
        managedBy: 'company',
        connected: !!(await this.zoom(tenantId)),
      },
      { provider: 'email', name: 'Email', managedBy: 'server', connected: this.email.isReady(), waiting: await this.email.waiting(tenantId) },
      { provider: 'ai', name: 'AI assistance', managedBy: 'server', connected: this.ai.isEnabled() },
    ];
  }

  /** Settings are one JSON column, so writers take turns. */
  private async update(tenantId: string, change: (current: Connections) => Connections): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const tenant = await manager.findOne(Tenant, {
        where: { id: tenantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!tenant) throw new BadRequestException('Company not found');
      const before = eachSecret(tenant.settings?.integrations || {}, (v) => (isSealed(v) ? unseal(v) : v));
      const integrations = eachSecret(change(before), seal);
      await manager.update(Tenant, tenantId, {
        settings: { ...tenant.settings, integrations } as any,
      });
    });
  }
}
