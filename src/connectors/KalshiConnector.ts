import axios from 'axios';
import { CanonicalMarket } from '../models/CanonicalMarket';
import { extractKeywords } from '../constants/stopwords';
import { getKalshiCategory, UnifiedCategory } from '../constants/categories';
import { RATE_LIMITERS } from '../utils/rateLimiter';
import { CIRCUIT_BREAKERS, retryWithBackoff } from '../utils/errorRecovery';
import { metrics } from '../utils/metrics';
import { redis } from '../utils/redis';
import { promises as fs } from 'fs';
import path from 'path';

const MIN_LIQUIDITY = 500;         // $500 minimum liquidity
const PRICE_RESOLVED_HIGH = 99;    // Skip if >99%
const PRICE_RESOLVED_LOW = 1;      // Skip if <1%
const MIN_TIME_TO_EXPIRY = 86400;  // 24 hours minimum
const MAX_EVENTS = Number(process.env.KALSHI_MAX_EVENTS || 100);
const MAX_PAGES = Number(process.env.KALSHI_MAX_PAGES || 10);
const PAGES_PER_REFRESH = Number(process.env.KALSHI_PAGES_PER_REFRESH || 2);
const EVENT_CACHE_TTL_HOURS = Number(process.env.KALSHI_EVENT_CACHE_TTL_HOURS || 24);
const USE_INCREMENTAL = process.env.KALSHI_INCREMENTAL !== 'false';
const USE_LOCAL_CACHE = process.env.KALSHI_LOCAL_CACHE === 'true';
const LOCAL_CACHE_DIR = process.env.KALSHI_LOCAL_CACHE_DIR || '.kalshi-cache';
const EVENT_CACHE_FILE = path.join(process.cwd(), LOCAL_CACHE_DIR, 'events.json');
const CURSOR_FILE = path.join(process.cwd(), LOCAL_CACHE_DIR, 'cursor.txt');
const CATEGORY_FILTER = (process.env.KALSHI_CATEGORIES || '')
    .split(',')
    .map(value => value.trim().toUpperCase())
    .filter(Boolean) as UnifiedCategory[];

interface KalshiEvent {
    event_ticker: string;
    title: string;
    category: string;
}

export class KalshiConnector {
    // Production API for public market data
    private apiUrl = 'https://api.elections.kalshi.com/trade-api/v2';
    private cache: CanonicalMarket[] = [];
    private cacheTime: number = 0;
    private readonly cacheMaxAge = 300_000; // 5 minutes

    async fetchMarkets(): Promise<CanonicalMarket[]> {
        // Check circuit breaker
        if (CIRCUIT_BREAKERS.kalshi.isOpen()) {
            console.warn('[Kalshi] Circuit breaker OPEN, returning cached data');
            return this.cache;
        }

        try {
            const startTime = Date.now();
            const markets = await retryWithBackoff(() => this.doFetch(), 3, 3000);

            // Record metrics
            metrics.trackApiLatency('kalshi', Date.now() - startTime);
            CIRCUIT_BREAKERS.kalshi.recordSuccess();

            // Update cache
            this.cache = markets;
            this.cacheTime = Date.now();

            return markets;
        } catch (error: any) {
            CIRCUIT_BREAKERS.kalshi.recordError(error);

            // Return cached data if available
            if (this.cache.length > 0 && Date.now() - this.cacheTime < this.cacheMaxAge) {
                console.warn('[Kalshi] Using cached data due to error');
                return this.cache;
            }

            throw error;
        }
    }

    private async fetchWithRetry(url: string, params: any): Promise<any> {
        await RATE_LIMITERS.kalshi.acquire();

        try {
            if (process.env.KALSHI_LOG_REQUESTS === 'true') {
                const query = new URLSearchParams(params || {}).toString();
                const fullUrl = query ? `${url}?${query}` : url;
                console.log(`[Kalshi][Request] ${fullUrl}`);
                console.log(`[Kalshi][Readable] ${this.describeRequest(url, params)}`);
            }
            const response = await axios.get(url, {
                params,
                timeout: 15000
            });
            return response;
        } catch (error: any) {
            if (error.response?.status === 429) {
                metrics.trackRateLimitHit('kalshi');
                await RATE_LIMITERS.kalshi.handleRateLimitError();
                return axios.get(url, { params, timeout: 15000 });
            }
            throw error;
        }
    }

    /**
     * Fetch events first, then get markets per event to avoid parlay-heavy /markets endpoint
     */
    private async doFetch(): Promise<CanonicalMarket[]> {
        const markets: CanonicalMarket[] = [];
        const seen = new Set<string>();
        let filteredReasons = { resolved: 0, liquidity: 0, expired: 0, tooSoon: 0, noMarkets: 0 };

        console.log(`[Kalshi] Fetching events and markets...`);

        const now = Date.now() / 1000;
        const minExpiry = now + MIN_TIME_TO_EXPIRY;

        // Step 1: Fetch open events (incremental by default)
        const events = USE_INCREMENTAL
            ? await this.fetchEventsIncremental()
            : await this.fetchEvents();
        console.log(`[Kalshi] Found ${events.length} events`);

        // Step 2: For each event, fetch its markets
        let eventCount = 0;
        const maxEvents = MAX_EVENTS; // Limit to avoid too many API calls

        for (const event of events) {
            if (eventCount >= maxEvents) break;
            eventCount++;

            try {
                const eventMarkets = await this.fetchMarketsForEvent(event.event_ticker);

                if (eventMarkets.length === 0) {
                    filteredReasons.noMarkets++;
                    continue;
                }

                for (const m of eventMarkets) {
                    // Skip duplicates
                    if (seen.has(m.ticker)) continue;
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

                    const category = getKalshiCategory(event.event_ticker);

                    if (CATEGORY_FILTER.length > 0 && !CATEGORY_FILTER.includes(category)) {
                        continue;
                    }

                    const canonical: CanonicalMarket = {
                        platform: 'KALSHI',
                        id: m.ticker,
                        question: m.title || '',
                        description: m.rules_primary || null,
                        expiryTs: expiryTs,
                        yesPrice: yesPrice,
                        volume: volume,
                        liquidity: liquidity,
                        keywords: extractKeywords(m.title || ''),
                        category: category
                    };

                    markets.push(canonical);
                }
            } catch (error: any) {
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
    private async fetchEvents(): Promise<KalshiEvent[]> {
        const events: KalshiEvent[] = [];
        let cursor: string | undefined;
        let pageCount = 0;
        const maxPages = MAX_PAGES;

        do {
            const params: any = { status: 'open', limit: 100 };
            if (cursor) params.cursor = cursor;

            const response = await this.fetchWithRetry(`${this.apiUrl}/events`, params);
            const pageEvents = response?.data?.events || [];
            cursor = response?.data?.cursor;

            events.push(...pageEvents);

            pageCount++;
            if (pageCount >= maxPages) break;
            await new Promise(r => setTimeout(r, 50));

        } while (cursor);

        return events;
    }

    /**
     * Incremental event fetch to avoid rate limit spikes.
     * Stores cursor in Redis and advances a few pages per refresh.
     */
    private async fetchEventsIncremental(): Promise<KalshiEvent[]> {
        const events: KalshiEvent[] = [];
        const cursorKey = 'kalshi:events:cursor';
        const cacheKey = 'kalshi:events:cache';

        let cursor = USE_LOCAL_CACHE
            ? await this.readLocalCursor()
            : await redis.get(cursorKey);
        let pageCount = 0;

        while (pageCount < PAGES_PER_REFRESH) {
            const params: any = { status: 'open', limit: 100 };
            if (cursor) params.cursor = cursor;

            const response = await this.fetchWithRetry(`${this.apiUrl}/events`, params);
            const pageEvents = response?.data?.events || [];
            const nextCursor = response?.data?.cursor;

            events.push(...pageEvents);
            cursor = nextCursor;
            pageCount++;

            if (!cursor) {
                break;
            }
            await new Promise(r => setTimeout(r, 50));
        }

        if (USE_LOCAL_CACHE) {
            await this.writeLocalCursor(cursor || '');
        } else {
            if (!cursor) {
                await redis.del(cursorKey);
            } else {
                await redis.set(cursorKey, cursor);
            }
        }

        if (events.length > 0) {
            if (USE_LOCAL_CACHE) {
                await this.writeLocalEvents(events);
            } else {
                await redis.setex(cacheKey, EVENT_CACHE_TTL_HOURS * 3600, JSON.stringify(events));
            }
        } else {
            const cached = USE_LOCAL_CACHE
                ? await this.readLocalEvents()
                : await redis.get(cacheKey);
            if (cached) {
                try {
                    return typeof cached === 'string'
                        ? (JSON.parse(cached) as KalshiEvent[])
                        : cached;
                } catch {
                    // ignore cache parsing errors
                }
            }
        }

        return events;
    }

    private async ensureLocalCacheDir(): Promise<void> {
        await fs.mkdir(path.join(process.cwd(), LOCAL_CACHE_DIR), { recursive: true });
    }

    private async readLocalCursor(): Promise<string | null> {
        try {
            const data = await fs.readFile(CURSOR_FILE, 'utf-8');
            return data.trim() || null;
        } catch {
            return null;
        }
    }

    private async writeLocalCursor(cursor: string): Promise<void> {
        try {
            await this.ensureLocalCacheDir();
            if (!cursor) {
                await fs.rm(CURSOR_FILE, { force: true });
                return;
            }
            await fs.writeFile(CURSOR_FILE, cursor, 'utf-8');
        } catch {
            // ignore local cache errors
        }
    }

    private async readLocalEvents(): Promise<KalshiEvent[] | null> {
        try {
            const stat = await fs.stat(EVENT_CACHE_FILE);
            const ageHours = (Date.now() - stat.mtimeMs) / 36e5;
            if (ageHours > EVENT_CACHE_TTL_HOURS) {
                return null;
            }
            const data = await fs.readFile(EVENT_CACHE_FILE, 'utf-8');
            return JSON.parse(data) as KalshiEvent[];
        } catch {
            return null;
        }
    }

    private async writeLocalEvents(events: KalshiEvent[]): Promise<void> {
        try {
            await this.ensureLocalCacheDir();
            await fs.writeFile(EVENT_CACHE_FILE, JSON.stringify(events), 'utf-8');
        } catch {
            // ignore local cache errors
        }
    }

    /**
     * Fetch markets for a specific event
     */
    private async fetchMarketsForEvent(eventTicker: string): Promise<any[]> {
        const response = await this.fetchWithRetry(`${this.apiUrl}/markets`, {
            event_ticker: eventTicker,
            status: 'open'
        });
        return response?.data?.markets || [];
    }

    private describeRequest(url: string, params: Record<string, any> = {}): string {
        const endpoint = url.replace(this.apiUrl, '');

        if (endpoint.startsWith('/events')) {
            const limit = params.limit ? `page size ${params.limit}` : 'default page size';
            const cursor = params.cursor ? `cursor=${params.cursor}` : 'first page';
            const status = params.status ? `status=${params.status}` : 'status=any';
            return `Fetch events (${status}, ${limit}, ${cursor})`;
        }

        if (endpoint.startsWith('/markets')) {
            const status = params.status ? `status=${params.status}` : 'status=any';
            const eventTicker = params.event_ticker
                ? `event ${params.event_ticker}`
                : 'all events';
            return `Fetch markets (${status}, ${eventTicker})`;
        }

        return `Fetch ${endpoint || url}`;
    }
}
