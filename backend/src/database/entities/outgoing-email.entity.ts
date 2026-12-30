import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** An email that is not with the provider yet. It is removed once the provider accepts it. */
@Entity('outgoing_emails')
@Index(['lost', 'nextTryAt'])
export class OutgoingEmail {
  /** Also tells the provider that a second try is the same email. */
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ nullable: true })
  tenantId: string;

  @Column()
  to: string;

  /** A newer email to the same person about the same thing takes the place of this one. */
  @Column({ nullable: true })
  topic: string;

  /** What to send, encrypted: it can hold codes and links to set a password. */
  @Column({ type: 'text' })
  content: string;

  /** The teammate who hears about it if it is lost; without one, the administrators do. */
  @Column({ nullable: true })
  teammate: string;

  /** Nobody hears about it, because the person can simply ask for another one. */
  @Column({ default: false })
  quiet: boolean;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  /** Lies a few minutes ahead while a server is sending it, in case that server stops. */
  @Column({ type: 'timestamptz' })
  nextTryAt: Date;

  /** After this it is no longer of use. */
  @Column({ type: 'timestamptz' })
  keepUntil: Date;

  @Column({ default: false })
  lost: boolean;

  @Column({ type: 'text', nullable: true })
  error: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
