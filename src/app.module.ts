import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './config/env.js';
import { SupabaseModule } from './supabase/supabase.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ProgramsModule } from './programs/programs.module.js';
import { UniversitiesModule } from './universities/universities.module.js';
import { ArticlesModule } from './articles/articles.module.js';
import { ImportsModule } from './imports/imports.module.js';
import { StudentsModule } from './students/students.module.js';
import { ApplicationsModule } from './applications/applications.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { AdminModule } from './admin/admin.module.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [
    // Keep ConfigModule first: later modules read the validated env.
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Global default: 120 requests/minute per IP (auth routes override with stricter limits).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    // Registers the global guard: every route needs a valid token unless marked @Public().
    AuthenticationModule.forRoot({}),
    SupabaseModule,
    AuthModule,
    ProgramsModule,
    UniversitiesModule,
    ArticlesModule,
    ImportsModule,
    StudentsModule,
    ApplicationsModule,
    NotificationsModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Validates every @Body({ schema }) / @Param({ schema }) with Zod.
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
  ],
})
export class AppModule {}
