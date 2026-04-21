import { SagaStep } from './interfaces/saga.interface';

/**
 * Fluent builder for saga step arrays.
 *
 * @example
 * const steps = new SagaBuilder<OrderContext>()
 *   .step('reserve-inventory', {
 *     execute:    (ctx) => inventory.reserve(ctx.productId, ctx.qty),
 *     compensate: (ctx) => inventory.release(ctx.productId, ctx.qty),
 *   })
 *   .step('charge-payment', {
 *     execute:    (ctx) => payments.charge(ctx.userId, ctx.amount),
 *     compensate: (ctx) => payments.refund(ctx.chargeId),
 *   })
 *   .build();
 */
export class SagaBuilder<TContext = Record<string, unknown>> {
  private readonly steps: SagaStep<TContext>[] = [];

  step(
    name: string,
    handlers: {
      execute:    (ctx: TContext) => Promise<void>;
      compensate: (ctx: TContext) => Promise<void>;
    },
  ): this {
    this.steps.push({ name, ...handlers });
    return this;
  }

  build(): SagaStep<TContext>[] {
    return [...this.steps];
  }
}
