import { SagaOrchestrator } from '../src/saga-orchestrator';
import { SagaBuilder } from '../src/saga-builder';
import { SagaStep } from '../src/interfaces/saga.interface';

interface OrderCtx {
  inventoryReserved: boolean;
  paymentCharged:    boolean;
  shipmentCreated:   boolean;
  refunded:          boolean;
  inventoryReleased: boolean;
}

function makeCtx(): OrderCtx {
  return {
    inventoryReserved: false,
    paymentCharged:    false,
    shipmentCreated:   false,
    refunded:          false,
    inventoryReleased: false,
  };
}

const orchestrator = new SagaOrchestrator();

describe('SagaOrchestrator — happy path', () => {
  it('runs all steps and returns success', async () => {
    const ctx = makeCtx();
    const steps = new SagaBuilder<OrderCtx>()
      .step('reserve-inventory', {
        execute:    async (c) => { c.inventoryReserved = true; },
        compensate: async (c) => { c.inventoryReleased = true; },
      })
      .step('charge-payment', {
        execute:    async (c) => { c.paymentCharged = true; },
        compensate: async (c) => { c.refunded = true; },
      })
      .step('create-shipment', {
        execute:    async (c) => { c.shipmentCreated = true; },
        compensate: async () => {},
      })
      .build();

    const result = await orchestrator.run(steps, ctx);

    expect(result.success).toBe(true);
    expect(result.executed).toEqual(['reserve-inventory', 'charge-payment', 'create-shipment']);
    expect(result.compensated).toHaveLength(0);
    expect(ctx.inventoryReserved).toBe(true);
    expect(ctx.paymentCharged).toBe(true);
    expect(ctx.shipmentCreated).toBe(true);
  });
});

describe('SagaOrchestrator — failure and compensation', () => {
  it('compensates completed steps in reverse when a step fails', async () => {
    const compensated: string[] = [];
    const steps: SagaStep<OrderCtx>[] = [
      {
        name:       'step-A',
        execute:    async () => {},
        compensate: async () => { compensated.push('A'); },
      },
      {
        name:       'step-B',
        execute:    async () => {},
        compensate: async () => { compensated.push('B'); },
      },
      {
        name:       'step-C',
        execute:    async () => { throw new Error('service unavailable'); },
        compensate: async () => { compensated.push('C'); },
      },
    ];

    const result = await orchestrator.run(steps, makeCtx());

    expect(result.success).toBe(false);
    expect(result.failedStep).toBe('step-C');
    // C never executed so not compensated; B and A are compensated in reverse
    expect(compensated).toEqual(['B', 'A']);
    expect(result.compensated).toEqual(['B', 'A']);
  });

  it('reports the original error on the result', async () => {
    const err = new Error('downstream timeout');
    const steps: SagaStep<object>[] = [
      {
        name:       'failing-step',
        execute:    async () => { throw err; },
        compensate: async () => {},
      },
    ];
    const result = await orchestrator.run(steps, {});
    expect(result.error).toBe(err);
  });

  it('records compensation errors without re-throwing', async () => {
    const steps: SagaStep<object>[] = [
      {
        name:       'step-1',
        execute:    async () => {},
        compensate: async () => { throw new Error('compensation failed'); },
      },
      {
        name:       'step-2',
        execute:    async () => { throw new Error('step 2 failed'); },
        compensate: async () => {},
      },
    ];

    const result = await orchestrator.run(steps, {});
    expect(result.success).toBe(false);
    expect(result.compensationErrors).toHaveLength(1);
    expect(result.compensationErrors[0].step).toBe('step-1');
  });
});

describe('SagaOrchestrator — retry', () => {
  it('retries a failing step the configured number of times before compensating', async () => {
    let attempts = 0;
    const steps: SagaStep<object>[] = [
      {
        name:       'flaky-step',
        execute:    async () => { attempts++; throw new Error('transient'); },
        compensate: async () => {},
      },
    ];

    const result = await orchestrator.run(steps, {}, { retryAttempts: 2 });
    expect(result.success).toBe(false);
    expect(attempts).toBe(3); // 1 initial + 2 retries
  });

  it('succeeds if a step recovers within the retry window', async () => {
    let attempts = 0;
    const steps: SagaStep<object>[] = [
      {
        name:       'eventually-ok',
        execute:    async () => {
          attempts++;
          if (attempts < 3) throw new Error('not yet');
        },
        compensate: async () => {},
      },
    ];

    const result = await orchestrator.run(steps, {}, { retryAttempts: 3 });
    expect(result.success).toBe(true);
    expect(attempts).toBe(3);
  });
});

describe('SagaBuilder', () => {
  it('builds a step array with correct names and handlers', async () => {
    const executed: string[] = [];
    const steps = new SagaBuilder<object>()
      .step('alpha', { execute: async () => { executed.push('alpha'); }, compensate: async () => {} })
      .step('beta',  { execute: async () => { executed.push('beta');  }, compensate: async () => {} })
      .build();

    expect(steps).toHaveLength(2);
    expect(steps[0].name).toBe('alpha');
    await steps[0].execute({});
    await steps[1].execute({});
    expect(executed).toEqual(['alpha', 'beta']);
  });
});
