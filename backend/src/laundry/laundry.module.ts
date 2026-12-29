import { Module } from '@nestjs/common';
import { WorkspaceGuard } from '../common/workspace.guard';
import { LaundryController } from './laundry.controller';
import { LaundryService } from './laundry.service';
@Module({ controllers: [LaundryController], providers: [LaundryService, WorkspaceGuard] })
export class LaundryModule {}
