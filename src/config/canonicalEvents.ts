/**
 * Canonical Events Configuration
 * 
 * This is the HEART of the system. Every market gets mapped to a canonical event.
 * Mathematical rules are hardcoded - no discovery needed.
 * 
 * UPDATED: January 2026
 */

export type RuleType = 'mutually_exclusive' | 'implication' | 'partition';

export interface CanonicalEvent {
    id: string;
    name: string;
    category: 'POLITICS' | 'SPORTS' | 'MACRO' | 'CRYPTO' | 'GEOPOLITICAL' | 'OTHER';
    kalshiTickers: string[];           // Kalshi market tickers
    polymarketIds: string[];           // Polymarket condition IDs (will be populated via subgraph)
    polymarketSlugs: string[];         // Polymarket URL slugs for lookup
    rules: Array<{
        type: RuleType;
        otherEventId: string;
    }>;
}

export interface RuleViolation {
    timestamp: number;
    ruleType: RuleType;
    eventA: string;
    eventB: string;
    priceA: number;
    priceB: number;
    expectedSum: number;
    actualSum: number;
    discrepancy: number;
    profitPotential: number;
}

/**
 * CANONICAL EVENTS DATABASE - JANUARY 2026
 * 
 * Add events here. The system will:
 * 1. Map trades from Kalshi/Polymarket to these canonical IDs
 * 2. Apply the mathematical rules
 * 3. Flag violations instantly
 */
export const CANONICAL_EVENTS: Record<string, CanonicalEvent> = {
    // ════════════════════════════════════════════════════════════════════════════
    // POLITICS - US 2026 MIDTERMS & 2028 PRESIDENTIAL
    // ════════════════════════════════════════════════════════════════════════════
    'gop_wins_house_2026': {
        id: 'gop_wins_house_2026',
        name: 'Republicans win House majority 2026 Midterms',
        category: 'POLITICS',
        kalshiTickers: ['HOUSE-2026-GOP', 'CONTROLH-26-R'],
        polymarketIds: [],
        polymarketSlugs: ['republicans-win-house-2026', 'gop-house-majority-2026'],
        rules: [
            { type: 'mutually_exclusive', otherEventId: 'dem_wins_house_2026' },
        ]
    },
    'dem_wins_house_2026': {
        id: 'dem_wins_house_2026',
        name: 'Democrats win House majority 2026 Midterms',
        category: 'POLITICS',
        kalshiTickers: ['HOUSE-2026-DEM', 'CONTROLH-26-D'],
        polymarketIds: [],
        polymarketSlugs: ['democrats-win-house-2026', 'dem-house-majority-2026'],
        rules: [
            { type: 'mutually_exclusive', otherEventId: 'gop_wins_house_2026' },
        ]
    },
    'gop_wins_senate_2026': {
        id: 'gop_wins_senate_2026',
        name: 'Republicans win Senate majority 2026 Midterms',
        category: 'POLITICS',
        kalshiTickers: ['SENATE-2026-GOP', 'CONTROLS-26-R'],
        polymarketIds: [],
        polymarketSlugs: ['republicans-win-senate-2026', 'gop-senate-majority-2026'],
        rules: [
            { type: 'mutually_exclusive', otherEventId: 'dem_wins_senate_2026' },
        ]
    },
    'dem_wins_senate_2026': {
        id: 'dem_wins_senate_2026',
        name: 'Democrats win Senate majority 2026 Midterms',
        category: 'POLITICS',
        kalshiTickers: ['SENATE-2026-DEM', 'CONTROLS-26-D'],
        polymarketIds: [],
        polymarketSlugs: ['democrats-win-senate-2026', 'dem-senate-majority-2026'],
        rules: [
            { type: 'mutually_exclusive', otherEventId: 'gop_wins_senate_2026' },
        ]
    },
    'trump_runs_2028': {
        id: 'trump_runs_2028',
        name: 'Trump runs for President 2028',
        category: 'POLITICS',
        kalshiTickers: ['PRES-2028-DJT-RUN'],
        polymarketIds: [],
        polymarketSlugs: ['trump-runs-2028', 'donald-trump-2028-presidential-run'],
        rules: []
    },

    // ════════════════════════════════════════════════════════════════════════════
    // MACRO - FED DECISIONS 2026
    // ════════════════════════════════════════════════════════════════════════════
    'fed_cuts_jan_2026': {
        id: 'fed_cuts_jan_2026',
        name: 'Fed cuts rates in January 2026',
        category: 'MACRO',
        kalshiTickers: ['FED-FOMC-JAN26-CUT', 'FEDCUT-JAN26', 'FOMC-26JAN-25'],
        polymarketIds: [],
        polymarketSlugs: ['fed-rate-cut-january-2026', 'fomc-january-2026-cut', 'fed-cuts-jan-2026'],
        rules: [
            { type: 'mutually_exclusive', otherEventId: 'fed_holds_jan_2026' },
            { type: 'mutually_exclusive', otherEventId: 'fed_hikes_jan_2026' },
        ]
    },
    'fed_holds_jan_2026': {
        id: 'fed_holds_jan_2026',
        name: 'Fed holds rates in January 2026',
        category: 'MACRO',
        kalshiTickers: ['FED-FOMC-JAN26-HOLD', 'FEDHOLD-JAN26', 'FOMC-26JAN-UNCH'],
        polymarketIds: [],
        polymarketSlugs: ['fed-rate-hold-january-2026', 'fomc-january-2026-hold', 'fed-holds-jan-2026'],
        rules: [
            { type: 'mutually_exclusive', otherEventId: 'fed_cuts_jan_2026' },
            { type: 'mutually_exclusive', otherEventId: 'fed_hikes_jan_2026' },
        ]
    },
    'fed_hikes_jan_2026': {
        id: 'fed_hikes_jan_2026',
        name: 'Fed hikes rates in January 2026',
        category: 'MACRO',
        kalshiTickers: ['FED-FOMC-JAN26-HIKE', 'FEDHIKE-JAN26', 'FOMC-26JAN-50'],
        polymarketIds: [],
        polymarketSlugs: ['fed-rate-hike-january-2026', 'fomc-january-2026-hike', 'fed-hikes-jan-2026'],
        rules: [
            { type: 'mutually_exclusive', otherEventId: 'fed_cuts_jan_2026' },
            { type: 'mutually_exclusive', otherEventId: 'fed_holds_jan_2026' },
        ]
    },
    'fed_cuts_mar_2026': {
        id: 'fed_cuts_mar_2026',
        name: 'Fed cuts rates in March 2026',
        category: 'MACRO',
        kalshiTickers: ['FED-FOMC-MAR26-CUT', 'FEDCUT-MAR26'],
        polymarketIds: [],
        polymarketSlugs: ['fed-rate-cut-march-2026', 'fomc-march-2026-cut'],
        rules: [
            { type: 'mutually_exclusive', otherEventId: 'fed_holds_mar_2026' },
        ]
    },
    'fed_holds_mar_2026': {
        id: 'fed_holds_mar_2026',
        name: 'Fed holds rates in March 2026',
        category: 'MACRO',
        kalshiTickers: ['FED-FOMC-MAR26-HOLD', 'FEDHOLD-MAR26'],
        polymarketIds: [],
        polymarketSlugs: ['fed-rate-hold-march-2026', 'fomc-march-2026-hold'],
        rules: [
            { type: 'mutually_exclusive', otherEventId: 'fed_cuts_mar_2026' },
        ]
    },
    'recession_2026': {
        id: 'recession_2026',
        name: 'US enters recession in 2026',
        category: 'MACRO',
        kalshiTickers: ['RECESSION-2026', 'USREC-26'],
        polymarketIds: [],
        polymarketSlugs: ['us-recession-2026', 'recession-2026'],
        rules: []
    },

    // ════════════════════════════════════════════════════════════════════════════
    // CRYPTO - PRICE THRESHOLDS 2026
    // ════════════════════════════════════════════════════════════════════════════
    'btc_above_150k_q1_2026': {
        id: 'btc_above_150k_q1_2026',
        name: 'Bitcoin above $150k by end of Q1 2026',
        category: 'CRYPTO',
        kalshiTickers: ['KXBTC-26MAR31-T150000', 'BTC-150K-Q1-26'],
        polymarketIds: [],
        polymarketSlugs: ['bitcoin-150k-q1-2026', 'btc-above-150000-march-2026'],
        rules: []
    },
    'btc_above_200k_2026': {
        id: 'btc_above_200k_2026',
        name: 'Bitcoin above $200k in 2026',
        category: 'CRYPTO',
        kalshiTickers: ['KXBTC-26DEC31-T200000', 'BTC-200K-26'],
        polymarketIds: [],
        polymarketSlugs: ['bitcoin-200k-2026', 'btc-above-200000-2026'],
        rules: []
    },
    'eth_above_6k_q1_2026': {
        id: 'eth_above_6k_q1_2026',
        name: 'Ethereum above $6k by end of Q1 2026',
        category: 'CRYPTO',
        kalshiTickers: ['KXETH-26MAR31-T6000', 'ETH-6K-Q1-26'],
        polymarketIds: [],
        polymarketSlugs: ['ethereum-6000-q1-2026', 'eth-above-6000-march-2026'],
        rules: []
    },
    'sol_above_500_2026': {
        id: 'sol_above_500_2026',
        name: 'Solana above $500 in 2026',
        category: 'CRYPTO',
        kalshiTickers: ['KXSOL-26DEC31-T500'],
        polymarketIds: [],
        polymarketSlugs: ['solana-500-2026', 'sol-above-500-2026'],
        rules: []
    },

    // ════════════════════════════════════════════════════════════════════════════
    // GEOPOLITICAL 2026
    // ════════════════════════════════════════════════════════════════════════════
    'ukraine_ceasefire_2026': {
        id: 'ukraine_ceasefire_2026',
        name: 'Ukraine-Russia ceasefire in 2026',
        category: 'GEOPOLITICAL',
        kalshiTickers: ['UKRAINE-CEASEFIRE-26', 'RUUKR-PEACE-26'],
        polymarketIds: [],
        polymarketSlugs: ['ukraine-russia-ceasefire-2026', 'ukraine-war-ends-2026'],
        rules: []
    },
    'china_taiwan_conflict_2026': {
        id: 'china_taiwan_conflict_2026',
        name: 'China-Taiwan military conflict in 2026',
        category: 'GEOPOLITICAL',
        kalshiTickers: ['TAIWAN-CONFLICT-26'],
        polymarketIds: [],
        polymarketSlugs: ['china-taiwan-conflict-2026', 'taiwan-war-2026'],
        rules: []
    },
    'us_tariffs_china_2026': {
        id: 'us_tariffs_china_2026',
        name: 'US imposes new China tariffs in 2026',
        category: 'GEOPOLITICAL',
        kalshiTickers: ['TARIFF-CHINA-26'],
        polymarketIds: [],
        polymarketSlugs: ['us-china-tariffs-2026', 'trump-china-tariffs-2026'],
        rules: []
    },

    // ════════════════════════════════════════════════════════════════════════════
    // SPORTS 2026
    // ════════════════════════════════════════════════════════════════════════════
    // NOTE: Super Bowl teams are NOT binary mutually exclusive
    // All teams together should sum to 100%, not any pair
    // These are tracked for whale detection, not arb rules
    'chiefs_win_superbowl_2026': {
        id: 'chiefs_win_superbowl_2026',
        name: 'Chiefs win Super Bowl LX (2026)',
        category: 'SPORTS',
        kalshiTickers: ['NFL-SB60-KC', 'SUPERBOWL-26-KC'],
        polymarketIds: [],
        polymarketSlugs: ['chiefs-win-super-bowl-2026', 'kansas-city-chiefs-super-bowl-60'],
        rules: [] // No binary rules - part of multi-outcome market
    },
    'eagles_win_superbowl_2026': {
        id: 'eagles_win_superbowl_2026',
        name: 'Eagles win Super Bowl LX (2026)',
        category: 'SPORTS',
        kalshiTickers: ['NFL-SB60-PHI', 'SUPERBOWL-26-PHI'],
        polymarketIds: [],
        polymarketSlugs: ['eagles-win-super-bowl-2026', 'philadelphia-eagles-super-bowl-60'],
        rules: [] // No binary rules - part of multi-outcome market
    },
    'bills_win_superbowl_2026': {
        id: 'bills_win_superbowl_2026',
        name: 'Bills win Super Bowl LX (2026)',
        category: 'SPORTS',
        kalshiTickers: ['NFL-SB60-BUF', 'SUPERBOWL-26-BUF'],
        polymarketIds: [],
        polymarketSlugs: ['bills-win-super-bowl-2026', 'buffalo-bills-super-bowl-60'],
        rules: [] // No binary rules - part of multi-outcome market
    },
    'usa_wins_world_cup_2026': {
        id: 'usa_wins_world_cup_2026',
        name: 'USA wins FIFA World Cup 2026',
        category: 'SPORTS',
        kalshiTickers: ['FIFA-WC26-USA'],
        polymarketIds: [],
        polymarketSlugs: ['usa-wins-world-cup-2026', 'united-states-world-cup-2026'],
        rules: []
    },

    // ════════════════════════════════════════════════════════════════════════════
    // TECH & AI 2026
    // ════════════════════════════════════════════════════════════════════════════
    'openai_ipo_2026': {
        id: 'openai_ipo_2026',
        name: 'OpenAI IPO in 2026',
        category: 'OTHER',
        kalshiTickers: ['OPENAI-IPO-26'],
        polymarketIds: [],
        polymarketSlugs: ['openai-ipo-2026', 'openai-goes-public-2026'],
        rules: []
    },
    'agi_announced_2026': {
        id: 'agi_announced_2026',
        name: 'AGI announced by major lab in 2026',
        category: 'OTHER',
        kalshiTickers: ['AGI-ANNOUNCE-26'],
        polymarketIds: [],
        polymarketSlugs: ['agi-2026', 'artificial-general-intelligence-2026'],
        rules: []
    },
};

/**
 * Build lookup maps for fast O(1) access
 */
export function buildLookupMaps() {
    const kalshiToCanonical = new Map<string, string>();
    const polymarketToCanonical = new Map<string, string>();
    const slugToCanonical = new Map<string, string>();

    for (const [eventId, event] of Object.entries(CANONICAL_EVENTS)) {
        for (const ticker of event.kalshiTickers) {
            kalshiToCanonical.set(ticker.toUpperCase(), eventId);
        }
        for (const id of event.polymarketIds) {
            polymarketToCanonical.set(id.toLowerCase(), eventId);
        }
        for (const slug of event.polymarketSlugs) {
            slugToCanonical.set(slug.toLowerCase(), eventId);
        }
    }

    return { kalshiToCanonical, polymarketToCanonical, slugToCanonical };
}

/**
 * Get all unique rules as tuples for efficient checking
 */
export function getAllRules(): Array<{ eventA: string; eventB: string; type: RuleType }> {
    const rules: Array<{ eventA: string; eventB: string; type: RuleType }> = [];
    const seen = new Set<string>();

    for (const [eventId, event] of Object.entries(CANONICAL_EVENTS)) {
        for (const rule of event.rules) {
            const key = [eventId, rule.otherEventId].sort().join('|') + '|' + rule.type;
            if (!seen.has(key)) {
                seen.add(key);
                rules.push({
                    eventA: eventId,
                    eventB: rule.otherEventId,
                    type: rule.type
                });
            }
        }
    }

    return rules;
}
