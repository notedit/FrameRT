@group(0) @binding(0) var layer: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
struct Vertex {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,
  @location(1) halfSize: vec2f,
  @location(2) color: vec4f,
  @location(3) radius: f32,
}

@vertex fn vs(@builtin(vertex_index) i: u32,
  @location(0) rect: vec4f, @location(1) color: vec4f,
  @location(2) params: vec4f) -> Vertex {
  let uv = vec2f(f32(i & 1u), f32(i >> 1u));
  let xy = rect.xy + uv * rect.zw;
  var v: Vertex;
  v.pos = vec4f(xy * params.xy + vec2f(-1,1), 0, 1);
  v.halfSize = rect.zw * 0.5;
  v.local = (uv - 0.5) * rect.zw;
  v.radius = min(params.z, min(v.halfSize.x, v.halfSize.y));
  v.color = color;
  return v;
}

@fragment fn fs(v: Vertex) -> @location(0) vec4f {
  let q = abs(v.local) - v.halfSize + v.radius;
  let d = length(max(q, vec2f(0))) + min(max(q.x,q.y),0.0) - v.radius;
  let uv = v.local / (2.0 * v.halfSize) + 0.5;
  return textureSample(layer, linearSampler, uv) * vec4f(v.color.rgb, v.color.a * clamp(0.5-d,0.0,1.0));
}
