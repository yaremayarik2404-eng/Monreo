const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const {
  getShippingFee,
  getCanadianTax,
  calculateRentalDays,
  calculateRentalPrice,
  datesOverlap,
} = require("../lib/pricing");
const app = require("../app");

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

test("Shipping fee calculation", () => {
  assert.equal(getShippingFee("white_glove_courier"), 25);
  assert.equal(getShippingFee("canada_post_xpresspost"), 35);
  assert.equal(getShippingFee("canada_post_returnable"), 35);
  assert.equal(getShippingFee("showroom_pickup"), 0);
  assert.equal(getShippingFee("unknown"), 0);
});

test("Canadian provincial tax calculation", () => {
  const onTax = getCanadianTax("ON", 100);
  assert.equal(onTax.province, "ON");
  assert.equal(onTax.amount, 13);

  const qcTax = getCanadianTax("QC", 1000);
  assert.equal(qcTax.province, "QC");
  assert.equal(qcTax.amount, 149.75);

  const abTax = getCanadianTax("AB", 200);
  assert.equal(abTax.province, "AB");
  assert.equal(abTax.amount, 10);
});

test("Rental duration, pricing, and overlap detection", () => {
  assert.equal(calculateRentalDays("2026-12-10", "2026-12-13"), 3);
  assert.equal(calculateRentalDays("2026-12-13", "2026-12-10"), null);

  const pricing3 = calculateRentalPrice({ price: 1000, rental_price: 240 }, 3);
  assert.equal(pricing3.total, 240);
  assert.equal(pricing3.extraDays, 0);

  const pricing5 = calculateRentalPrice({ price: 1000, rental_price: 240 }, 5);
  assert.equal(pricing5.extraDays, 2);
  assert.equal(pricing5.dailyExtraRate, 80);
  assert.equal(pricing5.total, 400);

  assert.equal(datesOverlap("2026-12-10", "2026-12-13", "2026-12-12", "2026-12-15"), true);
  assert.equal(datesOverlap("2026-12-10", "2026-12-13", "2026-12-14", "2026-12-16"), false);
});

test("Express routes, security headers, legal pages, and 404 handling", async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.status, "ok");
    assert.equal(healthRes.headers.get("x-content-type-options"), "nosniff");

    for (const route of ["/privacy", "/terms", "/shipping-returns", "/rental-agreement", "/robots.txt", "/sitemap.xml"]) {
      const res = await fetch(`${baseUrl}${route}`);
      assert.equal(res.status, 200, `Expected 200 for ${route}`);
    }

    const notFoundApi = await fetch(`${baseUrl}/api/non-existent-endpoint`);
    assert.equal(notFoundApi.status, 404);

    const notFoundPage = await fetch(`${baseUrl}/this-page-does-not-exist`);
    assert.equal(notFoundPage.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
