import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.js';
import { downloadQuery, uuidParam, type DownloadQuery } from '../applications/applications.schemas.js';
import {
  addNoteSchema, changeStatusSchema, documentRequestSchema, listApplicationsSchema,
  listStudentsSchema, reviewDocumentSchema,
  type ChangeStatusDto, type DocumentRequestDto, type ListApplicationsQuery, type ListStudentsQuery,
  type ReviewDocumentDto,
} from './admin.schemas.js';
import { AdminService } from './admin.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  overview() {
    return this.admin.overview();
  }

  @Get('applications')
  list(@Query({ schema: listApplicationsSchema }) query: ListApplicationsQuery) {
    return this.admin.listApplications(query);
  }

  @Get('applications/:id')
  detail(@Param('id', { schema: uuidParam }) id: string) {
    return this.admin.applicationDetail(id);
  }

  @Patch('applications/:id/status')
  changeStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: changeStatusSchema }) dto: ChangeStatusDto,
  ) {
    return this.admin.changeStatus(user.id, id, dto);
  }

  /** Internal note: never visible to the student. */
  @Post('applications/:id/notes')
  addNote(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: addNoteSchema }) dto: { body: string },
  ) {
    return this.admin.addNote(user.id, id, dto.body);
  }

  @Post('applications/:id/document-requests')
  requestDocument(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParam }) id: string,
    @Body({ schema: documentRequestSchema }) dto: DocumentRequestDto,
  ) {
    return this.admin.requestDocument(user.id, id, dto);
  }

  @Patch('applications/:id/documents/:docId')
  reviewDocument(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParam }) id: string,
    @Param('docId', { schema: uuidParam }) docId: string,
    @Body({ schema: reviewDocumentSchema }) dto: ReviewDocumentDto,
  ) {
    return this.admin.reviewDocument(user.id, id, docId, dto);
  }

  @Get('applications/:id/documents/:docId/download')
  @HttpCode(200)
  download(
    @Param('id', { schema: uuidParam }) id: string,
    @Param('docId', { schema: uuidParam }) docId: string,
    @Query({ schema: downloadQuery }) q: DownloadQuery,
  ) {
    return this.admin.downloadDocument(id, docId, q.inline);
  }

  @Get('students')
  students(@Query({ schema: listStudentsSchema }) query: ListStudentsQuery) {
    return this.admin.listStudents(query);
  }

  @Get('students/:id')
  student(@Param('id', { schema: uuidParam }) id: string) {
    return this.admin.studentDetail(id);
  }
}
