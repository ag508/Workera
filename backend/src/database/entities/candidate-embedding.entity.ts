import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Candidate } from './candidate.entity';

/** Meaning of a candidate's profile as a vector, for semantic search. Rebuilt when the text changes. */
@Entity('candidate_embeddings')
export class CandidateEmbedding {
  @PrimaryColumn('uuid')
  candidateId: string;

  @ManyToOne(() => Candidate, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'candidateId' })
  candidate: Candidate;

  @Index()
  @Column()
  tenantId: string;

  /** Hash of the model and the text the vector was made from. */
  @Column()
  hash: string;

  @Column({ type: 'jsonb' })
  vector: number[];
}
