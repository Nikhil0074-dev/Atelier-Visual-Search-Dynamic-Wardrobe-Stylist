import { Module } from '@nestjs/common';
import { PersonalizationModule } from '../personalization/personalization.module';
import { OutfitsController } from './outfits.controller';
import { OutfitsService } from './outfits.service';
import { WorkspaceGuard } from '../common/workspace.guard';

@Module({ imports: [PersonalizationModule], controllers: [OutfitsController], providers: [OutfitsService, WorkspaceGuard] })
export class OutfitsModule {}
