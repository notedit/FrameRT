use base64::Engine as _;
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashMap;
use std::path::PathBuf;
use threert_render::live::{Camera, LiveCore, RenderingControl, RenderingRequest};
use threert_render::world::World;
use threert_render::{api, desc, gpu, ltree, post, prepare, scene};
use wgpu::*;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

fn default_mode() -> String {
    "live".into()
}
fn default_spp() -> u32 {
    4
}
fn default_bounces() -> u32 {
    4
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PathScene {
    pub id: String,
    pub width: u32,
    pub height: u32,
    #[serde(default = "default_mode")]
    pub mode: String,
    #[serde(default = "default_spp")]
    pub spp: u32,
    #[serde(default = "default_bounces")]
    pub bounces: u32,
    #[serde(default)]
    pub frame: u32,
    #[serde(default)]
    pub time: f32,
    #[serde(default)]
    pub dt: f32,
    #[serde(default)]
    pub reset_history: bool,
    #[serde(default)]
    pub ops: Vec<PathOp>,
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
pub enum PathOp {
    Geometry {
        id: u32,
        positions: String,
        normals: String,
        uvs: String,
        indices: String,
        groups: Option<String>,
        colors: Option<String>,
    },
    Texture {
        id: u32,
        desc: Value,
        data: Option<String>,
    },
    Shader {
        name: String,
        code: String,
        helpers: String,
    },
    VolumeFunction {
        name: String,
        code: String,
        helpers: String,
    },
    ParticleFunction {
        name: String,
        code: String,
        helpers: String,
    },
    ParticleData {
        id: u32,
        rows: u32,
        data: String,
    },
    Material {
        id: u32,
        desc: Value,
    },
    Object {
        id: u32,
        desc: Value,
    },
    Transform {
        id: u32,
        trs: Vec<f32>,
    },
    Matrix {
        id: u32,
        elements: Vec<f32>,
    },
    Instances {
        id: u32,
        count: u32,
        matrices: Option<String>,
        colors: Option<String>,
        custom_data: Option<String>,
    },
    Visible {
        id: u32,
        visible: bool,
    },
    Power {
        id: u32,
        power: f32,
    },
    CustomData {
        id: u32,
        v: [f64; 4],
    },
    Light {
        id: u32,
        desc: Value,
    },
    Camera {
        id: u32,
        desc: Value,
    },
    Remove {
        id: u32,
    },
    Environment {
        desc: Value,
    },
    Settings {
        desc: Value,
    },
    SetRendering {
        json: String,
    },
}

const BLIT_WGSL: &str = r#"
@group(0) @binding(0) var<storage, read> px: array<u32>;
@group(0) @binding(1) var<uniform> dims: vec4<u32>;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
    let w = max(dims.x, 1u);
    let h = max(dims.y, 1u);
    let x = min(u32(p.x), w - 1u);
    let y = min(u32(p.y), h - 1u);
    let c = px[y * w + x];
    return vec4<f32>(
        f32((c >> 16u) & 255u),
        f32((c >> 8u) & 255u),
        f32(c & 255u),
        255.0
    ) / 255.0;
}
"#;

struct BlitPipeline {
    pipeline: RenderPipeline,
    layout: BindGroupLayout,
    dims_buf: Buffer,
}

impl BlitPipeline {
    fn new(device: &Device) -> Self {
        let module = device.create_shader_module(ShaderModuleDescriptor {
            label: Some("FrameRT ThreeRT blit"),
            source: ShaderSource::Wgsl(BLIT_WGSL.into()),
        });
        let layout = device.create_bind_group_layout(&BindGroupLayoutDescriptor {
            label: Some("FrameRT ThreeRT blit bgl"),
            entries: &[
                BindGroupLayoutEntry {
                    binding: 0,
                    visibility: ShaderStages::FRAGMENT,
                    ty: BindingType::Buffer {
                        ty: BufferBindingType::Storage { read_only: true },
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                BindGroupLayoutEntry {
                    binding: 1,
                    visibility: ShaderStages::FRAGMENT,
                    ty: BindingType::Buffer {
                        ty: BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
            ],
        });
        let pl = device.create_pipeline_layout(&PipelineLayoutDescriptor {
            label: Some("FrameRT ThreeRT blit pl"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
            label: Some("FrameRT ThreeRT blit rp"),
            layout: Some(&pl),
            vertex: VertexState {
                module: &module,
                entry_point: Some("vs"),
                buffers: &[],
                compilation_options: Default::default(),
            },
            fragment: Some(FragmentState {
                module: &module,
                entry_point: Some("fs"),
                targets: &[Some(TextureFormat::Rgba8Unorm.into())],
                compilation_options: Default::default(),
            }),
            primitive: PrimitiveState::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let dims_buf = device.create_buffer(&BufferDescriptor {
            label: Some("FrameRT ThreeRT blit dims"),
            size: 16,
            usage: BufferUsages::UNIFORM | BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Self {
            pipeline,
            layout,
            dims_buf,
        }
    }
}

struct LiveSurface {
    width: u32,
    height: u32,
    _texture: Texture,
    unorm_view: TextureView,
    srgb_view: TextureView,
}

impl LiveSurface {
    fn new(device: &Device, width: u32, height: u32) -> Self {
        let texture = device.create_texture(&TextureDescriptor {
            label: Some("FrameRT ThreeRT live color"),
            size: Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: TextureDimension::D2,
            format: TextureFormat::Rgba8UnormSrgb,
            usage: TextureUsages::RENDER_ATTACHMENT | TextureUsages::TEXTURE_BINDING,
            view_formats: &[TextureFormat::Rgba8Unorm],
            texture_binding_view_dimension: None,
        });
        let unorm_view = texture.create_view(&TextureViewDescriptor {
            format: Some(TextureFormat::Rgba8Unorm),
            ..Default::default()
        });
        let srgb_view = texture.create_view(&TextureViewDescriptor::default());
        Self {
            width,
            height,
            _texture: texture,
            unorm_view,
            srgb_view,
        }
    }
}

struct SceneSession {
    world: World,
    rendering: RenderingControl,
    core: Option<LiveCore>,
    same_device: bool,
    last_scene_cam: Option<Camera>,
    surface: Option<LiveSurface>,
}

impl Default for SceneSession {
    fn default() -> Self {
        Self {
            world: World::default(),
            rendering: RenderingControl::default(),
            core: None,
            same_device: false,
            last_scene_cam: None,
            surface: None,
        }
    }
}

pub struct Runtime {
    shared_gpu: Option<gpu::Gpu>,
    shared_device: bool,
    blit: Option<BlitPipeline>,
    sessions: HashMap<String, SceneSession>,
    assets_dir: PathBuf,
    presets_dir: PathBuf,
}

impl Runtime {
    pub fn new(
        shared_gpu: Option<gpu::Gpu>,
        assets_dir: Option<String>,
        presets_dir: Option<String>,
    ) -> Self {
        let shared_device = shared_gpu.is_some();
        let assets = assets_dir
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("."));
        let presets = presets_dir
            .map(PathBuf::from)
            .filter(|p| p.join("cinematic.json").exists())
            .unwrap_or_else(resolve_presets_dir);
        Self {
            shared_gpu,
            shared_device,
            blit: None,
            sessions: HashMap::new(),
            assets_dir: assets,
            presets_dir: presets,
        }
    }

    pub fn render_layer(
        &mut self,
        device: &Device,
        queue: &Queue,
        req: PathScene,
    ) -> Result<(TextureView, usize)> {
        if !(1..=4096).contains(&req.width)
            || !(1..=4096).contains(&req.height)
            || !(1..=4096).contains(&req.spp)
            || !(1..=32).contains(&req.bounces)
        {
            return Err("invalid ThreeRT PathScene parameters".into());
        }
        let session = self.sessions.entry(req.id.clone()).or_default();
        for op in req.ops {
            apply_op(&mut session.world, &session.rendering, op)?;
        }

        if req.mode == "reference" {
            let g: &gpu::Gpu = if let Some(ref core) = session.core {
                &core.g
            } else {
                if self.shared_gpu.is_none() {
                    self.shared_gpu = Some(gpu::Gpu::new().map_err(|e| format!("{e:#}"))?);
                }
                self.shared_gpu.as_ref().unwrap()
            };
            let mut built = scene::build(
                &session.world,
                &self.assets_dir,
                &self.presets_dir,
                None,
            )
            .map_err(|e| format!("ThreeRT reference scene: {e:#}"))?;
            built.width = req.width;
            built.height = req.height;
            let mut timings = Vec::new();
            let mut prep = prepare(g, &mut built, &mut timings);
            prep.params.counts[2] = prep.params.counts[2].min(req.bounces);
            let frame = g
                .render(
                    &built,
                    bytemuck::cast_slice(&prep.nodes),
                    &prep.emitters,
                    &prep.gpu_emitter_tris,
                    &prep.emitter_runs,
                    ltree::nodes_of(prep.light_tree.as_ref()),
                    &prep.env,
                    &prep.env_cdf,
                    &prep.energy,
                    prep.params,
                    req.spp,
                    &mut timings,
                )
                .map_err(|e| format!("ThreeRT reference render: {e:#}"))?;
            let mut image = post::Image {
                w: frame.width as usize,
                h: frame.height as usize,
                px: frame.color.into_iter().map(Into::into).collect(),
            };
            let post_preset = &built.preset.post;
            let (exposure, _) =
                post::exposure_scale(&image, &built.camera.exposure, post_preset);
            for (pixel, overlay) in image.px.iter_mut().zip(frame.overlay) {
                for c in 0..3 {
                    pixel[c] = pixel[c] * overlay[3] + overlay[c];
                }
            }
            let compensation = match built.camera.exposure {
                desc::Exposure::Auto { compensation, .. } => 2f32.powf(compensation),
                desc::Exposure::Manual { .. } => 1.0,
            };
            let rgba =
                post::finish_frame(&image, exposure, compensation, post_preset, req.frame);
            return Ok(upload_rgba(device, queue, req.width, req.height, &rgba));
        }

        if req.mode != "live" {
            return Err(format!("unsupported ThreeRT mode: {}", req.mode).into());
        }

        if session.core.is_none() {
            let (g, same_device) = if let Some(g) = self.shared_gpu.take() {
                (g, self.shared_device)
            } else {
                (gpu::Gpu::new().map_err(|e| format!("{e:#}"))?, false)
            };
            session.world.take_changes();
            let mut lc = LiveCore::new(
                g,
                &session.world,
                &self.assets_dir,
                &self.presets_dir,
                req.width,
                req.height,
            )
            .map_err(|e| format!("ThreeRT LiveCore::new: {e:#}"))?;
            lc.bounces = req.bounces;
            lc.set_display_scale(1.0);
            lc.set_scale(1.0);
            lc.attach_rendering_control(session.rendering.clone());
            lc.set_time(req.time);
            let cam = lc.scene_camera();
            lc.set_camera(cam);
            session.last_scene_cam = Some(cam);
            session.same_device = same_device;
            session.core = Some(lc);
        } else if let Some(lc) = session.core.as_mut() {
            if lc.w != req.width || lc.h != req.height {
                lc.resize(req.width, req.height)
                    .map_err(|e| format!("ThreeRT LiveCore::resize: {e:#}"))?;
            }
            lc.bounces = req.bounces;
            if req.reset_history {
                lc.reset_history();
            }
            if req.dt > 0.0 {
                lc.advance_time(req.dt);
            } else {
                lc.set_time(req.time);
            }
            let _ = lc
                .commit(&mut session.world)
                .map_err(|e| format!("ThreeRT LiveCore::commit: {e:#}"))?;
            let cam = lc.scene_camera();
            if session.last_scene_cam != Some(cam) {
                session.last_scene_cam = Some(cam);
                lc.set_camera(cam);
            }
        }

        let lc = session.core.as_mut().unwrap();
        if session.same_device {
            let blit = self
                .blit
                .get_or_insert_with(|| BlitPipeline::new(&lc.g.device));
            if session
                .surface
                .as_ref()
                .is_none_or(|s| s.width != lc.w || s.height != lc.h)
            {
                session.surface = Some(LiveSurface::new(&lc.g.device, lc.w, lc.h));
            }
            let dims = [lc.w, lc.h, 0u32, 0u32];
            lc.g.queue
                .write_buffer(&blit.dims_buf, 0, bytemuck::cast_slice(&dims));
            let bg = lc.g.device.create_bind_group(&BindGroupDescriptor {
                label: Some("FrameRT ThreeRT blit bg"),
                layout: &blit.layout,
                entries: &[
                    BindGroupEntry {
                        binding: 0,
                        resource: lc.out_buffer().as_entire_binding(),
                    },
                    BindGroupEntry {
                        binding: 1,
                        resource: blit.dims_buf.as_entire_binding(),
                    },
                ],
            });
            let surface = session.surface.as_ref().unwrap();
            let rp_pipe = &blit.pipeline;
            let unorm_view = &surface.unorm_view;
            lc.render(req.spp, |enc, _| {
                let mut rp = enc.begin_render_pass(&RenderPassDescriptor {
                    label: Some("FrameRT ThreeRT blit pass"),
                    color_attachments: &[Some(RenderPassColorAttachment {
                        view: unorm_view,
                        depth_slice: None,
                        resolve_target: None,
                        ops: Operations {
                            load: LoadOp::Clear(Color::BLACK),
                            store: StoreOp::Store,
                        },
                    })],
                    depth_stencil_attachment: None,
                    timestamp_writes: None,
                    occlusion_query_set: None,
                    multiview_mask: None,
                });
                rp.set_pipeline(rp_pipe);
                rp.set_bind_group(0, &bg, &[]);
                rp.draw(0..3, 0..1);
            });
            let bytes = (lc.w as usize) * (lc.h as usize) * 4;
            Ok((surface.srgb_view.clone(), bytes))
        } else {
            lc.render(req.spp, |_, _| {});
            let bgra = lc.read_bgra().map_err(|e| format!("{e:#}"))?;
            let mut rgba = Vec::with_capacity(bgra.len());
            for px in bgra.chunks_exact(4) {
                rgba.extend_from_slice(&[px[2], px[1], px[0], 255]);
            }
            Ok(upload_rgba(device, queue, lc.w, lc.h, &rgba))
        }
    }
}

fn upload_rgba(
    device: &Device,
    queue: &Queue,
    width: u32,
    height: u32,
    rgba: &[u8],
) -> (TextureView, usize) {
    let size = Extent3d {
        width,
        height,
        depth_or_array_layers: 1,
    };
    let texture = device.create_texture(&TextureDescriptor {
        label: Some("FrameRT ThreeRT rgba"),
        size,
        mip_level_count: 1,
        sample_count: 1,
        dimension: TextureDimension::D2,
        format: TextureFormat::Rgba8UnormSrgb,
        usage: TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_DST,
        view_formats: &[],
        texture_binding_view_dimension: None,
    });
    queue.write_texture(
        texture.as_image_copy(),
        rgba,
        TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(width * 4),
            rows_per_image: None,
        },
        size,
    );
    (texture.create_view(&Default::default()), rgba.len())
}

fn resolve_presets_dir() -> PathBuf {
    let candidates = [
        PathBuf::from("third_party/ThreeRT/presets"),
        PathBuf::from("presets"),
        threert_render::default_presets_dir(),
    ];
    for c in candidates {
        if c.join("cinematic.json").exists() {
            return c;
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        for anc in exe.ancestors() {
            let p = anc.join("third_party/ThreeRT/presets");
            if p.join("cinematic.json").exists() {
                return p;
            }
        }
    }
    PathBuf::from("third_party/ThreeRT/presets")
}

fn decode_bytes(b64: &str) -> Result<Vec<u8>> {
    Ok(base64::engine::general_purpose::STANDARD.decode(b64)?)
}

fn decode_f32s(b64: &str) -> Result<Vec<f32>> {
    let bytes = decode_bytes(b64)?;
    if bytes.len() % 4 != 0 {
        return Err("invalid f32 buffer length".into());
    }
    Ok(bytes
        .chunks_exact(4)
        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect())
}

fn decode_u32s(b64: &str) -> Result<Vec<u32>> {
    let bytes = decode_bytes(b64)?;
    if bytes.len() % 4 != 0 {
        return Err("invalid u32 buffer length".into());
    }
    Ok(bytes
        .chunks_exact(4)
        .map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect())
}

fn map_err(e: api::Error) -> Box<dyn std::error::Error> {
    format!("{e}").into()
}

fn apply_op(world: &mut World, rendering: &RenderingControl, op: PathOp) -> Result<()> {
    match op {
        PathOp::Geometry {
            id,
            positions,
            normals,
            uvs,
            indices,
            groups,
            colors,
        } => {
            let pos = decode_f32s(&positions)?;
            let norm = decode_f32s(&normals)?;
            let uv = decode_f32s(&uvs)?;
            let idx = decode_u32s(&indices)?;
            let grp = groups.as_deref().map(decode_u32s).transpose()?;
            let col = colors.as_deref().map(decode_f32s).transpose()?;
            api::geometry(
                world,
                id,
                &pos,
                &norm,
                &uv,
                &idx,
                grp.as_deref(),
                col.as_deref(),
            )
            .map_err(map_err)?;
        }
        PathOp::Texture { id, desc, data } => {
            let bytes = data.as_deref().map(decode_bytes).transpose()?;
            api::texture(world, id, &desc, bytes.as_deref()).map_err(map_err)?;
        }
        PathOp::Shader {
            name,
            code,
            helpers,
        } => world.set_shader(&name, code, helpers),
        PathOp::VolumeFunction {
            name,
            code,
            helpers,
        } => world.set_volume_fn(&name, code, helpers),
        PathOp::ParticleFunction {
            name,
            code,
            helpers,
        } => world.set_particle_fn(&name, code, helpers),
        PathOp::ParticleData { id, rows, data } => {
            let vals = decode_f32s(&data)?;
            world
                .set_particle_data(id, rows, &vals)
                .map_err(|e| format!("{e:#}"))?;
        }
        PathOp::Material { id, desc } => api::material(world, id, &desc).map_err(map_err)?,
        PathOp::Object { id, desc } => api::object(world, id, &desc).map_err(map_err)?,
        PathOp::Transform { id, trs } => api::transform(world, id, &trs).map_err(map_err)?,
        PathOp::Matrix { id, elements } => api::matrix(world, id, &elements).map_err(map_err)?,
        PathOp::Instances {
            id,
            count,
            matrices,
            colors,
            custom_data,
        } => {
            let mats = matrices.as_deref().map(decode_f32s).transpose()?;
            let cols = colors.as_deref().map(decode_f32s).transpose()?;
            let cust = custom_data.as_deref().map(decode_f32s).transpose()?;
            world
                .set_instances(id, count, mats, cols, cust)
                .map_err(|e| format!("{e:#}"))?;
        }
        PathOp::Visible { id, visible } => world
            .set_visible(id, visible)
            .map_err(|e| format!("{e:#}"))?,
        PathOp::Power { id, power } => world.set_power(id, power).map_err(|e| format!("{e:#}"))?,
        PathOp::CustomData { id, v } => api::custom_data(world, id, &v).map_err(map_err)?,
        PathOp::Light { id, desc } => api::light(world, id, &desc).map_err(map_err)?,
        PathOp::Camera { id, desc } => api::camera(world, id, &desc).map_err(map_err)?,
        PathOp::Remove { id } => {
            let mut none_phys = None;
            api::remove(world, &mut none_phys, id);
        }
        PathOp::Environment { desc } => api::environment(world, &desc).map_err(map_err)?,
        PathOp::Settings { desc } => api::settings(world, &desc),
        PathOp::SetRendering { json } => {
            let j: Value = serde_json::from_str(&json)?;
            let req = RenderingRequest::from_json(&j).map_err(|e| format!("{e:#}"))?;
            rendering.request(req);
        }
    }
    Ok(())
}
