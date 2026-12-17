import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { server } from "./http.js";

test("English baseline over HTTP", async (t) => {
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const get = (path) =>
    fetch("http://127.0.0.1:" + server.address().port + path);
  assert.equal((await get("/missing")).status, 404);
  const response = await get("/");
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Northwake/);
  for (const asset of ["/style.css", "/sailings.js"]) {
    const resource = await get(asset);
    assert.equal(resource.status, 200);
    assert.ok((await resource.text()).length > 100);
  }
});
