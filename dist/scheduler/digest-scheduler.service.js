"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var DigestSchedulerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DigestSchedulerService = void 0;
const common_1 = require("@nestjs/common");
const schedule_1 = require("@nestjs/schedule");
const config_1 = require("@nestjs/config");
const digest_runner_service_1 = require("./digest-runner.service");
let DigestSchedulerService = DigestSchedulerService_1 = class DigestSchedulerService {
    config;
    runner;
    logger = new common_1.Logger(DigestSchedulerService_1.name);
    constructor(config, runner) {
        this.config = config;
        this.runner = runner;
    }
    async runDaily() {
        this.logger.log('Starting scheduled AI Daily run');
        try {
            await this.runner.run('scheduled');
        }
        catch (error) {
            this.logger.error(`Scheduled digest failed: ${String(error)}`);
        }
    }
};
exports.DigestSchedulerService = DigestSchedulerService;
__decorate([
    (0, schedule_1.Cron)(process.env.DAILY_DIGEST_CRON || '0 0 8 * * *', { timeZone: 'Asia/Kolkata' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], DigestSchedulerService.prototype, "runDaily", null);
exports.DigestSchedulerService = DigestSchedulerService = DigestSchedulerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService, digest_runner_service_1.DigestRunnerService])
], DigestSchedulerService);
//# sourceMappingURL=digest-scheduler.service.js.map