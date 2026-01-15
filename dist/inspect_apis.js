"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = __importDefault(require("dotenv"));
const axios_1 = __importDefault(require("axios"));
dotenv_1.default.config();
async function inspectAPIs() {
    console.log("=== POLYMARKET RAW MARKET DATA ===\n");
    try {
        const polyResp = await axios_1.default.get('https://gamma-api.polymarket.com/events?limit=1&active=true');
        console.log(JSON.stringify(polyResp.data[0], null, 2));
    }
    catch (e) {
        console.error("Poly Error:", e.message);
    }
    console.log("\n\n=== KALSHI RAW MARKET DATA ===\n");
    try {
        const kalshiResp = await axios_1.default.get('https://api.elections.kalshi.com/trade-api/v2/markets?status=open&limit=1');
        console.log(JSON.stringify(kalshiResp.data.markets[0], null, 2));
    }
    catch (e) {
        console.error("Kalshi Error:", e.message);
    }
}
inspectAPIs();
