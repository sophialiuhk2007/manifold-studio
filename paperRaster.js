function paperRaster(W, H) {
  // Rasterise the actual hinged triangles with a per-pixel depth test.
  // Each triangle's first edge is a printed grid line. The other two
  // edges are mesh subdivisions and should never leave a visible seam.
  const paper = document.createElement("canvas");
  paper.width = W;
  paper.height = H;
  const pc = paper.getContext("2d"),
    pixels = pc.createImageData(W, H),
    rgba = pixels.data;
  const depth = new Float32Array(W * H);
  const shades = [
    [216, 78, 139],
    [39, 36, 44],
    [255, 253, 248],
    [232, 224, 208],
  ];
  function raster(points, color, bias, accent) {
    const [a, b, c] = points,
      ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2],
      det = ux * vy - uy * vx;
    if (Math.abs(det) < 0.01) return;
    const l = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))),
      r = Math.min(W, Math.ceil(Math.max(a[0], b[0], c[0]))),
      top = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))),
      bottom = Math.min(H, Math.ceil(Math.max(a[1], b[1], c[1])));
    const nx = (uy * vz - uz * vy) / det,
      ny = (uz * vx - ux * vz) / det;
    const brightness = 0.67 + 0.36 * Math.max(0, (0.9 - 0.32 * nx - 0.41 * ny) / Math.hypot(nx, ny, 1));
    const [red, green, blue] = shades[color];
    const R = (red * (1 - accent) + accent * 51) * brightness,
      G = (green * (1 - accent) + accent * 148) * brightness,
      B = (blue * (1 - accent) + accent * 226) * brightness;
    const height = Math.abs(det) / Math.hypot(ux, uy);
    const line = color === 3 ? [174, 159, 140] : [236, 145, 181];
    for (let y = top; y < bottom; y++) {
      let p = ((l + 0.5 - a[0]) * vy - (y + 0.5 - a[1]) * vx) / det,
        q = ((y + 0.5 - a[1]) * ux - (l + 0.5 - a[0]) * uy) / det;
      for (let x = l; x < r; x++, p += vy / det, q -= uy / det) {
        if (p < -0.00001 || q < -0.00001 || p + q > 1.00001) continue;
        const idx = y * W + x,
          z = a[2] + p * uz + q * vz + bias;
        if (depth[idx] > z) continue;
        depth[idx] = z;
        const k = idx * 4,
          edge = Math.max(0, Math.min(1, 1.35 - q * height)) * 0.75;
        rgba[k] = R + (line[0] * brightness - R) * edge;
        rgba[k + 1] = G + (line[1] * brightness - G) * edge;
        rgba[k + 2] = B + (line[2] * brightness - B) * edge;
        rgba[k + 3] = 255;
      }
    }
  }
  return { paper, pc, pixels, rgba, depth, raster };
}
