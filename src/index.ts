/**
 * ARB ENGINE - Correlation Arbitrage Monitor
 * 
 * Per CONSTITUTION.md:
 * - Find correlation arbitrage opportunities by detecting price update lag
 * - Viewing only, no execution
 * - Rate limited and error-resilient
 */

import dotenv from 'dotenv';
dotenv.config();

import { MatchingEngine } from './core/MatchingEngine';
import { correlationEngine } from './core/CorrelationEngine';
import { whaleDetector } from './core/WhaleDetector';
import { redis } from './utils/redis';
import { metrics } from './utils/metrics';
import { runDataCleanup } from './storage/cleanup';
import { PolymarketConnector } from './connectors/PolymarketConnector';
import { KalshiConnector } from './connectors/KalshiConnector';
import { CanonicalMarket } from './models/CanonicalMarket';

// Operating parameters per CONSTITUTION
const SCAN_INTERVAL_MS = 60_000;       // Full scan every 60s
const PRICE_TICK_INTERVAL_MS = 10_000; // Price recording every 10s
const CLEANUP_HOUR = 3;                // Run cleanup at 3am

let isShuttingDown = false;

// Market cache for faster tick intervals
let cachedMarkets: CanonicalMarket[] = [];

async function main(): Promise<void> {
    console.log('\n' + '═'.repeat(60));
    console.log('   ARB ENGINE - Correlation Arbitrage Monitor');
    console.log('   Mode: VIEWING ONLY (No Execution)');
    console.log('   Version: 2.0.0 - Correlation + Whale Detection');
    console.log('═'.repeat(60) + '\n');

    // Initialize connectors
    const polyConnector = new PolymarketConnector();
    const kalshiConnector = new KalshiConnector();
    const matchingEngine = new MatchingEngine();

    // Initial scan
    console.log('[INIT] Running initial scan...\n');
    const allMarkets = await fetchAllMarkets(polyConnector, kalshiConnector);

    if (allMarkets.length === 0) {
        console.error('[ERROR] No markets fetched. Check API connectivity.');
        process.exit(1);
    }

    console.log(`[INIT] Total active markets: ${allMarkets.length}`);

    // Record initial prices for correlation analysis
    await correlationEngine.recordCurrentPrices(allMarkets);

    // Seed known correlations (mathematically linked markets)
    await seedKnownCorrelations(allMarkets);

    // Separate markets by platform for matching
    const polyMarkets = allMarkets.filter(m => m.platform === 'POLYMARKET');
    const kalshiMarkets = allMarkets.filter(m => m.platform === 'KALSHI');

    // Run initial matching scan
    await runMatchingScan(matchingEngine, kalshiMarkets, polyMarkets);

    // Start continuous monitoring
    console.log('\n[MONITOR] Starting continuous monitoring...');
    console.log(`  - Full scan every ${SCAN_INTERVAL_MS / 1000}s`);
    console.log(`  - Price ticks every ${PRICE_TICK_INTERVAL_MS / 1000}s\n`);

    // Full scan interval
    const scanInterval = setInterval(async () => {
        if (isShuttingDown) return;
        await runScanCycle(polyConnector, kalshiConnector, matchingEngine);
    }, SCAN_INTERVAL_MS);

    // Price tick interval (uses cached markets for speed)
    const tickInterval = setInterval(async () => {
        if (isShuttingDown) return;
        if (cachedMarkets.length === 0) return; // Skip if no cached data yet
        try {
            // Use cached markets - no API call needed
            await correlationEngine.recordCurrentPrices(cachedMarkets);
            await whaleDetector.checkVolumeAnomalies(cachedMarkets);
        } catch (error: any) {
            console.error('[TICK] Error:', error.message);
        }
    }, PRICE_TICK_INTERVAL_MS);

    // Daily cleanup (check every hour)
    const cleanupInterval = setInterval(async () => {
        const now = new Date();
        if (now.getHours() === CLEANUP_HOUR && now.getMinutes() < 5) {
            await runDataCleanup();
        }
    }, 3600_000);

    // Graceful shutdown
    process.on('SIGINT', () => handleShutdown([scanInterval, tickInterval, cleanupInterval]));
    process.on('SIGTERM', () => handleShutdown([scanInterval, tickInterval, cleanupInterval]));

    console.log('[READY] ARB Engine is running. Press Ctrl+C to stop.\n');
}

async function fetchAllMarkets(
    poly: PolymarketConnector,
    kalshi: KalshiConnector
): Promise<CanonicalMarket[]> {
    try {
        const [polyMarkets, kalshiMarkets] = await Promise.all([
            poly.fetchMarkets(),
            kalshi.fetchMarkets()
        ]);
        const allMarkets = [...polyMarkets, ...kalshiMarkets];

        // Update global cache for tick interval usage
        cachedMarkets = allMarkets;

        return allMarkets;
    } catch (error: any) {
        console.error('[FETCH] Error fetching markets:', error.message);
        return cachedMarkets; // Return cached on error
    }
}

async function runMatchingScan(
    engine: MatchingEngine,
    kalshiMarkets: CanonicalMarket[],
    polyMarkets: CanonicalMarket[]
): Promise<void> {
    const startTime = Date.now();

    try {
        const result = await engine.scanWithMarkets(kalshiMarkets, polyMarkets, false);
        metrics.trackScanDuration(Date.now() - startTime);
        metrics.trackOpportunitiesFound(result.matches.length);
    } catch (error: any) {
        console.error('[SCAN] Error during matching scan:', error.message);
    }
}

async function runScanCycle(
    poly: PolymarketConnector,
    kalshi: KalshiConnector,
    matching: MatchingEngine
): Promise<void> {
    const timestamp = new Date().toISOString();
    console.log(`\n[${timestamp}] Starting scan cycle...`);

    const startTime = Date.now();

    try {
        // 1. Fetch all markets
        const allMarkets = await fetchAllMarkets(poly, kalshi);

        if (allMarkets.length === 0) {
            console.warn('[SCAN] No markets fetched, skipping cycle');
            return;
        }

        // 2. Record prices for correlation mining
        await correlationEngine.recordCurrentPrices(allMarkets);

        // Separate by platform
        const polyMarkets = allMarkets.filter(m => m.platform === 'POLYMARKET');
        const kalshiMarkets = allMarkets.filter(m => m.platform === 'KALSHI');

        // 3. Check for whale activity
        await whaleDetector.checkVolumeAnomalies(allMarkets);

        // 4. Run same-event matching (passes markets directly)
        await runMatchingScan(matching, kalshiMarkets, polyMarkets);

        // 5. Find lagging correlated markets
        const lagOpportunities = await correlationEngine.findLaggingMarkets();

        if (lagOpportunities.length > 0) {
            console.log('\n🚨 LAG OPPORTUNITIES DETECTED:');
            for (const opp of lagOpportunities) {
                console.log(`  ${opp.source} → ${opp.target}: ${opp.discrepancy.toFixed(1)}% gap, ${opp.remainingSeconds}s window`);
            }
        }

        metrics.trackScanDuration(Date.now() - startTime);
        console.log(`[SCAN] Cycle complete in ${Date.now() - startTime}ms`);

    } catch (error: any) {
        console.error('[SCAN] Cycle error:', error.message);
    }
}

function handleShutdown(intervals: NodeJS.Timeout[]): void {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log('\n[SHUTDOWN] Graceful shutdown initiated...');

    // Clear intervals
    for (const interval of intervals) {
        clearInterval(interval);
    }

    // Print final metrics and correlation stats
    metrics.printSummary();
    console.log(`[CorrelationEngine] Stats:`, correlationEngine.getStats());
    console.log(`[WhaleDetector] Stats:`, whaleDetector.getStats());

    // Close Redis connection
    redis.quit().then(() => {
        console.log('[SHUTDOWN] Redis connection closed');
        console.log('[SHUTDOWN] Goodbye!\n');
        process.exit(0);
    }).catch(() => {
        process.exit(1);
    });
}

/**
 * Seed known mathematical correlations per CONSTITUTION.md
 * These are markets that MUST move together (perfect correlation)
 */
async function seedKnownCorrelations(markets: CanonicalMarket[]): Promise<void> {
    console.log('[CorrelationEngine] Seeding known correlations...');

    // Find the same-event matches we already verified
    // For now, seed the Musk trillionaire arb we found
    const muskKalshi = markets.find(m =>
        m.platform === 'KALSHI' &&
        m.question.toLowerCase().includes('elon musk') &&
        m.question.toLowerCase().includes('trillionaire')
    );
    const muskPoly = markets.find(m =>
        m.platform === 'POLYMARKET' &&
        m.question.toLowerCase().includes('elon musk') &&
        m.question.toLowerCase().includes('trillionaire')
    );

    if (muskKalshi && muskPoly) {
        await correlationEngine.seedCorrelation(
            `KALSHI:${muskKalshi.id}`,
            `POLYMARKET:${muskPoly.id}`,
            1.0,  // Perfect correlation (same event)
            60,   // 60 second expected lag
            1.0   // 1:1 response ratio
        );
    }

    // Look for other mathematical pairs like "X wins" vs "X loses"
    // Group markets by similar questions
    const questionGroups = new Map<string, CanonicalMarket[]>();

    for (const m of markets) {
        // Normalize question for grouping
        const normalized = m.question.toLowerCase()
            .replace(/will |before |after |by /g, '')
            .replace(/[0-9]+/g, 'N')
            .trim();

        if (!questionGroups.has(normalized)) {
            questionGroups.set(normalized, []);
        }
        questionGroups.get(normalized)!.push(m);
    }

    // Find cross-platform duplicates
    let seededCount = 0;
    for (const [_, group] of questionGroups) {
        if (group.length >= 2) {
            const kalshi = group.filter(m => m.platform === 'KALSHI');
            const poly = group.filter(m => m.platform === 'POLYMARKET');

            if (kalshi.length > 0 && poly.length > 0) {
                await correlationEngine.seedCorrelation(
                    `KALSHI:${kalshi[0].id}`,
                    `POLYMARKET:${poly[0].id}`,
                    1.0,
                    45,
                    1.0
                );
                seededCount++;
            }
        }
    }

    console.log(`[CorrelationEngine] Seeded ${seededCount} known correlations`);
}

// Run
main().catch(error => {
    console.error('[FATAL] Startup error:', error);
    process.exit(1);
});

