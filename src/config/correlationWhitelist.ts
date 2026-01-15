import { UnifiedCategory } from '../constants/categories';

export interface WhitelistPair {
    id: string;
    name: string;
    category: UnifiedCategory;
    platforms: Array<'KALSHI' | 'POLYMARKET'>;
    // Simple text fragments used to locate markets by question.
    // Include 2-4 strong phrases for each side.
    sourceHints: string[];
    targetHints: string[];
    correlation: number;
    type: 'mathematical' | 'logical' | 'policy' | 'sports' | 'other';
}

export const GUARANTEED_CORRELATIONS: WhitelistPair[] = [
    {
        id: 'election-2024-trump',
        name: 'Trump wins 2024 vs Biden loses 2024',
        category: 'POLITICS',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['trump', 'win', '2024', 'president'],
        targetHints: ['biden', 'lose', '2024', 'president'],
        correlation: 1.0,
        type: 'mathematical'
    },
    {
        id: 'election-2024-biden',
        name: 'Biden wins 2024 vs Trump loses 2024',
        category: 'POLITICS',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['biden', 'win', '2024', 'president'],
        targetHints: ['trump', 'lose', '2024', 'president'],
        correlation: 1.0,
        type: 'mathematical'
    },
    {
        id: 'geo-israel-iran-jan',
        name: 'Israel attacks Iran by Jan 31 (cross-platform)',
        category: 'POLITICS',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['israel', 'iran', 'attack', 'jan'],
        targetHints: ['israel', 'iran', 'attack', 'jan'],
        correlation: 1.0,
        type: 'logical'
    },
    {
        id: 'geo-iran-leader-out',
        name: 'Iran supreme leader out by mid-year (cross-platform)',
        category: 'POLITICS',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['iran', 'supreme leader', 'out', 'mid-year'],
        targetHints: ['iran', 'supreme leader', 'out', 'mid-year'],
        correlation: 1.0,
        type: 'logical'
    },
    {
        id: 'geo-us-colombia-action',
        name: 'US military action in Colombia before 2026 (cross-platform)',
        category: 'POLITICS',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['us', 'military', 'colombia', '2026'],
        targetHints: ['us', 'military', 'colombia', '2026'],
        correlation: 1.0,
        type: 'policy'
    },
    {
        id: 'geo-us-cuba-action',
        name: 'US military action in Cuba before 2026 (cross-platform)',
        category: 'POLITICS',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['us', 'military', 'cuba', '2026'],
        targetHints: ['us', 'military', 'cuba', '2026'],
        correlation: 1.0,
        type: 'policy'
    },
    {
        id: 'macro-fed-cuts-year',
        name: 'Fed cuts rates this year (cross-platform)',
        category: 'MACRO',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['fed', 'cut', 'rates', 'this year'],
        targetHints: ['fed', 'cut', 'rates', 'this year'],
        correlation: 1.0,
        type: 'policy'
    },
    {
        id: 'macro-cpi-threshold',
        name: 'CPI above threshold this month (cross-platform)',
        category: 'MACRO',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['cpi', 'above', 'this month'],
        targetHints: ['cpi', 'above', 'this month'],
        correlation: 1.0,
        type: 'policy'
    },
    {
        id: 'macro-unemployment',
        name: 'Unemployment report higher than expected (cross-platform)',
        category: 'MACRO',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['unemployment', 'higher', 'expected'],
        targetHints: ['unemployment', 'higher', 'expected'],
        correlation: 1.0,
        type: 'policy'
    },
    {
        id: 'crypto-btc-threshold',
        name: 'Bitcoin above threshold by month end (cross-platform)',
        category: 'CRYPTO',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['bitcoin', 'above', 'month end'],
        targetHints: ['bitcoin', 'above', 'month end'],
        correlation: 1.0,
        type: 'logical'
    },
    {
        id: 'crypto-eth-threshold',
        name: 'Ethereum above threshold by month end (cross-platform)',
        category: 'CRYPTO',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['ethereum', 'above', 'month end'],
        targetHints: ['ethereum', 'above', 'month end'],
        correlation: 1.0,
        type: 'logical'
    },
    {
        id: 'macro-oil-threshold',
        name: 'Oil price above threshold by month end (cross-platform)',
        category: 'MACRO',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['oil', 'price', 'above', 'month end'],
        targetHints: ['oil', 'price', 'above', 'month end'],
        correlation: 1.0,
        type: 'policy'
    },
    {
        id: 'macro-gold-threshold',
        name: 'Gold price above threshold by month end (cross-platform)',
        category: 'MACRO',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['gold', 'price', 'above', 'month end'],
        targetHints: ['gold', 'price', 'above', 'month end'],
        correlation: 1.0,
        type: 'policy'
    },
    {
        id: 'sports-superbowl',
        name: 'Super Bowl winner cross-platform',
        category: 'SPORTS',
        platforms: ['KALSHI', 'POLYMARKET'],
        sourceHints: ['super bowl', 'winner'],
        targetHints: ['super bowl', 'winner'],
        correlation: 1.0,
        type: 'sports'
    }
];
