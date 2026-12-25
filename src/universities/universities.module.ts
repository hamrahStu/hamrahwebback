import { Module } from '@nestjs/common';
import { ProgramsModule } from '../programs/programs.module.js';
import { AdminUniversitiesController, UniversitiesController } from './universities.controller.js';
import { UniversitiesService } from './universities.service.js';

@Module({ imports: [ProgramsModule], controllers: [UniversitiesController, AdminUniversitiesController], providers: [UniversitiesService] })
export class UniversitiesModule {}
