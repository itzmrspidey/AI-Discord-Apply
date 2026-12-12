// Optional CLI entrypoint: npm run digest:run (after build).
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DigestRunnerService } from '../scheduler/digest-runner.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  try {
    const runner = app.get(DigestRunnerService);
    const result = await runner.run('manual');
    console.log(result);
  } finally {
    await app.close();
  }
}
main().catch((error) => { console.error(error); process.exit(1); });
