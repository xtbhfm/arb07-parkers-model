/**
 * Date utility for consistent date handling across the codebase.
 * Used for filtering expired markets and events.
 */

/**
 * Get the current date as a Date object
 */
export function getCurrentDate(): Date {
    return new Date();
}

/**
 * Get the current date as an ISO string
 */
export function getCurrentDateISO(): string {
    return new Date().toISOString();
}

/**
 * Check if a given expiration time string is in the past
 * @param expirationTimeStr - ISO date string to check
 * @returns true if the date is before now (expired)
 */
export function isExpired(expirationTimeStr: string): boolean {
    if (!expirationTimeStr) return true; // No expiration = treat as expired
    const expiration = new Date(expirationTimeStr);
    return expiration < new Date();
}

/**
 * Check if a given expiration time string is in the future (active)
 * @param expirationTimeStr - ISO date string to check
 * @returns true if the date is after now (active)
 */
export function isActive(expirationTimeStr: string): boolean {
    return !isExpired(expirationTimeStr);
}
