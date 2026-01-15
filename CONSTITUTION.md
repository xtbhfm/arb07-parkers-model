# ARB Engine Constitution v1.1

> The governing document for what this system does, how it behaves, and what it will never do.

---

## 🎯 Mission Statement

**Find correlation arbitrage opportunities in prediction markets by detecting price update lag between related markets.**

We are NOT:
- Executing trades (viewing only)
- Predicting outcomes
- Competing with HFT bots on mathematical arbs

We ARE:
- Mining correlations from historical data
- Detecting whale activity as information signals
- Measuring update lag between correlated markets
- Alerting on "dumbness corridors" where slow markets haven't caught up

---

## 📊 Scope: What We Monitor

### Platforms
| Platform | Status | Rate Limit | Notes |
|----------|--------|------------|-------|
| Polymarket | ✅ Active | 60 req/min | Primary source (conservative) |
| Kalshi | ✅ Active | 30 req/min | Secondary source (conservative) |

### Market Filters (Hard Rules)
```typescript
const MARKET_FILTERS = {
  // ONLY active markets - never closed/resolved
  status: 'ACTIVE_ONLY',
  
  // Minimum liquidity to be tradeable
  minLiquidity: 500,        // $500 minimum
  
  // Skip markets about to expire (stale)
  minTimeToExpiry: 86400,   // 24 hours minimum
  
  // Skip already-resolved prices
  priceResolvedHigh: 99,    // >99% = basically resolved
  priceResolvedLow: 1,      // <1% = basically resolved
};
```

---

## ⚡ Rate Limiting (Non-Negotiable)

```typescript
const RATE_LIMITS = {
  polymarket: {
    requestsPerMinute: 60,     // Conservative (limit is ~100)
    burstLimit: 10,            // Max concurrent requests
    retryAfterMs: 2000,        // Wait on 429
    backoffMultiplier: 2,      // Exponential backoff
  },
  
  kalshi: {
    requestsPerMinute: 30,     // Conservative (limit is ~50)
    burstLimit: 5,
    retryAfterMs: 3000,
    backoffMultiplier: 2,
  },
  
  openai: {
    requestsPerMinute: 20,     // LLM verification calls
    maxTokensPerCall: 500,
    model: 'gpt-4o-mini',      // Cost-effective
  },
};
```

---

## 🗄️ Data Retention Policy

```typescript
const DATA_RETENTION = {
  priceTicks: 30,      // Days to keep tick data in Redis
  correlations: 90,    // Days to keep correlation analysis
  alerts: 7,           // Days to keep alert history
  whaleEvents: 14,     // Days to keep whale event logs
  
  // Cleanup schedule
  cleanupCron: '0 3 * * *',  // Run at 3am daily
};
```

### Redis Schema
```typescript
// Price ticks (for correlation analysis)
`price:${marketId}:${timestamp}` = JSON.stringify({
  price: number,       // 0-100 scale
  volume: number,      // USD
  timestamp: number    // Unix timestamp
});

// Correlations (computed daily)
`corr:${marketA}:${marketB}` = JSON.stringify({
  correlation: number,   // -1 to 1
  lagSeconds: number,    // Optimal lag
  pValue: number,        // Statistical significance
  responseRatio: number, // How much B moves per 1% A move
  lastUpdated: number,
  sampleSize: number
});

// Whale events
`whale:${timestamp}:${marketId}` = JSON.stringify({
  orderSize: number,
  priceImpact: number,
  direction: 'BUY' | 'SELL',
  correlatedMarkets: string[]  // Pre-computed from corr database
});

// Active alerts (with TTL)
`alert:${alertId}` = JSON.stringify({
  type: 'LAG' | 'WHALE' | 'SAME_EVENT',
  opportunity: {...},
  createdAt: number,
  expiresAt: number
});
```

---

## 🛡️ Error Recovery Strategy

```typescript
const ERROR_HANDLING = {
  // Circuit breaker
  maxConsecutiveErrors: 3,
  circuitBreakerTimeout: 300_000, // 5 minutes cooldown
  
  // Fallback behavior
  fallbackToCache: true,          // Use cached data if API fails
  cacheMaxAge: 300_000,           // Max 5 minute old cache
  
  // Platform-specific recovery
  platformRecovery: {
    polymarket: {
      onError: 'RETRY_WITH_BACKOFF',
      maxRetries: 3,
      fallback: 'USE_CACHED_MARKETS'
    },
    kalshi: {
      onError: 'RETRY_WITH_BACKOFF',
      maxRetries: 3,
      fallback: 'USE_CACHED_MARKETS'
    },
    redis: {
      onError: 'RECONNECT',
      maxRetries: 5,
      fallback: 'IN_MEMORY_QUEUE'  // Queue writes, replay on reconnect
    }
  }
};
```

---

## 📈 Performance Monitoring

```typescript
const METRICS = {
  // Tracked metrics
  scanDuration: 'histogram',      // How long each scan takes
  apiLatency: 'histogram',        // Per-platform API response time
  opportunitiesFound: 'counter',  // Total opportunities detected
  alertsSent: 'counter',          // Total alerts sent
  falsePositives: 'counter',      // Manually tagged false positives
  
  // Health checks
  healthEndpoint: '/health',
  readinessProbe: '/ready',
  
  // Logging levels
  logLevel: process.env.LOG_LEVEL || 'info',
};
```

---

## 🔬 The Three Detection Engines

### 1. Same-Event Matching (Existing - Evolve)
Find markets on different platforms about the same event.
- **Input**: Kalshi markets + Polymarket markets
- **Method**: Jaccard similarity + LLM verification
- **Output**: Matched pairs with price discrepancy

```typescript
const MATCHING_RULES = {
  // Priority 1: Identical slugs/tickers
  // Priority 2: Same settlement date + same outcome keywords
  // Priority 3: LLM verification for borderline cases
  
  // Mathematical links (perfect correlation)
  mathematicalPairs: [
    { pattern: '{X} wins', inverse: '{X} loses', correlation: 1.0 },
    { pattern: '{X} wins', inverse: '{Y} wins', correlation: -1.0, sameElection: true },
  ]
};
```

### 2. Correlation Engine (NEW - Core Value)
**This is the core of the system. Build FIRST.**

```typescript
class CorrelationEngine {
  // Run daily to build correlation database
  async analyzeHistoricalCorrelations(): Promise<CorrelationPair[]> {
    // For each market pair in last 30 days:
    // 1. Calculate Pearson correlation of price returns
    // 2. Compute cross-correlation to find optimal lag
    // 3. Test statistical significance (p < 0.05)
    // 4. Calculate response ratio (how much B moves per 1% A move)
    // 5. Store if: corr > 0.7, lag > 30s, p < 0.05
  }
  
  // Run in real-time when whale detected
  async findLaggingMarkets(sourceMove: MarketMove): Promise<LagOpportunity[]> {
    // 1. Look up pre-computed correlations for source market
    // 2. For each correlated market B:
    //    - expected_move = source_move * response_ratio
    //    - actual_move = current_price - price_before_source_move
    // 3. If actual < expected * 0.7, flag as lagging
    // 4. Calculate remaining window based on historical lag
  }
}
```

### 3. Whale Detection (NEW - Build After Correlation)
Detect large orders that signal informed trading.

```typescript
const WHALE_THRESHOLDS = {
  // Absolute thresholds
  absoluteUsd: 10_000,           // Single order > $10k
  
  // Relative thresholds (more robust)
  relativeToVolume: 0.10,        // >10% of 24h volume
  volumeSpikeMultiplier: 5,      // 5x normal 1-minute volume
  
  // Filters to reduce noise
  minPoolLiquidity: 50_000,      // Ignore whales in tiny pools
  ignoreNearExpiry: 24 * 3600,   // Ignore within 24h of expiry
  ignoreResolvedRange: true,     // Ignore if price >95% or <5%
};
```

---

## 🚨 Alert System

```typescript
const ALERT_CONFIG = {
  // Channels
  channels: {
    console: true,          // Always log to console
    discord: false,         // Enable in production
    email: false,           // For high-value alerts only
  },
  
  // Cooldowns (prevent spam)
  cooldowns: {
    sameMarketPair: 300_000,   // 5 minutes between alerts for same pair
    sameOpportunityType: 60_000, // 1 minute between same type
  },
  
  // Thresholds for different channels
  discordMinProfit: 0.02,    // 2% minimum for Discord
  emailMinProfit: 0.05,      // 5% minimum for email
};
```

---

## � Codebase Structure (Target State)

```
src/
├── connectors/           # Platform API clients
│   ├── PolymarketConnector.ts   ✅ KEEP (add rate limiting)
│   ├── KalshiConnector.ts       ✅ KEEP (add rate limiting)
│   └── types.ts                 🆕 NEW (shared types)
│
├── core/
│   ├── MatchingEngine.ts        ✅ KEEP (same-event arbs)
│   ├── CorrelationEngine.ts     🆕 NEW (correlation mining) ⭐ PRIORITY
│   ├── WhaleDetector.ts         🆕 NEW (volume anomalies)
│   └── LagTracker.ts            🆕 NEW (update lag measurement)
│
├── models/
│   ├── CanonicalMarket.ts       ✅ KEEP (core data model)
│   ├── CorrelationPair.ts       🆕 NEW
│   └── WhaleEvent.ts            🆕 NEW
│
├── storage/
│   ├── redis.ts                 ✅ KEEP (evolve for price history)
│   ├── priceHistory.ts          🆕 NEW (tick storage)
│   └── cleanup.ts               🆕 NEW (data retention)
│
├── utils/
│   ├── rateLimiter.ts           🆕 NEW
│   ├── errorRecovery.ts         🆕 NEW
│   ├── metrics.ts               🆕 NEW
│   ├── alerts.ts                🆕 NEW
│   ├── LLMOracle.ts             ✅ KEEP
│   └── stopwords.ts             ✅ KEEP
│
└── index.ts                     🔄 REWRITE
```

### Files to DELETE
```
❌ src/index.ts              # Broken, rewrite
❌ src/cli.ts                # Not needed
❌ src/inspect_apis.ts       # Debug file
❌ src/core/ArbEngine.ts     # Execution-focused
❌ src/matching/ProofMatcher.ts  # Redundant
❌ src/plugins/*             # Not needed
❌ src/models/CanonicalOutcome.ts
❌ src/models/ProofCarry.ts
❌ dashboard.js
❌ blender_renderer.py       # Wrong project
```

---

## 🚦 Operating Parameters

```typescript
const OPERATING_PARAMS = {
  // Scan frequency
  scanIntervalMs: 60_000,       // Full scan every 60s
  priceTickIntervalMs: 10_000,  // Price recording every 10s
  correlationRebuildHour: 3,    // Rebuild correlations at 3am
  
  // Same-event matching
  jaccardAutoMatch: 0.70,
  jaccardLLMThreshold: 0.35,
  jaccardMinimum: 0.20,
  priceDiffMaxCents: 40,
  
  // Correlation thresholds
  correlationMinimum: 0.70,
  lagMinimumSeconds: 30,
  pValueMaximum: 0.05,
  historyWindowDays: 30,
  
  // Opportunity thresholds
  minProfitBps: 100,            // 1% minimum
  lagCatchupThreshold: 0.70,    // Alert if <70% of expected move
};
```

---

## ❌ What We Will NEVER Do

1. **Never execute trades** - Viewing/alerting only
2. **Never exceed rate limits** - Stay 50% below published limits
3. **Never store credentials in code** - `.env` only
4. **Never monitor closed markets** - Active only
5. **Never alert without cooldown** - Prevent spam
6. **Never ignore statistical significance** - p < 0.05 required
7. **Never compute correlations in real-time** - Pre-compute daily

---

## ✅ Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Uptime | >99% | Consecutive runs without crash |
| Rate limit violations | 0 | Never hit 429 |
| Correlation accuracy | >80% | Predicted vs actual moves |
| Alert quality | <10% FP | Manual review |
| Lag prediction | ±30s | Predicted vs actual convergence |

---

## 📅 Implementation Timeline (Realistic)

### Weeks 1-2: Foundation
- [x] Create CONSTITUTION.md
- [ ] Delete unused files
- [ ] Implement rate limiting
- [ ] Add error recovery
- [ ] Basic data storage
- [ ] Verify build and runtime

### Weeks 3-4: Correlation Engine (FOCUS HERE)
- [ ] Implement price tick storage
- [ ] Build correlation calculator
- [ ] Add lag detection
- [ ] Test with known correlated pairs
- [ ] Build correlation database

### Weeks 5-6: Whale Detection
- [ ] Volume anomaly detection
- [ ] Link to correlation database
- [ ] Alert system with cooldowns

### Weeks 7-8: Polish
- [ ] Web dashboard
- [ ] Historical analysis
- [ ] Performance tracking

---

> **Version**: 1.1.0
> **Last Updated**: 2026-01-11
> **Status**: APPROVED - Ready for Execution
