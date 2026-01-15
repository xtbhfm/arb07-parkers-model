"use strict";
/**
 * LLM Oracle - Use GPT to verify market matches
 * Per CONSTITUTION.md - only for borderline cases (Jaccard 0.35-0.70)
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.llmOracle = exports.LLMOracle = void 0;
const openai_1 = __importDefault(require("openai"));
const rateLimiter_1 = require("./rateLimiter");
class LLMOracle {
    openai;
    constructor() {
        this.openai = new openai_1.default({
            apiKey: process.env.OPENAI_API_KEY,
        });
    }
    /**
     * Verify if two markets are about the same event
     */
    async verifyMatch(a, b) {
        try {
            // Rate limiting
            await rateLimiter_1.RATE_LIMITERS.openai.acquire();
            const prompt = `
You are a super-intelligent Market Arbitrage Resolver.
Determine if the following two prediction market contracts are referring to the EXACT SAME underlying event.

Contract A (Platform: ${a.platform}):
- Question: "${a.question}"
- Description: "${a.description || 'N/A'}"
- Expiry: ${new Date(a.expiryTs * 1000).toISOString()}

Contract B (Platform: ${b.platform}):
- Question: "${b.question}"
- Description: "${b.description || 'N/A'}"
- Expiry: ${new Date(b.expiryTs * 1000).toISOString()}

Criteria for a TRUE MATCH:
1. They must evaluate on the EXACT SAME core event.
2. They must have COMPATIBLE outcomes (Yes/No on the same question).
3. They must NOT be about different things (e.g., "LA Rams" vs "LA Lakers" is NOT a match).

Respond in JSON format only:
{
    "isMatch": boolean,
    "confidence": number (0-1),
    "reason": "short explanation"
}
            `;
            const completion = await this.openai.chat.completions.create({
                messages: [{ role: "user", content: prompt }],
                model: "gpt-4o-mini", // Cost-effective per CONSTITUTION
                response_format: { type: "json_object" },
                max_tokens: 200,
            });
            const content = completion.choices[0].message.content;
            if (!content)
                return { isMatch: false, reason: "No response from LLM" };
            const result = JSON.parse(content);
            return {
                isMatch: result.isMatch,
                reason: result.reason
            };
        }
        catch (error) {
            console.error("[LLMOracle] Error:", error.message);
            return { isMatch: false, reason: "LLM Error" };
        }
    }
}
exports.LLMOracle = LLMOracle;
// Singleton instance
exports.llmOracle = new LLMOracle();
