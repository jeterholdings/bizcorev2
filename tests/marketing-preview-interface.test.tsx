import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { ContentPreview } from "../app/marketing-workspace";
import { creativeAsset, drivePreviewUrl } from "../lib/creative-media";
import type { WorkRecord } from "../lib/types";

const record = (asset: string, assetType = "Image"): WorkRecord => ({
  id: "story",
  title: "IG & FB Story",
  description: "",
  fields: { asset, assetType },
  center: "Marketing",
  module: "Content Studio",
  businessId: "business",
  ownerId: "owner",
  creatorId: "owner",
  status: "Draft",
  dueDate: null,
  version: 1,
  archived: false,
  updatedAt: "2026-12-23T12:00:00.000Z",
});
const preview = (asset: string, type?: string) =>
  new JSDOM(
    renderToStaticMarkup(
      createElement(ContentPreview, { record: record(asset, type) }),
    ),
  ).window.document;

test("Drive viewer links embed the file preview and retain the original access link", () => {
  const source =
    "https://drive.google.com/file/d/example-file_123/view?usp=drive_link";
  for (const type of ["Image", "Video"]) {
    const doc = preview(source, type);
    assert.equal(doc.querySelector("img, video"), null);
    assert.equal(
      doc.querySelector("iframe")?.src,
      "https://drive.google.com/file/d/example-file_123/preview",
    );
    assert.equal(doc.querySelector("iframe")?.title, "Preview IG & FB Story");
    assert.equal(doc.querySelector("a")?.href, source);
  }
  assert.equal(
    drivePreviewUrl(
      "https://drive.google.com/open?id=file_123&resourcekey=key-456",
    ),
    "https://drive.google.com/file/d/file_123/preview?resourcekey=key-456",
  );
  assert.equal(
    drivePreviewUrl("https://drive.google.com/uc?id=file_123&export=download"),
    "https://drive.google.com/file/d/file_123/preview",
  );
  assert.equal(preview(source, "Link").querySelector("iframe"), null);
});

test("direct media still uses native previews; only Google Drive file URLs become frames", () => {
  const image = "https://example.test/story.png";
  assert.equal(preview(image).querySelector("img")?.src, image);
  assert.equal(
    preview("https://example.test/story.mp4", "Video").querySelector("video")
      ?.src,
    "https://example.test/story.mp4",
  );
  assert.equal(
    drivePreviewUrl("https://drive.google.com.example.test/file/d/file/view"),
    null,
  );
  assert.equal(drivePreviewUrl("https://example.test/file/d/file/view"), null);
  for (const asset of [
    "javascript:alert(1)",
    "data:image/png;base64,abc",
    "not a URL",
    "https://user:password@example.test/a",
  ]) {
    assert.equal(creativeAsset(asset), "");
    assert.equal(preview(asset).querySelector("iframe, img, video, a"), null);
  }
});

test("failed direct images show a useful fallback and switching assets retries the preview", async () => {
  const dom = new JSDOM("<html><body></body></html>", {
    url: "https://bizcore.test",
  });
  const originals = new Map<string, PropertyDescriptor | undefined>();
  for (const key of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "MutationObserver",
  ]) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      value: (dom.window as unknown as Record<string, unknown>)[key],
      configurable: true,
    });
  }
  const { render, fireEvent, cleanup } = await import("@testing-library/react");
  try {
    const view = render(
      createElement(ContentPreview, {
        record: record("https://example.test/missing.png"),
      }),
    );
    fireEvent.error(view.getByRole("img"));
    assert.match(view.getByRole("status").textContent!, /Preview unavailable/);
    assert.equal(
      view.getByRole("link", { name: /Open original/ }).getAttribute("href"),
      "https://example.test/missing.png",
    );
    view.rerender(
      createElement(ContentPreview, {
        record: record("https://example.test/new.png"),
      }),
    );
    assert.equal(
      view.getByRole("img").getAttribute("src"),
      "https://example.test/new.png",
    );
    assert.equal(view.queryByRole("status"), null);
  } finally {
    cleanup();
    dom.window.close();
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as unknown as Record<string, unknown>)[key];
    }
  }
});
