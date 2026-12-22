import { BadRequestException, Controller, Delete, Get, Header, Param, Put, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Public } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.js';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { listUniversitiesQuery, logoQuery, univKeyParam, type ListUniversitiesQuery, type LogoQuery } from './universities.schemas.js';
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

  // The picture. A page on another origin shows it in an <img>, so helmet's same-origin rule is relaxed here.
  // The URL carries ?v=<logo_v>, so a long cache is safe: a new logo gets a new URL.
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  @Get(':univKey/logo')
  async logo(
    @Param('univKey', { schema: univKeyParam }) univKey: number,
    @Query({ schema: logoQuery }) query: LogoQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    // with ?v= the URL changes whenever the logo changes, so browsers and CDNs may keep it for a year
    res.setHeader('Cache-Control', query.v ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
    const { buffer, mime } = await this.universities.getLogoSized(univKey, query.w);
    return new StreamableFile(buffer, { type: mime });
  }

  @Header('Cache-Control', 'public, max-age=60')
  @Get(':univKey')
  get(@Param('univKey', { schema: univKeyParam }) univKey: number) {
    return this.universities.get(univKey);
  }
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

@ApiTags('admin: universities')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/universities')
export class AdminUniversitiesController {
  constructor(private readonly universities: UniversitiesService) {}

  /** Set or replace a university's logo (PNG, JPG or WEBP, max 2 MB). */
  @Put(':univKey/logo')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_LOGO_BYTES, files: 1 } }))
  set(@Param('univKey', { schema: univKeyParam }) univKey: number, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Attach the image in the "file" field');
    return this.universities.setLogo(univKey, file.buffer);
  }

  @Delete(':univKey/logo')
  remove(@Param('univKey', { schema: univKeyParam }) univKey: number) {
    return this.universities.removeLogo(univKey);
  }
}
