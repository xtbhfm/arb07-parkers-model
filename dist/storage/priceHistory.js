"use strict";
/**
 * Price History Storage - Store and retrieve price ticks for correlation analysis
 * Per CONSTITUTION.md data retention policy
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.priceHistory = exports.PriceHistoryStorage = void 0;
const redis_1 = require("../utils/redis");
const DATA_RETENTION_DAYS = 30;
const TICK_KEY_PREFIX = 'price';
class PriceHistoryStorage {
    /**
     * Record current prices for all markets
     */
    async recordPrices(markets) {
        const timestamp = Math.floor(Date.now() / 1000);
        const pipeline = redis_1.redis.pipeline();
        for (const market of markets) {
            const key = `${TICK_KEY_PREFIX}:${market.platform}:${market.id}`;
            const tick = {
                price: market.yesPrice,
                volume: market.volume,
                timestamp
            };
            // Store as sorted set with timestamp as score
            pipeline.zadd(key, timestamp, JSON.stringify(tick));
        }
        await pipeline.exec();
        console.log(`[PriceHistory] Recorded ${markets.length} price ticks`);
    }
    /**
     * Get price history for a specific market
     */
    async getPriceHistory(platform, marketId, hours = 24) {
        const key = `${TICK_KEY_PREFIX}:${platform}:${marketId}`;
        const minTimestamp = Math.floor(Date.now() / 1000) - (hours * 3600);
        const results = await redis_1.redis.zrangebyscore(key, minTimestamp, '+inf');
        return results.map(r => JSON.parse(r));
    }
    /**
     * Get all tracked market IDs
     */
    async getTrackedMarkets() {
        const keys = await redis_1.redis.keys(`${TICK_KEY_PREFIX}:*`);
        return keys.map(k => k.replace(`${TICK_KEY_PREFIX}:`, ''));
    }
    /**
     * Cleanup old data per retention policy
     */
    async cleanup() {
        const cutoffTimestamp = Math.floor(Date.now() / 1000) - (DATA_RETENTION_DAYS * 86400);
        const keys = await redis_1.redis.keys(`${TICK_KEY_PREFIX}:*`);
        let totalRemoved = 0;
        const pipeline = redis_1.redis.pipeline();
        for (const key of keys) {
            pipeline.zremrangebyscore(key, '-inf', cutoffTimestamp);
        }
        const results = await pipeline.exec();
        if (results) {
            for (const result of results) {
                if (result && result[1]) {
                    totalRemoved += result[1];
                }
            }
        }
        console.log(`[PriceHistory] Cleaned up ${totalRemoved} old ticks (>${DATA_RETENTION_DAYS} days)`);
        return totalRemoved;
    }
    /**
     * Get recent price change for a market (for lag detection)
     */
    async getRecentMove(platform, marketId, windowSeconds = 300) {
        const history = await this.getPriceHistory(platform, marketId, windowSeconds / 3600);
        if (history.length < 2)
            return null;
        const startPrice = history[0].price;
        const endPrice = history[history.length - 1].price;
        const move = endPrice - startPrice;
        return { move, startPrice, endPrice };
    }
}
exports.PriceHistoryStorage = PriceHistoryStorage;
// Singleton instance
exports.priceHistory = new PriceHistoryStorage();
