export interface SagaStep<TContext = Record<string, unknown>> {
  /** Descriptive name — used in logs and error messages. */
  name: string;
  /** Forward action. Throw to signal failure and trigger compensation. */
  execute(ctx: TContext): Promise<void>;
  /** Compensating action — undo what execute() did. Called in reverse order on failure. */
  compensate(ctx: TContext): Promise<void>;
}

export interface SagaResult {
  success:      boolean;
  /** Set when success is false — the step that triggered compensation. */
  failedStep?:  string;
  /** Set when success is false — the original error. */
  error?:       unknown;
  /** Steps that were executed (regardless of outcome). */
  executed:     string[];
  /** Steps that were compensated (empty on success). */
  compensated:  string[];
  /** Names of compensation steps that themselves threw (partial rollback). */
  compensationErrors: Array<{ step: string; error: unknown }>;
}

export interface SagaOptions {
  /**
   * Number of times to retry a failed step before starting compensation.
   * Default: 0 (no retry — compensate immediately on first failure).
   */
  retryAttempts?: number;
  /**
   * Delay between retry attempts in ms. Default: 0.
   */
  retryDelayMs?: number;
}
