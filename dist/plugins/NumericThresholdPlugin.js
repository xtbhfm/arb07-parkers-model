"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NumericThresholdPlugin = void 0;
class NumericThresholdPlugin {
    parse(rawMarket) {
        // Implementation would go here to extract logic from "CPI > 3%" string
        // This usually involves Regex or simple NLP
        return null; // Placeholder
    }
    equivalence(a, b) {
        // 1. Basic type check
        if (a.eventType !== b.eventType || a.subject !== b.subject) {
            return { isMatch: false, score: 0, diffFlags: [], riskPenalty: 0 };
        }
        const flags = [];
        let score = 1.0;
        let risk = 0;
        // 2. Threshold Check
        if (a.threshold !== undefined && b.threshold !== undefined) {
            const diff = Math.abs(a.threshold - b.threshold);
            // Allow extremely small floating point delta
            if (diff > 0.0000001) {
                // Different thresholds (e.g. 5.25 vs 5.50) -> No match
                return { isMatch: false, score: 0, diffFlags: [], riskPenalty: 0 };
            }
        }
        else if (a.threshold !== b.threshold) {
            // One has threshold, other doesn't
            return { isMatch: false, score: 0, diffFlags: [], riskPenalty: 0 };
        }
        // 3. Time Window Check
        // Often windows differ slightly between platforms (e.g. 1 hour discrepancies)
        const windowDiffStart = Math.abs((a.windowStartTs || 0) - (b.windowStartTs || 0));
        const windowDiffEnd = Math.abs((a.windowEndTs || 0) - (b.windowEndTs || 0));
        // Tolerance: 24 hours for macro data (usually release date same day matters)
        // But for expiry, we need tightness.
        if (windowDiffEnd > 86400) {
            return { isMatch: false, score: 0, diffFlags: ['WINDOW_MISMATCH'], riskPenalty: 0 };
        }
        if (windowDiffEnd > 60) {
            flags.push('WINDOW_MISMATCH');
            risk += 10; // 10 bps penalty for slight timestamp mismatch
        }
        // 4. Unit Check
        if (a.unit !== b.unit) {
            // TODO: Add unit conversion here (e.g. bps to %)
            return { isMatch: false, score: 0, diffFlags: [], riskPenalty: 0 };
        }
        return {
            isMatch: true,
            score: score,
            diffFlags: flags,
            riskPenalty: risk
        };
    }
    normalizeOutcomes(spec) {
        // Logic to normalize "CPI < 3.5%" (YES) -> "CPI >= 3.5%" (NO)
        // This ensures we always compare "Above" vs "Above" or "Approved" vs "Approved"
        return spec;
    }
    getRiskAdjustment(spec) {
        return 10; // Low risk for math-based markets
    }
}
exports.NumericThresholdPlugin = NumericThresholdPlugin;
