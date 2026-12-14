import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { SupabaseAuth } from './supabase-auth.provider.js';

@Module({ controllers: [AuthController], providers: [AuthService, SupabaseAuth] })
export class AuthModule {}
