import { JwtService } from '@nestjs/jwt';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtPayload } from '../auth/strategies/jwt.strategy';
import { allowOrigin } from '../common/cors';

export interface RealtimeEvent {
  type: 'activity_created' | 'notification';
  data: any;
  tenantId: string;
  timestamp: Date;
}

/**
 * Clients connect with `auth: { token }`. The rooms are joined from the
 * verified token; clients cannot choose them.
 */
@WebSocketGateway({ cors: { origin: allowOrigin, credentials: true } })
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(private readonly jwt: JwtService) {}

  handleConnection(client: Socket) {
    try {
      const { type, sub, tenantId } = this.jwt.verify<JwtPayload>(client.handshake.auth?.token);
      if (type === 'user') client.join(`tenant:${tenantId}`);
      client.join(`${type}:${sub}`);
    } catch {
      client.emit('unauthorized');
      client.disconnect(true);
    }
  }

  /** Reaches everyone of a company who is signed in. */
  broadcastToTenant(tenantId: string, event: RealtimeEvent) {
    this.server.to(`tenant:${tenantId}`).emit('event', event);
  }

  /** Reaches every browser one teammate is signed in with. */
  sendToUser(userId: string, event: RealtimeEvent) {
    this.server.to(`user:${userId}`).emit('event', event);
  }
}
