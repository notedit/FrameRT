mod layers;
mod mesh;
mod text;
mod threert;
mod video;
use layers::Layer;
use serde::Deserialize;
use std::collections::HashMap;
use std::io::{self, BufRead, Write};
use wgpu::{util::DeviceExt, *};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Header {
    #[serde(default)]
    videos: HashMap<String, String>,
    #[serde(default)]
    fps: [u32; 2],
    #[serde(default)]
    images: HashMap<String, String>,
    #[serde(default)]
    fonts: HashMap<String, String>,
    #[serde(default)]
    assets_dir: Option<String>,
    #[serde(default)]
    presets_dir: Option<String>,
    #[serde(default)]
    threert: bool,
    version: u32,
    width: u32,
    height: u32,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Rect {
    #[serde(default)]
    path_scene: Option<threert::PathScene>,
    mesh: Option<mesh::Mesh>,
    texture: Option<Layer>,
    clip: Option<[f32; 4]>,
    x: f32,
    y: f32,
    width: f32,
    height: f32,
    radius: f32,
    fill: String,
    opacity: f32,
}

fn instance(r: Rect, h: &Header) -> Result<[f32; 12], String> {
    let hex = r
        .fill
        .strip_prefix('#')
        .filter(|s| s.len() == 6 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        .ok_or("expected #rrggbb")?;
    if !(0.0..=1.0).contains(&r.opacity)
        || r.width < 0.
        || r.height < 0.
        || r.radius < 0.
        || [r.x, r.y, r.width, r.height, r.radius]
            .iter()
            .any(|x| x.abs() > 1e6)
    {
        return Err("invalid rectangle".into());
    }
    let channel = |i| {
        let s = u8::from_str_radix(&hex[i..i + 2], 16).unwrap() as f32 / 255.;
        if s <= 0.04045 {
            s / 12.92
        } else {
            ((s + 0.055) / 1.055).powf(2.4)
        }
    };
    Ok([
        r.x,
        r.y,
        r.width,
        r.height,
        channel(0),
        channel(2),
        channel(4),
        r.opacity,
        2. / h.width as f32,
        -2. / h.height as f32,
        r.radius,
        0.,
    ])
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut lines = io::stdin().lock().lines();
    let h: Header = serde_json::from_str(&lines.next().ok_or("missing header")??)?;
    if h.version != 1 || !(1..=4096).contains(&h.width) || !(1..=4096).contains(&h.height) {
        return Err("invalid header".into());
    }
    let (device, queue, threert_gpu) = if h.threert {
        let g = threert_render::gpu::Gpu::new()?;
        eprintln!(
            "wgpu: {} {:?} {:?} (ThreeRT hwrt={})",
            g.adapter_info.name, g.adapter_info.backend, g.adapter_info.device_type, g.hwrt
        );
        let device = g.device.clone();
        let queue = g.queue.clone();
        (device, queue, Some(g))
    } else {
        let gpu = Instance::new(InstanceDescriptor::new_without_display_handle());
        let adapter = pollster::block_on(gpu.request_adapter(&Default::default()))?;
        let info = adapter.get_info();
        eprintln!(
            "wgpu: {} {:?} {:?}",
            info.name, info.backend, info.device_type
        );
        let (device, queue) =
            pollster::block_on(adapter.request_device(&DeviceDescriptor::default()))?;
        (device, queue, None)
    };
    let mut threert = threert::Runtime::new(
        threert_gpu,
        h.assets_dir.clone(),
        h.presets_dir.clone(),
    );
    let size = Extent3d {
        width: h.width,
        height: h.height,
        depth_or_array_layers: 1,
    };
    let format = TextureFormat::Rgba8UnormSrgb;
    let target = device.create_texture(&TextureDescriptor {
        label: None,
        size,
        mip_level_count: 1,
        sample_count: 1,
        dimension: TextureDimension::D2,
        format,
        usage: TextureUsages::RENDER_ATTACHMENT | TextureUsages::COPY_SRC,
        view_formats: &[],
        texture_binding_view_dimension: None,
    });
    let view = target.create_view(&Default::default());
    let stride = (h.width * 4).next_multiple_of(COPY_BYTES_PER_ROW_ALIGNMENT);
    let staging = device.create_buffer(&BufferDescriptor {
        label: None,
        size: (stride * h.height) as u64,
        usage: BufferUsages::COPY_DST | BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let sampler = device.create_sampler(&SamplerDescriptor {
        mag_filter: FilterMode::Linear,
        min_filter: FilterMode::Linear,
        ..Default::default()
    });
    let shader = device.create_shader_module(include_wgsl!("rect.wgsl"));
    let pipeline = device.create_render_pipeline(&RenderPipelineDescriptor {
        label: None,
        layout: None,
        vertex: VertexState {
            module: &shader,
            entry_point: Some("vs"),
            buffers: &[Some(VertexBufferLayout {
                array_stride: 48,
                step_mode: VertexStepMode::Instance,
                attributes: &vertex_attr_array![0=>Float32x4,1=>Float32x4,2=>Float32x4],
            })],
            compilation_options: Default::default(),
        },
        primitive: PrimitiveState {
            topology: PrimitiveTopology::TriangleStrip,
            ..Default::default()
        },
        fragment: Some(FragmentState {
            module: &shader,
            entry_point: Some("fs"),
            targets: &[Some(ColorTargetState {
                format,
                blend: Some(BlendState::ALPHA_BLENDING),
                write_mask: ColorWrites::ALL,
            })],
            compilation_options: Default::default(),
        }),
        depth_stencil: None,
        multisample: Default::default(),
        multiview_mask: None,
        cache: None,
    });
    let mut mesh_pipeline = None;
    let mut videos = video::Videos::default();
    let mut text_engine = text::TextEngine::default();
    let mut cache: HashMap<Option<Layer>, (BindGroup, usize)> = HashMap::new();
    let mut bytes = 0usize;
    let mut out = io::stdout().lock();
    for line in lines {
        let mut rects: Vec<Rect> = serde_json::from_str(&line?)?;
        if rects.len() > 100000 {
            return Err("node limit".into());
        }
        cache.retain(|key, cost| {
            if matches!(key, Some(Layer::Video { .. } | Layer::Surface(_))) {
                bytes -= cost.1;
                false
            } else {
                true
            }
        });
        // Evict only between frames so all draw ranges remain valid.
        if bytes > 128 << 20 || cache.len() > 512 {
            cache.clear();
            bytes = 0;
        }
        // Run native ThreeRT hardware path-traced passes first so their GPU work
        // completes on the shared queue before FrameRT's 2D compositor samples them.
        for (index, rect) in rects.iter_mut().enumerate() {
            if let Some(path_scene) = rect.path_scene.take() {
                if rect.mesh.is_some() || rect.texture.is_some() {
                    return Err("ambiguous layer".into());
                }
                let (surface, cost) = threert.render_layer(&device, &queue, path_scene)?;
                bytes += cost;
                if bytes > 512 << 20 {
                    return Err("texture budget exceeded".into());
                }
                rect.texture = Some(Layer::Surface(index));
                cache.insert(
                    rect.texture.clone(),
                    (layers::bind(&device, &pipeline, &sampler, &surface), cost),
                );
            }
        }
        let mut encoder = device.create_command_encoder(&Default::default());
        // Render each 3D subtree into transparent color with its own depth buffer.
        // The ordered UI pass samples it directly in the same command buffer.
        for (index, rect) in rects.iter_mut().enumerate() {
            if let Some(mesh) = rect.mesh.take() {
                if rect.texture.is_some() {
                    return Err("ambiguous layer".into());
                }
                let cost = mesh.validate()?;
                bytes += cost;
                if bytes > 512 << 20 {
                    return Err("texture budget exceeded".into());
                }
                let p = mesh_pipeline.get_or_insert_with(|| mesh::pipeline(&device));
                let surface = mesh.draw(&device, &mut encoder, p);
                rect.texture = Some(Layer::Surface(index));
                cache.insert(
                    rect.texture.clone(),
                    (layers::bind(&device, &pipeline, &sampler, &surface), cost),
                );
            }
        }
        let mut batches: Vec<(Option<Layer>, [u32; 4], std::ops::Range<u32>)> = Vec::new();
        for (index, rect) in rects.iter().enumerate() {
            let key = &rect.texture;
            let [x, y, right, bottom] =
                rect.clip
                    .unwrap_or([0., 0., h.width as f32, h.height as f32]);
            let clip = [
                x.round() as u32,
                y.round() as u32,
                (right.round() as u32).min(h.width),
                (bottom.round() as u32).min(h.height),
            ];
            if clip[2] <= clip[0] || clip[3] <= clip[1] {
                continue;
            }
            if let Some((last, bounds, range)) = batches.last_mut() {
                if last == key && *bounds == clip && range.end == index as u32 {
                    range.end += 1;
                    continue;
                }
            }
            if !cache.contains_key(key) {
                let (bind, cost) = layers::upload(
                    &device,
                    &queue,
                    &pipeline,
                    &sampler,
                    key.as_ref(),
                    &h,
                    &mut videos,
                    &mut text_engine,
                )?;
                bytes += cost;
                if bytes > 512 << 20 {
                    return Err("texture budget exceeded".into());
                }
                cache.insert(key.clone(), (bind, cost));
            }
            batches.push((key.clone(), clip, index as u32..index as u32 + 1));
        }
        let data = rects
            .into_iter()
            .map(|r| instance(r, &h))
            .collect::<Result<Vec<_>, _>>()?;

        {
            let vertices = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: None,
                contents: bytemuck::cast_slice(&data),
                usage: BufferUsages::VERTEX,
            });
            let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
                color_attachments: &[Some(RenderPassColorAttachment {
                    view: &view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: Operations {
                        load: LoadOp::Clear(Color::BLACK),
                        store: StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            if !data.is_empty() {
                pass.set_pipeline(&pipeline);
                pass.set_vertex_buffer(0, vertices.slice(..));
                for (key, [x, y, r, b], range) in &batches {
                    pass.set_scissor_rect(*x, *y, r - x, b - y);
                    pass.set_bind_group(0, &cache[key].0, &[]);
                    pass.draw(0..4, range.clone());
                }
            }
        }
        encoder.copy_texture_to_buffer(
            target.as_image_copy(),
            TexelCopyBufferInfo {
                buffer: &staging,
                layout: TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(stride),
                    rows_per_image: None,
                },
            },
            size,
        );
        queue.submit([encoder.finish()]);
        let slice = staging.slice(..);
        let (tx, rx) = std::sync::mpsc::channel();
        slice.map_async(MapMode::Read, move |r| tx.send(r).unwrap());
        let _ = device.poll(PollType::wait_indefinitely());
        rx.recv()??;
        for row in slice.get_mapped_range()?.chunks_exact(stride as usize) {
            out.write_all(&row[..h.width as usize * 4])?;
        }
        staging.unmap();
        out.flush()?;
    }
    Ok(())
}
