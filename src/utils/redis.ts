import Redis from 'ioredis';
import dotenv from 'dotenv';
dotenv.config();

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
    console.warn("REDIS_URL is not defined in .env");
}

// Create Redis client instance
// If REDIS_URL includes user/pass/host/port, ioredis parses it automatically.
export const redis = new Redis(redisUrl || 'redis://localhost:6379', {
    maxRetriesPerRequest: 3,
    retryStrategy(times) {
        const delay = Math.min(times * 50, 2000);
        return delay;
    }
});

redis.on('connect', () => {
    console.log('Redis connected successfully.');
});

redis.on('error', (err) => {
    console.error('Redis connection error:', err);
});
