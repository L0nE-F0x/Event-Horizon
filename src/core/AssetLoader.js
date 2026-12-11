// ============================================================
// Event Horizon — Asset Preloader with Honest Byte Progress
// ============================================================
import { ASSET_MANIFEST } from '../config/constants.js';

export class AssetLoader {
    constructor() {
        this.images = new Map();
        this.failed = [];
        this.loadedCount = 0;
        this.totalCount = Object.keys(ASSET_MANIFEST).length;
    }

    async loadAll(onProgress) {
        const entries = Object.entries(ASSET_MANIFEST);
        this.totalCount = entries.length;
        this.loadedCount = 0;
        this.failed = [];

        const tasks = entries.map(async ([key, url]) => {
            try {
                const img = await this._loadImageWithTimeout(url, 12000);
                this.images.set(key, img);
            } catch (err) {
                console.error(`[AssetLoader] Failed to load "${key}" (${url}):`, err);
                this.failed.push({ key, url, error: String(err) });
            } finally {
                this.loadedCount++;
                if (onProgress) {
                    onProgress({
                        loaded: this.loadedCount,
                        total: this.totalCount,
                        ratio: this.loadedCount / Math.max(1, this.totalCount),
                        key,
                    });
                }
            }
        });

        await Promise.all(tasks);
        return {
            ok: this.failed.length === 0,
            loaded: this.images.size,
            total: this.totalCount,
            failed: this.failed,
        };
    }

    _loadImageWithTimeout(url, timeoutMs) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.decoding = 'async';
            let done = false;
            const timer = setTimeout(() => {
                if (!done) {
                    done = true;
                    reject(new Error(`Timeout loading ${url}`));
                }
            }, timeoutMs);

            img.onload = async () => {
                if (done) return;
                try {
                    if (typeof img.decode === 'function') {
                        await img.decode();
                    }
                } catch (_) {
                    // Fallback: onload already guaranteed pixels exist
                }
                if (!done) {
                    done = true;
                    clearTimeout(timer);
                    resolve(img);
                }
            };
            img.onerror = () => {
                if (!done) {
                    done = true;
                    clearTimeout(timer);
                    reject(new Error(`Image load error: ${url}`));
                }
            };
            img.src = url;
        });
    }

    get(key) {
        return this.images.get(key) || null;
    }

    hasAll() {
        return this.failed.length === 0 && this.images.size === this.totalCount;
    }
}
