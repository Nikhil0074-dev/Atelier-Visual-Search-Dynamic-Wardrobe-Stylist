import { Module } from '@nestjs/common';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';
import { WorkspaceGuard } from '../common/workspace.guard';

@Module({ controllers: [SearchController], providers: [SearchService, WorkspaceGuard] })
export class SearchModule {}
