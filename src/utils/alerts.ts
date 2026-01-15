/**
 * Alert System - Send notifications with cooldowns
 * Per CONSTITUTION.md alert configuration
 */

export interface AlertOpportunity {
    id: string;
    type: 'SAME_EVENT' | 'LAG' | 'WHALE';
    source: string;
    target?: string;
    profitPotential: number;  // 0-1 (e.g., 0.05 = 5%)
    description: string;
    remainingSeconds?: number;
    metadata?: Record<string, any>;
}

const COOLDOWN_MS = {
    sameMarketPair: 300_000,      // 5 minutes between alerts for same pair
    sameOpportunityType: 60_000,  // 1 minute between same type
};

export class AlertManager {
    private cooldowns: Map<string, number> = new Map();
    private alertHistory: AlertOpportunity[] = [];
    private readonly maxHistory = 100;

    /**
     * Send an alert if not in cooldown
     */
    async sendAlert(opportunity: AlertOpportunity): Promise<boolean> {
        // Check cooldowns
        const pairKey = `${opportunity.source}:${opportunity.target || 'none'}`;
        if (this.isInCooldown(pairKey, COOLDOWN_MS.sameMarketPair)) {
            return false;
        }

        const typeKey = `type:${opportunity.type}`;
        if (this.isInCooldown(typeKey, COOLDOWN_MS.sameOpportunityType)) {
            return false;
        }

        // Set cooldowns
        this.setCooldown(pairKey);
        this.setCooldown(typeKey);

        // Log to console (always enabled)
        this.logToConsole(opportunity);

        // Store in history
        this.alertHistory.push(opportunity);
        if (this.alertHistory.length > this.maxHistory) {
            this.alertHistory.shift();
        }

        // TODO: Add Discord/Telegram/Email when ready
        // if (opportunity.profitPotential >= 0.02) {
        //     await this.sendToDiscord(opportunity);
        // }
        // if (opportunity.profitPotential >= 0.05) {
        //     await this.sendEmail(opportunity);
        // }

        return true;
    }

    private logToConsole(opp: AlertOpportunity): void {
        const icon = opp.type === 'WHALE' ? '🐋' : opp.type === 'LAG' ? '⏱️' : '📊';
        const profit = (opp.profitPotential * 100).toFixed(1);
        const window = opp.remainingSeconds ? ` | Window: ${opp.remainingSeconds}s` : '';

        console.log('\n' + '═'.repeat(60));
        console.log(`${icon} ALERT: ${opp.type}`);
        console.log('═'.repeat(60));
        console.log(`Source:  ${opp.source}`);
        if (opp.target) {
            console.log(`Target:  ${opp.target}`);
        }
        console.log(`Profit:  ${profit}%${window}`);
        console.log(`Details: ${opp.description}`);
        console.log('═'.repeat(60) + '\n');
    }

    private isInCooldown(key: string, cooldownMs: number): boolean {
        const lastAlert = this.cooldowns.get(key);
        if (!lastAlert) return false;
        return Date.now() - lastAlert < cooldownMs;
    }

    private setCooldown(key: string): void {
        this.cooldowns.set(key, Date.now());
    }

    /**
     * Get recent alert history
     */
    getHistory(): AlertOpportunity[] {
        return [...this.alertHistory];
    }

    /**
     * Clear all cooldowns (for testing)
     */
    clearCooldowns(): void {
        this.cooldowns.clear();
    }
}

// Singleton instance
export const alertManager = new AlertManager();
