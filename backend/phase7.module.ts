import { Module } from '@nestjs/common';
import { WorkspaceGuard } from './common/workspace.guard';
import { HistoryController } from './history/history.controller';
import { HistoryService } from './history/history.service';
import { InsightsController } from './insights/insights.controller';
import { InsightsService } from './insights/insights.service';
import { CapsuleController } from './capsule/capsule.controller';
import { CapsuleService } from './capsule/capsule.service';
import { StylistController } from './stylist/stylist.controller';
import { StylistService } from './stylist/stylist.service';

@Module({
  controllers: [HistoryController, InsightsController, CapsuleController, StylistController],
  providers: [WorkspaceGuard, HistoryService, InsightsService, CapsuleService, StylistService],
})
export class IntelligenceModule {}
