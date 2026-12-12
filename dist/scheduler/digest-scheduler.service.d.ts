import { ConfigService } from '@nestjs/config';
import { DigestRunnerService } from './digest-runner.service';
export declare class DigestSchedulerService {
    private readonly config;
    private readonly runner;
    private readonly logger;
    constructor(config: ConfigService, runner: DigestRunnerService);
    runDaily(): Promise<void>;
}
