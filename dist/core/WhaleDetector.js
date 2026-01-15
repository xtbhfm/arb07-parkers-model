"use strict";
/**
 * Whale Detector - Detect large orders that signal informed trading
 * Per CONSTITUTION.md whale detection thresholds
 *
 * Phase 3 implementation - Full whale detection with:
 * - Volume spike detection (5x normal)
 * - Price impact calculation
 * - Direction inference
 * - Correlation-based lag opportunity alerts
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.whaleDetector = exports.WhaleDetector = void 0;
const redis_1 = require("../utils/redis");
const CorrelationEngine_1 = require("./CorrelationEngine");
const alerts_1 = require("../utils/alerts");
// Whale detection thresholds per CONSTITUTION
const WHALE_THRESHOLDS = {
    absoluteUsd: 10_000, // Single order > $10k
    relativeToVolume: 0.10, // >10% of 24h volume
    volumeSpikeMultiplier: 5, // 5x normal 1-minute volume
    minPoolLiquidity: 50_000, // Ignore whales in tiny pools
    ignoreNearExpiry: 24 * 3600, // Ignore within 24h of expiry
    priceImpactMinimum: 2, // Minimum 2% price impact to flag
};
class WhaleDetector {
    volumeHistory = new Map();
    maxHistoryLength = 60; // 10 minutes at 10s intervals
    constructor() { }
    /**
     * Check for volume anomalies across all markets
     */
    async checkVolumeAnomalies(markets) {
        const events = [];
        const now = Date.now() / 1000;
        for (const market of markets) {
            const key = `${market.platform}:${market.id}`;
            // Get or create history
            if (!this.volumeHistory.has(key)) {
                this.volumeHistory.set(key, []);
            }
            const history = this.volumeHistory.get(key);
            // Get previous snapshot
            const previousSnapshot = history.length > 0 ? history[history.length - 1] : null;
            const volumeDelta = previousSnapshot ? market.volume - previousSnapshot.volume : 0;
            const priceDelta = previousSnapshot ? market.yesPrice - previousSnapshot.price : 0;
            // Add current snapshot
            history.push({
                volume: market.volume,
                price: market.yesPrice,
                timestamp: now
            });
            // Trim history
            while (history.length > this.maxHistoryLength) {
                history.shift();
            }
            // Skip if no previous data (first snapshot)
            if (!previousSnapshot)
                continue;
            // Skip low liquidity pools
            if (market.liquidity < WHALE_THRESHOLDS.minPoolLiquidity)
                continue;
            // Skip near-expiry markets
            if (market.expiryTs - now < WHALE_THRESHOLDS.ignoreNearExpiry)
                continue;
            // Skip resolved-range prices (>95% or <5%)
            if (market.yesPrice > 95 || market.yesPrice < 5)
                continue;
            // Calculate average volume over history
            const avgVolume = this.calculateAverageVolumeDelta(history);
            // Check for whale activity
            const isAbsoluteWhale = volumeDelta > WHALE_THRESHOLDS.absoluteUsd;
            const isRelativeWhale = market.volume > 0 && volumeDelta > market.volume * WHALE_THRESHOLDS.relativeToVolume;
            const isVolumeSpike = avgVolume > 0 && volumeDelta > avgVolume * WHALE_THRESHOLDS.volumeSpikeMultiplier;
            const priceImpact = previousSnapshot.price > 0
                ? Math.abs(priceDelta) / previousSnapshot.price * 100
                : 0;
            const hasSignificantPriceImpact = priceImpact > WHALE_THRESHOLDS.priceImpactMinimum;
            if ((isAbsoluteWhale || isRelativeWhale || isVolumeSpike) && hasSignificantPriceImpact) {
                // Determine direction from price movement
                const direction = priceDelta > 0 ? 'BUY' : 'SELL';
                // Look up correlated markets
                const correlated = await CorrelationEngine_1.correlationEngine.getCorrelatedMarkets(market.platform, market.id);
                const correlatedKeys = correlated.map(c => c.marketA === key ? c.marketB : c.marketA);
                // Check for lag opportunities in correlated markets
                const lagOpportunities = await CorrelationEngine_1.correlationEngine.findLaggingMarkets(markets);
                const whaleEvent = {
                    timestamp: Math.floor(Date.now() / 1000),
                    marketId: market.id,
                    platform: market.platform,
                    question: market.question,
                    orderSize: volumeDelta,
                    priceImpact: priceImpact,
                    priceBefore: previousSnapshot.price,
                    priceAfter: market.yesPrice,
                    direction: direction,
                    correlatedMarkets: correlatedKeys,
                    lagOpportunities: lagOpportunities.filter(o => o.source === key || o.target === key)
                };
                events.push(whaleEvent);
                // Store in Redis
                await this.storeWhaleEvent(whaleEvent);
                // Print whale alert
                this.printWhaleAlert(whaleEvent);
                // Send alert
                await alerts_1.alertManager.sendAlert({
                    id: `whale-${whaleEvent.timestamp}-${market.id}`,
                    type: 'WHALE',
                    source: `${market.platform}:${market.id}`,
                    profitPotential: priceImpact / 100,
                    description: `🐋 ${direction} $${volumeDelta.toLocaleString()} | ${priceImpact.toFixed(1)}% impact`,
                    metadata: {
                        question: market.question.slice(0, 50),
                        priceBefore: previousSnapshot.price,
                        priceAfter: market.yesPrice,
                        correlatedCount: correlated.length,
                        lagOpportunitiesCount: whaleEvent.lagOpportunities.length
                    }
                });
            }
        }
        if (events.length > 0) {
            console.log(`\n[WhaleDetector] 🐋 Detected ${events.length} whale event(s)`);
        }
        return events;
    }
    /**
     * Calculate average volume delta from history
     */
    calculateAverageVolumeDelta(history) {
        if (history.length < 2)
            return 0;
        let totalDelta = 0;
        let count = 0;
        for (let i = 1; i < history.length; i++) {
            const delta = history[i].volume - history[i - 1].volume;
            if (delta > 0) {
                totalDelta += delta;
                count++;
            }
        }
        return count > 0 ? totalDelta / count : 0;
    }
    /**
     * Print formatted whale alert
     */
    printWhaleAlert(event) {
        console.log('\n' + '═'.repeat(60));
        console.log('🐋 WHALE DETECTED');
        console.log('═'.repeat(60));
        console.log(`Market:     ${event.question.slice(0, 50)}...`);
        console.log(`Platform:   ${event.platform}`);
        console.log(`Direction:  ${event.direction}`);
        console.log(`Size:       $${event.orderSize.toLocaleString()}`);
        console.log(`Price:      ${event.priceBefore.toFixed(1)}¢ → ${event.priceAfter.toFixed(1)}¢ (${event.priceImpact.toFixed(1)}% impact)`);
        if (event.correlatedMarkets.length > 0) {
            console.log(`Correlated: ${event.correlatedMarkets.length} markets`);
        }
        if (event.lagOpportunities.length > 0) {
            console.log('\n⚡ LAG OPPORTUNITIES:');
            for (const opp of event.lagOpportunities.slice(0, 3)) {
                console.log(`  → ${opp.target}: Expected ${opp.expectedMove.toFixed(1)}¢, Actual ${opp.actualMove.toFixed(1)}¢`);
                console.log(`    Gap: ${opp.discrepancy.toFixed(1)}¢ | Window: ${opp.remainingSeconds}s`);
            }
        }
        console.log('═'.repeat(60) + '\n');
    }
    /**
     * Store whale event in Redis
     */
    async storeWhaleEvent(event) {
        const key = `whale:${event.timestamp}:${event.marketId}`;
        await redis_1.redis.setex(key, 14 * 86400, JSON.stringify(event)); // 14 day TTL
    }
    /**
     * Get recent whale events
     */
    async getRecentWhaleEvents(hours = 24) {
        const minTimestamp = Math.floor(Date.now() / 1000) - (hours * 3600);
        const keys = await redis_1.redis.keys('whale:*');
        const events = [];
        for (const key of keys) {
            const parts = key.split(':');
            if (parts.length >= 2) {
                const timestamp = parseInt(parts[1]);
                if (timestamp >= minTimestamp) {
                    const data = await redis_1.redis.get(key);
                    if (data) {
                        try {
                            events.push(JSON.parse(data));
                        }
                        catch { /* ignore */ }
                    }
                }
            }
        }
        return events.sort((a, b) => b.timestamp - a.timestamp);
    }
    /**
     * Get summary statistics
     */
    getStats() {
        let totalHistory = 0;
        for (const history of this.volumeHistory.values()) {
            totalHistory += history.length;
        }
        return {
            trackedMarkets: this.volumeHistory.size,
            historyLength: totalHistory
        };
    }
}
exports.WhaleDetector = WhaleDetector;
// Singleton instance
exports.whaleDetector = new WhaleDetector();
