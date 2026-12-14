import { Body, Controller, Get, Patch } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { detailsSchema, type DetailsDto } from './students.schemas.js';
import { StudentsService } from './students.service.js';

@ApiTags('student')
@ApiBearerAuth()
@Controller('me/details')
export class StudentsController {
  constructor(private readonly students: StudentsService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.students.getMine(user.id);
  }

  /** Save any subset of the wizard's personal/education fields (draft-friendly). */
  @Patch()
  update(@CurrentUser() user: AuthUser, @Body({ schema: detailsSchema }) dto: DetailsDto) {
    return this.students.updateMine(user.id, dto);
  }
}
