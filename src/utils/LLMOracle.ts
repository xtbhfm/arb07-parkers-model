/**
 * LLM Oracle - Use GPT to verify market matches
 * Per CONSTITUTION.md - only for borderline cases (Jaccard 0.35-0.70)
 */

import OpenAI from 'openai';
import { CanonicalMarket } from '../models/CanonicalMarket';
import { RATE_LIMITERS } from './rateLimiter';

export class LLMOracle {
    private openai: OpenAI;

    constructor() {
        this.openai = new OpenAI({
            apiKey: process.env.OPENAI_API_KEY,
        });
    }

    /**
     * Verify if two markets are about the same event
     */
    async verifyMatch(a: CanonicalMarket, b: CanonicalMarket): Promise<{ isMatch: boolean; reason: string }> {
        try {
            // Rate limiting
            await RATE_LIMITERS.openai.acquire();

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
                model: "gpt-4o-mini",  // Cost-effective per CONSTITUTION
                response_format: { type: "json_object" },
                max_tokens: 200,
            });

            const content = completion.choices[0].message.content;
            if (!content) return { isMatch: false, reason: "No response from LLM" };

            const result = JSON.parse(content);
            return {
                isMatch: result.isMatch,
                reason: result.reason
            };

        } catch (error: any) {
            console.error("[LLMOracle] Error:", error.message);
            return { isMatch: false, reason: "LLM Error" };
        }
    }
}

// Singleton instance
export const llmOracle = new LLMOracle();
