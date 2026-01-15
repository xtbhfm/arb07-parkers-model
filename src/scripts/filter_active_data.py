#!/usr/bin/env python3
"""
Filter Kalshi data to create active-only datasets.
Handles the wrapper structure: { metadata: {...}, data: [...] }

Usage: python3 src/scripts/filter_active_data.py
"""

import json
import os
from datetime import datetime, timezone

DATA_DIR = os.path.join(os.path.dirname(__file__), '../../data')
ACTIVE_DIR = os.path.join(os.path.dirname(__file__), '../../active')

def log(msg: str):
    print(f"[{datetime.now().isoformat()}] {msg}")

def is_expired(expiration_time_str: str) -> bool:
    """Check if an expiration time is in the past."""
    if not expiration_time_str:
        return True
    try:
        expiration = datetime.fromisoformat(expiration_time_str.replace('Z', '+00:00'))
        return expiration < datetime.now(timezone.utc)
    except:
        return True

def load_json_data(filepath: str) -> list:
    """Load JSON file, handling wrapper structure with metadata/data keys."""
    with open(filepath, 'r') as f:
        content = json.load(f)
    
    # Handle wrapper structure
    if isinstance(content, dict) and 'data' in content:
        return content['data']
    elif isinstance(content, list):
        return content
    else:
        raise ValueError(f"Unexpected JSON structure in {filepath}")

def main():
    log("=== Kalshi Active Data Filter (Python) ===")
    log(f"Current date: {datetime.now(timezone.utc).isoformat()}")
    
    # Ensure active directory exists
    os.makedirs(ACTIVE_DIR, exist_ok=True)
    
    # --- PASS 1: Load and filter markets ---
    log("PASS 1: Loading and filtering markets...")
    markets_path = os.path.join(DATA_DIR, 'kalshi-markets.json')
    active_markets_path = os.path.join(ACTIVE_DIR, 'kalshi-markets-active.json')
    
    active_event_tickers = set()
    total_markets = 0
    active_markets_count = 0
    mve_removed = 0
    expired_removed = 0
    active_markets = []
    
    log(f"  Reading {markets_path}...")
    all_markets = load_json_data(markets_path)
    log(f"  Loaded {len(all_markets):,} markets")
    
    for market in all_markets:
        total_markets += 1
        
        if total_markets % 25000 == 0:
            log(f"  Processed {total_markets:,} markets...")
        
        ticker = market.get('ticker', '')
        event_ticker = market.get('event_ticker', '')
        
        # Remove MVE markets
        if ticker.startswith('KXMVE') or event_ticker.startswith('KXMVE'):
            mve_removed += 1
            continue
        
        # Remove expired markets
        expiration_time = market.get('expiration_time')
        if expiration_time and is_expired(expiration_time):
            expired_removed += 1
            continue
        
        # Keep this market
        active_markets.append(market)
        active_markets_count += 1
        if event_ticker:
            active_event_tickers.add(event_ticker)
    
    # Free memory
    del all_markets
    
    log(f"Total markets: {total_markets:,}")
    log(f"Removed {mve_removed:,} MVE markets")
    log(f"Removed {expired_removed:,} expired markets")
    log(f"Active markets: {active_markets_count:,}")
    log(f"Unique event tickers: {len(active_event_tickers):,}")
    
    # Write active markets
    log("Writing active markets...")
    with open(active_markets_path, 'w') as f:
        json.dump(active_markets, f, indent=2)
    log(f"Wrote to {active_markets_path}")
    
    # Free memory
    del active_markets
    
    # --- PASS 2: Filter events ---
    log("PASS 2: Loading and filtering events...")
    events_path = os.path.join(DATA_DIR, 'kalshi-events.json')
    active_events_path = os.path.join(ACTIVE_DIR, 'kalshi-events-active.json')
    
    all_events = load_json_data(events_path)
    total_events = len(all_events)
    log(f"  Loaded {total_events:,} events")
    
    active_events = [e for e in all_events if e.get('event_ticker') in active_event_tickers]
    active_events_count = len(active_events)
    
    # Free memory
    del all_events
    
    log(f"Active events: {active_events_count:,}")
    
    # Write active events
    log("Writing active events...")
    with open(active_events_path, 'w') as f:
        json.dump(active_events, f, indent=2)
    log(f"Wrote to {active_events_path}")
    
    # Free memory
    del active_events
    
    # --- PASS 3: Copy series ---
    log("PASS 3: Copying series...")
    series_path = os.path.join(DATA_DIR, 'kalshi-series.json')
    series_dest_path = os.path.join(ACTIVE_DIR, 'kalshi-series.json')
    
    series_data = load_json_data(series_path)
    with open(series_dest_path, 'w') as f:
        json.dump(series_data, f, indent=2)
    log(f"Series copied ({len(series_data):,} items)")
    
    # --- Summary ---
    log("")
    log("=== Summary ===")
    log(f"| Data    | Original | Active  | Reduction |")
    log(f"|---------|----------|---------|-----------|")
    log(f"| Markets | {total_markets:8,} | {active_markets_count:7,} | {(1 - active_markets_count / total_markets) * 100:.1f}% |")
    log(f"| Events  | {total_events:8,} | {active_events_count:7,} | {(1 - active_events_count / total_events) * 100:.1f}% |")
    log("")
    log("Output files:")
    log(f"  - {active_markets_path}")
    log(f"  - {active_events_path}")
    log(f"  - {series_dest_path}")
    log("")
    log("Done!")

if __name__ == "__main__":
    main()
