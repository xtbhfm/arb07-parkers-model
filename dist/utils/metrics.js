"use strict";
/**
 * Performance Metrics - Track system health and performance
 * Per CONSTITUTION.md monitoring requirements
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.metrics = exports.PerformanceTracker = void 0;
class PerformanceTracker {
    scanDurations = [];
    apiLatencies = new Map();
    counters = new Map();
    maxHistorySize = 1000;
    /**
     * Track how long a scan cycle takes
     */
    trackScanDuration(ms) {
        this.addToHistory(this.scanDurations, ms);
        console.log(`[Metrics] Scan duration: ${ms}ms`);
    }
    /**
     * Track API latency per platform
     */
    trackApiLatency(platform, ms) {
        if (!this.apiLatencies.has(platform)) {
            this.apiLatencies.set(platform, []);
        }
        this.addToHistory(this.apiLatencies.get(platform), ms);
    }
    /**
     * Increment a counter
     */
    increment(name, amount = 1) {
        const current = this.counters.get(name) || 0;
        this.counters.set(name, current + amount);
    }
    /**
     * Track opportunities found
     */
    trackOpportunitiesFound(count) {
        this.increment('opportunities_found', count);
        if (count > 0) {
            console.log(`[Metrics] Opportunities found: ${count}`);
        }
    }
    /**
     * Track alerts sent
     */
    trackAlertsSent(count = 1) {
        this.increment('alerts_sent', count);
    }
    /**
     * Track false positives (for manual tagging)
     */
    trackFalsePositive() {
        this.increment('false_positives');
    }
    /**
     * Track rate limit hits (should always be 0)
     */
    trackRateLimitHit(platform) {
        this.increment(`rate_limit_${platform}`);
        console.warn(`[Metrics] Rate limit hit on ${platform}!`);
    }
    /**
     * Get summary statistics
     */
    getSummary() {
        return {
            scanDuration: this.getHistogramStats(this.scanDurations),
            apiLatency: Object.fromEntries(Array.from(this.apiLatencies.entries()).map(([k, v]) => [k, this.getHistogramStats(v)])),
            counters: Object.fromEntries(this.counters),
            lastUpdated: new Date().toISOString()
        };
    }
    /**
     * Print current metrics to console
     */
    printSummary() {
        const summary = this.getSummary();
        console.log('\n' + '─'.repeat(50));
        console.log('PERFORMANCE METRICS');
        console.log('─'.repeat(50));
        console.log(`Scan Duration (avg): ${summary.scanDuration.avg?.toFixed(0) || 'N/A'}ms`);
        console.log(`Opportunities Found: ${summary.counters.opportunities_found || 0}`);
        console.log(`Alerts Sent: ${summary.counters.alerts_sent || 0}`);
        console.log(`False Positives: ${summary.counters.false_positives || 0}`);
        for (const [platform, stats] of Object.entries(summary.apiLatency)) {
            console.log(`${platform} Latency (avg): ${stats.avg?.toFixed(0) || 'N/A'}ms`);
        }
        console.log('─'.repeat(50) + '\n');
    }
    addToHistory(arr, value) {
        arr.push({ value, timestamp: Date.now() });
        if (arr.length > this.maxHistorySize) {
            arr.shift();
        }
    }
    getHistogramStats(points) {
        if (points.length === 0)
            return null;
        const values = points.map(p => p.value);
        return {
            min: Math.min(...values),
            max: Math.max(...values),
            avg: values.reduce((a, b) => a + b, 0) / values.length,
            count: values.length
        };
    }
}
exports.PerformanceTracker = PerformanceTracker;
// Singleton instance
exports.metrics = new PerformanceTracker();
