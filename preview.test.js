import {test} from "node:test";
import assert from "node:assert/strict";
import express from "express";
import {createHash, randomBytes} from "node:crypto";
import {preview} from "./preview.js";
import browse from "./browse.js";

test("Public preview and browser catalog", async t => {
  const app = express();
  app.use(express.json());
  browse(app);
  const demo = express.Router();
  preview(demo, createHash("sha256").update("example").digest("hex") + ":" + randomBytes(32).toString("hex"), true);
  app.use("/api/demo", demo);
  app.use((err, req, res, next) => res.sendStatus(err.status || 500));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port + "/api/";
  const html = {headers:{accept:"text/html"}};
  assert.match(await (await fetch(base+"listings",html)).text(), /Explore the catalog/);
  for (const response of [await fetch(base+"listings"), await fetch(base+"listings?format=json",html)]) {
    assert.equal((await response.json()).items.length,8);
  }
  const endpoint = base+"demo/";
  for (const [name, role, password, section] of [
    ["admin", "admin", "example", "users"],
    ["seller", "seller", "BechedawSeller26", "sales"],
    ["buyer", "user", "BechedawBuyer26", "orders"],
  ]) {
    const login = await fetch(endpoint+"auth/sign-in/email", {
      method:"POST", headers:{"content-type":"application/json"},
      body: JSON.stringify({email:"demo-"+name+"@bechedaw.example",password})
    });
    assert.equal(login.status,200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const headers = {cookie, authorization:"Bearer "+cookie.split("=")[1]};
    assert.equal((await fetch(endpoint+"dashboard")).status,401);
    const me = await (await fetch(endpoint+"me",{headers})).json();
    assert.equal(me.role, role);
    const data = await (await fetch(endpoint+"dashboard",{headers})).json();
    assert.ok(data[section].length);
    assert.equal("users" in data, role === "admin");
    assert.equal((await fetch(endpoint+"inventory",{headers,method:"POST"})).status,403);
  }
});
