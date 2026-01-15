import { CanonicalMarket, MatchedPair, ScanResult } from '../models/CanonicalMarket';
import { jaccardSimilarity } from '../constants/stopwords';
import { alertManager } from '../utils/alerts';
import { llmOracle } from '../utils/LLMOracle';
import dotenv from 'dotenv';
dotenv.config();

/**
 * OPERATING PARAMS from CONSTITUTION.md:
 * 
 * Same-event matching:
 *   jaccardAutoMatch: 0.70       - Auto-match if above this (no LLM needed)
 *   jaccardLLMThreshold: 0.35    - Send to LLM if 35-70%
 *   jaccardMinimum: 0.20         - Skip if below this
 *   priceDiffMaxCents: 40        - Max price diff for arb
 * 
 * Matching Rules (Priority Order):
 *   1. Same settlement date + high keyword overlap
 *   2. LLM verification for borderline cases
 *   3. Only alert if verified
 */

const DEFAULT_CONFIG = {
    priceDiffMaxCents: 40,
    jaccardAutoMatch: 0.70,
    jaccardLlmThreshold: 0.35,
    jaccardMin: 0.20,
    expiryDiffMaxDays: 7,
    minProfitBps: 100
};

function envNumber(name: string, fallback: number): number {
    const raw = process.env[name];
    if (!raw) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
}

function getMatchingConfig() {
    return {
        priceDiffMaxCents: envNumber('ARB_PRICE_DIFF_MAX_CENTS', DEFAULT_CONFIG.priceDiffMaxCents),
        jaccardAutoMatch: envNumber('ARB_JACCARD_AUTO', DEFAULT_CONFIG.jaccardAutoMatch),
        jaccardLlmThreshold: envNumber('ARB_JACCARD_LLM', DEFAULT_CONFIG.jaccardLlmThreshold),
        jaccardMin: envNumber('ARB_JACCARD_MIN', DEFAULT_CONFIG.jaccardMin),
        expiryDiffMaxDays: envNumber('ARB_EXPIRY_DIFF_MAX_DAYS', DEFAULT_CONFIG.expiryDiffMaxDays),
        minProfitBps: envNumber('ARB_MIN_PROFIT_BPS', DEFAULT_CONFIG.minProfitBps)
    };
}

export class MatchingEngine {
    /**
     * Scan for matching markets - accepts pre-fetched markets for speed
     */
    async scanWithMarkets(
        kalshiMarkets: CanonicalMarket[],
        polyMarkets: CanonicalMarket[],
        useLLM: boolean = false,
        sendAlerts: boolean = true
    ): Promise<ScanResult> {
        const startTime = Date.now();
        const config = getMatchingConfig();

        console.log('\n' + '═'.repeat(70));
        console.log('ARB OPPORTUNITY SCAN (Constitution v1.1)');
        console.log('═'.repeat(70));
        console.log(`Kalshi: ${kalshiMarkets.length} | Polymarket: ${polyMarkets.length}`);
        console.log(`Thresholds: Jaccard≥${config.jaccardMin * 100}%, LLM≥${config.jaccardLlmThreshold * 100}%, Auto≥${config.jaccardAutoMatch * 100}%`);
        console.log(`Checking ${(kalshiMarkets.length * polyMarkets.length).toLocaleString()} pairs...\n`);

        const matches: MatchedPair[] = [];
        const filterStats = {
            expiryFiltered: 0,
            priceDiffFiltered: 0,
            keywordFiltered: 0,
            jaccardFiltered: 0
        };
        let pairsChecked = 0;
        let llmCalls = 0;

        // Compare all Kalshi vs Polymarket pairs
        for (const k of kalshiMarkets) {
            for (const p of polyMarkets) {
                pairsChecked++;

                // FILTER 1: Expiry date must be similar (same settlement window)
                const expiryDiffDays = Math.abs(k.expiryTs - p.expiryTs) / 86400;
                if (expiryDiffDays > config.expiryDiffMaxDays) {
                    filterStats.expiryFiltered++;
                    continue;
                }

                // FILTER 2: Price difference check
                const priceDiff = Math.abs(k.yesPrice - p.yesPrice);
                if (priceDiff > config.priceDiffMaxCents) {
                    filterStats.priceDiffFiltered++;
                    continue;
                }

                // FILTER 3: Jaccard similarity (constitution minimum: 0.20)
                const score = jaccardSimilarity(k.keywords, p.keywords);
                if (score < config.jaccardMin) {
                    filterStats.jaccardFiltered++;
                    continue;
                }

                // Determine verification status per constitution priority
                let llmVerified = false;
                let verificationMethod = 'PENDING';

                if (score >= config.jaccardAutoMatch) {
                    // HIGH CONFIDENCE: Auto-verified (Jaccard >= 70%)
                    llmVerified = true;
                    verificationMethod = 'AUTO_HIGH_JACCARD';
                } else if (score >= config.jaccardLlmThreshold && useLLM) {
                    // BORDERLINE: Use LLM verification (Jaccard 35-70%)
                    llmCalls++;
                    try {
                        const llmResult = await llmOracle.verifyMatch(k, p);
                        llmVerified = llmResult.isMatch;
                        verificationMethod = llmVerified ? 'LLM_CONFIRMED' : 'LLM_REJECTED';
                    } catch {
                        verificationMethod = 'LLM_ERROR';
                    }
                } else {
                    // LOW CONFIDENCE: Skip or mark as unverified
                    verificationMethod = 'LOW_JACCARD_UNVERIFIED';
                }

                // Calculate arb opportunity
                const arbOpportunity = this.calculateArb(k, p);

                // Only include if verified OR has significant arb potential
                if (llmVerified || (arbOpportunity && arbOpportunity.expectedProfit >= config.minProfitBps / 100)) {
                    const match: MatchedPair = {
                        kalshi: k,
                        poly: p,
                        jaccardScore: score,
                        priceDiff: priceDiff,
                        expiryDiffDays: expiryDiffDays,
                        llmVerified: llmVerified,
                        arbOpportunity: arbOpportunity
                    };
                    matches.push(match);
                }
            }
        }

        const scanTime = Date.now() - startTime;

        // Print results
        this.printResults(matches, filterStats, pairsChecked, scanTime, llmCalls);

        // Send alerts for verified arb opportunities only
        if (sendAlerts) {
            await this.sendArbAlerts(matches, config.minProfitBps);
        }

        return {
            kalshiCount: kalshiMarkets.length,
            polyCount: polyMarkets.length,
            pairsChecked,
            matches,
            scanTimeMs: scanTime,
            filterStats
        };
    }

    private calculateArb(k: CanonicalMarket, p: CanonicalMarket): MatchedPair['arbOpportunity'] | undefined {
        // YES arbitrage: Buy YES cheap on one, sell YES expensive on other
        // If Kalshi YES + Poly NO < 100, profit exists
        const yesArbCost = k.yesPrice + (100 - p.yesPrice);
        const noArbCost = (100 - k.yesPrice) + p.yesPrice;

        if (yesArbCost < 100) {
            return {
                type: 'YES_ARB',
                spread: 100 - yesArbCost,
                expectedProfit: (100 - yesArbCost)
            };
        }

        if (noArbCost < 100) {
            return {
                type: 'NO_ARB',
                spread: 100 - noArbCost,
                expectedProfit: (100 - noArbCost)
            };
        }

        return undefined;
    }

    private printResults(
        matches: MatchedPair[],
        filterStats: any,
        pairsChecked: number,
        scanTime: number,
        llmCalls: number
    ) {
        console.log('─'.repeat(70));
        console.log(`Scan Time: ${(scanTime / 1000).toFixed(1)}s | Pairs: ${pairsChecked.toLocaleString()} | LLM Calls: ${llmCalls}`);
        console.log(`Filtered: expiry=${filterStats.expiryFiltered.toLocaleString()}, price=${filterStats.priceDiffFiltered.toLocaleString()}, jaccard=${filterStats.jaccardFiltered.toLocaleString()}`);
        console.log('─'.repeat(70));

        if (matches.length === 0) {
            console.log('\n⚠️  No verified matches found.\n');
            return;
        }

        // Separate verified vs unverified
        const verifiedMatches = matches.filter(m => m.llmVerified);
        const arbMatches = verifiedMatches.filter(m => m.arbOpportunity);

        console.log(`\n✓ VERIFIED: ${verifiedMatches.length} | 💰 ARB OPPORTUNITIES: ${arbMatches.length}`);

        if (verifiedMatches.length === 0) {
            console.log('No high-confidence matches found. Enable LLM for borderline verification.\n');
            return;
        }

        // Sort by arb profit, then Jaccard
        verifiedMatches.sort((a, b) => {
            const aProfit = a.arbOpportunity?.expectedProfit || 0;
            const bProfit = b.arbOpportunity?.expectedProfit || 0;
            if (aProfit !== bProfit) return bProfit - aProfit;
            return b.jaccardScore - a.jaccardScore;
        });

        console.log('\n' + '═'.repeat(70));
        console.log('VERIFIED MATCHES');
        console.log('═'.repeat(70));

        for (const m of verifiedMatches.slice(0, 10)) {
            const arbIcon = m.arbOpportunity ? '💰' : '  ';

            console.log(`\n${arbIcon} [✓] Jaccard: ${(m.jaccardScore * 100).toFixed(0)}% | Expiry Δ: ${m.expiryDiffDays.toFixed(0)}d`);
            console.log(`   K: ${m.kalshi.question.slice(0, 65)}...`);
            console.log(`   P: ${m.poly.question.slice(0, 65)}...`);
            console.log(`   Prices: K=${m.kalshi.yesPrice.toFixed(0)}¢ | P=${m.poly.yesPrice.toFixed(0)}¢ | Diff=${m.priceDiff.toFixed(0)}¢`);

            if (m.arbOpportunity) {
                console.log(`   🎯 ${m.arbOpportunity.type}: ${m.arbOpportunity.spread.toFixed(1)}¢ spread = ${m.arbOpportunity.expectedProfit.toFixed(1)}% profit`);
            }
        }

        if (verifiedMatches.length > 10) {
            console.log(`\n... and ${verifiedMatches.length - 10} more verified matches`);
        }

        console.log('\n' + '═'.repeat(70) + '\n');
    }

    private async sendArbAlerts(matches: MatchedPair[], minProfitBps: number): Promise<void> {
        // Only alert on VERIFIED arb opportunities with profit >= 1%
        const alertableOpportunities = matches.filter(m =>
            m.arbOpportunity &&
            m.arbOpportunity.expectedProfit >= minProfitBps / 100 &&
            m.llmVerified  // Must be verified!
        );

        for (const m of alertableOpportunities.slice(0, 3)) {
            await alertManager.sendAlert({
                id: `arb-${m.kalshi.id}-${m.poly.id}`,
                type: 'SAME_EVENT',
                source: `${m.kalshi.platform}:${m.kalshi.id}`,
                target: `${m.poly.platform}:${m.poly.id}`,
                profitPotential: (m.arbOpportunity?.expectedProfit || 0) / 100,
                description: `${m.arbOpportunity?.type}: Jaccard ${(m.jaccardScore * 100).toFixed(0)}% VERIFIED`,
                metadata: {
                    kalshiQuestion: m.kalshi.question,
                    polyQuestion: m.poly.question,
                    kalshiPrice: m.kalshi.yesPrice,
                    polyPrice: m.poly.yesPrice,
                    spread: m.arbOpportunity?.spread
                }
            });
        }
    }
}
