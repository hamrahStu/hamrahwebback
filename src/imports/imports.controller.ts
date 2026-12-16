import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.js';
import { ImportsService, type ImportKind } from './imports.service.js';

const idParam = z.uuid();
const MAX_FILE_BYTES = 25 * 1024 * 1024;

@ApiTags('admin: imports')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  /** Upload the programs JSON. Returns a preview (new / changed / unchanged); nothing is written yet. */
  @Post('programs')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } },
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  upload(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.previewFile('programs', user, file);
  }

  private previewFile(kind: ImportKind, user: AuthUser, file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Attach the JSON file in the "file" field');
    if (!file.originalname.toLowerCase().endsWith('.json')) {
      throw new BadRequestException('Only .json files are accepted');
    }
    return this.imports.preview(kind, user.id, file.originalname, file.buffer);
  }

  /** Upload the universities JSON. Same two-step flow as programs. */
  @Post('universities')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } },
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  uploadUniversities(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.previewFile('universities', user, file);
  }

  @Get()
  list() {
    return this.imports.list();
  }

  @Get(':id')
  get(@Param('id', { schema: idParam }) id: string) {
    return this.imports.get(id);
  }

  /** Approve a previewed import: writes the new/changed programs. */
  @Post(':id/apply')
  @HttpCode(200)
  apply(@Param('id', { schema: idParam }) id: string) {
    return this.imports.apply(id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@Param('id', { schema: idParam }) id: string) {
    return this.imports.reject(id);
  }
}
