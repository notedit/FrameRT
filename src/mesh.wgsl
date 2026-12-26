struct Vertex {
    @builtin(position) clip: vec4f,
    @location(0) normal: vec3f,
    @location(1) color: vec3f,
}
@vertex fn vs(@location(0) clip: vec4f, @location(1) normal: vec3f, @location(2) color: vec3f) -> Vertex {
    return Vertex(clip, normal, color);
}
@fragment fn fs(v: Vertex) -> @location(0) vec4f {
    let n = normalize(v.normal);
    let key = normalize(vec3f(-0.45, 0.8, 0.55));
    let rim = normalize(vec3f(0.85, 0.2, -0.45));
    let light = 0.23 + 0.85 * max(dot(n,key),0.0) + 0.28 * max(dot(n,rim),0.0);
    let spec = pow(max(dot(n,normalize(key+vec3f(0,0,1))),0.0),32.0);
    return vec4f(v.color * light + vec3f(0.24 * spec), 1.0);
}
