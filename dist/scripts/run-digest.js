"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("reflect-metadata");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const digest_runner_service_1 = require("../scheduler/digest-runner.service");
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error', 'warn', 'log'] });
    try {
        const runner = app.get(digest_runner_service_1.DigestRunnerService);
        const result = await runner.run('manual');
        console.log(result);
    }
    finally {
        await app.close();
    }
}
main().catch((error) => { console.error(error); process.exit(1); });
//# sourceMappingURL=run-digest.js.map