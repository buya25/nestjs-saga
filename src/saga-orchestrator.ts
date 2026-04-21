import { Injectable, Logger } from '@nestjs/common';
import { SagaOptions, SagaResult, SagaStep } from './interfaces/saga.interface';

/**
 * SagaOrchestrator — runs a sequence of steps as a distributed saga.
 *
 * On step failure it automatically runs the compensating actions of all
 * previously completed steps **in reverse order**, collecting any
 * compensation errors rather than swallowing them.
 *
 * Inject this service (after importing SagaModule) or instantiate directly
 * in tests.
 */
@Injectable()
export class SagaOrchestrator {
  private readonly logger = new Logger(SagaOrchestrator.name);

  /**
   * Execute a saga.
   *
   * @param steps   Ordered list of saga steps
   * @param context Shared mutable context passed to every step
   * @param options Retry and delay configuration
   *
   * @example
   * const result = await orchestrator.run(
   *   [reserveInventory, chargePayment, createShipment],
   *   { orderId, userId, amount },
   * );
   * if (!result.success) throw result.error;
   */
  async run<TContext>(
    steps: SagaStep<TContext>[],
    context: TContext,
    options: SagaOptions = {},
  ): Promise<SagaResult> {
    const retryAttempts = options.retryAttempts ?? 0;
    const retryDelayMs  = options.retryDelayMs  ?? 0;

    const executed:           string[] = [];
    const compensated:        string[] = [];
    const compensationErrors: Array<{ step: string; error: unknown }> = [];

    for (const step of steps) {
      let lastError: unknown;
      let succeeded = false;

      for (let attempt = 0; attempt <= retryAttempts; attempt++) {
        if (attempt > 0 && retryDelayMs > 0) {
          await delay(retryDelayMs);
        }
        try {
          await step.execute(context);
          succeeded = true;
          break;
        } catch (err) {
          lastError = err;
          if (attempt < retryAttempts) {
            this.logger.warn(
              `Saga step "${step.name}" failed (attempt ${attempt + 1}/${retryAttempts + 1}), retrying…`,
            );
          }
        }
      }

      if (!succeeded) {
        this.logger.error(
          `Saga step "${step.name}" failed after ${retryAttempts + 1} attempt(s). Starting compensation.`,
        );

        // Compensate completed steps in reverse
        for (const completedStep of [...steps].reverse()) {
          if (!executed.includes(completedStep.name)) continue;
          try {
            await completedStep.compensate(context);
            compensated.push(completedStep.name);
            this.logger.debug(`Compensated step "${completedStep.name}"`);
          } catch (compErr) {
            this.logger.error(
              `Compensation for step "${completedStep.name}" failed: ${(compErr as Error).message}`,
            );
            compensationErrors.push({ step: completedStep.name, error: compErr });
          }
        }

        return {
          success: false,
          failedStep: step.name,
          error: lastError,
          executed,
          compensated,
          compensationErrors,
        };
      }

      executed.push(step.name);
      this.logger.debug(`Saga step "${step.name}" succeeded`);
    }

    return { success: true, executed, compensated, compensationErrors };
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
