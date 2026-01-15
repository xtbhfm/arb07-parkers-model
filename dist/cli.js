"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const MatchingEngine_1 = require("./core/MatchingEngine");
async function main() {
    const args = process.argv.slice(2);
    const useLLM = args.includes('--llm');
    console.log('\n' + '█'.repeat(70));
    console.log('  ARBITRAGE ENGINE v2.0 - GLOBAL SCAN');
    console.log('█'.repeat(70));
    console.log(`  LLM Verification: ${useLLM ? 'ENABLED' : 'DISABLED'}`);
    console.log(`  Filters: 99/1 price, $500 liquidity, 30d expiry, 40% Jaccard`);
    console.log('█'.repeat(70) + '\n');
    const engine = new MatchingEngine_1.MatchingEngine();
    const result = await engine.scan(useLLM);
    // Summary
    console.log('SUMMARY');
    console.log('─'.repeat(40));
    console.log(`Total Matches: ${result.matches.length}`);
    console.log(`LLM Verified: ${result.matches.filter(m => m.llmVerified).length}`);
    console.log(`Arb Opportunities: ${result.matches.filter(m => m.arbOpportunity).length}`);
}
main().catch(console.error);
