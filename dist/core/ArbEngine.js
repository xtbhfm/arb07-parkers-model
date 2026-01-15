"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ArbEngine = void 0;
class ArbEngine {
    minEdgeBps = 100; // 1% minimum profit target
    maxRiskCap = 5000; // $5000 max size per leg
    constructor() { }
    /**
     * Universal Arb Calculation
     * DOES NOT CARE about domain (Sports vs Fed).
     * Only cares about math + plugins' risk penalties.
     */
    computeEdge(bookA, bookB, match) {
        if (!match.isMatch)
            return null;
        // 1. Calculate Costs
        const feeA = bookA.fees / 10000;
        const feeB = bookB.fees / 10000;
        const buffer = match.riskPenalty / 10000; // Plugin-derived risk buffer
        // 2. Scenario 1: Buy A, Sell B
        // We buy at A's Ask, Sell at B's Bid
        const costBuyA = bookA.bestAsk * (1 + feeA);
        const revSellB = bookB.bestBid * (1 - feeB);
        // Profit = Revenue - Cost - RiskBuffer
        const profit1 = revSellB - costBuyA - buffer;
        // 3. Scenario 2: Buy B, Sell A
        const costBuyB = bookB.bestAsk * (1 + feeB);
        const revSellA = bookA.bestBid * (1 - feeA);
        const profit2 = revSellA - costBuyB - buffer;
        if (profit1 > (this.minEdgeBps / 10000)) {
            return {
                id: `ARB-${Date.now()}`,
                buyPlatform: 'A',
                sellPlatform: 'B',
                marketA: 'N/A', // IDs would be passed in full implementation
                marketB: 'N/A',
                edgeNet: profit1,
                maxSize: Math.min(bookA.askDepth, bookB.bidDepth, this.maxRiskCap),
                isExecutable: true,
                timestamp: Date.now()
            };
        }
        if (profit2 > (this.minEdgeBps / 10000)) {
            return {
                id: `ARB-${Date.now()}`,
                buyPlatform: 'B',
                sellPlatform: 'A',
                marketA: 'N/A',
                marketB: 'N/A',
                edgeNet: profit2,
                maxSize: Math.min(bookB.askDepth, bookA.bidDepth, this.maxRiskCap),
                isExecutable: true,
                timestamp: Date.now()
            };
        }
        return null;
    }
}
exports.ArbEngine = ArbEngine;
