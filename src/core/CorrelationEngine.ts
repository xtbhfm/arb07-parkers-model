/**
 * Correlation Engine - Mine and track correlations between markets
 * This is the CORE value proposition per CONSTITUTION.md
 * 
 * Per Constitution:
 * - correlationMinimum: 0.70
 * - lagMinimumSeconds: 30
 * - pValueMaximum: 0.05
 * - historyWindowDays: 30
 * - lagCatchupThreshold: 0.70 (alert if <70% of expected move)
 */

import { redis } from '../utils/redis';
import { priceHistory } from '../storage/priceHistory';
import { CanonicalMarket } from '../models/CanonicalMarket';
import { alertManager } from '../utils/alerts';

// Constitution-defined thresholds
const CORRELATION_MINIMUM = 0.70;
const LAG_MINIMUM_SECONDS = 30;
const P_VALUE_MAXIMUM = 0.05;
const HISTORY_WINDOW_DAYS = 30;
const LAG_CATCHUP_THRESHOLD = 0.70;
const SIGNIFICANT_MOVE_PERCENT = 5; // 5% price move triggers lag check

export interface CorrelationPair {
    marketA: string;         // platform:id
    marketB: string;         // platform:id
    correlation: number;     // -1 to 1
    lagSeconds: number;      // Optimal lag for B to follow A
    responseRatio: number;   // How much B moves per 1% A move
    pValue: number;          // Statistical significance
    sampleSize: number;
    lastUpdated: number;
}

export interface LagOpportunity {
    source: string;
    sourceQuestion: string;
    target: string;
    targetQuestion: string;
    expectedMove: number;
    actualMove: number;
    discrepancy: number;
    remainingSeconds: number;
    correlation: number;
    profitPotential: number;
}

interface PriceTick {
    price: number;
    volume: number;
    timestamp: number;
}

export class CorrelationEngine {
    private correlationCache: Map<string, CorrelationPair> = new Map();
    private lastPrices: Map<string, number> = new Map();
    private priceSnapshots: Map<string, { price: number; timestamp: number }[]> = new Map();

    constructor() { }

    /**
     * Record current prices for all markets
     */
    async recordCurrentPrices(markets: CanonicalMarket[]): Promise<void> {
        await priceHistory.recordPrices(markets);

        // Also track in memory for lag detection
        for (const m of markets) {
            const key = `${m.platform}:${m.id}`;
            const previousPrice = this.lastPrices.get(key);
            this.lastPrices.set(key, m.yesPrice);

            // Track price snapshots for lag detection
            if (!this.priceSnapshots.has(key)) {
                this.priceSnapshots.set(key, []);
            }
            const snapshots = this.priceSnapshots.get(key)!;
            snapshots.push({ price: m.yesPrice, timestamp: Date.now() / 1000 });

            // Keep only last 60 snapshots (10 minutes at 10s intervals)
            if (snapshots.length > 60) {
                snapshots.shift();
            }
        }
    }

    /**
     * Analyze historical correlations between all market pairs
     * Should be run daily (e.g., at 3am via cron)
     */
    async analyzeHistoricalCorrelations(): Promise<CorrelationPair[]> {
        console.log('[CorrelationEngine] Analyzing historical correlations...');

        const pairs: CorrelationPair[] = [];
        const markets = await priceHistory.getTrackedMarkets();

        if (markets.length < 2) {
            console.log('[CorrelationEngine] Not enough tracked markets for correlation analysis');
            return [];
        }

        console.log(`[CorrelationEngine] Checking correlations for ${markets.length} markets...`);

        // For each pair of markets
        for (let i = 0; i < markets.length && i < 50; i++) { // Limit to avoid explosion
            for (let j = i + 1; j < markets.length && j < 50; j++) {
                const marketA = markets[i];
                const marketB = markets[j];

                // Get price history for both
                const historyA = await this.getPriceReturns(marketA);
                const historyB = await this.getPriceReturns(marketB);

                if (historyA.length < 10 || historyB.length < 10) {
                    continue; // Not enough data
                }

                // Calculate correlation with lag detection
                const result = this.calculateCorrelationWithLag(historyA, historyB);

                if (result &&
                    Math.abs(result.correlation) >= CORRELATION_MINIMUM &&
                    result.lagSeconds >= LAG_MINIMUM_SECONDS &&
                    result.pValue <= P_VALUE_MAXIMUM) {

                    const pair: CorrelationPair = {
                        marketA,
                        marketB,
                        correlation: result.correlation,
                        lagSeconds: result.lagSeconds,
                        responseRatio: result.responseRatio,
                        pValue: result.pValue,
                        sampleSize: result.sampleSize,
                        lastUpdated: Date.now() / 1000
                    };

                    pairs.push(pair);

                    // Store in Redis
                    await this.storeCorrelation(pair);

                    // Cache in memory
                    this.correlationCache.set(`${marketA}:${marketB}`, pair);
                }
            }
        }

        console.log(`[CorrelationEngine] Found ${pairs.length} significant correlations`);
        return pairs;
    }

    /**
     * Find markets that are lagging behind a source move
     */
    async findLaggingMarkets(markets?: CanonicalMarket[]): Promise<LagOpportunity[]> {
        const opportunities: LagOpportunity[] = [];

        // Check for significant price moves in the last few snapshots
        for (const [key, snapshots] of this.priceSnapshots) {
            if (snapshots.length < 3) continue;

            // Check if this market had a significant move
            const recentPrice = snapshots[snapshots.length - 1].price;
            const oldPrice = snapshots[Math.max(0, snapshots.length - 6)].price; // ~1 minute ago
            const move = recentPrice - oldPrice;
            const movePercent = Math.abs(move) / oldPrice * 100;

            if (movePercent < SIGNIFICANT_MOVE_PERCENT) {
                continue; // No significant move
            }

            console.log(`[CorrelationEngine] Significant move detected: ${key} moved ${movePercent.toFixed(1)}%`);

            // Find correlated markets
            const [platform, marketId] = key.split(':');
            const correlated = await this.getCorrelatedMarkets(platform, marketId);

            for (const pair of correlated) {
                // Determine which is source and target
                const isSource = pair.marketA === key;
                const targetKey = isSource ? pair.marketB : pair.marketA;

                // Get target's current price and calculate expected vs actual move
                const targetSnapshots = this.priceSnapshots.get(targetKey);
                if (!targetSnapshots || targetSnapshots.length < 2) continue;

                const targetRecent = targetSnapshots[targetSnapshots.length - 1].price;
                const targetOld = targetSnapshots[Math.max(0, targetSnapshots.length - 6)].price;
                const actualTargetMove = targetRecent - targetOld;

                // Expected move based on correlation and response ratio
                const expectedMove = move * pair.responseRatio * (isSource ? 1 : -1);

                // Check if target is lagging
                const expectedMagnitude = Math.abs(expectedMove);
                const actualMagnitude = Math.abs(actualTargetMove);

                if (actualMagnitude < expectedMagnitude * LAG_CATCHUP_THRESHOLD) {
                    const discrepancy = expectedMagnitude - actualMagnitude;
                    const remainingSeconds = Math.max(0, pair.lagSeconds - 60); // Subtract time elapsed

                    // Find market questions
                    const sourceMarket = markets?.find(m => `${m.platform}:${m.id}` === key);
                    const targetMarket = markets?.find(m => `${m.platform}:${m.id}` === targetKey);

                    const opportunity: LagOpportunity = {
                        source: key,
                        sourceQuestion: sourceMarket?.question || key,
                        target: targetKey,
                        targetQuestion: targetMarket?.question || targetKey,
                        expectedMove: expectedMove,
                        actualMove: actualTargetMove,
                        discrepancy: discrepancy,
                        remainingSeconds: remainingSeconds,
                        correlation: pair.correlation,
                        profitPotential: discrepancy / 100 // Convert cents to percent
                    };

                    opportunities.push(opportunity);

                    // Send alert
                    await alertManager.sendAlert({
                        id: `lag-${key}-${targetKey}-${Date.now()}`,
                        type: 'LAG',
                        source: key,
                        target: targetKey,
                        profitPotential: opportunity.profitPotential,
                        description: `${key} moved ${movePercent.toFixed(1)}%, ${targetKey} lagging by ${discrepancy.toFixed(1)}¢`,
                        remainingSeconds: remainingSeconds,
                        metadata: {
                            correlation: pair.correlation,
                            expectedMove,
                            actualMove: actualTargetMove
                        }
                    });
                }
            }
        }

        return opportunities;
    }

    /**
     * Get price returns (% change between ticks)
     */
    private async getPriceReturns(marketKey: string): Promise<{ timestamp: number; return: number }[]> {
        const [platform, marketId] = marketKey.split(':');
        const history = await priceHistory.getPriceHistory(platform, marketId, HISTORY_WINDOW_DAYS * 24);

        if (history.length < 2) return [];

        const returns: { timestamp: number; return: number }[] = [];
        for (let i = 1; i < history.length; i++) {
            if (history[i - 1].price > 0) {
                returns.push({
                    timestamp: history[i].timestamp,
                    return: (history[i].price - history[i - 1].price) / history[i - 1].price * 100
                });
            }
        }

        return returns;
    }

    /**
     * Calculate Pearson correlation with lag detection
     */
    private calculateCorrelationWithLag(
        returnsA: { timestamp: number; return: number }[],
        returnsB: { timestamp: number; return: number }[]
    ): { correlation: number; lagSeconds: number; responseRatio: number; pValue: number; sampleSize: number } | null {

        // Align by timestamp
        const aligned = this.alignTimeSeries(returnsA, returnsB);
        if (aligned.length < 10) return null;

        const a = aligned.map(x => x.returnA);
        const b = aligned.map(x => x.returnB);

        // Calculate Pearson correlation
        const n = a.length;
        const meanA = a.reduce((s, x) => s + x, 0) / n;
        const meanB = b.reduce((s, x) => s + x, 0) / n;

        let numerator = 0;
        let denomA = 0;
        let denomB = 0;

        for (let i = 0; i < n; i++) {
            const diffA = a[i] - meanA;
            const diffB = b[i] - meanB;
            numerator += diffA * diffB;
            denomA += diffA * diffA;
            denomB += diffB * diffB;
        }

        if (denomA === 0 || denomB === 0) return null;

        const correlation = numerator / Math.sqrt(denomA * denomB);

        // Calculate response ratio (linear regression slope)
        const responseRatio = numerator / denomA;

        // Calculate p-value using t-test approximation
        const tStat = correlation * Math.sqrt((n - 2) / (1 - correlation * correlation));
        const pValue = this.tTestPValue(Math.abs(tStat), n - 2);

        // Estimate lag by finding peak cross-correlation
        // For simplicity, assume lag based on timestamp differences
        const avgTimeDiff = aligned.reduce((s, x) => s + Math.abs(x.timestampA - x.timestampB), 0) / aligned.length;
        const lagSeconds = Math.max(LAG_MINIMUM_SECONDS, Math.round(avgTimeDiff));

        return {
            correlation,
            lagSeconds,
            responseRatio,
            pValue,
            sampleSize: n
        };
    }

    /**
     * Align two time series by timestamp
     */
    private alignTimeSeries(
        a: { timestamp: number; return: number }[],
        b: { timestamp: number; return: number }[]
    ): { timestampA: number; timestampB: number; returnA: number; returnB: number }[] {
        const aligned: { timestampA: number; timestampB: number; returnA: number; returnB: number }[] = [];

        // Simple nearest-neighbor matching
        for (const pointA of a) {
            // Find closest point in B
            let closest = b[0];
            let minDiff = Math.abs(pointA.timestamp - b[0].timestamp);

            for (const pointB of b) {
                const diff = Math.abs(pointA.timestamp - pointB.timestamp);
                if (diff < minDiff) {
                    minDiff = diff;
                    closest = pointB;
                }
            }

            // Only include if within 1 hour
            if (minDiff < 3600) {
                aligned.push({
                    timestampA: pointA.timestamp,
                    timestampB: closest.timestamp,
                    returnA: pointA.return,
                    returnB: closest.return
                });
            }
        }

        return aligned;
    }

    /**
     * Approximate p-value for t-test
     */
    private tTestPValue(tStat: number, df: number): number {
        // Approximation using normal distribution for large df
        if (df > 30) {
            // Use normal approximation
            const z = tStat;
            return 2 * (1 - this.normalCDF(Math.abs(z)));
        }

        // For smaller df, use rough approximation
        // This is a simplification - in production use a proper stats library
        const criticalValues: { [key: number]: number } = {
            10: 2.228, 15: 2.131, 20: 2.086, 25: 2.060, 30: 2.042
        };

        const closest = Object.keys(criticalValues)
            .map(Number)
            .reduce((prev, curr) => Math.abs(curr - df) < Math.abs(prev - df) ? curr : prev);

        if (Math.abs(tStat) > criticalValues[closest]) {
            return 0.01; // Highly significant
        } else if (Math.abs(tStat) > criticalValues[closest] * 0.8) {
            return 0.05; // Significant
        }
        return 0.1; // Not significant
    }

    /**
     * Normal CDF approximation
     */
    private normalCDF(x: number): number {
        const a1 = 0.254829592;
        const a2 = -0.284496736;
        const a3 = 1.421413741;
        const a4 = -1.453152027;
        const a5 = 1.061405429;
        const p = 0.3275911;

        const sign = x < 0 ? -1 : 1;
        x = Math.abs(x) / Math.sqrt(2);

        const t = 1 / (1 + p * x);
        const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);

        return 0.5 * (1 + sign * y);
    }

    /**
     * Store correlation in Redis
     */
    private async storeCorrelation(pair: CorrelationPair): Promise<void> {
        const key = `corr:${pair.marketA}:${pair.marketB}`;
        await redis.setex(key, 90 * 86400, JSON.stringify(pair)); // 90 day TTL
    }

    /**
     * Get pre-computed correlations for a specific market
     */
    async getCorrelatedMarkets(platform: string, marketId: string): Promise<CorrelationPair[]> {
        const key = `${platform}:${marketId}`;
        const results: CorrelationPair[] = [];

        // Check cache first
        for (const [pairKey, pair] of this.correlationCache) {
            if (pair.marketA === key || pair.marketB === key) {
                results.push(pair);
            }
        }

        // If cache empty, try Redis
        if (results.length === 0) {
            const redisKeys = await redis.keys(`corr:${key}:*`);
            const reverseKeys = await redis.keys(`corr:*:${key}`);

            for (const redisKey of [...redisKeys, ...reverseKeys]) {
                const data = await redis.get(redisKey);
                if (data) {
                    try {
                        const pair = JSON.parse(data) as CorrelationPair;
                        results.push(pair);
                        this.correlationCache.set(`${pair.marketA}:${pair.marketB}`, pair);
                    } catch { /* ignore */ }
                }
            }
        }

        return results;
    }

    /**
     * Manually seed a known correlation (for testing)
     */
    async seedCorrelation(
        marketA: string,
        marketB: string,
        correlation: number,
        lagSeconds: number = 60,
        responseRatio: number = 1.0
    ): Promise<void> {
        const pair: CorrelationPair = {
            marketA,
            marketB,
            correlation,
            lagSeconds,
            responseRatio,
            pValue: 0.01,
            sampleSize: 100,
            lastUpdated: Date.now() / 1000
        };

        await this.storeCorrelation(pair);
        this.correlationCache.set(`${marketA}:${marketB}`, pair);
        console.log(`[CorrelationEngine] Seeded correlation: ${marketA} <-> ${marketB} (r=${correlation})`);
    }

    /**
     * Get summary statistics
     */
    getStats(): { cachedPairs: number; trackedMarkets: number } {
        return {
            cachedPairs: this.correlationCache.size,
            trackedMarkets: this.priceSnapshots.size
        };
    }
}

// Singleton instance
export const correlationEngine = new CorrelationEngine();
