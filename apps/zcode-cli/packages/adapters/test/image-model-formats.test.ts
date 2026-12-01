// 回归（DeepCode Studio，2026-12-02）：发给模型的图片字节必须是 png/jpeg/gif/webp 之一，
// 且标注的 mediaType 与字节一致。曾把 BMP 原始字节标成 image/png 发给模型，
// 上游报 "unsupported image"，坏图留在历史里使之后每一轮都失败。
import assert from "node:assert/strict";
import { test } from "node:test";
import { Jimp, JimpMime } from "jimp";
import { detectImageMediaType } from "@zcode/contracts";
import { createJimpImageProcessorAdapter } from "../src/image/index.js";

const trace = {} as never;

async function makeImage(mime: string): Promise<Buffer> {
  const image = new Jimp({ width: 40, height: 30, color: 0x3366ccff });
  return image.getBuffer(mime as never);
}

const budget = { maxBase64Bytes: 5_000_000, maxDimension: 2000, maxRawBytes: 3_000_000, trace };

test("prepareForModel re-encodes a small BMP declared as png instead of passing BMP bytes through", async () => {
  const bmp = await makeImage(JimpMime.bmp);
  assert.equal(detectImageMediaType(bmp), undefined);
  const result = await createJimpImageProcessorAdapter().prepareForModel({ data: bmp, mediaType: "image/png", ...budget });
  const sniffed = detectImageMediaType(Buffer.from(result.data));
  assert.ok(sniffed, "output bytes must be a model-supported format");
  assert.equal(result.mediaType, sniffed);
});

test("prepareForModel re-encodes a BMP declared as bmp", async () => {
  const bmp = await makeImage(JimpMime.bmp);
  const result = await createJimpImageProcessorAdapter().prepareForModel({ data: bmp, mediaType: "image/bmp", ...budget });
  assert.equal(result.mediaType, detectImageMediaType(Buffer.from(result.data)));
});

test("prepareForModel keeps a small PNG as is, labelled by its real type", async () => {
  const png = await makeImage(JimpMime.png);
  const result = await createJimpImageProcessorAdapter().prepareForModel({ data: png, mediaType: "image/jpeg", ...budget });
  assert.equal(result.strategy, "original");
  assert.equal(result.mediaType, "image/png");
  assert.deepEqual(Buffer.from(result.data), png);
});

test("prepareForModel does not pass a BMP declared as webp straight through", async () => {
  const bmp = await makeImage(JimpMime.bmp);
  const result = await createJimpImageProcessorAdapter().prepareForModel({ data: bmp, mediaType: "image/webp", ...budget });
  assert.equal(result.mediaType, detectImageMediaType(Buffer.from(result.data)));
});

test("resizeToFit re-encodes a small BMP and reports no resize", async () => {
  const bmp = await makeImage(JimpMime.bmp);
  const result = await createJimpImageProcessorAdapter().resizeToFit({ data: bmp, mediaType: "image/bmp", maxDimension: 2000 });
  const sniffed = detectImageMediaType(Buffer.from(result.data));
  assert.ok(sniffed);
  assert.equal(result.mediaType, sniffed);
  assert.equal(result.resized, false);
});

test("resizeToFit keeps a small JPEG declared as png, labelled jpeg", async () => {
  const jpeg = await makeImage(JimpMime.jpeg);
  const result = await createJimpImageProcessorAdapter().resizeToFit({ data: jpeg, mediaType: "image/png", maxDimension: 2000 });
  assert.equal(result.mediaType, "image/jpeg");
  assert.equal(result.resized, false);
});

test("resizeToFit still downsizes a large image", async () => {
  const big = await new Jimp({ width: 3000, height: 1000, color: 0xff0000ff }).getBuffer(JimpMime.png);
  const result = await createJimpImageProcessorAdapter().resizeToFit({ data: big, mediaType: "image/png", maxDimension: 1000 });
  assert.equal(result.resized, true);
  assert.equal(result.width, 1000);
  assert.equal(detectImageMediaType(Buffer.from(result.data)), result.mediaType);
});
