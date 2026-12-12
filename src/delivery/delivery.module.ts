import { Module } from '@nestjs/common';
import { DiscordPublisherService } from './discord-publisher.service';

@Module({ providers: [DiscordPublisherService], exports: [DiscordPublisherService] })
export class DeliveryModule {}
