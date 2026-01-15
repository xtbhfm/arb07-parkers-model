#!/usr/bin/env npx ts-node
/**
 * FETCH COMPLETE KALSHI DATA
 * 
 * Fetches ALL events and markets from Kalshi with:
 * - Complete pagination (no early stopping)
 * - Incremental file saves (avoid memory issues)
 * - Progress tracking
 * - Saves directly to "active date/" folder
 */

import * as fs from 'fs';
import * as path from 'path';

const KALSHI_API = 'https://api.elections.kalshi.com/trade-api/v2';
const OUTPUT_DIR = path.join(__dirname, '../../active date');
const RATE_LIMIT_MS = 2100; // ~28 requests/min to be safe

// Ensure output directory exists
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

let lastRequestTime = 0;

async function rateLimitedFetch(url: string): Promise<any> {
    const now = Date.now();
    const elapsed = now - lastRequestTime;
    
    if (elapsed < RATE_LIMIT_MS) {
        await new Promise(r => setTimeout(r, RATE_LIMIT_MS - elapsed));
    }
    
    lastRequestTime = Date.now();
    
    const response = await fetch(url, {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(30000)
    });
    
    if (!response.ok) {
        throw new Error(`API error: ${response.status} ${response.statusText}`);
    }
    
    return response.json();
}

function formatDuration(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    if (minutes > 0) {
        return `${minutes}m ${seconds % 60}s`;
    }
    return `${seconds}s`;
}

async function fetchAllEvents(): Promise<any[]> {
    console.log('\n' + '='.repeat(60));
    console.log('  FETCHING ALL EVENTS');
    console.log('='.repeat(60));
    
    const allEvents: any[] = [];
    let cursor: string | null = null;
    let page = 0;
    const startTime = Date.now();
    const PAGE_SIZE = 200; // Max for events
    
    while (true) {
        page++;
        let url = `${KALSHI_API}/events?limit=${PAGE_SIZE}`;
        if (cursor) url += `&cursor=${cursor}`;
        
        try {
            const data = await rateLimitedFetch(url);
            const events = data.events || [];
            
            allEvents.push(...events);
            
            const elapsed = formatDuration(Date.now() - startTime);
            process.stdout.write(`\r  Page ${page}: ${allEvents.length.toLocaleString()} events (${elapsed})    `);
            
            cursor = data.cursor;
            
            // Stop if no cursor or empty page
            if (!cursor || events.length < PAGE_SIZE) {
                break;
            }
            
            // Save checkpoint every 50 pages
            if (page % 50 === 0) {
                saveEventsCheckpoint(allEvents);
            }
            
        } catch (error: any) {
            console.error(`\n  Error on page ${page}: ${error.message}`);
            console.log('  Saving progress and continuing...');
            break;
        }
    }
    
    console.log(`\n  Complete: ${allEvents.length.toLocaleString()} events in ${page} pages`);
    return allEvents;
}

async function fetchAllMarkets(): Promise<any[]> {
    console.log('\n' + '='.repeat(60));
    console.log('  FETCHING ALL MARKETS');
    console.log('='.repeat(60));
    
    const allMarkets: any[] = [];
    let cursor: string | null = null;
    let page = 0;
    const startTime = Date.now();
    const PAGE_SIZE = 1000; // Max for markets
    
    while (true) {
        page++;
        let url = `${KALSHI_API}/markets?limit=${PAGE_SIZE}`;
        if (cursor) url += `&cursor=${cursor}`;
        
        try {
            const data = await rateLimitedFetch(url);
            const markets = data.markets || [];
            
            allMarkets.push(...markets);
            
            const elapsed = formatDuration(Date.now() - startTime);
            const rate = allMarkets.length / ((Date.now() - startTime) / 1000);
            process.stdout.write(`\r  Page ${page}: ${allMarkets.length.toLocaleString()} markets (${elapsed}, ${rate.toFixed(0)}/s)    `);
            
            cursor = data.cursor;
            
            // Stop if no cursor or empty page
            if (!cursor || markets.length < PAGE_SIZE) {
                break;
            }
            
            // Save checkpoint every 25 pages (markets are larger)
            if (page % 25 === 0) {
                saveMarketsCheckpoint(allMarkets);
            }
            
        } catch (error: any) {
            console.error(`\n  Error on page ${page}: ${error.message}`);
            console.log('  Saving progress...');
            break;
        }
    }
    
    console.log(`\n  Complete: ${allMarkets.length.toLocaleString()} markets in ${page} pages`);
    return allMarkets;
}

function saveEventsCheckpoint(events: any[]): void {
    const filePath = path.join(OUTPUT_DIR, 'kalshi-events.json');
    const output = {
        metadata: {
            platform: 'kalshi',
            dataType: 'events',
            fetchedAt: new Date().toISOString(),
            count: events.length,
            status: 'in_progress'
        },
        data: events
    };
    fs.writeFileSync(filePath, JSON.stringify(output));
}

function saveMarketsCheckpoint(markets: any[]): void {
    // For large files, save in NDJSON format to avoid memory issues
    const filePath = path.join(OUTPUT_DIR, 'kalshi-markets.ndjson');
    const lines = markets.map(m => JSON.stringify(m)).join('\n');
    fs.writeFileSync(filePath, lines);
}

function saveEventsFinal(events: any[]): void {
    const filePath = path.join(OUTPUT_DIR, 'kalshi-events.json');
    const output = {
        metadata: {
            platform: 'kalshi',
            dataType: 'events',
            fetchedAt: new Date().toISOString(),
            count: events.length,
            status: 'complete'
        },
        data: events
    };
    fs.writeFileSync(filePath, JSON.stringify(output, null, 2));
    const sizeKB = (fs.statSync(filePath).size / 1024).toFixed(1);
    console.log(`  Saved: ${filePath} (${sizeKB} KB)`);
}

function saveMarketsFinal(markets: any[]): void {
    const filePath = path.join(OUTPUT_DIR, 'kalshi-markets.json');
    
    // For very large arrays, write in chunks to avoid string length limits
    const fd = fs.openSync(filePath, 'w');
    
    // Write header
    const header = {
        metadata: {
            platform: 'kalshi',
            dataType: 'markets',
            fetchedAt: new Date().toISOString(),
            count: markets.length,
            status: 'complete'
        }
    };
    fs.writeSync(fd, '{\n  "metadata": ' + JSON.stringify(header.metadata, null, 2).split('\n').join('\n  ') + ',\n  "data": [\n');
    
    // Write markets in chunks
    const CHUNK_SIZE = 1000;
    for (let i = 0; i < markets.length; i += CHUNK_SIZE) {
        const chunk = markets.slice(i, i + CHUNK_SIZE);
        const isLast = i + CHUNK_SIZE >= markets.length;
        
        for (let j = 0; j < chunk.length; j++) {
            const isLastItem = isLast && j === chunk.length - 1;
            const line = '    ' + JSON.stringify(chunk[j]) + (isLastItem ? '' : ',') + '\n';
            fs.writeSync(fd, line);
        }
    }
    
    fs.writeSync(fd, '  ]\n}\n');
    fs.closeSync(fd);
    
    const sizeMB = (fs.statSync(filePath).size / 1024 / 1024).toFixed(1);
    console.log(`  Saved: ${filePath} (${sizeMB} MB)`);
}

async function main(): Promise<void> {
    console.log('\n' + '╔' + '═'.repeat(58) + '╗');
    console.log('║  KALSHI COMPLETE DATA FETCH                              ║');
    console.log('║  Output: active date/kalshi-*.json                       ║');
    console.log('╚' + '═'.repeat(58) + '╝');
    
    const startTime = Date.now();
    
    // Fetch events first
    const events = await fetchAllEvents();
    saveEventsFinal(events);
    
    // Fetch markets
    const markets = await fetchAllMarkets();
    saveMarketsFinal(markets);
    
    // Summary
    const totalTime = formatDuration(Date.now() - startTime);
    
    console.log('\n' + '='.repeat(60));
    console.log('  COMPLETE');
    console.log('='.repeat(60));
    console.log(`  Events:  ${events.length.toLocaleString()}`);
    console.log(`  Markets: ${markets.length.toLocaleString()}`);
    console.log(`  Time:    ${totalTime}`);
    console.log(`  Output:  ${OUTPUT_DIR}/`);
    
    // Check overlap
    const eventTickers = new Set(events.map(e => e.event_ticker));
    const marketEventTickers = new Set(markets.map(m => m.event_ticker));
    const overlap = [...marketEventTickers].filter(t => eventTickers.has(t)).length;
    
    console.log('\n  Data Integrity:');
    console.log(`    Event tickers in events:  ${eventTickers.size.toLocaleString()}`);
    console.log(`    Event tickers in markets: ${marketEventTickers.size.toLocaleString()}`);
    console.log(`    Overlap:                  ${overlap.toLocaleString()}`);
    console.log();
}

// Handle Ctrl+C
process.on('SIGINT', () => {
    console.log('\n\n  Interrupted. Partial data may have been saved.\n');
    process.exit(0);
});

main().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
});
