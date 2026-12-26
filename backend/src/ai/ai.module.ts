import { Global, Module } from '@nestjs/common';
import { QdrantService } from './qdrant.service';
import { EmbeddingsService } from './embeddings.service';
import { ExplanationService } from './explanation.service';
import { LlmService } from './llm.service';
import { ExtractionService } from './extraction.service';

@Global()
@Module({ providers: [QdrantService, EmbeddingsService, ExtractionService, ExplanationService, LlmService], exports: [EmbeddingsService, ExtractionService, QdrantService, ExplanationService, LlmService] })
export class AiModule {}
