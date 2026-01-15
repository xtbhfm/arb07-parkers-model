/**
 * Filter Kalshi data to create active-only datasets.
 * Uses true streaming (input AND output) to handle 500MB+ files.
 * 
 * Usage: npx ts-node src/scripts/filterActiveData.ts
 */

import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import { isExpired, getCurrentDateISO } from '../utils/currentDate';

const DATA_DIR = path.join(__dirname, '../../data');
const ACTIVE_DIR = path.join(__dirname, '../../active');

interface Market {
    ticker: string;
    event_ticker: string;
    expiration_time?: string;
}

interface Event {
    event_ticker: string;
}

function log(message: string) {
    console.log(`[${new Date().toISOString()}] ${message}`);
}

/**
 * Stream-parse a large JSON array file and call handler for each object.
 * Memory efficient - buffers only one object at a time.
 */
async function streamJsonArray(
    filePath: string,
    onItem: (item: unknown) => void
): Promise<number> {
    const fileStream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity,
    });

    let buffer = '';
    let depth = 0;
    let inString = false;
    let escape = false;
    let count = 0;

    for await (const line of rl) {
        for (const char of line) {
            if (escape) {
                buffer += char;
                escape = false;
                continue;
            }

            if (char === '\\' && inString) {
                buffer += char;
                escape = true;
                continue;
            }

            if (char === '"') {
                inString = !inString;
                buffer += char;
                continue;
            }

            if (inString) {
                buffer += char;
                continue;
            }

            if (char === '{') {
                depth++;
                buffer += char;
            } else if (char === '}') {
                depth--;
                buffer += char;
                if (depth === 0 && buffer.trim()) {
                    try {
                        const parsed = JSON.parse(buffer);
                        onItem(parsed);
                        count++;
                    } catch {
                        // Skip invalid JSON
                    }
                    buffer = '';
                }
            } else if (depth > 0) {
                buffer += char;
            }
        }

        if (depth > 0) {
            buffer += '\n';
        }
    }

    return count;
}

async function main() {
    log('=== Kalshi Active Data Filter (Full Streaming) ===');
    log(`Current date: ${getCurrentDateISO()}`);

    // Ensure active directory exists
    if (!fs.existsSync(ACTIVE_DIR)) {
        fs.mkdirSync(ACTIVE_DIR, { recursive: true });
    }

    // --- PASS 1: Stream markets, write active ones, collect event tickers ---
    log('PASS 1: Streaming markets and writing active ones...');
    const marketsPath = path.join(DATA_DIR, 'kalshi-markets.json');
    const activeMarketsPath = path.join(ACTIVE_DIR, 'kalshi-markets-active.json');

    const activeEventTickers = new Set<string>();
    let totalMarkets = 0;
    let activeMarkets = 0;
    let mveRemoved = 0;
    let expiredRemoved = 0;
    let isFirst = true;

    // Open write stream for markets
    const marketsWriteStream = fs.createWriteStream(activeMarketsPath);
    marketsWriteStream.write('[\n');

    await streamJsonArray(marketsPath, (item) => {
        const market = item as Market;
        totalMarkets++;

        if (totalMarkets % 25000 === 0) {
            log(`  Processed ${totalMarkets.toLocaleString()} markets...`);
        }

        // Remove MVE markets
        if (market.ticker?.startsWith('KXMVE') || market.event_ticker?.startsWith('KXMVE')) {
            mveRemoved++;
            return;
        }

        // Remove expired markets
        if (market.expiration_time && isExpired(market.expiration_time)) {
            expiredRemoved++;
            return;
        }

        // Write this market
        if (!isFirst) {
            marketsWriteStream.write(',\n');
        }
        isFirst = false;
        marketsWriteStream.write(JSON.stringify(market));
        activeMarkets++;

        if (market.event_ticker) {
            activeEventTickers.add(market.event_ticker);
        }
    });

    marketsWriteStream.write('\n]');
    marketsWriteStream.end();

    // Wait for write to complete
    await new Promise<void>((resolve, reject) => {
        marketsWriteStream.on('finish', resolve);
        marketsWriteStream.on('error', reject);
    });

    log(`Total markets: ${totalMarkets.toLocaleString()}`);
    log(`Removed ${mveRemoved.toLocaleString()} MVE markets`);
    log(`Removed ${expiredRemoved.toLocaleString()} expired markets`);
    log(`Active markets: ${activeMarkets.toLocaleString()}`);
    log(`Unique event tickers: ${activeEventTickers.size.toLocaleString()}`);

    // --- PASS 2: Stream events, write only those with active markets ---
    log('PASS 2: Streaming events and writing active ones...');
    const eventsPath = path.join(DATA_DIR, 'kalshi-events.json');
    const activeEventsPath = path.join(ACTIVE_DIR, 'kalshi-events-active.json');

    let totalEvents = 0;
    let activeEventsCount = 0;
    isFirst = true;

    // Open write stream for events
    const eventsWriteStream = fs.createWriteStream(activeEventsPath);
    eventsWriteStream.write('[\n');

    await streamJsonArray(eventsPath, (item) => {
        const event = item as Event;
        totalEvents++;

        if (activeEventTickers.has(event.event_ticker)) {
            if (!isFirst) {
                eventsWriteStream.write(',\n');
            }
            isFirst = false;
            eventsWriteStream.write(JSON.stringify(event));
            activeEventsCount++;
        }
    });

    eventsWriteStream.write('\n]');
    eventsWriteStream.end();

    // Wait for write to complete
    await new Promise<void>((resolve, reject) => {
        eventsWriteStream.on('finish', resolve);
        eventsWriteStream.on('error', reject);
    });

    log(`Total events: ${totalEvents.toLocaleString()}`);
    log(`Active events: ${activeEventsCount.toLocaleString()}`);

    // --- Step 3: Copy series ---
    log('PASS 3: Copying series...');
    const seriesPath = path.join(DATA_DIR, 'kalshi-series.json');
    const seriesDestPath = path.join(ACTIVE_DIR, 'kalshi-series.json');
    fs.copyFileSync(seriesPath, seriesDestPath);
    log('Series copied');

    // --- Summary ---
    log('');
    log('=== Summary ===');
    log(`| Data    | Original | Active | Reduction |`);
    log(`|---------|----------|--------|-----------|`);
    log(`| Markets | ${totalMarkets.toLocaleString().padStart(8)} | ${activeMarkets.toLocaleString().padStart(6)} | ${((1 - activeMarkets / totalMarkets) * 100).toFixed(1)}% |`);
    log(`| Events  | ${totalEvents.toLocaleString().padStart(8)} | ${activeEventsCount.toLocaleString().padStart(6)} | ${((1 - activeEventsCount / totalEvents) * 100).toFixed(1)}% |`);
    log('');
    log('Output files:');
    log(`  - ${activeMarketsPath}`);
    log(`  - ${activeEventsPath}`);
    log(`  - ${seriesDestPath}`);
    log('');
    log('Done!');
}

main().catch((err) => {
    console.error('Error:', err);
    process.exit(1);
});
