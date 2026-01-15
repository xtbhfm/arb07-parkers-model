/**
 * Rule-Based Arbitrage Engine
 * 
 * This is the CORE of the system.
 * - Maps trades to canonical events
 * - Applies mathematical rules
 * - Flags violations instantly
 * - Detects whale activity
 */

import {
    CANONICAL_EVENTS,
    RuleViolation,
    RuleType,
    buildLookupMaps,
    getAllRules
} from '../config/canonicalEvents';

export interface Trade {
    platform: 'KALSHI' | 'POLYMARKET';
    marketId: string;
    price: number;      // 0-1 scale (probability)
    size: number;       // USD
    timestamp: number;  // Unix ms
    side?: 'BUY' | 'SELL';
}

export interface PriceUpdate {
    eventId: string;
    platform: 'KALSHI' | 'POLYMARKET';
    price: number;
    timestamp: number;
}

export interface WhaleEvent {
    eventId: string;
    platform: 'KALSHI' | 'POLYMARKET';
    size: number;
    price: number;
    priceChange: number;
    timestamp: number;
    laggingMarkets: Array<{
        eventId: string;
        currentPrice: number;
        expectedPrice: number;
        discrepancy: number;
    }>;
}

interface RecentTrade {
    price: number;
    size: number;
    timestamp: number;
    platform: 'KALSHI' | 'POLYMARKET';
}

const WHALE_SIZE_THRESHOLD = 10000;        // $10k = whale
const WHALE_VOLUME_THRESHOLD = 5000;       // $5k in recent trades
const WHALE_PRICE_MOVE_THRESHOLD = 0.05;   // 5% price move
const ARB_THRESHOLD = 0.02;                // 2% discrepancy = arb
const TRADE_HISTORY_WINDOW_MS = 60_000;    // Keep 60s of trades

export class RuleEngine {
    private prices: Map<string, number> = new Map();
    private pricesByPlatform: Map<string, Map<string, number>> = new Map();
    private recentTrades: Map<string, RecentTrade[]> = new Map();
    private violations: RuleViolation[] = [];
    private whaleEvents: WhaleEvent[] = [];
    
    private kalshiToCanonical: Map<string, string>;
    private polymarketToCanonical: Map<string, string>;
    private slugToCanonical: Map<string, string>;
    private rules: Array<{ eventA: string; eventB: string; type: RuleType }>;

    // Callbacks for real-time notifications
    public onViolation?: (violation: RuleViolation) => void;
    public onWhale?: (whale: WhaleEvent) => void;
    public onPriceUpdate?: (update: PriceUpdate) => void;

    constructor() {
        const lookups = buildLookupMaps();
        this.kalshiToCanonical = lookups.kalshiToCanonical;
        this.polymarketToCanonical = lookups.polymarketToCanonical;
        this.slugToCanonical = lookups.slugToCanonical;
        this.rules = getAllRules();

        this.pricesByPlatform.set('KALSHI', new Map());
        this.pricesByPlatform.set('POLYMARKET', new Map());

        console.log(`[RuleEngine] Loaded ${Object.keys(CANONICAL_EVENTS).length} canonical events`);
        console.log(`[RuleEngine] Loaded ${this.rules.length} rules`);
        console.log(`[RuleEngine] Kalshi mappings: ${this.kalshiToCanonical.size}`);
        console.log(`[RuleEngine] Polymarket mappings: ${this.polymarketToCanonical.size + this.slugToCanonical.size}`);
    }

    /**
     * Main entry point: Process a trade
     */
    async processTrade(trade: Trade): Promise<void> {
        // 1. Map to canonical event
        const eventId = this.findCanonicalEvent(trade.platform, trade.marketId);
        if (!eventId) {
            return; // Unknown market, skip
        }

        // 2. Get old price
        const oldPrice = this.prices.get(eventId);

        // 3. Update prices
        this.prices.set(eventId, trade.price);
        this.pricesByPlatform.get(trade.platform)!.set(eventId, trade.price);

        // 4. Record trade for whale detection
        this.recordTrade(eventId, trade);

        // 5. Notify price update
        if (this.onPriceUpdate) {
            this.onPriceUpdate({
                eventId,
                platform: trade.platform,
                price: trade.price,
                timestamp: trade.timestamp
            });
        }

        // 6. Check rules if price changed
        if (oldPrice !== trade.price) {
            await this.checkRulesForEvent(eventId);
        }

        // 7. Check for whale
        if (this.isWhaleTrade(eventId, trade.size, trade.price, oldPrice)) {
            await this.handleWhale(eventId, trade, oldPrice);
        }
    }

    /**
     * Update price directly (for polling-based updates)
     */
    async updatePrice(platform: 'KALSHI' | 'POLYMARKET', marketId: string, price: number): Promise<void> {
        const eventId = this.findCanonicalEvent(platform, marketId);
        if (!eventId) return;

        const oldPrice = this.prices.get(eventId);
        this.prices.set(eventId, price);
        this.pricesByPlatform.get(platform)!.set(eventId, price);

        if (this.onPriceUpdate) {
            this.onPriceUpdate({
                eventId,
                platform,
                price,
                timestamp: Date.now()
            });
        }

        if (oldPrice !== price) {
            await this.checkRulesForEvent(eventId);
        }
    }

    /**
     * Find canonical event ID from platform-specific market ID
     */
    private findCanonicalEvent(platform: 'KALSHI' | 'POLYMARKET', marketId: string): string | null {
        if (platform === 'KALSHI') {
            // Try exact match first
            const upper = marketId.toUpperCase();
            if (this.kalshiToCanonical.has(upper)) {
                return this.kalshiToCanonical.get(upper)!;
            }
            // Try partial match (Kalshi tickers can have suffixes)
            for (const [ticker, eventId] of this.kalshiToCanonical) {
                if (upper.includes(ticker) || ticker.includes(upper)) {
                    return eventId;
                }
            }
        } else {
            // Polymarket: try ID first, then slug
            const lower = marketId.toLowerCase();
            if (this.polymarketToCanonical.has(lower)) {
                return this.polymarketToCanonical.get(lower)!;
            }
            if (this.slugToCanonical.has(lower)) {
                return this.slugToCanonical.get(lower)!;
            }
            // Try partial slug match
            for (const [slug, eventId] of this.slugToCanonical) {
                if (lower.includes(slug) || slug.includes(lower)) {
                    return eventId;
                }
            }
        }
        return null;
    }

    /**
     * Record trade for whale detection
     */
    private recordTrade(eventId: string, trade: Trade): void {
        if (!this.recentTrades.has(eventId)) {
            this.recentTrades.set(eventId, []);
        }
        
        const trades = this.recentTrades.get(eventId)!;
        trades.push({
            price: trade.price,
            size: trade.size,
            timestamp: trade.timestamp,
            platform: trade.platform
        });

        // Clean old trades
        const cutoff = Date.now() - TRADE_HISTORY_WINDOW_MS;
        this.recentTrades.set(
            eventId,
            trades.filter(t => t.timestamp > cutoff)
        );
    }

    /**
     * Check all rules involving a specific event
     */
    private async checkRulesForEvent(eventId: string): Promise<void> {
        for (const rule of this.rules) {
            if (rule.eventA !== eventId && rule.eventB !== eventId) {
                continue;
            }

            const priceA = this.prices.get(rule.eventA);
            const priceB = this.prices.get(rule.eventB);

            if (priceA === undefined || priceB === undefined) {
                continue;
            }

            const violation = this.checkRule(rule.eventA, rule.eventB, rule.type, priceA, priceB);
            if (violation) {
                this.violations.push(violation);
                console.log(`🚨 RULE VIOLATION: ${violation.eventA} + ${violation.eventB} = ${violation.actualSum.toFixed(3)} (expected ${violation.expectedSum})`);
                console.log(`   Discrepancy: ${(violation.discrepancy * 100).toFixed(2)}% | Profit: ${(violation.profitPotential * 100).toFixed(2)}%`);
                
                if (this.onViolation) {
                    this.onViolation(violation);
                }
            }
        }
    }

    /**
     * Check a specific rule
     */
    private checkRule(
        eventA: string,
        eventB: string,
        ruleType: RuleType,
        priceA: number,
        priceB: number
    ): RuleViolation | null {
        const timestamp = Date.now();

        if (ruleType === 'mutually_exclusive') {
            // A + B should equal 1.0
            const sum = priceA + priceB;
            const discrepancy = Math.abs(sum - 1.0);
            
            if (discrepancy > ARB_THRESHOLD) {
                return {
                    timestamp,
                    ruleType,
                    eventA,
                    eventB,
                    priceA,
                    priceB,
                    expectedSum: 1.0,
                    actualSum: sum,
                    discrepancy,
                    profitPotential: discrepancy // Profit = buy cheap + sell expensive
                };
            }
        } else if (ruleType === 'implication') {
            // If A then B: price_b should be >= price_a
            // Discrepancy = max(0, price_a - price_b)
            const discrepancy = Math.max(0, priceA - priceB);
            
            if (discrepancy > ARB_THRESHOLD) {
                return {
                    timestamp,
                    ruleType,
                    eventA,
                    eventB,
                    priceA,
                    priceB,
                    expectedSum: 0, // N/A for implications
                    actualSum: priceB - priceA,
                    discrepancy,
                    profitPotential: discrepancy
                };
            }
        }

        return null;
    }

    /**
     * Whale detection
     */
    private isWhaleTrade(
        eventId: string,
        size: number,
        newPrice: number,
        oldPrice: number | undefined
    ): boolean {
        // Absolute size threshold
        if (size >= WHALE_SIZE_THRESHOLD) {
            return true;
        }

        // Large price move with volume
        if (oldPrice !== undefined && Math.abs(newPrice - oldPrice) >= WHALE_PRICE_MOVE_THRESHOLD) {
            const trades = this.recentTrades.get(eventId) || [];
            const recentVolume = trades.slice(-5).reduce((sum, t) => sum + t.size, 0);
            if (recentVolume >= WHALE_VOLUME_THRESHOLD) {
                return true;
            }
        }

        return false;
    }

    /**
     * Handle whale detection
     */
    private async handleWhale(
        eventId: string,
        trade: Trade,
        oldPrice: number | undefined
    ): Promise<void> {
        const laggingMarkets: WhaleEvent['laggingMarkets'] = [];

        // Find all rules involving this event
        for (const rule of this.rules) {
            if (rule.eventA !== eventId && rule.eventB !== eventId) {
                continue;
            }

            const otherEventId = rule.eventA === eventId ? rule.eventB : rule.eventA;
            const otherPrice = this.prices.get(otherEventId);

            if (otherPrice === undefined) continue;

            // For mutually exclusive: other should be 1 - this
            if (rule.type === 'mutually_exclusive') {
                const expectedPrice = 1.0 - trade.price;
                const discrepancy = Math.abs(otherPrice - expectedPrice);
                
                if (discrepancy > ARB_THRESHOLD) {
                    laggingMarkets.push({
                        eventId: otherEventId,
                        currentPrice: otherPrice,
                        expectedPrice,
                        discrepancy
                    });
                }
            }
        }

        const whaleEvent: WhaleEvent = {
            eventId,
            platform: trade.platform,
            size: trade.size,
            price: trade.price,
            priceChange: oldPrice !== undefined ? trade.price - oldPrice : 0,
            timestamp: trade.timestamp,
            laggingMarkets
        };

        this.whaleEvents.push(whaleEvent);
        
        console.log(`🐋 WHALE: ${eventId} @ ${(trade.price * 100).toFixed(1)}% ($${trade.size.toLocaleString()})`);
        if (laggingMarkets.length > 0) {
            for (const lag of laggingMarkets) {
                console.log(`   📈 Lagging: ${lag.eventId} @ ${(lag.currentPrice * 100).toFixed(1)}%, should be ${(lag.expectedPrice * 100).toFixed(1)}%`);
            }
        }

        if (this.onWhale) {
            this.onWhale(whaleEvent);
        }
    }

    /**
     * Add a Polymarket contract address mapping
     */
    addPolymarketMapping(conditionId: string, eventId: string): void {
        this.polymarketToCanonical.set(conditionId.toLowerCase(), eventId);
    }

    /**
     * Get current violations
     */
    getViolations(since?: number): RuleViolation[] {
        if (since) {
            return this.violations.filter(v => v.timestamp >= since);
        }
        return [...this.violations];
    }

    /**
     * Get recent whale events
     */
    getWhaleEvents(since?: number): WhaleEvent[] {
        if (since) {
            return this.whaleEvents.filter(w => w.timestamp >= since);
        }
        return [...this.whaleEvents];
    }

    /**
     * Get current prices
     */
    getPrices(): Map<string, number> {
        return new Map(this.prices);
    }

    /**
     * Get prices by platform
     */
    getPricesByPlatform(platform: 'KALSHI' | 'POLYMARKET'): Map<string, number> {
        return new Map(this.pricesByPlatform.get(platform) || new Map());
    }

    /**
     * Get all canonical event IDs
     */
    getEventIds(): string[] {
        return Object.keys(CANONICAL_EVENTS);
    }

    /**
     * Get event details
     */
    getEvent(eventId: string) {
        return CANONICAL_EVENTS[eventId];
    }

    /**
     * Get stats
     */
    getStats() {
        return {
            eventsTracked: this.prices.size,
            totalEvents: Object.keys(CANONICAL_EVENTS).length,
            rules: this.rules.length,
            violations: this.violations.length,
            whaleEvents: this.whaleEvents.length
        };
    }
}

// Singleton export
export const ruleEngine = new RuleEngine();
