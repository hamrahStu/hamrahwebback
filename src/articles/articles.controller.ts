import {
  BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Put, Query, Res,
  StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser, Public } from '@nestjs/authentication';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AuthUser } from '../auth/auth-user.js';
import { Roles } from '../auth/roles.js';
import {
  adminListArticlesQuery, categorySchema, coverQuery, createArticleSchema, listArticlesQuery, slugParam,
  updateArticleSchema, updateCategorySchema, uuidParam,
  type AdminListArticlesQuery, type CategoryDto, type CoverQuery, type CreateArticleDto, type ListArticlesQuery,
  type UpdateArticleDto, type UpdateCategoryDto,
} from './articles.schemas.js';
import { ArticlesService } from './articles.service.js';

// Public articles, cacheable for a minute (same rules as the universities catalog).
@ApiTags('articles')
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Public()
@Controller('articles')
export class ArticlesController {
  constructor(private readonly articles: ArticlesService) {}

  @Header('Cache-Control', 'public, max-age=60')
  @Get()
  list(@Query({ schema: listArticlesQuery }) query: ListArticlesQuery) {
    return this.articles.list(query);
  }

  // The fixed words below are declared before :slug so they are not read as an article address.
  @Header('Cache-Control', 'public, max-age=60')
  @Get('categories')
  categories() {
    return this.articles.categories();
  }

  @Header('Cache-Control', 'public, max-age=300')
  @Get('sitemap')
  sitemap() {
    return this.articles.sitemap();
  }

  // The cover picture, by article id. The URL carries ?v=<cover_v>, so a long cache is safe.
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Header('Cross-Origin-Resource-Policy', 'cross-origin')
  @Get(':id/cover')
  async cover(
    @Param('id', { schema: uuidParam }) id: string,
    @Query({ schema: coverQuery }) query: CoverQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', query.v ? 'public, max-age=31536000, immutable' : 'public, no-cache');
    const { buffer, mime } = await this.articles.getCover(id, query.w);
    return new StreamableFile(buffer, { type: mime });
  }

  @Header('Cache-Control', 'public, max-age=60')
  @Get(':slug')
  get(@Param('slug', { schema: slugParam }) slug: string) {
    return this.articles.get(slug);
  }
}

const MAX_COVER_BYTES = 3 * 1024 * 1024;

@ApiTags('admin: articles')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin')
export class AdminArticlesController {
  constructor(private readonly articles: ArticlesService) {}

  @Get('articles')
  list(@Query({ schema: adminListArticlesQuery }) query: AdminListArticlesQuery) {
    return this.articles.adminList(query);
  }

  @Get('articles/:id')
  get(@Param('id', { schema: uuidParam }) id: string) {
    return this.articles.adminGet(id);
  }

  @Post('articles')
  create(@CurrentUser() user: AuthUser, @Body({ schema: createArticleSchema }) body: CreateArticleDto) {
    return this.articles.create(user.id, body);
  }

  @Patch('articles/:id')
  update(@Param('id', { schema: uuidParam }) id: string, @Body({ schema: updateArticleSchema }) body: UpdateArticleDto) {
    return this.articles.update(id, body);
  }

  @Delete('articles/:id')
  remove(@Param('id', { schema: uuidParam }) id: string) {
    return this.articles.remove(id);
  }

  /** Set or replace the cover (PNG, JPG or WEBP, max 3 MB). */
  @Put('articles/:id/cover')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_COVER_BYTES, files: 1 } }))
  setCover(@Param('id', { schema: uuidParam }) id: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Attach the image in the "file" field');
    return this.articles.setCover(id, file.buffer);
  }

  @Delete('articles/:id/cover')
  removeCover(@Param('id', { schema: uuidParam }) id: string) {
    return this.articles.removeCover(id);
  }

  @Get('article-categories')
  categories() {
    return this.articles.adminCategories();
  }

  @Post('article-categories')
  createCategory(@Body({ schema: categorySchema }) body: CategoryDto) {
    return this.articles.createCategory(body);
  }

  @Patch('article-categories/:id')
  updateCategory(@Param('id', { schema: uuidParam }) id: string, @Body({ schema: updateCategorySchema }) body: UpdateCategoryDto) {
    return this.articles.updateCategory(id, body);
  }

  @HttpCode(200)
  @Delete('article-categories/:id')
  removeCategory(@Param('id', { schema: uuidParam }) id: string) {
    return this.articles.removeCategory(id);
  }
}
