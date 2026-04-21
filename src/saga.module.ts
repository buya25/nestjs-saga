import { Module } from '@nestjs/common';
import { SagaOrchestrator } from './saga-orchestrator';

@Module({
  providers: [SagaOrchestrator],
  exports:   [SagaOrchestrator],
})
export class SagaModule {}
