import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth-user.js';
import {
  createApplicationSchema,
  updateApplicationSchema,
  uploadDocumentSchema,
  uuidParam,
  downloadQuery,
  DOCUMENT_TYPES,
  type DownloadQuery,
  type CreateApplicationDto,
  type DocumentType,
  type UpdateApplicationDto,
} from './applications.schemas.js';
import { ApplicationsService } from './applications.service.js';

/** Largest document a student can upload (must match the 'documents' bucket limit in the migrations). */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

@ApiTags('student: applications')
@ApiBearerAuth()
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  create(@CurrentUser() user: AuthUser, @Body({ schema: createApplicationSchema }) dto: CreateApplicationDto) {
    return this.applications.create(user.id, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.applications.listMine(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidParam }) id: string) {
    return this.applications.getMineDetail(user.id, id);
  }

  /** Save wizard progress on a draft: current step and chosen term. */
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: updateApplicationSchema }) dto: UpdateApplicationDto,
  ) {
    return this.applications.update(user.id, id, dto);
  }

  /** Delete a draft application and its files. Submitted applications cannot be deleted. */
  @Delete(':id')
  @HttpCode(204)
  async removeApplication(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidParam }) id: string) {
    await this.applications.deleteApplication(user.id, id);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  submit(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidParam }) id: string) {
    return this.applications.submit(user.id, id);
  }

  @Post(':id/resubmit')
  @HttpCode(200)
  resubmit(@CurrentUser() user: AuthUser, @Param('id', { schema: uuidParam }) id: string) {
    return this.applications.resubmit(user.id, id);
  }

  @Post(':id/documents')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'type'],
      properties: { file: { type: 'string', format: 'binary' }, type: { type: 'string', enum: [...DOCUMENT_TYPES] } },
    },
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } }))
  upload(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: uploadDocumentSchema }) body: { type: DocumentType },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Attach the file in the "file" field');
    return this.applications.uploadDocument(user.id, id, body.type, file);
  }

  @Delete(':id/documents/:docId')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParam }) id: string,
    @Param('docId', { schema: uuidParam }) docId: string,
  ) {
    await this.applications.deleteDocument(user.id, id, docId);
  }

  /** Returns a signed link that works for 60 seconds. */
  @Get(':id/documents/:docId/download')
  download(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParam }) id: string,
    @Param('docId', { schema: uuidParam }) docId: string,
    @Query({ schema: downloadQuery }) q: DownloadQuery,
  ) {
    return this.applications.downloadMine(user.id, id, docId, q.inline);
  }
}
