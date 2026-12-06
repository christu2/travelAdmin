const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { describe, test, expect } = require('@jest/globals');

const ROOT = path.resolve(__dirname, '..');

describe('Admin Dashboard & Hosting Smoke Checks', () => {
    test('all local <script src> and <link href> assets in admin-dashboard.template.html exist on disk', () => {
        const htmlPath = path.join(ROOT, 'admin-dashboard.template.html');
        expect(fs.existsSync(htmlPath)).toBe(true);
        const html = fs.readFileSync(htmlPath, 'utf8');

        const scriptMatches = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
        const linkMatches = [...html.matchAll(/<link[^>]+href="([^"]+)"/g)].map(m => m[1]);

        const localAssets = [...scriptMatches, ...linkMatches].filter(
            (ref) => !ref.startsWith('http://') && !ref.startsWith('https://') && !ref.startsWith('//') && !ref.startsWith('data:')
        );

        expect(localAssets.length).toBeGreaterThan(0);

        const missing = [];
        for (const asset of localAssets) {
            const cleanPath = asset.split('?')[0].replace(/^\//, '');
            const fullPath = path.join(ROOT, cleanPath);
            if (!fs.existsSync(fullPath)) {
                missing.push(cleanPath);
            }
        }
        expect(missing).toEqual([]);
    });

    test('all frontend JS files in components/ and utils/ parse cleanly with valid JS syntax', () => {
        const dirs = ['components', 'utils'];
        const checkedFiles = [];

        for (const dir of dirs) {
            const fullDir = path.join(ROOT, dir);
            if (!fs.existsSync(fullDir)) continue;
            const entries = fs.readdirSync(fullDir).filter(f => f.endsWith('.js'));
            for (const file of entries) {
                const filePath = path.join(fullDir, file);
                const code = fs.readFileSync(filePath, 'utf8');
                expect(() => new vm.Script(code, { filename: filePath })).not.toThrow();
                checkedFiles.push(`${dir}/${file}`);
            }
        }

        expect(checkedFiles.length).toBeGreaterThan(5);
    });

    test('legal pages referenced in firebase.json rewrites exist and required security headers are present', () => {
        const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8'));
        const headers = cfg.hosting.headers.flatMap(h => h.headers).map(h => h.key);
        for (const reqHeader of [
            'Strict-Transport-Security',
            'Content-Security-Policy',
            'X-Frame-Options',
            'X-Content-Type-Options',
            'Permissions-Policy',
            'Referrer-Policy'
        ]) {
            expect(headers).toContain(reqHeader);
        }

        const rewrites = cfg.hosting.rewrites;
        for (const route of ['/privacy', '/terms']) {
            const match = rewrites.find(r => r.source === route);
            expect(match).toBeDefined();
            const targetFile = path.join(ROOT, match.destination.replace(/^\//, ''));
            expect(fs.existsSync(targetFile)).toBe(true);
            expect(fs.readFileSync(targetFile, 'utf8').length).toBeGreaterThan(100);
        }
    });
});
