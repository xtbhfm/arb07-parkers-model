/**
 * Unified Category Mapping between Kalshi and Polymarket
 */

export type UnifiedCategory =
    | 'POLITICS'
    | 'CRYPTO'
    | 'SPORTS'
    | 'MACRO'
    | 'ENTERTAINMENT'
    | 'CULTURE'
    | 'TECH'
    | 'WEATHER'
    | 'OTHER';

export const CATEGORY_MAP: Record<UnifiedCategory, { kalshi: string[], poly: string[] }> = {
    'POLITICS': {
        kalshi: ['KXELECTION', 'KXPRES', 'KXSEN', 'KXHOUSE', 'KXGOV', 'KXPOLITICS'],
        poly: ['Politics', 'Elections', 'US Elections', '2024 Election', 'US Politics', 'World Politics']
    },
    'CRYPTO': {
        kalshi: ['KXBTC', 'KXETH', 'KXCRYPTO', 'KXBITCOIN'],
        poly: ['Crypto', 'Bitcoin', 'Ethereum', 'Cryptocurrency', 'Crypto Prices']
    },
    'SPORTS': {
        kalshi: ['KXNFL', 'KXNBA', 'KXMLB', 'KXNHL', 'KXSOCCER', 'KXTENNIS', 'KXGOLF', 'KXUFC', 'KXMMA'],
        poly: ['Sports', 'NFL', 'NBA', 'Soccer', 'Tennis', 'Super Bowl', 'MLB', 'Hockey', 'Golf', 'UFC', 'MMA']
    },
    'MACRO': {
        kalshi: ['KXFED', 'KXCPI', 'KXGDP', 'KXJOBS', 'KXRATES', 'KXINFL', 'KXECON'],
        poly: ['Economics', 'Federal Reserve', 'Inflation', 'Interest Rates', 'CPI', 'GDP', 'Jobs', 'Fed']
    },
    'ENTERTAINMENT': {
        kalshi: ['KXAWARDS', 'KXOSCARS', 'KXEMMY', 'KXGOLDEN'],
        poly: ['Entertainment', 'Oscars', 'Awards', 'Movies', 'TV', 'Emmy', 'Golden Globe']
    },
    'CULTURE': {
        kalshi: ['KXCULTURE', 'KXPOP', 'KXCELEBRITY', 'KXSOCIAL'],
        poly: ['Culture', 'Pop Culture', 'Celebrity', 'Social Media', 'Viral', 'Influencer', 'Music', 'Art']
    },
    'TECH': {
        kalshi: ['KXTECH', 'KXIPO', 'KXAI'],
        poly: ['Technology', 'Tech', 'AI', 'IPO', 'Artificial Intelligence']
    },
    'WEATHER': {
        kalshi: ['KXWEATHER', 'KXTEMP', 'KXHURRICANE', 'KXCLIMATE'],
        poly: ['Weather', 'Climate', 'Temperature', 'Hurricane']
    },
    'OTHER': {
        kalshi: [],
        poly: []
    }
};

// Menu options for CLI
export const CATEGORY_MENU = [
    { key: '1', name: 'POLITICS', desc: 'Elections, Government' },
    { key: '2', name: 'CRYPTO', desc: 'Bitcoin, Ethereum' },
    { key: '3', name: 'SPORTS', desc: 'NFL, NBA, Soccer' },
    { key: '4', name: 'MACRO', desc: 'Fed, CPI, Rates' },
    { key: '5', name: 'ENTERTAINMENT', desc: 'Oscars, Awards' },
    { key: '6', name: 'CULTURE', desc: 'Pop Culture, Celebrity' },
    { key: '7', name: 'TECH', desc: 'IPOs, AI' },
    { key: '8', name: 'WEATHER', desc: 'Temperature, Storms' },
    { key: '9', name: 'ALL', desc: 'Scan all categories' }
];

/**
 * Get unified category from Kalshi event_ticker
 */
export function getKalshiCategory(eventTicker: string): UnifiedCategory {
    const upper = (eventTicker || '').toUpperCase();
    for (const [category, mapping] of Object.entries(CATEGORY_MAP)) {
        for (const prefix of mapping.kalshi) {
            if (upper.startsWith(prefix) || upper.includes(prefix)) {
                return category as UnifiedCategory;
            }
        }
    }
    return 'OTHER';
}

/**
 * Get unified category from Polymarket category/tags
 */
export function getPolyCategory(category: string, tags?: string[]): UnifiedCategory {
    const allText = [category, ...(tags || [])].join(' ').toLowerCase();

    for (const [cat, mapping] of Object.entries(CATEGORY_MAP)) {
        for (const polyLabel of mapping.poly) {
            if (allText.includes(polyLabel.toLowerCase())) {
                return cat as UnifiedCategory;
            }
        }
    }
    return 'OTHER';
}
