import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { EntityManager, Repository } from 'typeorm';
import * as mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { StoredFile } from '../database/entities/stored-file.entity';
import { OcrService } from './ocr.service';

export class ResumeUploadDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fileName: string;

  /** Base64, without a `data:` prefix. */
  @IsString()
  @IsNotEmpty({ message: 'This file is empty' })
  contentBase64: string;
}

export interface ResumeFile {
  name: string;
  mimeType: string;
  content: Buffer;
  text: string;
}

/** Too little text means that it could not be read, not even as a scan. People can still open the file. */
export const hasText = (text: string) => (text || '').replace(/\s/g, '').length >= 40;

const MAX_BYTES = 10 * 1024 * 1024;

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    @InjectRepository(StoredFile)
    private readonly files: Repository<StoredFile>,
    private readonly ocr: OcrService,
  ) {}

  /** Checks an upload by its content, not its name, and reads its text. */
  async readResume(upload: ResumeUploadDto): Promise<ResumeFile> {
    const content = Buffer.from(upload.contentBase64.replace(/^data:[^,]*,/, ''), 'base64');
    if (content.length > MAX_BYTES) {
      throw new BadRequestException('The resume must be smaller than 10 MB');
    }
    if (!content.length) throw new BadRequestException('This file is empty');
    const name = upload.fileName.replace(/[^\w.\- ()]/g, '_');
    try {
      if (content.subarray(0, 5).toString('latin1') === '%PDF-') {
        const parser = new PDFParse({ data: new Uint8Array(content) });
        try {
          const { text } = await parser.getText();
          const written = this.clean(text);
          const read = hasText(written) ? '' : this.clean(await this.ocr.readPdf(content));
          return { name, content, mimeType: 'application/pdf', text: read || written };
        } finally {
          await parser.destroy();
        }
      }
      if (content.subarray(0, 4).toString('latin1') === 'PK\u0003\u0004' && /\.docx$/i.test(name)) {
        const { value } = await mammoth.extractRawText({ buffer: content });
        return {
          name,
          content,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          text: this.clean(value),
        };
      }
      if (/\.txt$/i.test(name) && !content.includes(0)) {
        return { name, content, mimeType: 'text/plain', text: this.clean(content.toString('utf8')) };
      }
    } catch (error) {
      this.logger.warn(`Unreadable resume (${content.length} bytes): ${error.message}`);
      throw new BadRequestException('We could not read this file. It may be damaged or protected.');
    }
    throw new BadRequestException('Upload the resume as a PDF, DOCX or TXT file');
  }

  store(
    manager: EntityManager,
    tenantId: string,
    file: ResumeFile,
    candidateUserId?: string,
  ): Promise<StoredFile> {
    return manager.save(
      manager.create(StoredFile, {
        tenantId,
        candidateUserId,
        name: file.name,
        mimeType: file.mimeType,
        size: file.content.length,
        content: file.content,
      }),
    );
  }

  async open(id: string, owner: { tenantId: string; candidateUserId?: string }): Promise<StoredFile> {
    const query = this.files
      .createQueryBuilder('file')
      .addSelect('file.content')
      .where('file.id = :id and file.tenantId = :tenantId', { id, tenantId: owner.tenantId });
    if (owner.candidateUserId) {
      query.andWhere('file.candidateUserId = :candidateUserId', owner);
    }
    const file = await query.getOne();
    if (!file) throw new NotFoundException('File not found');
    return file;
  }

  /** Drops the page markers pdf-parse adds, and blank runs. */
  private clean(text: string): string {
    return text
      .replace(/\u0000/g, '')
      .replace(/^-- \d+ of \d+ --$/gm, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
}
