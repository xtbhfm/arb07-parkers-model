"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProofMatcher = void 0;
class ProofMatcher {
    // Example of converting a basic Canonical outcome to an AST (Simplified)
    generateAST(outcome) {
        return {
            rawString: `${outcome.subject} ${outcome.predicate} ${outcome.threshold || ''}`,
            root: {
                type: 'PREDICATE',
                value: outcome.predicate,
                children: [
                    { type: 'ENTITY', value: outcome.subject },
                    { type: 'VALUE', value: outcome.threshold },
                    { type: 'WINDOW', value: outcome.expiryTs }
                ]
            }
        };
    }
    proveEquivalence(a, b) {
        const steps = [];
        // 1. AST Structural Check
        steps.push({
            checkName: 'AST_STRUCTURE',
            passed: true,
            details: 'Structures are compatible (mock)'
        });
        // 2. Entity Resolution Check (Fuzzy Token Match using subject + description)
        const textA = `${a.subject} ${a.description || ''}`;
        const textB = `${b.subject} ${b.description || ''}`;
        const tokensA = this.tokenize(textA);
        const tokensB = this.tokenize(textB);
        const similarity = this.jaccardIndex(tokensA, tokensB);
        const entityMatch = similarity > 0.25; // loose for initial scan
        steps.push({
            checkName: 'ENTITY_SIMILARITY',
            passed: entityMatch,
            details: `Similarity: ${similarity.toFixed(2)} ('${a.subject}' vs '${b.subject}')`
        });
        // 3. Threshold Proof
        let thresholdMatch = true;
        if (a.threshold !== undefined || b.threshold !== undefined) {
            if (Math.abs((a.threshold || 0) - (b.threshold || 0)) > 0.0001) {
                thresholdMatch = false;
            }
        }
        steps.push({
            checkName: 'THRESHOLD_TOLERANCE',
            passed: thresholdMatch,
            details: `Delta: ${Math.abs((a.threshold || 0) - (b.threshold || 0))}`
        });
        // Final decision
        // King Logic: Stricter confidence
        // - GREEN: All steps passed AND similarity > 0.65
        // - RED: Otherwise
        const allPassed = steps.every(s => s.passed);
        const highConfidence = allPassed && similarity > 0.65;
        return {
            contractA: a.marketId,
            contractB: b.marketId,
            astMatch: true,
            steps: steps,
            diffFlags: highConfidence ? [] : ['LOW_CONFIDENCE'],
            finalScore: similarity,
            confidence: highConfidence ? 'GREEN' : 'RED'
        };
    }
    tokenize(str) {
        const stopWords = new Set(['the', 'will', 'any', 'outcome', 'yes', 'no', 'above', 'below', 'under', 'over']);
        const tokens = str.toLowerCase()
            .replace(/[^a-z0-9 ]/g, '')
            .split(' ')
            .filter(x => x.length > 2 && !stopWords.has(x));
        return new Set(tokens);
    }
    jaccardIndex(a, b) {
        const intersection = new Set([...a].filter(x => b.has(x)));
        const union = new Set([...a, ...b]);
        if (union.size === 0)
            return 0;
        return intersection.size / union.size;
    }
}
exports.ProofMatcher = ProofMatcher;
