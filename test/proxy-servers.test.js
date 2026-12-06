const http = require('http');
const { describe, test, expect, beforeAll, afterAll } = require('@jest/globals');

function startTestServer(expressApp) {
    return new Promise((resolve) => {
        const server = http.createServer(expressApp);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
        });
    });
}

function stopTestServer(server) {
    return new Promise((resolve) => server.close(resolve));
}

describe('travelAdmin Proxy Servers (HTTP Integration & Helpers)', () => {
    let hotelServer;
    let hotelBaseUrl;
    let hotelApp;
    let serpServer;
    let serpBaseUrl;

    beforeAll(async () => {
        // Ensure external API keys are not required during offline unit tests
        delete process.env.TRIPADVISOR_API_KEY;
        delete process.env.FOURSQUARE_API_KEY;
        delete process.env.SERPAPI_KEY;

        hotelApp = require('../hotel-proxy-server');
        const serpApp = require('../serpapi-proxy-server');

        const h = await startTestServer(hotelApp);
        hotelServer = h.server;
        hotelBaseUrl = h.baseUrl;

        const s = await startTestServer(serpApp);
        serpServer = s.server;
        serpBaseUrl = s.baseUrl;
    });

    afterAll(async () => {
        if (hotelServer) await stopTestServer(hotelServer);
        if (serpServer) await stopTestServer(serpServer);
    });

    test('hotel-proxy-server GET /api/health returns healthy status', async () => {
        const resp = await fetch(`${hotelBaseUrl}/api/health`);
        expect(resp.status).toBe(200);
        const data = await resp.json();
        expect(data.status).toBe('healthy');
        expect(data.service).toBe('hotel-proxy-server');
        expect(data.apis).toBeDefined();
    });

    test('hotel-proxy-server detectHotelChain identifies all 5 major chains and unknown hotels', () => {
        const { detectHotelChain } = hotelApp.helpers;
        expect(detectHotelChain('Park Hyatt Paris-Vendôme')).toBe('hyatt');
        expect(detectHotelChain('The Ritz-Carlton Kyoto')).toBe('marriott');
        expect(detectHotelChain('Waldorf Astoria Amsterdam')).toBe('hilton');
        expect(detectHotelChain('InterContinental London Park Lane')).toBe('ihg');
        expect(detectHotelChain('Sofitel Lisbon Liberdade')).toBe('accor');
        expect(detectHotelChain('Boutique Independent Inn')).toBeNull();
    });

    test('hotel-proxy-server generateDirectBookingUrl formats chain URLs safely', () => {
        const { generateDirectBookingUrl } = hotelApp.helpers;
        const hyattUrl = generateDirectBookingUrl('hyatt', 'Park Hyatt Paris', '2026-09-10', '2026-09-14', 2);
        expect(hyattUrl).toContain('https://www.hyatt.com/shop/search');
        expect(hyattUrl).toContain('checkinDate=2026-09-10');
        expect(hyattUrl).toContain('checkoutDate=2026-09-14');

        const marriottUrl = generateDirectBookingUrl('marriott', 'Ritz', '2026-09-10', '2026-09-14', 3);
        expect(marriottUrl).toContain('fromDate=2026-09-10');
        expect(marriottUrl).toContain('adults=3');

        expect(generateDirectBookingUrl('unknown-chain', 'Hotel', '2026-09-10', '2026-09-14')).toBeNull();
    });

    test('serpapi-proxy-server GET /api/health returns healthy status', async () => {
        const resp = await fetch(`${serpBaseUrl}/api/health`);
        expect(resp.status).toBe(200);
        const data = await resp.json();
        expect(data.status).toBe('healthy');
        expect(data.service).toBe('serpapi-proxy-server');
    });

    test('serpapi-proxy-server GET /api/flights/search rejects missing required query parameters with 400', async () => {
        const resp = await fetch(`${serpBaseUrl}/api/flights/search?departure_id=JFK`);
        expect(resp.status).toBe(400);
        const data = await resp.json();
        expect(data.error).toContain('Missing required parameters');
        expect(data.required).toEqual(['departure_id', 'arrival_id', 'outbound_date']);
    });
});
