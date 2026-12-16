import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { listUniversitiesQuery, univKeyParam, type ListUniversitiesQuery } from './universities.schemas.js';
import { UniversitiesService } from './universities.service.js';

// Public catalog, cacheable for a minute (same rules as the programs catalog).
@ApiTags('universities')
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Public()
@Controller('universities')
export class UniversitiesController {
  constructor(private readonly universities: UniversitiesService) {}

  @Header('Cache-Control', 'public, max-age=60')
  @Get()
  list(@Query({ schema: listUniversitiesQuery }) query: ListUniversitiesQuery) {
    return this.universities.list(query);
  }

  // Declared before :univKey so "filters" is not read as a key.
  @Header('Cache-Control', 'public, max-age=60')
  @Get('filters')
  filters() {
    return this.universities.filters();
  }

  @Header('Cache-Control', 'public, max-age=60')
  @Get(':univKey')
  get(@Param('univKey', { schema: univKeyParam }) univKey: number) {
    return this.universities.get(univKey);
  }
}
