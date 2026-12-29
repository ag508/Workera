import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** An uploaded document. Kept in the database so it is backed up and deleted with its owner. */
@Entity('stored_files')
export class StoredFile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  @Index()
  tenantId: string;

  /** Set when a portal account uploaded the file, so they can download it again. */
  @Column({ nullable: true })
  candidateUserId: string;

  @Column()
  name: string;

  @Column()
  mimeType: string;

  @Column({ type: 'int' })
  size: number;

  @Column({ type: 'bytea', select: false })
  content: Buffer;

  @CreateDateColumn()
  createdAt: Date;
}
