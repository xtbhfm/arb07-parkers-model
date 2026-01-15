import { useState } from "react";
import {
  useArbs,
  useViolations,
  useWhales,
  useStats,
  useHealth,
  useFilteredMatches,
  useSearchMatches,
  useForceRefresh,
} from "./arb/hooks";
import { ArbMatch, RuleViolation, WhaleEvent, Category } from "./arb/types";

const CATEGORIES: Array<Category | "ALL"> = [
  "ALL",
  "POLITICS",
  "SPORTS",
  "MACRO",
  "CRYPTO",
  "GEOPOLITICAL",
  "OTHER",
];

type TabType = "violations" | "whales" | "prices";

export function ArbApp() {
  const [activeTab, setActiveTab] = useState<TabType>("violations");
  const [categoryFilter, setCategoryFilter] = useState<Category | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Hooks
  const { matches, loading: arbsLoading, lastUpdate } = useArbs();
  const { violations, loading: violationsLoading } = useViolations();
  const { whales, loading: whalesLoading } = useWhales();
  const { stats, loading: statsLoading } = useStats();
  const { healthy, checking } = useHealth();
  const { doRefresh, refreshing } = useForceRefresh();

  // Filter & search
  const filteredMatches = useFilteredMatches(matches, categoryFilter);
  const searchedMatches = useSearchMatches(filteredMatches, searchQuery);

  // Filter violations and whales by category
  const filteredViolations =
    categoryFilter === "ALL"
      ? violations
      : violations.filter((v) => v.category === categoryFilter);
  const filteredWhales =
    categoryFilter === "ALL"
      ? whales
      : whales.filter((w) => w.category === categoryFilter);

  return (
    <div className="arb-app">
      {/* Header */}
      <header className="arb-header">
        <div className="header-content">
          <h1>Rule-Based Arb Monitor</h1>
          <div className="header-status">
            <span className={`status-dot ${healthy ? "healthy" : "unhealthy"}`} />
            <span>{healthy ? "Connected" : checking ? "Checking..." : "Disconnected"}</span>
            {lastUpdate && (
              <span className="last-update">
                Last: {lastUpdate.toLocaleTimeString()}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Stats Bar */}
      <div className="stats-bar">
        <div className="stat">
          <span className="stat-value">{stats?.engine.eventsTracked || 0}</span>
          <span className="stat-label">Events Tracked</span>
        </div>
        <div className="stat">
          <span className="stat-value">{stats?.engine.rules || 0}</span>
          <span className="stat-label">Rules</span>
        </div>
        <div className="stat highlight">
          <span className="stat-value">{violations.length}</span>
          <span className="stat-label">Active Violations</span>
        </div>
        <div className="stat">
          <span className="stat-value">{whales.length}</span>
          <span className="stat-label">Whale Events</span>
        </div>
        <button
          className="refresh-btn"
          onClick={doRefresh}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing..." : "Force Refresh"}
        </button>
      </div>

      {/* Category Filter */}
      <div className="category-tabs">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            className={`category-tab ${categoryFilter === cat ? "active" : ""}`}
            onClick={() => setCategoryFilter(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="search-container">
        <input
          type="text"
          className="search-input"
          placeholder="Search events..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      {/* Tabs */}
      <div className="view-tabs">
        <button
          className={`view-tab ${activeTab === "violations" ? "active" : ""}`}
          onClick={() => setActiveTab("violations")}
        >
          🚨 Rule Violations ({filteredViolations.length})
        </button>
        <button
          className={`view-tab ${activeTab === "whales" ? "active" : ""}`}
          onClick={() => setActiveTab("whales")}
        >
          🐋 Whale Events ({filteredWhales.length})
        </button>
        <button
          className={`view-tab ${activeTab === "prices" ? "active" : ""}`}
          onClick={() => setActiveTab("prices")}
        >
          📊 All Prices
        </button>
      </div>

      {/* Content */}
      <main className="arb-content">
        {activeTab === "violations" && (
          <ViolationsView
            violations={filteredViolations}
            loading={violationsLoading}
          />
        )}
        {activeTab === "whales" && (
          <WhalesView whales={filteredWhales} loading={whalesLoading} />
        )}
        {activeTab === "prices" && (
          <PricesView matches={searchedMatches} loading={arbsLoading} />
        )}
      </main>

      {/* Footer */}
      <footer className="arb-footer">
        <span>Mode: Rule-Based (No Discovery)</span>
        <span>•</span>
        <span>
          Kalshi: {stats?.kalshi.marketsLoaded || 0} markets | Polymarket:{" "}
          {stats?.polymarket.marketsLoaded || 0} markets
        </span>
      </footer>
    </div>
  );
}

/**
 * Violations View - Shows rule violations (arb opportunities)
 */
function ViolationsView({
  violations,
  loading,
}: {
  violations: RuleViolation[];
  loading: boolean;
}) {
  if (loading) {
    return <div className="loading">Loading violations...</div>;
  }

  if (violations.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">✓</div>
        <h3>No Rule Violations</h3>
        <p>All mathematical rules are holding. Markets are efficient (for now).</p>
      </div>
    );
  }

  return (
    <div className="violations-grid">
      {violations.map((v, i) => (
        <div key={`${v.eventA}-${v.eventB}-${v.timestamp}-${i}`} className="violation-card">
          <div className="violation-header">
            <span className="violation-type">
              {v.ruleType === "mutually_exclusive" ? "Mutual Exclusive" : "Implication"}
            </span>
            <span className="violation-profit">
              +{(v.profitPotential * 100).toFixed(2)}%
            </span>
          </div>
          <div className="violation-events">
            <div className="violation-event">
              <span className="event-name">{v.eventAName}</span>
              <span className="event-price">{(v.priceA * 100).toFixed(1)}%</span>
            </div>
            <div className="violation-plus">+</div>
            <div className="violation-event">
              <span className="event-name">{v.eventBName}</span>
              <span className="event-price">{(v.priceB * 100).toFixed(1)}%</span>
            </div>
          </div>
          <div className="violation-math">
            <span className="actual-sum">
              = {(v.actualSum * 100).toFixed(1)}%
            </span>
            <span className="expected-sum">
              (should be {(v.expectedSum * 100).toFixed(0)}%)
            </span>
          </div>
          <div className="violation-footer">
            <span className="category-badge">{v.category}</span>
            <span className="timestamp">
              {new Date(v.timestamp).toLocaleTimeString()}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Whales View - Shows whale events with lagging markets
 */
function WhalesView({
  whales,
  loading,
}: {
  whales: WhaleEvent[];
  loading: boolean;
}) {
  if (loading) {
    return <div className="loading">Loading whale events...</div>;
  }

  if (whales.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">🐋</div>
        <h3>No Whale Activity</h3>
        <p>No large trades detected recently.</p>
      </div>
    );
  }

  return (
    <div className="whales-grid">
      {whales.map((w, i) => (
        <div key={`${w.eventId}-${w.timestamp}-${i}`} className="whale-card">
          <div className="whale-header">
            <span className="whale-icon">🐋</span>
            <span className="whale-size">${w.size.toLocaleString()}</span>
            <span className="whale-platform">{w.platform}</span>
          </div>
          <div className="whale-event">
            <span className="event-name">{w.eventName}</span>
            <span className="event-price">
              {(w.price * 100).toFixed(1)}%
              {w.priceChange !== 0 && (
                <span className={`price-change ${w.priceChange > 0 ? "up" : "down"}`}>
                  {w.priceChange > 0 ? "+" : ""}
                  {(w.priceChange * 100).toFixed(1)}%
                </span>
              )}
            </span>
          </div>
          {w.laggingMarkets.length > 0 && (
            <div className="lagging-markets">
              <div className="lagging-header">📈 Lagging Markets:</div>
              {w.laggingMarkets.map((lag, j) => (
                <div key={j} className="lagging-market">
                  <span className="lag-event">{lag.eventId}</span>
                  <span className="lag-prices">
                    {(lag.currentPrice * 100).toFixed(1)}% → {(lag.expectedPrice * 100).toFixed(1)}%
                  </span>
                  <span className="lag-discrepancy">
                    Gap: {(lag.discrepancy * 100).toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="whale-footer">
            <span className="category-badge">{w.category}</span>
            <span className="timestamp">
              {new Date(w.timestamp).toLocaleTimeString()}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Prices View - Shows all tracked event prices
 */
function PricesView({
  matches,
  loading,
}: {
  matches: ArbMatch[];
  loading: boolean;
}) {
  if (loading) {
    return <div className="loading">Loading prices...</div>;
  }

  // Extract unique events from matches
  const events = new Map<string, { name: string; price: number; platform: string; category: string }>();
  for (const m of matches) {
    if (!events.has(m.source.id)) {
      events.set(m.source.id, {
        name: m.source.question,
        price: m.source.yesPrice,
        platform: m.source.platform,
        category: m.source.category,
      });
    }
    if (!events.has(m.target.id)) {
      events.set(m.target.id, {
        name: m.target.question,
        price: m.target.yesPrice,
        platform: m.target.platform,
        category: m.target.category,
      });
    }
  }

  if (events.size === 0) {
    return (
      <div className="empty-state">
        <div className="empty-icon">📊</div>
        <h3>No Price Data</h3>
        <p>Waiting for market data...</p>
      </div>
    );
  }

  return (
    <div className="prices-table">
      <div className="table-header">
        <span className="col-event">Event</span>
        <span className="col-price">Price</span>
        <span className="col-platform">Platform</span>
        <span className="col-category">Category</span>
      </div>
      {Array.from(events.entries()).map(([id, event]) => (
        <div key={id} className="table-row">
          <span className="col-event">{event.name}</span>
          <span className="col-price">{event.price.toFixed(1)}%</span>
          <span className="col-platform">{event.platform}</span>
          <span className="col-category">
            <span className="category-badge">{event.category}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

export default ArbApp;
