import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ItemsController } from './items.controller';
import { ItemsService } from './items.service';
import { ItemProcessor } from './item.processor';
import { WorkspaceGuard } from '../common/workspace.guard';

@Module({
  imports: [BullModule.registerQueue({ name: 'item-processing' })],
  controllers: [ItemsController],
  providers: [ItemsService, ItemProcessor, WorkspaceGuard],
})
export class ItemsModule {}
