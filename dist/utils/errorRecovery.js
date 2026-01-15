"use strict";
/**
 * Error Recovery - Circuit breaker and fallback strategies
 * Per CONSTITUTION.md error handling requirements
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.CIRCUIT_BREAKERS = exports.CircuitBreaker = void 0;
exports.retryWithBackoff = retryWithBackoff;
class CircuitBreaker {
    state;
    name;
    maxErrors;
    resetTimeout;
    constructor(name, maxErrors = 3, resetTimeoutMs = 300_000) {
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
    isOpen() {
        if (!this.state.isOpen)
            return false;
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
    recordSuccess() {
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
    recordError(error) {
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
    reset() {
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
    getState() {
        return { ...this.state };
    }
}
exports.CircuitBreaker = CircuitBreaker;
/**
 * Pre-configured circuit breakers per CONSTITUTION
 */
exports.CIRCUIT_BREAKERS = {
    polymarket: new CircuitBreaker('polymarket', 3, 300_000),
    kalshi: new CircuitBreaker('kalshi', 3, 300_000),
    redis: new CircuitBreaker('redis', 5, 60_000),
    openai: new CircuitBreaker('openai', 3, 300_000),
};
/**
 * Retry with exponential backoff
 */
async function retryWithBackoff(fn, maxRetries = 3, baseDelayMs = 1000) {
    let lastError = new Error('Unknown error');
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await fn();
        }
        catch (error) {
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
