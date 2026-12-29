import { Module } from '@nestjs/common';
import { WorkspaceGuard } from '../common/workspace.guard';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
@Module({ controllers: [NotificationsController], providers: [NotificationsService, WorkspaceGuard] })
export class NotificationsModule {}
