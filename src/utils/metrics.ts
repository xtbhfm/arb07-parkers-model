/**
 * Performance Metrics - Track system health and performance
 * Per CONSTITUTION.md monitoring requirements
 */

interface MetricPoint {
    value: number;
    timestamp: number;
}

export class PerformanceTracker {
    private scanDurations: MetricPoint[] = [];
    private apiLatencies: Map<string, MetricPoint[]> = new Map();
    private counters: Map<string, number> = new Map();
    private readonly maxHistorySize = 1000;

    /**
     * Track how long a scan cycle takes
     */
    trackScanDuration(ms: number): void {
        this.addToHistory(this.scanDurations, ms);
        console.log(`[Metrics] Scan duration: ${ms}ms`);
    }

    /**
     * Track API latency per platform
     */
    trackApiLatency(platform: string, ms: number): void {
        if (!this.apiLatencies.has(platform)) {
            this.apiLatencies.set(platform, []);
        }
        this.addToHistory(this.apiLatencies.get(platform)!, ms);
    }

    /**
     * Increment a counter
     */
    increment(name: string, amount: number = 1): void {
        const current = this.counters.get(name) || 0;
        this.counters.set(name, current + amount);
    }

    /**
     * Track opportunities found
     */
    trackOpportunitiesFound(count: number): void {
        this.increment('opportunities_found', count);
        if (count > 0) {
            console.log(`[Metrics] Opportunities found: ${count}`);
        }
    }

    /**
     * Track alerts sent
     */
    trackAlertsSent(count: number = 1): void {
        this.increment('alerts_sent', count);
    }

    /**
     * Track false positives (for manual tagging)
     */
    trackFalsePositive(): void {
        this.increment('false_positives');
    }

    /**
     * Track rate limit hits (should always be 0)
     */
    trackRateLimitHit(platform: string): void {
        this.increment(`rate_limit_${platform}`);
        console.warn(`[Metrics] Rate limit hit on ${platform}!`);
    }

    /**
     * Get summary statistics
     */
    getSummary(): Record<string, any> {
        return {
            scanDuration: this.getHistogramStats(this.scanDurations),
            apiLatency: Object.fromEntries(
                Array.from(this.apiLatencies.entries()).map(([k, v]) => [k, this.getHistogramStats(v)])
            ),
            counters: Object.fromEntries(this.counters),
            lastUpdated: new Date().toISOString()
        };
    }

    /**
     * Print current metrics to console
     */
    printSummary(): void {
        const summary = this.getSummary();
        console.log('\n' + '─'.repeat(50));
        console.log('PERFORMANCE METRICS');
        console.log('─'.repeat(50));
        console.log(`Scan Duration (avg): ${summary.scanDuration.avg?.toFixed(0) || 'N/A'}ms`);
        console.log(`Opportunities Found: ${summary.counters.opportunities_found || 0}`);
        console.log(`Alerts Sent: ${summary.counters.alerts_sent || 0}`);
        console.log(`False Positives: ${summary.counters.false_positives || 0}`);

        for (const [platform, stats] of Object.entries(summary.apiLatency as Record<string, any>)) {
            console.log(`${platform} Latency (avg): ${stats.avg?.toFixed(0) || 'N/A'}ms`);
        }
        console.log('─'.repeat(50) + '\n');
    }

    private addToHistory(arr: MetricPoint[], value: number): void {
        arr.push({ value, timestamp: Date.now() });
        if (arr.length > this.maxHistorySize) {
            arr.shift();
        }
    }

    private getHistogramStats(points: MetricPoint[]): { min: number; max: number; avg: number; count: number } | null {
        if (points.length === 0) return null;

        const values = points.map(p => p.value);
        return {
            min: Math.min(...values),
            max: Math.max(...values),
            avg: values.reduce((a, b) => a + b, 0) / values.length,
            count: values.length
        };
    }
}

// Singleton instance
export const metrics = new PerformanceTracker();
