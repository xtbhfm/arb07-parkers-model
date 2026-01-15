/**
 * Error Recovery - Circuit breaker and fallback strategies
 * Per CONSTITUTION.md error handling requirements
 */

export interface CircuitBreakerState {
    isOpen: boolean;
    consecutiveErrors: number;
    lastErrorTime: number | null;
    lastSuccessTime: number | null;
}

export class CircuitBreaker {
    private state: CircuitBreakerState;
    private readonly name: string;
    private readonly maxErrors: number;
    private readonly resetTimeout: number;

    constructor(name: string, maxErrors: number = 3, resetTimeoutMs: number = 300_000) {
        this.name = name;
        this.maxErrors = maxErrors;
        this.resetTimeout = resetTimeoutMs;
        this.state = {
            isOpen: false,
            consecutiveErrors: 0,
            lastErrorTime: null,
            lastSuccessTime: null
        };
    }

    /**
     * Check if circuit is open (blocking requests)
     */
    isOpen(): boolean {
        if (!this.state.isOpen) return false;

        // Check if timeout has passed
        if (this.state.lastErrorTime) {
            const elapsed = Date.now() - this.state.lastErrorTime;
            if (elapsed >= this.resetTimeout) {
                console.log(`[CircuitBreaker:${this.name}] Reset after ${this.resetTimeout}ms cooldown`);
                this.reset();
                return false;
            }
        }

        return true;
    }

    /**
     * Record a successful operation
     */
    recordSuccess(): void {
        this.state.consecutiveErrors = 0;
        this.state.lastSuccessTime = Date.now();
        if (this.state.isOpen) {
            console.log(`[CircuitBreaker:${this.name}] Closed after successful operation`);
            this.state.isOpen = false;
        }
    }

    /**
     * Record a failed operation
     */
    recordError(error: Error): void {
        this.state.consecutiveErrors++;
        this.state.lastErrorTime = Date.now();

        console.error(`[CircuitBreaker:${this.name}] Error ${this.state.consecutiveErrors}/${this.maxErrors}: ${error.message}`);

        if (this.state.consecutiveErrors >= this.maxErrors) {
            this.state.isOpen = true;
            console.warn(`[CircuitBreaker:${this.name}] OPEN - Blocking requests for ${this.resetTimeout}ms`);
        }
    }

    /**
     * Reset the circuit breaker
     */
    reset(): void {
        this.state = {
            isOpen: false,
            consecutiveErrors: 0,
            lastErrorTime: null,
            lastSuccessTime: this.state.lastSuccessTime
        };
    }

    /**
     * Get current state for monitoring
     */
    getState(): CircuitBreakerState {
        return { ...this.state };
    }
}

/**
 * Pre-configured circuit breakers per CONSTITUTION
 */
export const CIRCUIT_BREAKERS = {
    polymarket: new CircuitBreaker('polymarket', 3, 300_000),
    kalshi: new CircuitBreaker('kalshi', 3, 300_000),
    redis: new CircuitBreaker('redis', 5, 60_000),
    openai: new CircuitBreaker('openai', 3, 300_000),
};

/**
 * Retry with exponential backoff
 */
export async function retryWithBackoff<T>(
    fn: () => Promise<T>,
    maxRetries: number = 3,
    baseDelayMs: number = 1000
): Promise<T> {
    let lastError: Error = new Error('Unknown error');

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await fn();
        } catch (error: any) {
            lastError = error;

            if (attempt === maxRetries) {
                break;
            }

            const delay = baseDelayMs * Math.pow(2, attempt - 1);
            console.log(`[Retry] Attempt ${attempt}/${maxRetries} failed, retrying in ${delay}ms...`);
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }

    throw lastError;
}
