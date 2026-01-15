import {
  ArbMatchesResponse,
  ViolationsResponse,
  WhalesResponse,
  PricesResponse,
  StatsResponse,
} from "./types";

const API_BASE = "http://localhost:3001";

/**
 * Fetch arbitrage matches (rule violations formatted as matches)
 */
export async function fetchArbs(): Promise<ArbMatchesResponse> {
  try {
    const response = await fetch(`${API_BASE}/arbs`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error("[API] fetchArbs error:", error);
    return {
      matches: [],
      meta: {
        lastDailyScanAt: new Date().toISOString(),
        nextDailyScanAt: new Date().toISOString(),
        totalMarkets: 0,
        cachedAt: new Date().toISOString(),
        mode: "rule-based",
      },
    };
  }
}

/**
 * Fetch raw rule violations
 */
export async function fetchViolations(
  since?: number
): Promise<ViolationsResponse> {
  try {
    const url = since
      ? `${API_BASE}/violations?since=${since}`
      : `${API_BASE}/violations`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error("[API] fetchViolations error:", error);
    return { violations: [], count: 0, since: new Date().toISOString() };
  }
}

/**
 * Fetch whale events
 */
export async function fetchWhales(since?: number): Promise<WhalesResponse> {
  try {
    const url = since ? `${API_BASE}/whales?since=${since}` : `${API_BASE}/whales`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error("[API] fetchWhales error:", error);
    return { events: [], count: 0, since: new Date().toISOString() };
  }
}

/**
 * Fetch current prices for all events
 */
export async function fetchPrices(): Promise<PricesResponse> {
  try {
    const response = await fetch(`${API_BASE}/prices`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error("[API] fetchPrices error:", error);
    return { prices: {}, count: 0, lastUpdate: null };
  }
}

/**
 * Fetch system stats
 */
export async function fetchStats(): Promise<StatsResponse | null> {
  try {
    const response = await fetch(`${API_BASE}/stats`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.error("[API] fetchStats error:", error);
    return null;
  }
}

/**
 * Force a price refresh
 */
export async function forceRefresh(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/refresh`, { method: "POST" });
    return response.ok;
  } catch (error) {
    console.error("[API] forceRefresh error:", error);
    return false;
  }
}

/**
 * Health check
 */
export async function checkHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE}/health`);
    return response.ok;
  } catch {
    return false;
  }
}
