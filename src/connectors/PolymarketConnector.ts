import axios from 'axios';
import { CanonicalMarket } from '../models/CanonicalMarket';
import { extractKeywords } from '../constants/stopwords';
import { getPolyCategory, UnifiedCategory } from '../constants/categories';
import { RATE_LIMITERS } from '../utils/rateLimiter';
import { CIRCUIT_BREAKERS, retryWithBackoff } from '../utils/errorRecovery';
import { metrics } from '../utils/metrics';

const MIN_LIQUIDITY = 500;         // $500 minimum liquidity
const PRICE_RESOLVED_HIGH = 99;    // Skip if >99%
const PRICE_RESOLVED_LOW = 1;      // Skip if <1%
const MIN_TIME_TO_EXPIRY = 86400;  // 24 hours minimum
const MAX_EVENTS = Number(process.env.POLY_MAX_EVENTS || 2000);
const PAGE_LIMIT = Number(process.env.POLY_PAGE_LIMIT || 100);
const CATEGORY_FILTER = (process.env.POLY_CATEGORIES || '')
    .split(',')
    .map(value => value.trim().toUpperCase())
    .filter(value => value && !['ALL', '*', 'ANY', 'NONE'].includes(value)) as UnifiedCategory[];

export class PolymarketConnector {
    private apiUrl = 'https://gamma-api.polymarket.com';
    private cache: CanonicalMarket[] = [];
    private cacheTime: number = 0;
    private readonly cacheMaxAge = 300_000; // 5 minutes

    async fetchMarkets(): Promise<CanonicalMarket[]> {
        // Check circuit breaker
        if (CIRCUIT_BREAKERS.polymarket.isOpen()) {
            console.warn('[Polymarket] Circuit breaker OPEN, returning cached data');
            return this.cache;
        }

        try {
            const startTime = Date.now();
            const markets = await retryWithBackoff(() => this.doFetch(), 3, 2000);

            // Record metrics
            metrics.trackApiLatency('polymarket', Date.now() - startTime);
            CIRCUIT_BREAKERS.polymarket.recordSuccess();

            // Update cache
            this.cache = markets;
            this.cacheTime = Date.now();

            return markets;
        } catch (error: any) {
            CIRCUIT_BREAKERS.polymarket.recordError(error);

            // Return cached data if available
            if (this.cache.length > 0 && Date.now() - this.cacheTime < this.cacheMaxAge) {
                console.warn('[Polymarket] Using cached data due to error');
                return this.cache;
            }

            throw error;
        }
    }

    private async doFetch(): Promise<CanonicalMarket[]> {
        const markets: CanonicalMarket[] = [];
        let offset = 0;
        const limit = PAGE_LIMIT;
        const maxEvents = MAX_EVENTS;
        let rawCount = 0;
        let filteredReasons = { resolved: 0, liquidity: 0, expired: 0, tooSoon: 0 };

        console.log(`[Polymarket] Fetching active markets...`);

        const now = Date.now() / 1000;
        const minExpiry = now + MIN_TIME_TO_EXPIRY;

        while (offset < maxEvents) {
            // Rate limiting
            await RATE_LIMITERS.polymarket.acquire();

            const response = await axios.get(
                `${this.apiUrl}/events?limit=${limit}&offset=${offset}&active=true&closed=false`
            );
            const events = response.data || [];

            if (events.length === 0) break;

            for (const event of events) {
                const eventMarkets = event.markets || [event];

                for (const m of eventMarkets) {
                    rawCount++;

                    // Calculate YES price (0-100 scale)
                    let yesPrice = 50;
                    try {
                        const prices = JSON.parse(m.outcomePrices || '[]');
                        yesPrice = parseFloat(prices[0] || '0.5') * 100;
                    } catch { yesPrice = 50; }

                    // FILTER: Price resolved (>99 or <1)
                    if (yesPrice >= PRICE_RESOLVED_HIGH || yesPrice <= PRICE_RESOLVED_LOW) {
                        filteredReasons.resolved++;
                        continue;
                    }

                    // Get liquidity
                    const liquidity = parseFloat(m.liquidity || m.liquidityNum || '0');
                    const volume = parseFloat(m.volume || m.volumeNum || '0');

                    // FILTER: Minimum liquidity ($500)
                    if (liquidity < MIN_LIQUIDITY && volume < MIN_LIQUIDITY) {
                        filteredReasons.liquidity++;
                        continue;
                    }

                    // FILTER: Already expired
                    const expiryTs = new Date(m.endDate || event.endDate).getTime() / 1000;
                    if (expiryTs < now) {
                        filteredReasons.expired++;
                        continue;
                    }

                    // FILTER: Expiring too soon (within 24h)
                    if (expiryTs < minExpiry) {
                        filteredReasons.tooSoon++;
                        continue;
                    }

                    const question = m.question || event.question || event.title || '';

                    const category = getPolyCategory(event.category || '', event.tags || []);

                    if (CATEGORY_FILTER.length > 0 && !CATEGORY_FILTER.includes(category)) {
                        continue;
                    }

                    const canonical: CanonicalMarket = {
                        platform: 'POLYMARKET',
                        id: m.id || event.id,
                        question: question,
                        description: m.description || event.description || null,
                        expiryTs: expiryTs,
                        yesPrice: yesPrice,
                        volume: volume,
                        liquidity: liquidity,
                        keywords: extractKeywords(question),
                        category: category
                    };

                    markets.push(canonical);
                }
            }

            offset += limit;
            await new Promise(r => setTimeout(r, 50)); // Small delay between pages
        }

        console.log(`[Polymarket] Raw: ${rawCount} | Filtered: resolved=${filteredReasons.resolved}, liquidity=${filteredReasons.liquidity}, expired=${filteredReasons.expired}, tooSoon=${filteredReasons.tooSoon}`);
        console.log(`[Polymarket] Active markets: ${markets.length}`);

        return markets;
    }
}
