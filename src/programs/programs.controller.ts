import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { listProgramsChecked, programIdParam, type ListProgramsQuery } from './programs.schemas.js';
import { ProgramsService } from './programs.service.js';

// Public catalog: stricter than the global limit to slow bulk scraping, and cacheable for a minute.
@ApiTags('programs')
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Public()
@Controller()
export class ProgramsController {
  constructor(private readonly programs: ProgramsService) {}

  @Header('Cache-Control', 'public, max-age=60')
  @Get('programs')
  list(@Query({ schema: listProgramsChecked }) query: ListProgramsQuery) {
    return this.programs.list(query);
  }

  @Header('Cache-Control', 'public, max-age=30')
  @Get('programs/facets')
  facets(@Query({ schema: listProgramsChecked }) query: ListProgramsQuery) {
    return this.programs.facets(query);
  }

  // Only the ids (for sitemap.xml). Declared before programs/:programId.
  @Header('Cache-Control', 'public, max-age=3600')
  @Get('programs/sitemap')
  async sitemap() {
    return { ids: await this.programs.sitemapIds() };
  }

  // Declared before programs/:programId so "filters" is not read as an id.
  @Header('Cache-Control', 'public, max-age=60')
  @Get('programs/filters')
  filters() {
    return this.programs.filters();
  }

  @Header('Cache-Control', 'public, max-age=60')
  @Get('programs/:programId')
  get(@Param('programId', { schema: programIdParam }) programId: number) {
    return this.programs.get(programId);
  }

  // The universities that appear in the programs data (used by the programs filter box).
  // The real universities catalog (the universities table) is served by UniversitiesController.
  @Header('Cache-Control', 'public, max-age=60')
  @Get('programs-universities')
  universities() {
    return this.programs.universities();
  }
}
