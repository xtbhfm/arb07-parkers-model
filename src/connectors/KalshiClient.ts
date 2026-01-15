/**
 * Kalshi Client for Rule-Based Engine
 * 
 * Fetches market prices from Kalshi and feeds them to the rule engine.
 * Respects rate limits and caches aggressively.
 */

import axios from 'axios';
import { CANONICAL_EVENTS } from '../config/canonicalEvents';
import { ruleEngine, Trade } from '../core/RuleEngine';

const KALSHI_API = 'https://api.elections.kalshi.com/trade-api/v2';
const RATE_LIMIT_MS = 2000; // 30 req/min = 1 every 2 seconds

interface KalshiMarket {
    ticker: string;
    title: string;
    yes_bid: number;
    yes_ask: number;
    last_price: number;
    volume: number;
    open_interest: number;
}

export class KalshiClient {
    private lastRequestTime: number = 0;
    private marketCache: Map<string, KalshiMarket> = new Map();
    private tickerToEventId: Map<string, string> = new Map();

    constructor() {
        // Build ticker -> eventId mapping
        for (const [eventId, event] of Object.entries(CANONICAL_EVENTS)) {
            for (const ticker of event.kalshiTickers) {
                this.tickerToEventId.set(ticker.toUpperCase(), eventId);
            }
        }
        console.log(`[KalshiClient] Mapped ${this.tickerToEventId.size} tickers to ${Object.keys(CANONICAL_EVENTS).length} events`);
    }

    /**
     * Rate-limited request
     */
    private async rateLimitedRequest<T>(fn: () => Promise<T>): Promise<T> {
        const now = Date.now();
        const elapsed = now - this.lastRequestTime;
        
        if (elapsed < RATE_LIMIT_MS) {
            await new Promise(r => setTimeout(r, RATE_LIMIT_MS - elapsed));
        }
        
        this.lastRequestTime = Date.now();
        return fn();
    }

    /**
     * Fetch markets for the canonical events we care about
     */
    async fetchTargetedMarkets(): Promise<void> {
        console.log('[KalshiClient] Fetching targeted markets...');

        // Get unique tickers we need
        const targetTickers = new Set<string>();
        for (const event of Object.values(CANONICAL_EVENTS)) {
            for (const ticker of event.kalshiTickers) {
                targetTickers.add(ticker.toUpperCase());
            }
        }

        if (targetTickers.size === 0) {
            console.log('[KalshiClient] No target tickers configured');
            return;
        }

        // Fetch markets in batches
        let found = 0;
        for (const ticker of targetTickers) {
            try {
                const market = await this.fetchMarketByTicker(ticker);
                if (market) {
                    this.marketCache.set(ticker, market);
                    found++;

                    // Update rule engine with price
                    const price = (market.yes_bid + market.yes_ask) / 2 / 100; // Convert to 0-1
                    await ruleEngine.updatePrice('KALSHI', ticker, price);
                }
            } catch (error: any) {
                // Market may not exist
                if (!error.message?.includes('404')) {
                    console.error(`[KalshiClient] Error fetching ${ticker}:`, error.message);
                }
            }
        }

        console.log(`[KalshiClient] Found ${found}/${targetTickers.size} target markets`);
    }

    /**
     * Fetch a specific market by ticker
     */
    private async fetchMarketByTicker(ticker: string): Promise<KalshiMarket | null> {
        return this.rateLimitedRequest(async () => {
            try {
                const response = await axios.get(
                    `${KALSHI_API}/markets/${ticker}`,
                    { timeout: 10000 }
                );
                return response.data?.market || null;
            } catch (error: any) {
                if (error.response?.status === 404) {
                    return null;
                }
                throw error;
            }
        });
    }

    /**
     * Refresh prices for all cached markets
     */
    async refreshPrices(): Promise<void> {
        for (const [ticker, market] of this.marketCache) {
            try {
                const updated = await this.fetchMarketByTicker(ticker);
                if (updated) {
                    this.marketCache.set(ticker, updated);
                    
                    // Update rule engine
                    const price = (updated.yes_bid + updated.yes_ask) / 2 / 100;
                    await ruleEngine.updatePrice('KALSHI', ticker, price);
                }
            } catch (error: any) {
                console.error(`[KalshiClient] Refresh error for ${ticker}:`, error.message);
            }
        }
    }

    /**
     * Scan for markets matching our canonical events
     * This does a broader search to find tickers we might have missed
     */
    async discoverMarkets(): Promise<void> {
        console.log('[KalshiClient] Discovering markets...');

        try {
            // Fetch events
            const response = await this.rateLimitedRequest(() =>
                axios.get(`${KALSHI_API}/events?status=open&limit=100`, { timeout: 15000 })
            );

            const events = response.data?.events || [];
            console.log(`[KalshiClient] Found ${events.length} open events`);

            // Check each event's markets
            for (const event of events.slice(0, 50)) { // Limit to 50 to stay under rate limits
                try {
                    const marketsResponse = await this.rateLimitedRequest(() =>
                        axios.get(`${KALSHI_API}/markets?event_ticker=${event.event_ticker}&status=open`, { timeout: 15000 })
                    );

                    const markets = marketsResponse.data?.markets || [];
                    
                    for (const market of markets) {
                        const ticker = market.ticker?.toUpperCase();
                        if (!ticker) continue;

                        // Check if this ticker matches any canonical event
                        const eventId = this.findEventForTicker(ticker, market.title);
                        if (eventId) {
                            this.marketCache.set(ticker, market);
                            
                            const price = (market.yes_bid || market.yes_ask || market.last_price || 50) / 100;
                            await ruleEngine.updatePrice('KALSHI', ticker, price);
                            
                            console.log(`[KalshiClient] Discovered: ${ticker} -> ${eventId}`);
                        }
                    }
                } catch (error: any) {
                    // Continue on individual errors
                }
            }
        } catch (error: any) {
            console.error('[KalshiClient] Discovery error:', error.message);
        }
    }

    /**
     * Try to match a ticker to a canonical event
     */
    private findEventForTicker(ticker: string, title: string): string | null {
        // Direct mapping first
        if (this.tickerToEventId.has(ticker)) {
            return this.tickerToEventId.get(ticker)!;
        }

        // Fuzzy match on ticker
        for (const [mappedTicker, eventId] of this.tickerToEventId) {
            if (ticker.includes(mappedTicker) || mappedTicker.includes(ticker)) {
                return eventId;
            }
        }

        // Match by title keywords
        const titleLower = title.toLowerCase();
        for (const [eventId, event] of Object.entries(CANONICAL_EVENTS)) {
            const nameLower = event.name.toLowerCase();
            const keywords = nameLower.split(' ').filter(w => w.length > 3);
            const matchCount = keywords.filter(w => titleLower.includes(w)).length;
            
            if (matchCount >= keywords.length * 0.5) {
                // Add to mapping for future
                this.tickerToEventId.set(ticker, eventId);
                return eventId;
            }
        }

        return null;
    }

    /**
     * Get cached market
     */
    getMarket(ticker: string): KalshiMarket | undefined {
        return this.marketCache.get(ticker.toUpperCase());
    }

    /**
     * Get all cached markets
     */
    getAllMarkets(): Map<string, KalshiMarket> {
        return new Map(this.marketCache);
    }

    /**
     * Get stats
     */
    getStats() {
        return {
            marketsLoaded: this.marketCache.size,
            tickersMapped: this.tickerToEventId.size
        };
    }
}

export const kalshiClient = new KalshiClient();
