import { Controller, Get, Param, ParseUUIDPipe, StreamableFile } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/decorators/current-user.decorator';
import { StoredFile } from '../database/entities/stored-file.entity';
import { FilesService } from './files.service';

/** Always an attachment: an uploaded document must never render on our origin. */
export const asDownload = (file: StoredFile) =>
  new StreamableFile(file.content, {
    type: file.mimeType,
    disposition: `attachment; filename="${file.name}"`,
    length: file.size,
  });

@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Get(':id')
  async download(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return asDownload(await this.files.open(id, { tenantId: user.tenantId }));
  }
}
