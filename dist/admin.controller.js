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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminController = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const digest_runner_service_1 = require("./scheduler/digest-runner.service");
const prisma_service_1 = require("./prisma/prisma.service");
let AdminController = class AdminController {
    config;
    runner;
    prisma;
    constructor(config, runner, prisma) {
        this.config = config;
        this.runner = runner;
        this.prisma = prisma;
    }
    health() {
        return { status: 'ok', service: 'ai-daily-discord' };
    }
    async run(token) {
        const expected = this.config.get('ADMIN_TOKEN');
        if (!expected || !token || token !== expected) {
            throw new common_1.UnauthorizedException('Invalid admin token');
        }
        return this.runner.run('manual');
    }
    async recent(token) {
        const expected = this.config.get('ADMIN_TOKEN');
        if (!expected || !token || token !== expected) {
            throw new common_1.UnauthorizedException('Invalid admin token');
        }
        return this.prisma.digest.findMany({
            orderBy: { digestDate: 'desc' },
            take: 10,
            include: { items: { include: { newsItem: true }, orderBy: { position: 'asc' } } },
        });
    }
};
exports.AdminController = AdminController;
__decorate([
    (0, common_1.Get)('health'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AdminController.prototype, "health", null);
__decorate([
    (0, common_1.Post)('admin/run'),
    __param(0, (0, common_1.Headers)('x-admin-token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "run", null);
__decorate([
    (0, common_1.Get)('admin/recent'),
    __param(0, (0, common_1.Headers)('x-admin-token')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AdminController.prototype, "recent", null);
exports.AdminController = AdminController = __decorate([
    (0, common_1.Controller)(),
    __metadata("design:paramtypes", [config_1.ConfigService,
        digest_runner_service_1.DigestRunnerService,
        prisma_service_1.PrismaService])
], AdminController);
//# sourceMappingURL=admin.controller.js.map