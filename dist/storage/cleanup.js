"use strict";
/**
 * Data Cleanup - Enforce data retention policies
 * Per CONSTITUTION.md retention policy
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.runDataCleanup = runDataCleanup;
const redis_1 = require("../utils/redis");
const priceHistory_1 = require("./priceHistory");
const RETENTION_DAYS = {
    priceTicks: 30,
    correlations: 90,
    alerts: 7,
    whaleEvents: 14,
};
async function runDataCleanup() {
    console.log('\n[Cleanup] Starting data retention cleanup...');
    try {
        // Clean up price ticks
        const ticksRemoved = await priceHistory_1.priceHistory.cleanup();
        // Clean up old correlations
        const corrCutoff = Math.floor(Date.now() / 1000) - (RETENTION_DAYS.correlations * 86400);
        const corrKeys = await redis_1.redis.keys('corr:*');
        let corrRemoved = 0;
        for (const key of corrKeys) {
            const data = await redis_1.redis.get(key);
            if (data) {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed.lastUpdated && parsed.lastUpdated < corrCutoff) {
                        await redis_1.redis.del(key);
                        corrRemoved++;
                    }
                }
                catch { /* ignore parse errors */ }
            }
        }
        // Clean up old alerts
        const alertCutoff = Math.floor(Date.now() / 1000) - (RETENTION_DAYS.alerts * 86400);
        const alertKeys = await redis_1.redis.keys('alert:*');
        let alertsRemoved = 0;
        for (const key of alertKeys) {
            const data = await redis_1.redis.get(key);
            if (data) {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed.createdAt && parsed.createdAt < alertCutoff) {
                        await redis_1.redis.del(key);
                        alertsRemoved++;
                    }
                }
                catch { /* ignore parse errors */ }
            }
        }
        // Clean up old whale events
        const whaleCutoff = Math.floor(Date.now() / 1000) - (RETENTION_DAYS.whaleEvents * 86400);
        const whaleKeys = await redis_1.redis.keys('whale:*');
        let whalesRemoved = 0;
        for (const key of whaleKeys) {
            // Key format: whale:${timestamp}:${marketId}
            const parts = key.split(':');
            if (parts.length >= 2) {
                const timestamp = parseInt(parts[1]);
                if (timestamp < whaleCutoff) {
                    await redis_1.redis.del(key);
                    whalesRemoved++;
                }
            }
        }
        console.log(`[Cleanup] Removed: ${ticksRemoved} ticks, ${corrRemoved} correlations, ${alertsRemoved} alerts, ${whalesRemoved} whale events`);
    }
    catch (error) {
        console.error('[Cleanup] Error during cleanup:', error.message);
    }
}
