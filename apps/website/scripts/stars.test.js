import assert from "node:assert/strict";
import test from "node:test";

test("the public GitHub count is cached, including zero, and requests are shared", async (t) => {
  const request = t.mock.method(globalThis, "fetch", async () => Response.json({ stargazers_count: 0 }));
  const { starCount } = await import("../api/stars.js?zero");
  assert.deepEqual(await Promise.all([starCount(), starCount()]), [0, 0]);
  assert.equal(await starCount(), 0);
  assert.equal(request.mock.callCount(), 1);
});

test("an outage preserves the last good count and retries after a minute", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const request = t.mock.method(globalThis, "fetch", async () => Response.json({ stargazers_count: 18 }));
  request.mock.mockImplementationOnce(async () => Response.json({ stargazers_count: 17 }));
  request.mock.mockImplementationOnce(async () => { throw new Error("offline"); }, 1);
  const { starCount } = await import("../api/stars.js?outage");
  assert.equal(await starCount(), 17);
  now += 3600_000;
  assert.equal(await starCount(), 17);
  assert.equal(await starCount(), 17);
  assert.equal(request.mock.callCount(), 2);
  now += 60_000;
  assert.equal(await starCount(), 18);
});

test("a failed request or invalid count never produces a fake number", async (t) => {
  for (const [index, response] of [
    new Response(null, { status: 403 }),
    Response.json({ stargazers_count: "123" }),
    Response.json({ stargazers_count: -1 })
  ].entries()) {
    const request = t.mock.method(globalThis, "fetch", async () => response);
    const { starCount } = await import("../api/stars.js?invalid=" + index);
    assert.equal(await starCount(), null);
    request.mock.restore();
  }
});
