import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { BullModule } from '@nestjs/bullmq';
import { StorageModule } from './storage/storage.module';
import { AiModule } from './ai/ai.module';
import { SearchModule } from './search/search.module';
import { OutfitsModule } from './outfits/outfits.module';
import { WeatherModule } from './weather/weather.module';
import { IntelligenceModule } from './phase7.module';
import { AccountModule } from './account/account.module';
import { PersonalizationModule } from './personalization/personalization.module';
import { LaundryModule } from './laundry/laundry.module';
import { NotificationsModule } from './notifications/notifications.module';
import { JournalModule } from './journal/journal.module';
import { SharingModule } from './sharing/sharing.module';
import { ItemsModule } from './items/items.module';
import { HealthController } from './common/health.controller';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]), PrismaModule, StorageModule, AiModule, AuthModule, ItemsModule, SearchModule, OutfitsModule, WeatherModule, IntelligenceModule, AccountModule, PersonalizationModule, LaundryModule, NotificationsModule, JournalModule, SharingModule,
    BullModule.forRoot({ connection: (() => { const u = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379'); return { host: u.hostname, port: +u.port || 6379 }; })() })],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
