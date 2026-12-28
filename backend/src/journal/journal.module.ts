import { Module } from '@nestjs/common';
import { WorkspaceGuard } from '../common/workspace.guard';
import { JournalController } from './journal.controller';
import { JournalService } from './journal.service';
@Module({ controllers: [JournalController], providers: [JournalService, WorkspaceGuard] })
export class JournalModule {}
