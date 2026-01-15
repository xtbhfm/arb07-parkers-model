/**
 * Data Cleanup - Enforce data retention policies
 * Per CONSTITUTION.md retention policy
 */

import { redis } from '../utils/redis';
import { priceHistory } from './priceHistory';

const RETENTION_DAYS = {
    priceTicks: 30,
    correlations: 90,
    alerts: 7,
    whaleEvents: 14,
};

export async function runDataCleanup(): Promise<void> {
    console.log('\n[Cleanup] Starting data retention cleanup...');

    try {
        // Clean up price ticks
        const ticksRemoved = await priceHistory.cleanup();

        // Clean up old correlations
        const corrCutoff = Math.floor(Date.now() / 1000) - (RETENTION_DAYS.correlations * 86400);
        const corrKeys = await redis.keys('corr:*');
        let corrRemoved = 0;

        for (const key of corrKeys) {
            const data = await redis.get(key);
            if (data) {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed.lastUpdated && parsed.lastUpdated < corrCutoff) {
                        await redis.del(key);
                        corrRemoved++;
                    }
                } catch { /* ignore parse errors */ }
            }
        }

        // Clean up old alerts
        const alertCutoff = Math.floor(Date.now() / 1000) - (RETENTION_DAYS.alerts * 86400);
        const alertKeys = await redis.keys('alert:*');
        let alertsRemoved = 0;

        for (const key of alertKeys) {
            const data = await redis.get(key);
            if (data) {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed.createdAt && parsed.createdAt < alertCutoff) {
                        await redis.del(key);
                        alertsRemoved++;
                    }
                } catch { /* ignore parse errors */ }
            }
        }

        // Clean up old whale events
        const whaleCutoff = Math.floor(Date.now() / 1000) - (RETENTION_DAYS.whaleEvents * 86400);
        const whaleKeys = await redis.keys('whale:*');
        let whalesRemoved = 0;

        for (const key of whaleKeys) {
            // Key format: whale:${timestamp}:${marketId}
            const parts = key.split(':');
            if (parts.length >= 2) {
                const timestamp = parseInt(parts[1]);
                if (timestamp < whaleCutoff) {
                    await redis.del(key);
                    whalesRemoved++;
                }
            }
        }

        console.log(`[Cleanup] Removed: ${ticksRemoved} ticks, ${corrRemoved} correlations, ${alertsRemoved} alerts, ${whalesRemoved} whale events`);

    } catch (error: any) {
        console.error('[Cleanup] Error during cleanup:', error.message);
    }
}
