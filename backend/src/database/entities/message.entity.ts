import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';

@Entity('messages')
@Index(['tenantId', 'createdAt'])
@Index(['recipientEmail'])
@Index(['senderEmail'])
@Index(['tenantId', 'emailId'], { unique: true })
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  tenantId: string;

  @Column()
  senderName: string;

  @Column()
  senderEmail: string;

  @Column({ nullable: true })
  senderAvatar: string;

  @Column()
  recipientEmail: string;

  @Column({ nullable: true })
  recipientName: string;

  @Column()
  subject: string;

  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'text', nullable: true })
  preview: string;

  @Column({ default: true })
  unread: boolean;

  // On the first message of a thread: the email addresses of those who did this.
  // Each of the two people arranges their own inbox.
  @Column({ type: 'text', array: true, default: () => "'{}'", select: false })
  starredBy: string[];

  @Column({ type: 'text', array: true, default: () => "'{}'", select: false })
  archivedBy: string[];

  @Column({ type: 'text', array: true, default: () => "'{}'", select: false })
  deletedBy: string[];

  /** As seen by the person asking; not stored. */
  starred?: boolean;
  archived?: boolean;

  @Column({ nullable: true })
  candidateId: string;

  @Column({ nullable: true })
  jobTitle: string;

  @Column({ nullable: true })
  parentId: string;

  @ManyToOne(() => Message, message => message.replies, { nullable: true })
  @JoinColumn({ name: 'parentId' })
  parent: Message;

  @OneToMany(() => Message, message => message.parent)
  replies: Message[];

  @Column({ default: false })
  emailNotificationSent: boolean;

  /** Of the email this came from, so that it is taken in only once. */
  @Column({ nullable: true, select: false })
  emailId: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
