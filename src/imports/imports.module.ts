import { Module } from '@nestjs/common';
import { ProgramsModule } from '../programs/programs.module.js';
import { ImportsController } from './imports.controller.js';
import { ImportsService } from './imports.service.js';

@Module({ imports: [ProgramsModule], controllers: [ImportsController], providers: [ImportsService] })
export class ImportsModule {}
