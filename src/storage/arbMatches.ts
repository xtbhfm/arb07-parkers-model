import { redis } from '../utils/redis';
import { ArbMatch, ArbMeta } from '../models/ArbMatch';

const MATCHES_KEY = 'arb:matches';
const META_KEY = 'arb:meta';

const STALE_AFTER_HOURS = 24;
const EXPIRE_AFTER_DAYS = 7;

function hoursBetween(a: Date, b: Date): number {
    return Math.abs(a.getTime() - b.getTime()) / 36e5;
}

function daysBetween(a: Date, b: Date): number {
    return Math.abs(a.getTime() - b.getTime()) / 864e5;
}

export async function getAllMatches(): Promise<ArbMatch[]> {
    const data = await redis.hgetall(MATCHES_KEY);
    const matches = Object.values(data)
        .map(raw => {
            try {
                return JSON.parse(raw) as ArbMatch;
            } catch {
                return null;
            }
        })
        .filter((match): match is ArbMatch => Boolean(match));

    return matches.sort((a, b) => b.expectedProfit - a.expectedProfit);
}

export async function getMeta(): Promise<ArbMeta | null> {
    const raw = await redis.get(META_KEY);
    if (!raw) return null;
    try {
        return JSON.parse(raw) as ArbMeta;
    } catch {
        return null;
    }
}

export async function upsertMatches(
    incoming: ArbMatch[],
    scanTime: Date,
    totalMarkets: number
): Promise<{ added: number; updated: number }> {
    const existingRaw = await redis.hgetall(MATCHES_KEY);
    const existing = new Map<string, ArbMatch>();

    for (const [key, value] of Object.entries(existingRaw)) {
        try {
            existing.set(key, JSON.parse(value) as ArbMatch);
        } catch {
            // ignore bad data
        }
    }

    const seenIds = new Set<string>();
    let added = 0;
    let updated = 0;

    for (const match of incoming) {
        seenIds.add(match.id);
        const prior = existing.get(match.id);

        if (!prior) {
            added++;
        } else {
            updated++;
        }

        existing.set(match.id, {
            ...match,
            firstSeenAt: prior?.firstSeenAt ?? match.firstSeenAt,
            lastSeenAt: scanTime.toISOString(),
            status: 'ACTIVE'
        });
    }

    for (const [id, match] of existing.entries()) {
        if (seenIds.has(id)) continue;

        const lastSeen = new Date(match.lastSeenAt);
        if (daysBetween(lastSeen, scanTime) >= EXPIRE_AFTER_DAYS) {
            match.status = 'EXPIRED';
        } else if (hoursBetween(lastSeen, scanTime) >= STALE_AFTER_HOURS) {
            match.status = 'STALE';
        }

        existing.set(id, match);
    }

    const pipeline = redis.pipeline();
    for (const [id, match] of existing.entries()) {
        pipeline.hset(MATCHES_KEY, id, JSON.stringify(match));
    }
    await pipeline.exec();

    const meta: ArbMeta = {
        lastDailyScanAt: scanTime.toISOString(),
        nextDailyScanAt: new Date(scanTime.getTime() + 24 * 3600 * 1000).toISOString(),
        totalMarkets
    };
    await redis.set(META_KEY, JSON.stringify(meta));

    return { added, updated };
}
