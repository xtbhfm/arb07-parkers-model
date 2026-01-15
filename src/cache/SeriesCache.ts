/**
 * KALSHI SERIES CACHE
 * 
 * Caches all Kalshi series data locally to avoid repeated API calls.
 * - Stores ~8,000 series in a JSON file (~6.6 MB)
 * - Loads into memory on startup for O(1) lookups
 * - Auto-refreshes when cache is >24 hours old
 * - Zero cost, zero external dependencies
 */

import fs from 'fs';
import path from 'path';

const CACHE_DIR = path.join(__dirname, '../../data');
const CACHE_FILE = path.join(CACHE_DIR, 'kalshi-series.json');
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

const KALSHI_API_BASE = 'https://api.elections.kalshi.com/trade-api/v2';

export interface KalshiSeries {
    ticker: string;
    title: string;
    category: string;
    tags: string[] | null;
    frequency: string;
    fee_type: string;
    fee_multiplier: number;
    settlement_sources: string;
    contract_url: string;
    contract_terms_url: string;
    additional_prohibitions: string | null;
}

interface CacheMetadata {
    fetchedAt: string;
    count: number;
    version: number;
}

interface CacheData {
    metadata: CacheMetadata;
    series: KalshiSeries[];
}

class SeriesCache {
    private series: Map<string, KalshiSeries> = new Map();
    private byCategory: Map<string, KalshiSeries[]> = new Map();
    private byTag: Map<string, KalshiSeries[]> = new Map();
    private metadata: CacheMetadata | null = null;
    private initialized = false;

    /**
     * Initialize the cache - load from file or fetch fresh
     */
    async initialize(): Promise<void> {
        if (this.initialized) return;

        console.log('[SeriesCache] Initializing...');

        // Try loading from file first
        if (this.loadFromFile()) {
            console.log(`[SeriesCache] Loaded ${this.series.size} series from cache`);
            console.log(`[SeriesCache] Cache age: ${this.getCacheAge()}`);
            this.initialized = true;
            return;
        }

        // Otherwise fetch fresh
        await this.refresh();
        this.initialized = true;
    }

    /**
     * Load series from cached file
     */
    private loadFromFile(): boolean {
        try {
            if (!fs.existsSync(CACHE_FILE)) {
                console.log('[SeriesCache] No cache file found');
                return false;
            }

            const stats = fs.statSync(CACHE_FILE);
            const age = Date.now() - stats.mtimeMs;

            if (age > CACHE_MAX_AGE_MS) {
                console.log('[SeriesCache] Cache expired, will refresh');
                return false;
            }

            const raw = fs.readFileSync(CACHE_FILE, 'utf-8');
            const data: CacheData = JSON.parse(raw);

            this.metadata = data.metadata;
            this.buildIndexes(data.series);

            return true;
        } catch (error: any) {
            console.error('[SeriesCache] Error loading cache:', error.message);
            return false;
        }
    }

    /**
     * Fetch fresh series data from Kalshi API
     */
    async refresh(): Promise<void> {
        console.log('[SeriesCache] Fetching series from Kalshi API...');

        try {
            const response = await fetch(`${KALSHI_API_BASE}/series?limit=10000`);
            
            if (!response.ok) {
                throw new Error(`API returned ${response.status}: ${response.statusText}`);
            }

            const data = await response.json();
            const seriesList: KalshiSeries[] = data.series || [];

            // Build cache data with metadata
            const cacheData: CacheData = {
                metadata: {
                    fetchedAt: new Date().toISOString(),
                    count: seriesList.length,
                    version: 1
                },
                series: seriesList
            };

            // Ensure directory exists
            fs.mkdirSync(CACHE_DIR, { recursive: true });

            // Save to file
            fs.writeFileSync(CACHE_FILE, JSON.stringify(cacheData, null, 2));
            
            const fileSizeKB = (fs.statSync(CACHE_FILE).size / 1024).toFixed(1);
            console.log(`[SeriesCache] Cached ${seriesList.length} series (${fileSizeKB} KB)`);

            this.metadata = cacheData.metadata;
            this.buildIndexes(seriesList);
        } catch (error: any) {
            console.error('[SeriesCache] Failed to fetch series:', error.message);
            throw error;
        }
    }

    /**
     * Build in-memory indexes for fast lookups
     */
    private buildIndexes(seriesList: KalshiSeries[]): void {
        this.series.clear();
        this.byCategory.clear();
        this.byTag.clear();

        for (const s of seriesList) {
            // Primary index by ticker
            this.series.set(s.ticker, s);

            // Index by category
            const category = s.category || 'Unknown';
            if (!this.byCategory.has(category)) {
                this.byCategory.set(category, []);
            }
            this.byCategory.get(category)!.push(s);

            // Index by tag
            if (s.tags && Array.isArray(s.tags)) {
                for (const tag of s.tags) {
                    if (!this.byTag.has(tag)) {
                        this.byTag.set(tag, []);
                    }
                    this.byTag.get(tag)!.push(s);
                }
            }
        }

        console.log(`[SeriesCache] Indexed: ${this.series.size} series, ${this.byCategory.size} categories, ${this.byTag.size} tags`);
    }

    // ==================== LOOKUP METHODS ====================

    /**
     * Get a series by ticker
     */
    get(ticker: string): KalshiSeries | undefined {
        return this.series.get(ticker);
    }

    /**
     * Check if a series exists
     */
    has(ticker: string): boolean {
        return this.series.has(ticker);
    }

    /**
     * Get all series in a category
     */
    getByCategory(category: string): KalshiSeries[] {
        return this.byCategory.get(category) || [];
    }

    /**
     * Get all series with a specific tag
     */
    getByTag(tag: string): KalshiSeries[] {
        return this.byTag.get(tag) || [];
    }

    /**
     * Get all available categories
     */
    getCategories(): string[] {
        return [...this.byCategory.keys()].sort();
    }

    /**
     * Get all available tags
     */
    getTags(): string[] {
        return [...this.byTag.keys()].sort();
    }

    /**
     * Search series by text (ticker or title)
     */
    search(query: string, limit = 50): KalshiSeries[] {
        const q = query.toLowerCase();
        const results: KalshiSeries[] = [];

        for (const s of this.series.values()) {
            if (
                s.ticker.toLowerCase().includes(q) ||
                s.title.toLowerCase().includes(q)
            ) {
                results.push(s);
                if (results.length >= limit) break;
            }
        }

        return results;
    }

    /**
     * Get all series
     */
    getAll(): KalshiSeries[] {
        return [...this.series.values()];
    }

    /**
     * Get total count
     */
    get size(): number {
        return this.series.size;
    }

    /**
     * Get cache statistics
     */
    getStats(): {
        seriesCount: number;
        categoryCount: number;
        tagCount: number;
        cacheAge: string;
        fetchedAt: string | null;
        fileSizeKB: number | null;
    } {
        let fileSizeKB: number | null = null;
        try {
            if (fs.existsSync(CACHE_FILE)) {
                fileSizeKB = Math.round(fs.statSync(CACHE_FILE).size / 1024);
            }
        } catch {}

        return {
            seriesCount: this.series.size,
            categoryCount: this.byCategory.size,
            tagCount: this.byTag.size,
            cacheAge: this.getCacheAge(),
            fetchedAt: this.metadata?.fetchedAt ?? null,
            fileSizeKB
        };
    }

    /**
     * Get human-readable cache age
     */
    private getCacheAge(): string {
        if (!this.metadata?.fetchedAt) return 'unknown';

        const ageMs = Date.now() - new Date(this.metadata.fetchedAt).getTime();
        const hours = Math.floor(ageMs / (1000 * 60 * 60));
        const minutes = Math.floor((ageMs % (1000 * 60 * 60)) / (1000 * 60));

        if (hours > 0) {
            return `${hours}h ${minutes}m`;
        }
        return `${minutes}m`;
    }

    /**
     * Force refresh the cache (bypasses age check)
     */
    async forceRefresh(): Promise<void> {
        console.log('[SeriesCache] Force refreshing...');
        await this.refresh();
    }

    /**
     * Get category breakdown with counts
     */
    getCategoryBreakdown(): Array<{ category: string; count: number }> {
        return [...this.byCategory.entries()]
            .map(([category, series]) => ({ category, count: series.length }))
            .sort((a, b) => b.count - a.count);
    }

    /**
     * Get tag breakdown with counts
     */
    getTagBreakdown(limit = 50): Array<{ tag: string; count: number }> {
        return [...this.byTag.entries()]
            .map(([tag, series]) => ({ tag, count: series.length }))
            .sort((a, b) => b.count - a.count)
            .slice(0, limit);
    }

    /**
     * Find series matching multiple criteria
     */
    find(options: {
        category?: string;
        tag?: string;
        titleContains?: string;
        tickerContains?: string;
    }): KalshiSeries[] {
        let results = this.getAll();

        if (options.category) {
            results = results.filter(s => s.category === options.category);
        }

        if (options.tag) {
            const tag = options.tag;
            results = results.filter(s => s.tags?.includes(tag));
        }

        if (options.titleContains) {
            const q = options.titleContains.toLowerCase();
            results = results.filter(s => s.title.toLowerCase().includes(q));
        }

        if (options.tickerContains) {
            const q = options.tickerContains.toLowerCase();
            results = results.filter(s => s.ticker.toLowerCase().includes(q));
        }

        return results;
    }
}

// Export singleton instance
export const seriesCache = new SeriesCache();
