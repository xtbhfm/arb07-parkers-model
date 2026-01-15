"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GenericPlugin = void 0;
class GenericPlugin {
    parse(rawMarket) {
        // In a real generic parser, this would use heuristics or LLMs
        // For now, it returns null or throws, requiring specific plugins
        return null;
    }
    equivalence(a, b) {
        // The generic equivalence check is extremely strict
        const isExactMatch = a.eventType === b.eventType &&
            a.subject === b.subject &&
            a.predicate === b.predicate &&
            a.threshold === b.threshold &&
            a.unit === b.unit &&
            a.windowEndTs === b.windowEndTs;
        return {
            isMatch: isExactMatch,
            score: isExactMatch ? 1.0 : 0.0,
            diffFlags: isExactMatch ? [] : ['PREDICATE_AMBIGUOUS'],
            riskPenalty: isExactMatch ? 0 : 1000 // High penalty for unknown domains
        };
    }
    normalizeOutcomes(spec) {
        return spec;
    }
    getRiskAdjustment(spec) {
        return 50; // Base buffer for generic markets (bps)
    }
}
exports.GenericPlugin = GenericPlugin;
