import { UnifiedCategory } from '../constants/categories';

export interface CanonicalMarket {
    platform: 'KALSHI' | 'POLYMARKET';
    id: string;
    question: string;
    description: string | null;
    expiryTs: number;      // Unix timestamp
    yesPrice: number;      // 0-100 scale
    volume: number;
    liquidity: number;
    keywords: string[];
    category: UnifiedCategory;
}

export interface MatchedPair {
    kalshi: CanonicalMarket;
    poly: CanonicalMarket;
    jaccardScore: number;
    priceDiff: number;
    expiryDiffDays: number;
    llmVerified?: boolean;
    arbOpportunity?: {
        type: 'YES_ARB' | 'NO_ARB';
        spread: number;
        expectedProfit: number;
    };
}

export interface ScanResult {
    kalshiCount: number;
    polyCount: number;
    pairsChecked: number;
    matches: MatchedPair[];
    scanTimeMs: number;
    filterStats: {
        expiryFiltered: number;
        priceDiffFiltered: number;
        keywordFiltered: number;
        jaccardFiltered: number;
    };
}
