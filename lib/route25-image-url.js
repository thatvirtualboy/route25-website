const { DEFAULT_BACKEND_ORIGIN, route25BackendOrigin } = require("./route25-backend");

function route25ImageUrl(value, backendOrigin = route25BackendOrigin()) {
  if (!value) return "";

  try {
    const backend = new URL(backendOrigin);
    const image = new URL(value, backend);
    if (image.origin !== backend.origin) return image.href;

    // Public production artwork already has a CDN and image fallback handling.
    // Use that same URL directly instead of streaming it through another function.
    // Custom/protected backends still need the same-origin proxy and its headers.
    const publicPath = image.pathname.startsWith("/api/__proxy/")
      ? image.pathname.slice("/api/__proxy".length) : image.pathname;
    const publicArtwork = ["/api/proxy/image", "/api/proxy/thumbnail"].includes(publicPath)
      || ["/card-images/", "/set-logos/", "/set-symbols/", "/booster-pack-art/",
        "/etbs/", "/minitins/", "/pokemon-sprites/", "/trainer-avatars/"]
        .some((prefix) => publicPath.startsWith(prefix));
    if (backend.origin === DEFAULT_BACKEND_ORIGIN && publicArtwork && !image.username && !image.password) {
      image.pathname = publicPath;
      return image.href;
    }

    const suffix = `${image.pathname}${image.search}${image.hash}`;
    if (
      image.pathname.startsWith("/api/proxy/")
      || image.pathname.startsWith("/api/__proxy/")
      || image.pathname.startsWith("/card-images/")
    ) {
      return suffix;
    }

    return `/api/__proxy${suffix}`;
  } catch {
    return "";
  }
}

module.exports = {
  DEFAULT_BACKEND_ORIGIN,
  route25ImageUrl
};
