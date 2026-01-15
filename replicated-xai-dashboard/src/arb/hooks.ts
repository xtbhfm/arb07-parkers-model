import { useState, useEffect, useCallback } from "react";
import {
  ArbMatch,
  RuleViolation,
  WhaleEvent,
  EventPrice,
  StatsResponse,
  Category,
} from "./types";
import {
  fetchArbs,
  fetchViolations,
  fetchWhales,
  fetchPrices,
  fetchStats,
  forceRefresh,
  checkHealth,
} from "./api";

const POLL_INTERVAL_MS = 5000;
const PRICES_POLL_INTERVAL_MS = 3000;

/**
 * Hook to fetch and poll arbitrage matches
 */
export function useArbs(pollInterval = POLL_INTERVAL_MS) {
  const [matches, setMatches] = useState<ArbMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchArbs();
      setMatches(data.matches);
      setLastUpdate(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, pollInterval);
    return () => clearInterval(interval);
  }, [refresh, pollInterval]);

  return { matches, loading, error, lastUpdate, refresh };
}

/**
 * Hook to fetch rule violations
 */
export function useViolations(pollInterval = POLL_INTERVAL_MS) {
  const [violations, setViolations] = useState<RuleViolation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchViolations();
      setViolations(data.violations);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, pollInterval);
    return () => clearInterval(interval);
  }, [refresh, pollInterval]);

  return { violations, loading, error, refresh };
}

/**
 * Hook to fetch whale events
 */
export function useWhales(pollInterval = POLL_INTERVAL_MS) {
  const [whales, setWhales] = useState<WhaleEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchWhales();
      setWhales(data.events);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, pollInterval);
    return () => clearInterval(interval);
  }, [refresh, pollInterval]);

  return { whales, loading, error, refresh };
}

/**
 * Hook to fetch live prices
 */
export function usePrices(pollInterval = PRICES_POLL_INTERVAL_MS) {
  const [prices, setPrices] = useState<Record<string, EventPrice>>({});
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchPrices();
      setPrices(data.prices);
      setLastUpdate(data.lastUpdate);
    } catch (err) {
      console.error("Prices fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, pollInterval);
    return () => clearInterval(interval);
  }, [refresh, pollInterval]);

  return { prices, loading, lastUpdate, refresh };
}

/**
 * Hook to fetch system stats
 */
export function useStats(pollInterval = 10000) {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await fetchStats();
      setStats(data);
    } catch (err) {
      console.error("Stats fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, pollInterval);
    return () => clearInterval(interval);
  }, [refresh, pollInterval]);

  return { stats, loading, refresh };
}

/**
 * Hook for server health
 */
export function useHealth(pollInterval = 10000) {
  const [healthy, setHealthy] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const check = async () => {
      setChecking(true);
      const ok = await checkHealth();
      setHealthy(ok);
      setChecking(false);
    };
    check();
    const interval = setInterval(check, pollInterval);
    return () => clearInterval(interval);
  }, [pollInterval]);

  return { healthy, checking };
}

/**
 * Hook to filter matches by category
 */
export function useFilteredMatches(
  matches: ArbMatch[],
  categoryFilter: Category | "ALL"
) {
  const [filtered, setFiltered] = useState<ArbMatch[]>([]);

  useEffect(() => {
    if (categoryFilter === "ALL") {
      setFiltered(matches);
    } else {
      setFiltered(
        matches.filter(
          (m) =>
            m.source.category === categoryFilter ||
            m.target.category === categoryFilter
        )
      );
    }
  }, [matches, categoryFilter]);

  return filtered;
}

/**
 * Hook to search matches
 */
export function useSearchMatches(matches: ArbMatch[], searchQuery: string) {
  const [results, setResults] = useState<ArbMatch[]>([]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setResults(matches);
      return;
    }

    const query = searchQuery.toLowerCase();
    setResults(
      matches.filter(
        (m) =>
          m.source.question.toLowerCase().includes(query) ||
          m.target.question.toLowerCase().includes(query) ||
          m.source.id.toLowerCase().includes(query) ||
          m.target.id.toLowerCase().includes(query)
      )
    );
  }, [matches, searchQuery]);

  return results;
}

/**
 * Force refresh utility
 */
export function useForceRefresh() {
  const [refreshing, setRefreshing] = useState(false);

  const doRefresh = useCallback(async () => {
    setRefreshing(true);
    await forceRefresh();
    setRefreshing(false);
  }, []);

  return { doRefresh, refreshing };
}
