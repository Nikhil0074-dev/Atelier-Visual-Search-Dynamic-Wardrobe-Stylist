import { Module } from '@nestjs/common';
import { WorkspaceGuard } from '../common/workspace.guard';
import { PersonalizationController } from './personalization.controller';
import { PersonalizationService } from './personalization.service';
@Module({ controllers: [PersonalizationController], providers: [PersonalizationService, WorkspaceGuard], exports: [PersonalizationService] })
export class PersonalizationModule {}
