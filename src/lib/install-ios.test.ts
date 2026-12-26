/// <reference types="node" />
import { test } from "node:test";
import assert from "node:assert/strict";
import { navegadorIos } from "./install-ios.ts";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";

test("Reconoce Safari en iPhone y en iPad", () => {
  assert.equal(navegadorIos(`${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`, 5), "safari");
  assert.equal(navegadorIos(MAC, 5), "safari");
});

test("Reconoce otros navegadores de iPhone", () => {
  assert.equal(navegadorIos(`${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`, 5), "otro");
});

test("Reconoce el navegador interno de otra app", () => {
  assert.equal(navegadorIos(`${IPHONE} Mobile/15E148 Instagram 390.0.0.0`, 5), "dentro_de_app");
  assert.equal(navegadorIos(`${IPHONE} Mobile/15E148`, 5), "dentro_de_app");
});

test("No aplica en Mac ni en Android", () => {
  assert.equal(navegadorIos(MAC, 0), null);
  assert.equal(
    navegadorIos(
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
      5,
    ),
    null,
  );
});
