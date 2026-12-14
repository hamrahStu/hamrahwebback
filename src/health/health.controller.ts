import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ApiTags } from '@nestjs/swagger';

@ApiTags('system')
@Controller()
export class HealthController {
  /** Friendly landing page so opening the server in a browser shows something useful. */
  @Public()
  @Get()
  root() {
    return {
      name: 'Hamrah Web API',
      status: 'ok',
      health: '/api/health',
      docs: process.env.NODE_ENV === 'production' ? null : '/docs',
    };
  }

  @Public()
  @Get('health')
  check() {
    return { status: 'ok' };
  }
}
