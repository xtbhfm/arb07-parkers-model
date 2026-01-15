#!/usr/bin/env npx ts-node
/**
 * KALSHI DATA CACHE SCRIPT
 * 
 * Downloads and caches all Kalshi prediction market data locally:
 * - Series (~8,000 items)
 * - Events (~20,000 items)
 * - Markets (~50,000 items)
 * 
 * Features:
 * - Progress tracking with ETA
 * - Resume capability (saves cursor on interrupt)
 * - Rate limit handling (30 req/min)
 * - Incremental updates (skips fresh data)
 * 
 * Usage:
 *   npx ts-node src/scripts/cacheKalshiData.ts [options]
 * 
 * Options:
 *   --force         Re-fetch all data even if fresh
 *   --active-only   Only fetch non-expired events/markets (saves ~50% storage)
 *   --series-only   Only fetch series
 *   --events-only   Only fetch events
 *   --markets-only  Only fetch markets
 *   --reset         Clear all cached data and state
 */

import * as fs from 'fs';
import * as path from 'path';
import { ProgressTracker, RateLimiter, Spinner } from '../cache/ProgressTracker';
import { CacheState } from '../cache/CacheState';

// Configuration
const KALSHI_API = 'https://api.elections.kalshi.com/trade-api/v2';
const DATA_DIR = path.join(__dirname, '../../data');
const RATE_LIMIT = 30; // requests per minute

// Page sizes vary by endpoint (Kalshi API limits)
const PAGE_SIZES = {
    series: 10000,  // Series supports large limits
    events: 200,    // Events max is ~200
    markets: 1000   // Markets supports 1000
};

// File paths with platform prefix (will be updated based on --active-only)
let FILES = {
    series: path.join(DATA_DIR, 'kalshi-series.json'),
    events: path.join(DATA_DIR, 'kalshi-events.json'),
    markets: path.join(DATA_DIR, 'kalshi-markets.json')
};

// Parse command line arguments
const args = process.argv.slice(2);
const options = {
    force: args.includes('--force'),
    seriesOnly: args.includes('--series-only'),
    eventsOnly: args.includes('--events-only'),
    marketsOnly: args.includes('--markets-only'),
    reset: args.includes('--reset'),
    activeOnly: args.includes('--active-only')  // Only fetch non-expired data
};

// Determine what to fetch
const shouldFetch = {
    series: !options.eventsOnly && !options.marketsOnly,
    events: !options.seriesOnly && !options.marketsOnly,
    markets: !options.seriesOnly && !options.eventsOnly
};

// Types
interface KalshiSeries {
    ticker: string;
    title: string;
    category: string;
    tags: string[] | null;
    frequency: string;
    [key: string]: any;
}

interface KalshiEvent {
    event_ticker: string;
    series_ticker: string;
    title: string;
    category: string;
    status: string;
    [key: string]: any;
}

interface KalshiMarket {
    ticker: string;
    event_ticker: string;
    title: string;
    status: string;
    yes_bid: number;
    yes_ask: number;
    [key: string]: any;
}

interface CacheFile<T> {
    metadata: {
        platform: 'kalshi';
        dataType: string;
        fetchedAt: string;
        count: number;
        version: number;
    };
    data: T[];
}

// Initialize
const state = new CacheState();
const rateLimiter = new RateLimiter(RATE_LIMIT);
const progress = new ProgressTracker();

/**
 * Fetch data from Kalshi API
 */
async function fetchFromAPI<T>(
    endpoint: string,
    params: Record<string, string | number> = {}
): Promise<{ data: T[]; cursor: string | null }> {
    const url = new URL(`${KALSHI_API}${endpoint}`);
    
    for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, String(value));
    }

    const response = await rateLimiter.execute(() =>
        fetch(url.toString(), {
            headers: { 'Accept': 'application/json' },
            signal: AbortSignal.timeout(30000)
        })
    );

    if (!response.ok) {
        throw new Error(`API error: ${response.status} ${response.statusText}`);
    }

    const json = await response.json();
    
    // Handle different response structures
    const data = json.series || json.events || json.markets || [];
    const cursor = json.cursor || null;

    return { data, cursor };
}

/**
 * Save data to file
 */
function saveToFile<T>(
    filePath: string,
    dataType: string,
    data: T[]
): void {
    const cacheFile: CacheFile<T> = {
        metadata: {
            platform: 'kalshi',
            dataType,
            fetchedAt: new Date().toISOString(),
            count: data.length,
            version: 1
        },
        data
    };

    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(cacheFile, null, 2));

    const sizeKB = (fs.statSync(filePath).size / 1024).toFixed(1);
    console.log(`  Saved: ${filePath} (${sizeKB} KB)`);
}

/**
 * Load existing data from file
 */
function loadFromFile<T>(filePath: string): T[] {
    try {
        if (fs.existsSync(filePath)) {
            const raw = fs.readFileSync(filePath, 'utf-8');
            const data: CacheFile<T> = JSON.parse(raw);
            return data.data || [];
        }
    } catch (error: any) {
        console.warn(`  Warning: Could not load ${filePath}: ${error.message}`);
    }
    return [];
}

/**
 * Fetch all series
 */
async function fetchSeries(): Promise<void> {
    console.log('\n' + '═'.repeat(50));
    console.log('  FETCHING SERIES');
    console.log('═'.repeat(50));

    if (!options.force && !state.needsFetch('series')) {
        const data = state.get('series');
        console.log(`  ✓ Already cached (${data.count.toLocaleString()} series, fetched ${data.fetchedAt})`);
        return;
    }

    const spinner = new Spinner();
    spinner.start('Fetching series from Kalshi API...');

    try {
        const { data } = await fetchFromAPI<KalshiSeries>('/series', { limit: 10000 });
        spinner.stop(`✓ Fetched ${data.length.toLocaleString()} series`);

        saveToFile(FILES.series, 'series', data);
        state.markComplete('series', data.length);

    } catch (error: any) {
        spinner.stop(`✗ Error: ${error.message}`);
        throw error;
    }
}

/**
 * Fetch all events with pagination
 */
async function fetchEvents(): Promise<void> {
    console.log('\n' + '═'.repeat(50));
    console.log('  FETCHING EVENTS');
    console.log('═'.repeat(50));

    if (!options.force && !state.needsFetch('events')) {
        const data = state.get('events');
        console.log(`  ✓ Already cached (${data.count.toLocaleString()} events, fetched ${data.fetchedAt})`);
        return;
    }

    // Check for resume
    let allEvents: KalshiEvent[] = [];
    let cursor = state.getCursor('events');
    let pages = state.get('events').pages;

    if (state.canResume('events')) {
        console.log(`  Resuming from page ${pages + 1}...`);
        allEvents = loadFromFile<KalshiEvent>(FILES.events);
    }

    // First, get total count estimate
    const spinner = new Spinner();
    spinner.start('Counting events...');
    
    try {
        const initial = await fetchFromAPI<KalshiEvent>('/events', { limit: 1 });
        // Estimate total based on typical Kalshi data
        const estimatedTotal = options.activeOnly ? 8000 : 25000; // Active-only is much smaller
        spinner.stop(`✓ Estimated ~${estimatedTotal.toLocaleString()} events${options.activeOnly ? ' (active only)' : ''}`);

        progress.start('Events', estimatedTotal);

        // Fetch all pages
        let hasMore = true;
        const pageSize = PAGE_SIZES.events;
        
        while (hasMore) {
            const params: Record<string, string | number> = { limit: pageSize };
            if (cursor) params.cursor = cursor;
            if (options.activeOnly) params.status = 'open';  // Only active events

            const { data, cursor: nextCursor } = await fetchFromAPI<KalshiEvent>('/events', params);
            
            allEvents.push(...data);
            pages++;
            cursor = nextCursor;
            hasMore = nextCursor !== null && data.length === pageSize;

            progress.update(allEvents.length);

            // Save progress for resume
            state.updateProgress('events', allEvents.length, cursor, pages);

            // Also save data incrementally
            if (pages % 5 === 0) {
                saveToFile(FILES.events, 'events', allEvents);
            }
        }

        progress.complete();
        saveToFile(FILES.events, 'events', allEvents);
        state.markComplete('events', allEvents.length);

    } catch (error: any) {
        console.error(`\n  ✗ Error on page ${pages + 1}: ${error.message}`);
        console.log('  Progress saved. Run again to resume.');
        saveToFile(FILES.events, 'events', allEvents);
        throw error;
    }
}

/**
 * Fetch all markets with pagination
 */
async function fetchMarkets(): Promise<void> {
    console.log('\n' + '═'.repeat(50));
    console.log('  FETCHING MARKETS');
    console.log('═'.repeat(50));

    if (!options.force && !state.needsFetch('markets')) {
        const data = state.get('markets');
        console.log(`  ✓ Already cached (${data.count.toLocaleString()} markets, fetched ${data.fetchedAt})`);
        return;
    }

    // Check for resume
    let allMarkets: KalshiMarket[] = [];
    let cursor = state.getCursor('markets');
    let pages = state.get('markets').pages;

    if (state.canResume('markets')) {
        console.log(`  Resuming from page ${pages + 1}...`);
        allMarkets = loadFromFile<KalshiMarket>(FILES.markets);
    }

    // Estimate total
    const spinner = new Spinner();
    spinner.start('Counting markets...');
    
    try {
        const estimatedTotal = options.activeOnly ? 65000 : 130000; // Active-only is roughly half
        spinner.stop(`✓ Estimated ~${estimatedTotal.toLocaleString()} markets${options.activeOnly ? ' (active only)' : ''}`);

        progress.start('Markets', estimatedTotal);

        // Fetch all pages
        let hasMore = true;
        const pageSize = PAGE_SIZES.markets;
        
        while (hasMore) {
            const params: Record<string, string | number> = { limit: pageSize };
            if (cursor) params.cursor = cursor;
            if (options.activeOnly) params.status = 'open';  // Only active markets

            const { data, cursor: nextCursor } = await fetchFromAPI<KalshiMarket>('/markets', params);
            
            allMarkets.push(...data);
            pages++;
            cursor = nextCursor;
            hasMore = nextCursor !== null && data.length === pageSize;

            progress.update(allMarkets.length);

            // Save progress for resume
            state.updateProgress('markets', allMarkets.length, cursor, pages);

            // Save data incrementally
            if (pages % 5 === 0) {
                saveToFile(FILES.markets, 'markets', allMarkets);
            }
        }

        progress.complete();
        saveToFile(FILES.markets, 'markets', allMarkets);
        state.markComplete('markets', allMarkets.length);

    } catch (error: any) {
        console.error(`\n  ✗ Error on page ${pages + 1}: ${error.message}`);
        console.log('  Progress saved. Run again to resume.');
        saveToFile(FILES.markets, 'markets', allMarkets);
        throw error;
    }
}

/**
 * Main function
 */
async function main(): Promise<void> {
    // Update file names for active-only mode
    if (options.activeOnly) {
        FILES = {
            series: path.join(DATA_DIR, 'kalshi-series.json'),  // Series doesn't change
            events: path.join(DATA_DIR, 'kalshi-events-active.json'),
            markets: path.join(DATA_DIR, 'kalshi-markets-active.json')
        };
    }

    const modeStr = options.activeOnly ? 'ACTIVE ONLY (non-expired)' : 'ALL DATA';
    
    console.log('\n' + '╔' + '═'.repeat(58) + '╗');
    console.log('║' + '  KALSHI DATA CACHE SCRIPT'.padEnd(58) + '║');
    console.log('║' + `  Platform: kalshi`.padEnd(58) + '║');
    console.log('║' + `  Mode: ${modeStr}`.padEnd(58) + '║');
    console.log('║' + `  Files: data/kalshi-*.json`.padEnd(58) + '║');
    console.log('╚' + '═'.repeat(58) + '╝');

    // Handle reset
    if (options.reset) {
        console.log('\n  Resetting all cached data...');
        state.resetAll();
        for (const file of Object.values(FILES)) {
            if (fs.existsSync(file)) {
                fs.unlinkSync(file);
                console.log(`  Deleted: ${file}`);
            }
        }
        console.log('  ✓ Reset complete\n');
        return;
    }

    // Show current state
    console.log('\n  Current State:');
    console.log('  ' + '-'.repeat(40));
    console.log(state.getSummary().split('\n').map(l => '  ' + l).join('\n'));
    console.log();

    // Show options
    if (options.force) {
        console.log('  Options: --force (re-fetching all data)');
    }

    const startTime = Date.now();

    try {
        // Fetch data
        if (shouldFetch.series) await fetchSeries();
        if (shouldFetch.events) await fetchEvents();
        if (shouldFetch.markets) await fetchMarkets();

        // Summary
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        
        console.log('\n' + '═'.repeat(50));
        console.log('  COMPLETE');
        console.log('═'.repeat(50));
        console.log(`  Total time: ${elapsed}s`);
        console.log();
        console.log('  Files created:');
        
        for (const [type, file] of Object.entries(FILES)) {
            if (fs.existsSync(file)) {
                const size = (fs.statSync(file).size / 1024 / 1024).toFixed(2);
                const data = state.get(type as 'series' | 'events' | 'markets');
                console.log(`    ${file}`);
                console.log(`      ${data.count.toLocaleString()} items, ${size} MB`);
            }
        }
        console.log();

    } catch (error: any) {
        console.error('\n  ✗ Cache incomplete. Run again to resume.\n');
        process.exit(1);
    }
}

// Handle Ctrl+C gracefully
process.on('SIGINT', () => {
    console.log('\n\n  Interrupted! Progress saved. Run again to resume.\n');
    process.exit(0);
});

// Run
main().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
});
