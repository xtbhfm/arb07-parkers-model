/**
 * Rate Limiter - Token bucket implementation with exponential backoff
 * Ensures we never exceed API rate limits
 */

export class RateLimiter {
    private tokens: number;
    private lastRefill: number;
    private readonly maxTokens: number;
    private readonly refillRate: number; // tokens per second
    private readonly name: string;

    constructor(name: string, requestsPerMinute: number, burstLimit: number) {
        this.name = name;
        this.maxTokens = burstLimit;
        this.refillRate = requestsPerMinute / 60;
        this.tokens = burstLimit;
        this.lastRefill = Date.now();
    }

    /**
     * Acquire a token before making a request.
     * Will wait if no tokens available.
     */
    async acquire(): Promise<void> {
        this.refill();

        if (this.tokens < 1) {
            const waitMs = Math.ceil((1 / this.refillRate) * 1000);
            console.log(`[RateLimiter:${this.name}] Waiting ${waitMs}ms for token...`);
            await this.sleep(waitMs);
            return this.acquire();
        }

        this.tokens--;
    }

    /**
     * Handle rate limit error (429) with exponential backoff
     */
    async handleRateLimitError(attempt: number = 1): Promise<void> {
        const baseWait = 2000; // 2 seconds
        const maxWait = 30000; // 30 seconds max
        const waitMs = Math.min(baseWait * Math.pow(2, attempt - 1), maxWait);

        console.warn(`[RateLimiter:${this.name}] Rate limited! Waiting ${waitMs}ms (attempt ${attempt})`);
        await this.sleep(waitMs);
    }

    private refill(): void {
        const now = Date.now();
        const elapsed = (now - this.lastRefill) / 1000;
        this.tokens = Math.min(this.maxTokens, this.tokens + elapsed * this.refillRate);
        this.lastRefill = now;
    }

    private sleep(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Get current status for debugging
     */
    getStatus(): { name: string; tokens: number; maxTokens: number } {
        this.refill();
        return {
            name: this.name,
            tokens: Math.floor(this.tokens),
            maxTokens: this.maxTokens
        };
    }
}

/**
 * Pre-configured rate limiters per the CONSTITUTION
 */
export const RATE_LIMITERS = {
    polymarket: new RateLimiter('polymarket', 60, 10),  // 60/min, burst 10
    kalshi: new RateLimiter('kalshi', 50, 10),          // 50/min, burst 10 (absolute limit)
    openai: new RateLimiter('openai', 20, 3),           // 20/min, burst 3
};
