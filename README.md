# nestjs-saga

[![npm version](https://img.shields.io/npm/v/nestjs-saga)](https://www.npmjs.com/package/nestjs-saga)
[![license](https://img.shields.io/npm/l/nestjs-saga)](LICENSE)

> Saga orchestrator for NestJS. Define distributed transactions as a sequence of steps with compensating actions — automatic rollback on failure, configurable retry, and full result reporting.

---

## The problem this solves

In microservices, a single business operation often spans multiple services. If step 3 of 5 fails, the first two steps have already committed — you can't use a database rollback. The Saga pattern solves this by pairing every step with a **compensating action** that undoes it.

Most teams implement this ad-hoc with nested try/catch blocks that are impossible to test or reason about. This module provides a typed, testable orchestrator.

---

## Installation

```bash
npm install nestjs-saga
```

---

## Quick start

```typescript
// app.module.ts
import { SagaModule } from 'nestjs-saga';

@Module({ imports: [SagaModule] })
export class AppModule {}
```

```typescript
// orders.service.ts
import { Injectable } from '@nestjs/common';
import { SagaOrchestrator, SagaBuilder } from 'nestjs-saga';

interface OrderContext {
  orderId:   string;
  chargeId?: string;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly saga: SagaOrchestrator,
    private readonly inventory: InventoryService,
    private readonly payments: PaymentService,
    private readonly shipping: ShippingService,
  ) {}

  async createOrder(orderId: string, amount: number) {
    const steps = new SagaBuilder<OrderContext>()
      .step('reserve-inventory', {
        execute:    (ctx) => this.inventory.reserve(ctx.orderId),
        compensate: (ctx) => this.inventory.release(ctx.orderId),
      })
      .step('charge-payment', {
        execute:    async (ctx) => {
          ctx.chargeId = await this.payments.charge(amount);
        },
        compensate: (ctx) => this.payments.refund(ctx.chargeId!),
      })
      .step('create-shipment', {
        execute:    (ctx) => this.shipping.dispatch(ctx.orderId),
        compensate: (ctx) => this.shipping.cancel(ctx.orderId),
      })
      .build();

    const result = await this.saga.run(steps, { orderId });

    if (!result.success) {
      // All completed steps have been compensated
      throw new InternalServerErrorException(`Order failed at "${result.failedStep}"`);
    }
  }
}
```

---

## Retry

```typescript
const result = await this.saga.run(steps, ctx, {
  retryAttempts: 3,     // retry each step up to 3 times before compensating
  retryDelayMs:  500,   // wait 500ms between attempts
});
```

---

## Result shape

```typescript
{
  success:            boolean;
  failedStep?:        string;       // step that triggered compensation
  error?:             unknown;      // original error from that step
  executed:           string[];     // all steps that ran
  compensated:        string[];     // steps that were compensated (reverse order)
  compensationErrors: Array<{       // non-fatal — compensation failures are reported, not thrown
    step:  string;
    error: unknown;
  }>;
}
```

---

## SagaBuilder

Fluent API for building step arrays with full TypeScript inference on the shared context:

```typescript
const steps = new SagaBuilder<MyContext>()
  .step('name', { execute, compensate })
  .step('name', { execute, compensate })
  .build();
```

---

## Running tests

```bash
npm test
npm run test:cov
```

---

## License

[MIT](LICENSE) © Yabs Mullo Ouma
