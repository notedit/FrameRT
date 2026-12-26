use serde::Deserialize;
use wgpu::{util::DeviceExt, *};

#[derive(Deserialize)]
pub struct Mesh {
    pub width: u32,
    pub height: u32,
    // Homogeneous clip coordinates, view-space normal, linear RGB.
    vertices: Vec<[f32; 10]>,
}

const DEPTH: TextureFormat = TextureFormat::Depth32Float;
const COLOR: TextureFormat = TextureFormat::Rgba8UnormSrgb;

pub fn pipeline(device: &Device) -> RenderPipeline {
    let shader = device.create_shader_module(include_wgsl!("mesh.wgsl"));
    device.create_render_pipeline(&RenderPipelineDescriptor {
        label: Some("FrameRT mesh pass"),
        layout: None,
        vertex: VertexState {
            module: &shader,
            entry_point: Some("vs"),
            buffers: &[Some(VertexBufferLayout {
                array_stride: 40,
                step_mode: VertexStepMode::Vertex,
                attributes: &vertex_attr_array![0=>Float32x4,1=>Float32x3,2=>Float32x3],
            })],
            compilation_options: Default::default(),
        },
        primitive: PrimitiveState::default(),
        depth_stencil: Some(DepthStencilState {
            format: DEPTH,
            depth_write_enabled: Some(true),
            depth_compare: Some(CompareFunction::Less),
            stencil: Default::default(),
            bias: Default::default(),
        }),
        multisample: Default::default(),
        fragment: Some(FragmentState {
            module: &shader,
            entry_point: Some("fs"),
            targets: &[Some(COLOR.into())],
            compilation_options: Default::default(),
        }),
        multiview_mask: None,
        cache: None,
    })
}

impl Mesh {
    pub fn validate(&self) -> Result<usize, &'static str> {
        if !(1..=4096).contains(&self.width)
            || !(1..=4096).contains(&self.height)
            || self.vertices.len() % 3 != 0
            || self.vertices.len() > 300_000
            || self.vertices.iter().flatten().any(|v| !v.is_finite())
        {
            return Err("invalid 3D mesh");
        }
        Ok(self.width as usize * self.height as usize * 8 + self.vertices.len() * 40)
    }
    pub fn draw(
        &self,
        device: &Device,
        encoder: &mut CommandEncoder,
        pipeline: &RenderPipeline,
    ) -> TextureView {
        let attachment = |format, usage| {
            device
                .create_texture(&TextureDescriptor {
                    label: None,
                    size: Extent3d {
                        width: self.width,
                        height: self.height,
                        depth_or_array_layers: 1,
                    },
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: TextureDimension::D2,
                    format,
                    usage: TextureUsages::RENDER_ATTACHMENT | usage,
                    view_formats: &[],
                    texture_binding_view_dimension: None,
                })
                .create_view(&Default::default())
        };
        let color = attachment(COLOR, TextureUsages::TEXTURE_BINDING);
        let depth = attachment(DEPTH, TextureUsages::empty());
        let vertices = device.create_buffer_init(&util::BufferInitDescriptor {
            label: None,
            contents: bytemuck::cast_slice(&self.vertices),
            usage: BufferUsages::VERTEX,
        });
        {
            let mut pass = encoder.begin_render_pass(&RenderPassDescriptor {
                color_attachments: &[Some(RenderPassColorAttachment {
                    view: &color,
                    depth_slice: None,
                    resolve_target: None,
                    ops: Operations {
                        load: LoadOp::Clear(Color::TRANSPARENT),
                        store: StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: Some(RenderPassDepthStencilAttachment {
                    view: &depth,
                    depth_ops: Some(Operations {
                        load: LoadOp::Clear(1.),
                        store: StoreOp::Discard,
                    }),
                    stencil_ops: None,
                }),
                ..Default::default()
            });
            if !self.vertices.is_empty() {
                pass.set_pipeline(pipeline);
                pass.set_vertex_buffer(0, vertices.slice(..));
                pass.draw(0..self.vertices.len() as u32, 0..1);
            }
        }
        color
    }
}
