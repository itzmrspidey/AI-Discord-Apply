import {
  Controller, Get, Post, Headers, UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DigestRunnerService } from './scheduler/digest-runner.service';
import { PrismaService } from './prisma/prisma.service';

@Controller()
export class AdminController {
  constructor(
    private readonly config: ConfigService,
    private readonly runner: DigestRunnerService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('health')
  health() {
    return { status: 'ok', service: 'ai-daily-discord' };
  }

  @Post('admin/run')
  async run(@Headers('x-admin-token') token?: string) {
    const expected = this.config.get<string>('ADMIN_TOKEN');
    if (!expected || !token || token !== expected) {
      throw new UnauthorizedException('Invalid admin token');
    }
    return this.runner.run('manual');
  }

  @Get('admin/recent')
  async recent(@Headers('x-admin-token') token?: string) {
    const expected = this.config.get<string>('ADMIN_TOKEN');
    if (!expected || !token || token !== expected) {
      throw new UnauthorizedException('Invalid admin token');
    }
    return this.prisma.digest.findMany({
      orderBy: { digestDate: 'desc' },
      take: 10,
      include: { items: { include: { newsItem: true }, orderBy: { position: 'asc' } } },
    });
  }
}
