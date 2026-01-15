"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.redis = void 0;
const ioredis_1 = __importDefault(require("ioredis"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
    console.warn("REDIS_URL is not defined in .env");
}
// Create Redis client instance
// If REDIS_URL includes user/pass/host/port, ioredis parses it automatically.
exports.redis = new ioredis_1.default(redisUrl || 'redis://localhost:6379', {
    maxRetriesPerRequest: 3,
    retryStrategy(times) {
        const delay = Math.min(times * 50, 2000);
        return delay;
    }
});
exports.redis.on('connect', () => {
    console.log('Redis connected successfully.');
});
exports.redis.on('error', (err) => {
    console.error('Redis connection error:', err);
});
