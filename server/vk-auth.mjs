import { randomBytes, createHash } from "node:crypto";
import { rateLimit } from "express-rate-limit";

export function installVkAuth(app, session, request = fetch) {
  const client = process.env.VK_ID_CLIENT_ID || "54977477";
  const origin =
    process.env.ORIGIN ||
    process.env.RENDER_EXTERNAL_URL ||
    "https://orbita-vadg.onrender.com";
  const redirect = new URL("/auth/vk/callback", origin).href;
  const options = { httpOnly: true, secure: true, sameSite: "lax", path: "/" };
  const name = "__Host-orbita-vk";
  const pending = new Map();
  const random = () => randomBytes(32).toString("base64url");
  function store(res, data, ttl) {
    const key = random();
    pending.set(key, { ...data, until: Date.now() + ttl });
    setTimeout(() => pending.delete(key), ttl).unref();
    res.cookie(name, key, { ...options, maxAge: ttl });
  }
  function take(req, res) {
    const key = req.headers.cookie
      ?.split(/;\s*/)
      .find((x) => x.startsWith(name + "="))
      ?.slice(name.length + 1);
    const item = pending.get(key);
    pending.delete(key);
    res.clearCookie(name, options);
    return item?.until > Date.now() ? item : null;
  }
  app.use(
    "/auth/vk",
    rateLimit({ windowMs: 60000, limit: 40 }),
    (_, res, next) => {
      res.set("Cache-Control", "no-store");
      if (process.env.MAINTENANCE === "1") return res.sendStatus(503);
      next();
    },
  );
  app.get(["/auth/vk", "/auth/vk/onetap"], (req, res) => {
    const verifier = random(),
      state = random();
    store(res, { verifier, state }, 600000);
    const params = new URLSearchParams({
      client_id: client,
      response_type: "code",
      redirect_uri: redirect,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });
    if (req.path.endsWith("/onetap"))
      return res.json({
        app: Number(client),
        redirectUrl: redirect,
        state,
        codeChallenge: params.get("code_challenge"),
      });
    res.redirect("https://id.vk.com/authorize?" + params);
  });
  async function post(path, fields) {
    const response = await request("https://id.vk.com/oauth2/" + path, {
      method: "POST",
      body: new URLSearchParams(fields),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error();
    const result = await response.json();
    if (result.error) throw Error();
    return result;
  }
  app.get("/auth/vk/callback", async (req, res) => {
    const { state, code, device_id, error } = req.query;
    const flow = take(req, res);
    if (!flow?.state || state !== flow.state)
      return res
        .status(400)
        .send("Ссылка входа недействительна. Начните вход через VK заново.");
    if (
      error ||
      ![code, device_id].every(
        (x) => typeof x === "string" && x.length && x.length < 4096,
      )
    )
      return res.redirect("/?vk_error=1");
    try {
      const auth = await post("auth", {
        client_id: client,
        grant_type: "authorization_code",
        redirect_uri: redirect,
        code_verifier: flow.verifier,
        code,
        device_id,
        state,
      });
      if (
        auth.state !== state ||
        !auth.access_token ||
        !/^\d+$/.test(String(auth.user_id))
      )
        throw Error();
      const { user } = await post("user_info", {
        client_id: client,
        access_token: auth.access_token,
      });
      if (String(user.user_id) !== String(auth.user_id)) throw Error();
      const token = await session(String(auth.user_id), {
        id: user.user_id,
        first_name: user.first_name,
        photo: user.avatar,
        sex: Number(user.sex),
        bdate: user.birthday || user.bdate,
      });
      store(res, { token }, 60000);
      res.redirect("/?vk_complete=1");
    } catch {
      res.redirect("/?vk_error=1");
    }
  });
  app.post("/auth/vk/finish", (req, res) => {
    if (req.get("X-Orbita-Login") !== "1") return res.sendStatus(403);
    const item = take(req, res);
    if (!item?.token) return res.sendStatus(401);
    res.json({ token: item.token });
  });
}
