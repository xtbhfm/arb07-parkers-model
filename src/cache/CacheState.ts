/**
 * CACHE STATE MANAGER
 * 
 * Tracks the progress of data caching operations:
 * - Which data types have been fetched
 * - Cursor positions for resume capability
 * - Timestamps for freshness checks
 * 
 * Enables resuming interrupted downloads without re-fetching.
 */

import * as fs from 'fs';
import * as path from 'path';

const DATA_DIR = path.join(__dirname, '../../data');
const STATE_FILE = path.join(DATA_DIR, 'kalshi-cache-state.json');

export interface DataTypeState {
    completed: boolean;
    fetchedAt: string | null;
    count: number;
    cursor: string | null;  // For pagination resume
    pages: number;          // Number of pages fetched
}

export interface CacheStateData {
    version: number;
    platform: string;
    lastUpdated: string;
    series: DataTypeState;
    events: DataTypeState;
    markets: DataTypeState;
}

const DEFAULT_STATE: CacheStateData = {
    version: 1,
    platform: 'kalshi',
    lastUpdated: new Date().toISOString(),
    series: { completed: false, fetchedAt: null, count: 0, cursor: null, pages: 0 },
    events: { completed: false, fetchedAt: null, count: 0, cursor: null, pages: 0 },
    markets: { completed: false, fetchedAt: null, count: 0, cursor: null, pages: 0 }
};

export class CacheState {
    private state: CacheStateData;

    constructor() {
        this.state = this.load();
    }

    /**
     * Load state from file or create default
     */
    private load(): CacheStateData {
        try {
            if (fs.existsSync(STATE_FILE)) {
                const raw = fs.readFileSync(STATE_FILE, 'utf-8');
                const data = JSON.parse(raw);
                console.log('[CacheState] Loaded existing state');
                return { ...DEFAULT_STATE, ...data };
            }
        } catch (error: any) {
            console.error('[CacheState] Error loading state:', error.message);
        }
        
        console.log('[CacheState] Starting fresh');
        return { ...DEFAULT_STATE };
    }

    /**
     * Save state to file
     */
    save(): void {
        try {
            fs.mkdirSync(DATA_DIR, { recursive: true });
            this.state.lastUpdated = new Date().toISOString();
            fs.writeFileSync(STATE_FILE, JSON.stringify(this.state, null, 2));
        } catch (error: any) {
            console.error('[CacheState] Error saving state:', error.message);
        }
    }

    /**
     * Get state for a data type
     */
    get(type: 'series' | 'events' | 'markets'): DataTypeState {
        return this.state[type];
    }

    /**
     * Check if a data type needs fetching
     */
    needsFetch(type: 'series' | 'events' | 'markets', maxAgeHours: number = 24): boolean {
        const data = this.state[type];
        
        // Not completed = needs fetch
        if (!data.completed) return true;
        
        // No fetch time = needs fetch
        if (!data.fetchedAt) return true;
        
        // Check age
        const age = Date.now() - new Date(data.fetchedAt).getTime();
        const maxAge = maxAgeHours * 60 * 60 * 1000;
        
        return age > maxAge;
    }

    /**
     * Check if we can resume a partial fetch
     */
    canResume(type: 'series' | 'events' | 'markets'): boolean {
        const data = this.state[type];
        return !data.completed && data.cursor !== null;
    }

    /**
     * Get cursor for resume
     */
    getCursor(type: 'series' | 'events' | 'markets'): string | null {
        return this.state[type].cursor;
    }

    /**
     * Update progress during fetch
     */
    updateProgress(
        type: 'series' | 'events' | 'markets',
        count: number,
        cursor: string | null,
        pages: number
    ): void {
        this.state[type].count = count;
        this.state[type].cursor = cursor;
        this.state[type].pages = pages;
        this.save();
    }

    /**
     * Mark a data type as complete
     */
    markComplete(type: 'series' | 'events' | 'markets', count: number): void {
        this.state[type] = {
            completed: true,
            fetchedAt: new Date().toISOString(),
            count,
            cursor: null,
            pages: this.state[type].pages
        };
        this.save();
    }

    /**
     * Reset state for a data type
     */
    reset(type: 'series' | 'events' | 'markets'): void {
        this.state[type] = { ...DEFAULT_STATE[type] };
        this.save();
    }

    /**
     * Reset all state
     */
    resetAll(): void {
        this.state = { ...DEFAULT_STATE };
        this.save();
    }

    /**
     * Get summary of current state
     */
    getSummary(): string {
        const lines = [
            `Platform: ${this.state.platform}`,
            `Last Updated: ${this.state.lastUpdated}`,
            '',
            'Data Status:',
        ];

        for (const type of ['series', 'events', 'markets'] as const) {
            const data = this.state[type];
            const status = data.completed 
                ? `✓ Complete (${data.count.toLocaleString()} items)`
                : data.cursor 
                    ? `⏸ Partial (${data.count.toLocaleString()} items, can resume)`
                    : '○ Not started';
            
            lines.push(`  ${type.padEnd(10)} ${status}`);
        }

        return lines.join('\n');
    }

    /**
     * Get raw state data
     */
    getData(): CacheStateData {
        return { ...this.state };
    }

    /**
     * Check if all data is complete and fresh
     */
    isFullyComplete(maxAgeHours: number = 24): boolean {
        return ['series', 'events', 'markets'].every(
            type => !this.needsFetch(type as any, maxAgeHours)
        );
    }
}
