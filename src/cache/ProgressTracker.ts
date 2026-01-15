/**
 * PROGRESS TRACKER
 * 
 * Displays real-time progress for long-running operations:
 * - Elapsed time
 * - Items processed / total
 * - Rate (items/sec)
 * - ETA (estimated time remaining)
 * - Visual progress bar
 */

export class ProgressTracker {
    private startTime: number = 0;
    private current: number = 0;
    private total: number = 0;
    private label: string = '';
    private lastPrintTime: number = 0;
    private printInterval: number = 500; // Update display every 500ms

    /**
     * Start tracking progress
     */
    start(label: string, total: number): void {
        this.label = label;
        this.total = total;
        this.current = 0;
        this.startTime = Date.now();
        this.lastPrintTime = 0;
        
        console.log(`\n[${label}] Starting... (${total.toLocaleString()} items)`);
        this.print(true);
    }

    /**
     * Update progress
     */
    update(current: number): void {
        this.current = current;
        
        const now = Date.now();
        if (now - this.lastPrintTime >= this.printInterval) {
            this.print();
            this.lastPrintTime = now;
        }
    }

    /**
     * Increment progress by 1
     */
    increment(amount: number = 1): void {
        this.update(this.current + amount);
    }

    /**
     * Mark as complete
     */
    complete(): void {
        this.current = this.total;
        this.print(true);
        
        const elapsed = this.formatDuration(Date.now() - this.startTime);
        console.log(`\n[${this.label}] Complete! ${this.total.toLocaleString()} items in ${elapsed}\n`);
    }

    /**
     * Print progress to console
     */
    private print(force: boolean = false): void {
        const elapsed = Date.now() - this.startTime;
        const percent = this.total > 0 ? Math.min((this.current / this.total) * 100, 100) : 0;
        const rate = elapsed > 0 ? (this.current / elapsed) * 1000 : 0;
        const remaining = rate > 0 && this.current < this.total 
            ? ((this.total - this.current) / rate) * 1000 
            : 0;

        // Build progress bar (cap at 100%)
        const barWidth = 30;
        const filled = Math.min(Math.round((percent / 100) * barWidth), barWidth);
        const empty = Math.max(barWidth - filled, 0);
        const bar = '█'.repeat(filled) + '░'.repeat(empty);

        // Format output
        const lines = [
            `  ├── Progress: ${this.current.toLocaleString()} / ${this.total.toLocaleString()} (${percent.toFixed(1)}%)`,
            `  ├── Elapsed: ${this.formatDuration(elapsed)}`,
            `  ├── Rate: ${rate.toFixed(1)} items/sec`,
            `  └── ETA: ${remaining > 0 ? this.formatDuration(remaining) + ' remaining' : 'calculating...'}`,
            ``,
            `  [${bar}] ${percent.toFixed(0)}%`
        ];

        // Clear previous lines and print new ones
        if (!force && this.lastPrintTime > 0) {
            // Move cursor up and clear lines
            process.stdout.write(`\x1B[7A`); // Move up 7 lines
            process.stdout.write(`\x1B[0J`);  // Clear from cursor to end
        }

        console.log(lines.join('\n'));
    }

    /**
     * Format duration in human-readable format
     */
    private formatDuration(ms: number): string {
        if (ms < 1000) return `${Math.round(ms)}ms`;
        
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);

        if (hours > 0) {
            return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
        }
        if (minutes > 0) {
            return `${minutes}m ${seconds % 60}s`;
        }
        return `${seconds}s`;
    }

    /**
     * Get current stats
     */
    getStats(): {
        current: number;
        total: number;
        percent: number;
        elapsed: number;
        rate: number;
        eta: number;
    } {
        const elapsed = Date.now() - this.startTime;
        const percent = this.total > 0 ? (this.current / this.total) * 100 : 0;
        const rate = elapsed > 0 ? (this.current / elapsed) * 1000 : 0;
        const eta = rate > 0 ? ((this.total - this.current) / rate) * 1000 : 0;

        return { current: this.current, total: this.total, percent, elapsed, rate, eta };
    }
}

/**
 * Simple spinner for indeterminate progress
 */
export class Spinner {
    private frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
    private frameIndex = 0;
    private intervalId: NodeJS.Timeout | null = null;
    private label: string = '';

    start(label: string): void {
        this.label = label;
        this.frameIndex = 0;
        
        this.intervalId = setInterval(() => {
            process.stdout.write(`\r${this.frames[this.frameIndex]} ${this.label}`);
            this.frameIndex = (this.frameIndex + 1) % this.frames.length;
        }, 80);
    }

    stop(message?: string): void {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        process.stdout.write(`\r${message || `✓ ${this.label}`}\n`);
    }
}

/**
 * Rate limiter for API calls
 */
export class RateLimiter {
    private lastCallTime: number = 0;
    private minInterval: number;

    constructor(requestsPerMinute: number) {
        this.minInterval = (60 * 1000) / requestsPerMinute;
    }

    async wait(): Promise<void> {
        const now = Date.now();
        const elapsed = now - this.lastCallTime;
        
        if (elapsed < this.minInterval) {
            await new Promise(resolve => setTimeout(resolve, this.minInterval - elapsed));
        }
        
        this.lastCallTime = Date.now();
    }

    /**
     * Execute a function with rate limiting
     */
    async execute<T>(fn: () => Promise<T>): Promise<T> {
        await this.wait();
        return fn();
    }
}
