import { Module } from '@nestjs/common';
import { AdminUniversitiesController, UniversitiesController } from './universities.controller.js';
import { UniversitiesService } from './universities.service.js';

@Module({ controllers: [UniversitiesController, AdminUniversitiesController], providers: [UniversitiesService] })
export class UniversitiesModule {}
