/**
 * Polymarket Subgraph Client
 * 
 * Fetches contract addresses and trade data from Polymarket's on-chain data
 * Uses the Polymarket CLOB API and subgraph for data
 */

import axios from 'axios';
import { CANONICAL_EVENTS } from '../config/canonicalEvents';
import { ruleEngine } from '../core/RuleEngine';

// Polymarket CLOB API (Polygon mainnet)
const CLOB_API = 'https://clob.polymarket.com';
const GAMMA_API = 'https://gamma-api.polymarket.com';

interface PolymarketMarket {
    id: string;
    question: string;
    conditionId: string;
    slug: string;
    outcomePrices: string;
    volume: string;
    liquidity: string;
    active: boolean;
}

interface PolymarketTrade {
    id: string;
    market: string;
    price: number;
    size: number;
    side: 'BUY' | 'SELL';
    timestamp: number;
}

export class PolymarketSubgraph {
    private marketCache: Map<string, PolymarketMarket> = new Map();
    private slugToConditionId: Map<string, string> = new Map();
    private lastTradeTimestamp: number = 0;

    /**
     * Initialize: Fetch all markets and build mappings
     */
    async initialize(): Promise<void> {
        console.log('[PolymarketSubgraph] Initializing...');
        
        try {
            // Fetch all active markets
            const markets = await this.fetchAllMarkets();
            console.log(`[PolymarketSubgraph] Fetched ${markets.length} markets`);

            // Build mappings
            for (const market of markets) {
                this.marketCache.set(market.conditionId, market);
                if (market.slug) {
                    this.slugToConditionId.set(market.slug.toLowerCase(), market.conditionId);
                }
            }

            // Map to canonical events
            await this.mapToCanonicalEvents();

            console.log(`[PolymarketSubgraph] Mapped ${this.slugToConditionId.size} slugs`);
        } catch (error: any) {
            console.error('[PolymarketSubgraph] Initialization error:', error.message);
        }
    }

    /**
     * Fetch all active markets from Polymarket
     */
    private async fetchAllMarkets(): Promise<PolymarketMarket[]> {
        const markets: PolymarketMarket[] = [];
        let offset = 0;
        const limit = 100;

        while (true) {
            try {
                const response = await axios.get(
                    `${GAMMA_API}/events?limit=${limit}&offset=${offset}&active=true&closed=false`,
                    { timeout: 15000 }
                );

                const events = response.data || [];
                if (events.length === 0) break;

                for (const event of events) {
                    const eventMarkets = event.markets || [event];
                    for (const m of eventMarkets) {
                        if (!m.conditionId) continue;
                        
                        markets.push({
                            id: m.id,
                            question: m.question || event.question || event.title || '',
                            conditionId: m.conditionId,
                            slug: m.slug || this.generateSlug(m.question || event.question || ''),
                            outcomePrices: m.outcomePrices || '[]',
                            volume: m.volume || '0',
                            liquidity: m.liquidity || '0',
                            active: true
                        });
                    }
                }

                offset += limit;
                
                // Rate limit
                await new Promise(r => setTimeout(r, 100));

                // Cap at 5000 markets
                if (offset >= 5000) break;

            } catch (error: any) {
                console.error('[PolymarketSubgraph] Fetch error:', error.message);
                break;
            }
        }

        return markets;
    }

    /**
     * Map fetched markets to canonical events
     */
    private async mapToCanonicalEvents(): Promise<void> {
        let mapped = 0;

        for (const [eventId, event] of Object.entries(CANONICAL_EVENTS)) {
            // Try to find matching market by slug
            for (const slug of event.polymarketSlugs) {
                const normalizedSlug = slug.toLowerCase();
                
                // Direct slug match
                if (this.slugToConditionId.has(normalizedSlug)) {
                    const conditionId = this.slugToConditionId.get(normalizedSlug)!;
                    ruleEngine.addPolymarketMapping(conditionId, eventId);
                    CANONICAL_EVENTS[eventId].polymarketIds.push(conditionId);
                    mapped++;
                    console.log(`[PolymarketSubgraph] Mapped: ${eventId} -> ${conditionId}`);
                    break;
                }

                // Fuzzy slug match
                for (const [cachedSlug, conditionId] of this.slugToConditionId) {
                    if (cachedSlug.includes(normalizedSlug) || normalizedSlug.includes(cachedSlug)) {
                        ruleEngine.addPolymarketMapping(conditionId, eventId);
                        CANONICAL_EVENTS[eventId].polymarketIds.push(conditionId);
                        mapped++;
                        console.log(`[PolymarketSubgraph] Fuzzy mapped: ${eventId} -> ${conditionId} (via ${cachedSlug})`);
                        break;
                    }
                }
            }

            // Try to find matching market by question text
            if (CANONICAL_EVENTS[eventId].polymarketIds.length === 0) {
                for (const market of this.marketCache.values()) {
                    const question = market.question.toLowerCase();
                    const eventName = event.name.toLowerCase();
                    
                    // Check if question contains key parts of event name
                    const keyWords = eventName.split(' ').filter(w => w.length > 3);
                    const matchCount = keyWords.filter(w => question.includes(w)).length;
                    
                    if (matchCount >= keyWords.length * 0.6) {
                        ruleEngine.addPolymarketMapping(market.conditionId, eventId);
                        CANONICAL_EVENTS[eventId].polymarketIds.push(market.conditionId);
                        mapped++;
                        console.log(`[PolymarketSubgraph] Text matched: ${eventId} -> ${market.conditionId}`);
                        break;
                    }
                }
            }
        }

        console.log(`[PolymarketSubgraph] Total mapped: ${mapped}/${Object.keys(CANONICAL_EVENTS).length}`);
    }

    /**
     * Get current prices for all mapped markets
     */
    async fetchPrices(): Promise<Map<string, number>> {
        const prices = new Map<string, number>();

        for (const market of this.marketCache.values()) {
            try {
                const pricesArray = JSON.parse(market.outcomePrices || '[]');
                if (pricesArray.length > 0) {
                    const yesPrice = parseFloat(pricesArray[0]) || 0.5;
                    prices.set(market.conditionId, yesPrice);
                }
            } catch {
                // Ignore parse errors
            }
        }

        return prices;
    }

    /**
     * Refresh prices from API
     */
    async refreshPrices(): Promise<void> {
        try {
            // Fetch updated market data
            const response = await axios.get(
                `${GAMMA_API}/events?limit=100&offset=0&active=true&closed=false`,
                { timeout: 15000 }
            );

            const events = response.data || [];
            for (const event of events) {
                const eventMarkets = event.markets || [event];
                for (const m of eventMarkets) {
                    if (!m.conditionId) continue;
                    
                    const existing = this.marketCache.get(m.conditionId);
                    if (existing) {
                        existing.outcomePrices = m.outcomePrices || existing.outcomePrices;
                    }

                    // Update rule engine
                    try {
                        const pricesArray = JSON.parse(m.outcomePrices || '[]');
                        if (pricesArray.length > 0) {
                            const yesPrice = parseFloat(pricesArray[0]) || 0.5;
                            await ruleEngine.updatePrice('POLYMARKET', m.conditionId, yesPrice);
                        }
                    } catch {
                        // Ignore
                    }
                }
            }
        } catch (error: any) {
            console.error('[PolymarketSubgraph] Refresh error:', error.message);
        }
    }

    /**
     * Generate slug from question
     */
    private generateSlug(question: string): string {
        return question
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, '')
            .replace(/\s+/g, '-')
            .slice(0, 100);
    }

    /**
     * Get market by condition ID
     */
    getMarket(conditionId: string): PolymarketMarket | undefined {
        return this.marketCache.get(conditionId);
    }

    /**
     * Get all cached markets
     */
    getAllMarkets(): PolymarketMarket[] {
        return Array.from(this.marketCache.values());
    }

    /**
     * Get stats
     */
    getStats() {
        return {
            marketsLoaded: this.marketCache.size,
            slugsMapped: this.slugToConditionId.size
        };
    }
}

export const polymarketSubgraph = new PolymarketSubgraph();
