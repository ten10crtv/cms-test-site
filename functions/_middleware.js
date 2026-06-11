export async function onRequest(context) {
  const response = await context.next();

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) return response;

  const PROJECT_ID = "ct2fa1b6";
  const DATASET = "production";

  // Fetch the whole document — image fields come back with hotspot/crop data
  // automatically when they're set on the field in the schema
  const query = '*[_type == "post"][0]';
  const sanityUrl = `https://${PROJECT_ID}.apicdn.sanity.io/v2024-01-01/data/query/${DATASET}?query=${encodeURIComponent(query)}`;

  const { result: doc } = await (await fetch(sanityUrl, {
    cf: { cacheTtl: 60, cacheEverything: true }
  })).json();

  if (!doc) return response;

  // Universal image URL builder
  function buildImageUrl(image, options = {}) {
    if (!image?.asset?._ref) return null;
    const ref = image.asset._ref;
    const parts = ref.split("-");
    const format = parts[parts.length - 1];
    const dimensions = parts[parts.length - 2];
    const id = parts.slice(1, -2).join("-");
    const baseUrl = `https://cdn.sanity.io/images/${PROJECT_ID}/${DATASET}/${id}-${dimensions}.${format}`;

    const params = new URLSearchParams();
    params.set("auto", "format");
    params.set("q", options.quality || 75);
    if (options.width) params.set("w", options.width);
    if (options.height) params.set("h", options.height);
    if (options.fit) params.set("fit", options.fit);
    if (image.hotspot && options.fit === "crop") {
      params.set("crop", "focalpoint");
      params.set("fp-x", image.hotspot.x);
      params.set("fp-y", image.hotspot.y);
    }
    return `${baseUrl}?${params.toString()}`;
  }

  // Helper to resolve a data-cms-id path like "heroImage" or "author.photo" to a value
  function resolveField(doc, path) {
    return path.split(".").reduce((obj, key) => obj?.[key], doc);
  }

  // Single rewriter that handles every element with data-cms-id
  const rewriter = new HTMLRewriter()
    // Text content: any element with data-cms-id whose value resolves to a string
    .on('[data-cms-id]:not(img):not(source)', {
      element(el) {
        const path = el.getAttribute('data-cms-id');
        const value = resolveField(doc, path);
        if (typeof value === 'string') {
          el.setInnerContent(value);
        }
      }
    })
    // Images: build optimized URL with hotspot + responsive srcset
    .on('img[data-cms-id]', {
      element(el) {
        const path = el.getAttribute('data-cms-id');
        const image = resolveField(doc, path);
        if (!image?.asset?._ref) return;

        // Read width hint from a data-width attribute, default to 1200
        const width = parseInt(el.getAttribute('data-width')) || 1200;
        const fit = el.getAttribute('data-fit'); // optional: "crop"
        const height = parseInt(el.getAttribute('data-height')) || null;

        const url = buildImageUrl(image, { width, height, fit });
        if (!url) return;

        el.setAttribute("src", url);
        el.setAttribute("loading", "lazy");

        // Add alt text if present in Sanity
        if (image.alt) el.setAttribute("alt", image.alt);

        // Responsive srcset for non-cropped (full-width) images
        if (!fit) {
          const srcset = [
            `${buildImageUrl(image, { width: Math.round(width * 0.5) })} ${Math.round(width * 0.5)}w`,
            `${buildImageUrl(image, { width })} ${width}w`,
            `${buildImageUrl(image, { width: width * 2 })} ${width * 2}w`,
          ].join(", ");
          el.setAttribute("srcset", srcset);
          el.setAttribute("sizes", `(max-width: 768px) ${Math.round(width * 0.5)}px, ${width}px`);
        }
      }
    });

  return rewriter.transform(response);
}