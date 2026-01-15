export type Platform = "KALSHI" | "POLYMARKET";

export type ArbStatus = "ACTIVE" | "STALE" | "EXPIRED";

export type ArbType = "YES_ARB" | "NO_ARB" | "IMPLICATION" | "LAG";

export type RuleType = "mutually_exclusive" | "implication" | "partition";

export type Category = "POLITICS" | "SPORTS" | "MACRO" | "CRYPTO" | "GEOPOLITICAL" | "OTHER";

export interface ArbMarket {
  platform: Platform;
  id: string;
  question: string;
  yesPrice: number;
  category: Category;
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
  // Rule-based fields
  ruleType?: RuleType;
  expectedSum?: number;
  actualSum?: number;
  discrepancy?: number;
}

export interface RuleViolation {
  timestamp: number;
  ruleType: RuleType;
  eventA: string;
  eventB: string;
  eventAName: string;
  eventBName: string;
  priceA: number;
  priceB: number;
  expectedSum: number;
  actualSum: number;
  discrepancy: number;
  profitPotential: number;
  category: Category;
}

export interface WhaleEvent {
  eventId: string;
  eventName: string;
  platform: Platform;
  size: number;
  price: number;
  priceChange: number;
  timestamp: number;
  category: Category;
  laggingMarkets: Array<{
    eventId: string;
    currentPrice: number;
    expectedPrice: number;
    discrepancy: number;
  }>;
}

export interface EventPrice {
  price: number;
  pricePercent: string;
  name: string;
  category: Category;
}

export interface ArbMatchesResponse {
  matches: ArbMatch[];
  meta: {
    lastDailyScanAt: string;
    nextDailyScanAt: string;
    totalMarkets: number;
    cachedAt: string;
    mode?: string;
  };
}

export interface ViolationsResponse {
  violations: RuleViolation[];
  count: number;
  since: string;
}

export interface WhalesResponse {
  events: WhaleEvent[];
  count: number;
  since: string;
}

export interface PricesResponse {
  prices: Record<string, EventPrice>;
  count: number;
  lastUpdate: string | null;
}

export interface StatsResponse {
  engine: {
    eventsTracked: number;
    totalEvents: number;
    rules: number;
    violations: number;
    whaleEvents: number;
  };
  kalshi: {
    marketsLoaded: number;
    tickersMapped: number;
  };
  polymarket: {
    marketsLoaded: number;
    slugsMapped: number;
  };
  recentViolations: number;
  recentWhales: number;
  lastPriceUpdate: string | null;
}
