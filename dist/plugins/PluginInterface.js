"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PluginRegistry = void 0;
class PluginRegistry {
    plugins = new Map();
    defaultPlugin;
    constructor(defaultPlugin) {
        this.defaultPlugin = defaultPlugin;
    }
    register(eventType, plugin) {
        this.plugins.set(eventType, plugin);
    }
    getPlugin(eventType) {
        return this.plugins.get(eventType) || this.defaultPlugin;
    }
}
exports.PluginRegistry = PluginRegistry;
