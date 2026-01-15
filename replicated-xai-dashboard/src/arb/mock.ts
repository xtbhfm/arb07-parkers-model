import { ArbMatchesResponse } from "./types";

const now = new Date();
const oneHour = 60 * 60 * 1000;
const oneDay = 24 * oneHour;

const iso = (date: Date) => date.toISOString();

export const mockResponse: ArbMatchesResponse = {
  matches: [
    {
      id: "arb-001",
      source: {
        platform: "KALSHI",
        id: "KALSHI:ELON-TRILLION",
        question: "Will Elon Musk become a trillionaire by 2030?",
        yesPrice: 42.5,
        category: "TECH",
      },
      target: {
        platform: "POLYMARKET",
        id: "POLY:ELON-TRILLION",
        question: "Elon Musk to be a trillionaire by 2030?",
        yesPrice: 48.2,
        category: "TECH",
      },
      type: "YES_ARB",
      priceDiff: 5.7,
      expectedProfit: 3.8,
      jaccardScore: 0.86,
      firstSeenAt: iso(new Date(now.getTime() - 4 * oneHour)),
      lastSeenAt: iso(new Date(now.getTime() - 12 * 60 * 1000)),
      status: "ACTIVE",
      windowSeconds: 180,
      verified: true,
    },
    {
      id: "arb-002",
      source: {
        platform: "POLYMARKET",
        id: "POLY:BTC-90K",
        question: "Bitcoin above $90k by end of Q2?",
        yesPrice: 61.0,
        category: "CRYPTO",
      },
      target: {
        platform: "KALSHI",
        id: "KALSHI:BTC-90K",
        question: "Will BTC be above $90,000 by June 30?",
        yesPrice: 56.3,
        category: "CRYPTO",
      },
      type: "NO_ARB",
      priceDiff: 4.7,
      expectedProfit: 2.1,
      jaccardScore: 0.74,
      firstSeenAt: iso(new Date(now.getTime() - 22 * oneHour)),
      lastSeenAt: iso(new Date(now.getTime() - 25 * 60 * 1000)),
      status: "ACTIVE",
      windowSeconds: 240,
      verified: true,
    },
    {
      id: "arb-003",
      source: {
        platform: "KALSHI",
        id: "KALSHI:CPI-APR",
        question: "Will April CPI be above 3.5%?",
        yesPrice: 33.9,
        category: "MACRO",
      },
      target: {
        platform: "POLYMARKET",
        id: "POLY:CPI-APR",
        question: "US CPI YoY above 3.5% in April?",
        yesPrice: 36.4,
        category: "MACRO",
      },
      type: "YES_ARB",
      priceDiff: 2.5,
      expectedProfit: 1.4,
      jaccardScore: 0.62,
      firstSeenAt: iso(new Date(now.getTime() - 2 * oneDay)),
      lastSeenAt: iso(new Date(now.getTime() - 6 * oneHour)),
      status: "STALE",
      windowSeconds: 90,
      verified: false,
    },
  ],
  meta: {
    lastDailyScanAt: iso(new Date(now.getTime() - oneDay)),
    nextDailyScanAt: iso(new Date(now.getTime() + oneDay)),
    totalMarkets: 1246,
    cachedAt: iso(now),
  },
};
