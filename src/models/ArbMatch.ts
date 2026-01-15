import { UnifiedCategory } from '../constants/categories';

export type ArbStatus = 'ACTIVE' | 'STALE' | 'EXPIRED';
export type ArbType = 'YES_ARB' | 'NO_ARB' | 'LAG';

export interface ArbMarket {
    platform: 'KALSHI' | 'POLYMARKET';
    id: string;
    question: string;
    yesPrice: number;
    category: UnifiedCategory;
}

export interface ArbMatch {
    id: string;
    source: ArbMarket;
    target: ArbMarket;
    type: ArbType;
    priceDiff: number;
    expectedProfit: number;
    jaccardScore?: number;
    firstSeenAt: string;
    lastSeenAt: string;
    status: ArbStatus;
    windowSeconds?: number;
    verified: boolean;
}

export interface ArbMeta {
    lastDailyScanAt: string;
    nextDailyScanAt: string;
    totalMarkets: number;
}
