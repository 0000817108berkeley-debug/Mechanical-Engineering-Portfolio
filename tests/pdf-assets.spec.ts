import { test } from "@playwright/test";
import { verifyJpxRendering, verifyPdfAssetRoutes } from "./pdf-fixture";

test("development serves only packaged PDF rendering resources", async ({
  request,
}) => {
  await verifyPdfAssetRoutes(request);
});

test("JPX image PDF loads its decoder on demand and renders the expected pixels", async ({
  page,
}) => {
  await verifyJpxRendering(page);
});
