import express from "express";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { installVkAuth } from "./vk-auth.mjs";
const app = express();
let challenge;
installVkAuth(
  app,
  async (id, p) => {
    assert.equal(id, "123");
    assert.equal(p.first_name, "Саша");
    return "fixture";
  },
  async (url, { body }) => {
    if (url.endsWith("/auth")) {
      assert.equal(
        createHash("sha256")
          .update(body.get("code_verifier"))
          .digest("base64url"),
        challenge,
      );
      return Response.json({
        state: body.get("state"),
        access_token: "sample",
        user_id: 123,
      });
    }
    return Response.json({ user: { user_id: "123", first_name: "Саша" } });
  },
);
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const get = (path, cookie = "", method = "GET") =>
  fetch("http://127.0.0.1:" + server.address().port + "/auth/vk" + path, {
    redirect: "manual",
    headers: { cookie, "X-Orbita-Login": "1" },
    method,
  });
const cookie = (r) => r.headers.getSetCookie().at(-1).split(";")[0];
try {
  assert.equal((await get("/callback?state=bad")).status, 400);
  const widget = await get("/onetap");
  const config = await widget.json();
  assert.equal(config.app, Number(process.env.VK_ID_CLIENT_ID || 54977477));
  challenge = config.codeChallenge;
  const result = await get(
    "/callback?code=widget&device_id=d&state=" + config.state,
    cookie(widget),
  );
  assert.equal(result.headers.get("location"), "/?vk_complete=1");
  const start = await get("");
  const params = new URL(start.headers.get("location")).searchParams;
  challenge = params.get("code_challenge");
  const path =
    "/callback?code=test&device_id=test&state=" + params.get("state");
  const callback = await get(path, cookie(start));
  assert.equal(callback.headers.get("location"), "/?vk_complete=1");
  assert.equal((await get(path, cookie(start))).status, 400);
  assert.equal(
    (await (await get("/finish", cookie(callback), "POST")).json()).token,
    "fixture",
  );
  assert.equal((await get("/finish", cookie(callback), "POST")).status, 401);
  console.log("VK ID callback and replay checks OK");
} finally {
  server.close();
}
