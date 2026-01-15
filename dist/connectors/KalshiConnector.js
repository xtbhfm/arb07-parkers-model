"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.KalshiConnector = void 0;
const axios_1 = __importDefault(require("axios"));
const stopwords_1 = require("../constants/stopwords");
const rateLimiter_1 = require("../utils/rateLimiter");
const errorRecovery_1 = require("../utils/errorRecovery");
const metrics_1 = require("../utils/metrics");
const MIN_LIQUIDITY = 500; // $500 minimum liquidity
const PRICE_RESOLVED_HIGH = 99; // Skip if >99%
const PRICE_RESOLVED_LOW = 1; // Skip if <1%
const MIN_TIME_TO_EXPIRY = 86400; // 24 hours minimum
class KalshiConnector {
    // Production API for public market data
    apiUrl = 'https://api.elections.kalshi.com/trade-api/v2';
    cache = [];
    cacheTime = 0;
    cacheMaxAge = 300_000; // 5 minutes
    async fetchMarkets() {
        // Check circuit breaker
        if (errorRecovery_1.CIRCUIT_BREAKERS.kalshi.isOpen()) {
            console.warn('[Kalshi] Circuit breaker OPEN, returning cached data');
            return this.cache;
        }
        try {
            const startTime = Date.now();
            const markets = await (0, errorRecovery_1.retryWithBackoff)(() => this.doFetch(), 3, 3000);
            // Record metrics
            metrics_1.metrics.trackApiLatency('kalshi', Date.now() - startTime);
            errorRecovery_1.CIRCUIT_BREAKERS.kalshi.recordSuccess();
            // Update cache
            this.cache = markets;
            this.cacheTime = Date.now();
            return markets;
        }
        catch (error) {
            errorRecovery_1.CIRCUIT_BREAKERS.kalshi.recordError(error);
            // Return cached data if available
            if (this.cache.length > 0 && Date.now() - this.cacheTime < this.cacheMaxAge) {
                console.warn('[Kalshi] Using cached data due to error');
                return this.cache;
            }
            throw error;
        }
    }
    async fetchWithRetry(url, params) {
        await rateLimiter_1.RATE_LIMITERS.kalshi.acquire();
        try {
            const response = await axios_1.default.get(url, {
                params,
                timeout: 15000
            });
            return response;
        }
        catch (error) {
            if (error.response?.status === 429) {
                metrics_1.metrics.trackRateLimitHit('kalshi');
                await rateLimiter_1.RATE_LIMITERS.kalshi.handleRateLimitError();
                return axios_1.default.get(url, { params, timeout: 15000 });
            }
            throw error;
        }
    }
    /**
     * Fetch events first, then get markets per event to avoid parlay-heavy /markets endpoint
     */
    async doFetch() {
        const markets = [];
        const seen = new Set();
        let filteredReasons = { resolved: 0, liquidity: 0, expired: 0, tooSoon: 0, noMarkets: 0 };
        console.log(`[Kalshi] Fetching events and markets...`);
        const now = Date.now() / 1000;
        const minExpiry = now + MIN_TIME_TO_EXPIRY;
        // Step 1: Fetch all open events
        const events = await this.fetchEvents();
        console.log(`[Kalshi] Found ${events.length} events`);
        // Step 2: For each event, fetch its markets
        let eventCount = 0;
        const maxEvents = 100; // Limit to avoid too many API calls
        for (const event of events) {
            if (eventCount >= maxEvents)
                break;
            eventCount++;
            try {
                const eventMarkets = await this.fetchMarketsForEvent(event.event_ticker);
                if (eventMarkets.length === 0) {
                    filteredReasons.noMarkets++;
                    continue;
                }
                for (const m of eventMarkets) {
                    // Skip duplicates
                    if (seen.has(m.ticker))
                        continue;
                    seen.add(m.ticker);
                    // Skip parlays (should be rare with this approach)
                    if (m.mve_selected_legs && m.mve_selected_legs.length > 0) {
                        continue;
                    }
                    // Calculate YES price (0-100 scale, Kalshi uses cents)
                    const yesPrice = m.yes_bid || m.yes_ask || m.last_price || 50;
                    // FILTER: Price resolved (>99 or <1)
                    if (yesPrice >= PRICE_RESOLVED_HIGH || yesPrice <= PRICE_RESOLVED_LOW) {
                        filteredReasons.resolved++;
                        continue;
                    }
                    // Get liquidity (Kalshi returns in cents, convert to dollars)
                    const liquidity = parseFloat(m.liquidity || '0') / 100;
                    const volume = parseFloat(m.volume || '0');
                    // FILTER: Minimum liquidity ($500)
                    if (liquidity < MIN_LIQUIDITY && volume < MIN_LIQUIDITY) {
                        filteredReasons.liquidity++;
                        continue;
                    }
                    // FILTER: Already expired or expiring too soon
                    const expiryTs = new Date(m.expiration_time).getTime() / 1000;
                    if (expiryTs < now) {
                        filteredReasons.expired++;
                        continue;
                    }
                    if (expiryTs < minExpiry) {
                        filteredReasons.tooSoon++;
                        continue;
                    }
                    const canonical = {
                        platform: 'KALSHI',
                        id: m.ticker,
                        question: m.title || '',
                        description: m.rules_primary || null,
                        expiryTs: expiryTs,
                        yesPrice: yesPrice,
                        volume: volume,
                        liquidity: liquidity,
                        keywords: (0, stopwords_1.extractKeywords)(m.title || '')
                    };
                    markets.push(canonical);
                }
            }
            catch (error) {
                console.error(`[Kalshi] Error fetching markets for ${event.event_ticker}:`, error.message);
            }
        }
        console.log(`[Kalshi] Processed ${eventCount} events | Filtered: resolved=${filteredReasons.resolved}, liquidity=${filteredReasons.liquidity}, expired=${filteredReasons.expired}, tooSoon=${filteredReasons.tooSoon}`);
        console.log(`[Kalshi] Active markets: ${markets.length}`);
        return markets;
    }
    /**
     * Fetch all open events
     */
    async fetchEvents() {
        const events = [];
        let cursor;
        let pageCount = 0;
        const maxPages = 10;
        do {
            const params = { status: 'open', limit: 100 };
            if (cursor)
                params.cursor = cursor;
            const response = await this.fetchWithRetry(`${this.apiUrl}/events`, params);
            const pageEvents = response?.data?.events || [];
            cursor = response?.data?.cursor;
            events.push(...pageEvents);
            pageCount++;
            if (pageCount >= maxPages)
                break;
            await new Promise(r => setTimeout(r, 50));
        } while (cursor);
        return events;
    }
    /**
     * Fetch markets for a specific event
     */
    async fetchMarketsForEvent(eventTicker) {
        const response = await this.fetchWithRetry(`${this.apiUrl}/markets`, {
            event_ticker: eventTicker,
            status: 'open'
        });
        return response?.data?.markets || [];
    }
}
exports.KalshiConnector = KalshiConnector;
