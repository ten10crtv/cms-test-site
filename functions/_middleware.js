export async function onRequest(context) {
  const response = await context.next();

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html")) return response;

  const PROJECT_ID = "ct2fa1b6";
  const DATASET = "production";
  const query = encodeURIComponent('*[_type == "post"][0]');
  const sanityUrl = `https://${PROJECT_ID}.apicdn.sanity.io/v2024-01-01/data/query/${DATASET}?query=${query}`;

  const sanityRes = await fetch(sanityUrl, {
    cf: { cacheTtl: 60, cacheEverything: true }
  });
  const { result: post } = await sanityRes.json();

  if (!post) return response;

  // Build image URL from Sanity's image asset reference
  let imageUrl = null;
  if (post.heroImage?.asset?._ref) {
    const ref = post.heroImage.asset._ref;
    // Format: image-{id}-{dimensions}-{format}
    const parts = ref.split("-");
    const format = parts[parts.length - 1];
    const dimensions = parts[parts.length - 2];
    const id = parts.slice(1, -2).join("-");
    imageUrl = `https://cdn.sanity.io/images/${PROJECT_ID}/${DATASET}/${id}-${dimensions}.${format}`;
  }

  return new HTMLRewriter()
    .on('[data-cms-id="title"]', {
      element(el) { el.setInnerContent(post.title || ""); }
    })
    .on('[data-cms-id="body"]', {
      element(el) { el.setInnerContent(post.body || ""); }
    })
    .on('img[data-cms-id="heroImage"]', {
      element(el) { if (imageUrl) el.setAttribute("src", imageUrl); }
    })
    .transform(response);
}