/**
 * RULE-BASED ARBITRAGE SERVER
 * 
 * This is the new architecture:
 * - Hardcoded canonical events with mathematical rules
 * - Price polling from Kalshi + Polymarket
 * - Instant rule violation detection
 * - Whale detection on price spikes
 * 
 * NO MORE O(N²) DISCOVERY - just O(1) rule checks
 */

import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import cors from 'cors';
import { ruleEngine, WhaleEvent, PriceUpdate } from './core/RuleEngine';
import { RuleViolation } from './config/canonicalEvents';
import { kalshiClient } from './connectors/KalshiClient';
import { polymarketSubgraph } from './connectors/PolymarketSubgraph';
import { CANONICAL_EVENTS } from './config/canonicalEvents';
import { seriesCache } from './cache/SeriesCache';

const PORT = Number(process.env.ARB_SERVER_PORT || 3001);

// Polling intervals
const PRICE_REFRESH_INTERVAL_MS = 10_000;  // Refresh prices every 10s
const DISCOVERY_INTERVAL_MS = 300_000;      // Run discovery every 5 min

// In-memory stores for API
let recentViolations: RuleViolation[] = [];
let recentWhales: WhaleEvent[] = [];
let lastPriceUpdate: Date | null = null;

// Set up callbacks
ruleEngine.onViolation = (violation) => {
    recentViolations.push(violation);
    // Keep last 100 violations
    if (recentViolations.length > 100) {
        recentViolations = recentViolations.slice(-100);
    }
};

ruleEngine.onWhale = (whale) => {
    recentWhales.push(whale);
    // Keep last 50 whale events
    if (recentWhales.length > 50) {
        recentWhales = recentWhales.slice(-50);
    }
};

ruleEngine.onPriceUpdate = (update) => {
    lastPriceUpdate = new Date();
};

/**
 * Initialize: Load markets from both platforms
 */
async function initialize(): Promise<void> {
    console.log('\n' + '═'.repeat(60));
    console.log('   RULE-BASED ARBITRAGE ENGINE');
    console.log('   Mode: MATHEMATICAL RULES (No Discovery)');
    console.log('═'.repeat(60) + '\n');

    // Initialize Kalshi series cache first (6.6 MB, loads from file if fresh)
    console.log('[Init] Loading Kalshi series cache...');
    await seriesCache.initialize();
    const cacheStats = seriesCache.getStats();
    console.log(`[Init] Series cache: ${cacheStats.seriesCount} series, ${cacheStats.categoryCount} categories, ${cacheStats.tagCount} tags`);

    console.log('[Init] Loading canonical events...');
    console.log(`[Init] ${Object.keys(CANONICAL_EVENTS).length} events configured`);
    console.log(`[Init] ${ruleEngine.getStats().rules} rules loaded`);

    // Initialize Polymarket (fetch markets + map to canonical events)
    console.log('\n[Init] Initializing Polymarket...');
    await polymarketSubgraph.initialize();

    // Discover Kalshi markets
    console.log('\n[Init] Discovering Kalshi markets...');
    await kalshiClient.discoverMarkets();

    // Fetch targeted Kalshi markets
    console.log('\n[Init] Fetching targeted Kalshi markets...');
    await kalshiClient.fetchTargetedMarkets();

    // Initial price refresh
    console.log('\n[Init] Initial price refresh...');
    await refreshAllPrices();

    console.log('\n[Init] Initialization complete!');
    console.log(`[Init] Stats: ${JSON.stringify(ruleEngine.getStats())}`);
}

/**
 * Refresh prices from both platforms
 */
async function refreshAllPrices(): Promise<void> {
    const timestamp = new Date().toISOString();
    
    try {
        // Refresh Polymarket prices
        await polymarketSubgraph.refreshPrices();
        
        // Refresh Kalshi prices (rate-limited)
        await kalshiClient.refreshPrices();
        
        lastPriceUpdate = new Date();
        
        // Log current state
        const stats = ruleEngine.getStats();
        const violations = recentViolations.filter(v => v.timestamp > Date.now() - 60000);
        
        if (violations.length > 0) {
            console.log(`[${timestamp}] ${stats.eventsTracked} events tracked | ${violations.length} active violations`);
        }
    } catch (error: any) {
        console.error(`[${timestamp}] Price refresh error:`, error.message);
    }
}

/**
 * Run discovery to find new markets
 */
async function runDiscovery(): Promise<void> {
    console.log('[Discovery] Running market discovery...');
    
    try {
        await kalshiClient.discoverMarkets();
        await polymarketSubgraph.initialize();
        
        console.log('[Discovery] Discovery complete');
    } catch (error: any) {
        console.error('[Discovery] Error:', error.message);
    }
}

// Express API
const app = express();
app.use(cors());
app.use(express.json());

/**
 * Health check
 */
app.get('/health', (_req, res) => {
    res.json({
        status: 'ok',
        mode: 'rule-based',
        lastPriceUpdate: lastPriceUpdate?.toISOString() ?? null,
        stats: ruleEngine.getStats()
    });
});

/**
 * Get current rule violations (arbitrage opportunities)
 */
app.get('/violations', (req, res) => {
    const since = req.query.since ? Number(req.query.since) : Date.now() - 3600000; // Default: last hour
    const violations = recentViolations.filter(v => v.timestamp >= since);
    
    // Enrich with event details
    const enriched = violations.map(v => ({
        ...v,
        eventAName: CANONICAL_EVENTS[v.eventA]?.name || v.eventA,
        eventBName: CANONICAL_EVENTS[v.eventB]?.name || v.eventB,
        category: CANONICAL_EVENTS[v.eventA]?.category || 'OTHER'
    }));

    res.json({
        violations: enriched,
        count: enriched.length,
        since: new Date(since).toISOString()
    });
});

/**
 * Get whale events
 */
app.get('/whales', (req, res) => {
    const since = req.query.since ? Number(req.query.since) : Date.now() - 3600000;
    const whales = recentWhales.filter(w => w.timestamp >= since);
    
    // Enrich with event details
    const enriched = whales.map(w => ({
        ...w,
        eventName: CANONICAL_EVENTS[w.eventId]?.name || w.eventId,
        category: CANONICAL_EVENTS[w.eventId]?.category || 'OTHER'
    }));

    res.json({
        events: enriched,
        count: enriched.length,
        since: new Date(since).toISOString()
    });
});

/**
 * Get current prices for all tracked events
 */
app.get('/prices', (_req, res) => {
    const prices: Record<string, any> = {};
    const allPrices = ruleEngine.getPrices();
    
    for (const [eventId, price] of allPrices) {
        const event = CANONICAL_EVENTS[eventId];
        prices[eventId] = {
            price,
            pricePercent: (price * 100).toFixed(1) + '%',
            name: event?.name || eventId,
            category: event?.category || 'OTHER'
        };
    }

    res.json({
        prices,
        count: Object.keys(prices).length,
        lastUpdate: lastPriceUpdate?.toISOString() ?? null
    });
});

/**
 * Get all canonical events and their rules
 */
app.get('/events', (_req, res) => {
    const events = Object.entries(CANONICAL_EVENTS).map(([id, event]) => ({
        id,
        name: event.name,
        category: event.category,
        rulesCount: event.rules.length,
        kalshiTickers: event.kalshiTickers,
        polymarketMapped: event.polymarketIds.length > 0,
        currentPrice: ruleEngine.getPrices().get(id)
    }));

    res.json({
        events,
        count: events.length
    });
});

/**
 * Get arb opportunities (alias for violations, formatted for UI)
 */
app.get('/arbs', (_req, res) => {
    const violations = recentViolations.filter(v => v.timestamp > Date.now() - 3600000);
    
    const matches = violations.map(v => ({
        id: `${v.eventA}|${v.eventB}|${v.timestamp}`,
        source: {
            platform: 'KALSHI',
            id: v.eventA,
            question: CANONICAL_EVENTS[v.eventA]?.name || v.eventA,
            yesPrice: v.priceA * 100,
            category: CANONICAL_EVENTS[v.eventA]?.category || 'OTHER'
        },
        target: {
            platform: 'POLYMARKET',
            id: v.eventB,
            question: CANONICAL_EVENTS[v.eventB]?.name || v.eventB,
            yesPrice: v.priceB * 100,
            category: CANONICAL_EVENTS[v.eventB]?.category || 'OTHER'
        },
        type: v.ruleType === 'mutually_exclusive' ? 'YES_ARB' : 'IMPLICATION',
        priceDiff: Math.abs(v.priceA - v.priceB) * 100,
        expectedProfit: v.profitPotential * 100,
        jaccardScore: undefined,
        firstSeenAt: new Date(v.timestamp).toISOString(),
        lastSeenAt: new Date(v.timestamp).toISOString(),
        status: 'ACTIVE',
        verified: true,
        ruleType: v.ruleType,
        expectedSum: v.expectedSum,
        actualSum: v.actualSum,
        discrepancy: v.discrepancy * 100
    }));

    res.json({
        matches,
        meta: {
            lastDailyScanAt: new Date().toISOString(),
            nextDailyScanAt: new Date(Date.now() + 3600000).toISOString(),
            totalMarkets: ruleEngine.getStats().eventsTracked,
            cachedAt: new Date().toISOString(),
            mode: 'rule-based'
        }
    });
});

/**
 * Get stats
 */
app.get('/stats', (_req, res) => {
    res.json({
        engine: ruleEngine.getStats(),
        kalshi: kalshiClient.getStats(),
        polymarket: polymarketSubgraph.getStats(),
        seriesCache: seriesCache.getStats(),
        recentViolations: recentViolations.length,
        recentWhales: recentWhales.length,
        lastPriceUpdate: lastPriceUpdate?.toISOString() ?? null
    });
});

// ==================== SERIES CACHE ENDPOINTS ====================

/**
 * Get series cache stats
 */
app.get('/series/stats', (_req, res) => {
    res.json(seriesCache.getStats());
});

/**
 * Get all categories with counts
 */
app.get('/series/categories', (_req, res) => {
    res.json({
        categories: seriesCache.getCategoryBreakdown(),
        total: seriesCache.getCategories().length
    });
});

/**
 * Get all tags with counts
 */
app.get('/series/tags', (req, res) => {
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    res.json({
        tags: seriesCache.getTagBreakdown(limit),
        total: seriesCache.getTags().length
    });
});

/**
 * Search series by text
 */
app.get('/series/search', (req, res) => {
    const query = String(req.query.q || '');
    const limit = req.query.limit ? Number(req.query.limit) : 50;

    if (!query) {
        return res.status(400).json({ error: 'Missing query parameter: q' });
    }

    const results = seriesCache.search(query, limit);
    res.json({
        results,
        count: results.length,
        query
    });
});

/**
 * Get series by category
 */
app.get('/series/category/:category', (req, res) => {
    const category = req.params.category;
    const series = seriesCache.getByCategory(category);
    
    res.json({
        category,
        series,
        count: series.length
    });
});

/**
 * Get series by tag
 */
app.get('/series/tag/:tag', (req, res) => {
    const tag = req.params.tag;
    const series = seriesCache.getByTag(tag);
    
    res.json({
        tag,
        series,
        count: series.length
    });
});

/**
 * Get a specific series by ticker
 */
app.get('/series/:ticker', (req, res) => {
    const ticker = req.params.ticker;
    const series = seriesCache.get(ticker);
    
    if (!series) {
        return res.status(404).json({ error: `Series not found: ${ticker}` });
    }

    res.json(series);
});

/**
 * Get all series (paginated)
 */
app.get('/series', (req, res) => {
    const page = req.query.page ? Number(req.query.page) : 1;
    const limit = req.query.limit ? Math.min(Number(req.query.limit), 500) : 100;
    const offset = (page - 1) * limit;

    const all = seriesCache.getAll();
    const paginated = all.slice(offset, offset + limit);

    res.json({
        series: paginated,
        pagination: {
            page,
            limit,
            total: all.length,
            totalPages: Math.ceil(all.length / limit)
        }
    });
});

/**
 * Force refresh the series cache
 */
app.post('/series/refresh', async (_req, res) => {
    try {
        await seriesCache.forceRefresh();
        res.json({ 
            status: 'ok', 
            stats: seriesCache.getStats(),
            timestamp: new Date().toISOString() 
        });
    } catch (error: any) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * Force a price refresh
 */
app.post('/refresh', async (_req, res) => {
    await refreshAllPrices();
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

/**
 * Start the server
 */
app.listen(PORT, async () => {
    console.log(`[Server] Rule-based Arb API listening on http://localhost:${PORT}`);
    
    // Initialize
    await initialize();

    // Start price refresh loop
    setInterval(() => {
        void refreshAllPrices();
    }, PRICE_REFRESH_INTERVAL_MS);

    // Start discovery loop (less frequent)
    setInterval(() => {
        void runDiscovery();
    }, DISCOVERY_INTERVAL_MS);

    console.log('\n[Server] READY - Monitoring for rule violations...\n');
});

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n[Server] Shutting down...');
    process.exit(0);
});

process.on('SIGTERM', () => {
    console.log('\n[Server] Shutting down...');
    process.exit(0);
});
