use super::Header;
use serde::Deserialize;
use wgpu::*;

#[derive(Clone, Debug, Deserialize, Hash, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum Layer {
    Image { src: String },
}

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
fn raster(layer: &Layer, h: &Header) -> Result<image::RgbaImage> {
    match layer {
        Layer::Image { src } => {
            let path = h
                .images
                .get(src)
                .ok_or_else(|| format!("undeclared image {src}"))?;
            let (w, h) = image::image_dimensions(path)?;
            if w > 4096 || h > 4096 {
                return Err("image exceeds 4096px".into());
            }
            Ok(image::open(path)?.to_rgba8())
        }
    }
}

pub fn upload(
    device: &Device,
    queue: &Queue,
    pipeline: &RenderPipeline,
    layer: Option<&Layer>,
    h: &Header,
) -> Result<(BindGroup, usize)> {
    let pixels = match layer {
        Some(layer) => raster(layer, h)?,
        None => image::RgbaImage::from_pixel(1, 1, image::Rgba([255; 4])),
    };
    let size = Extent3d {
        width: pixels.width(),
        height: pixels.height(),
        depth_or_array_layers: 1,
    };
    let texture = device.create_texture(&TextureDescriptor {
        label: None,
        size,
        mip_level_count: 1,
        sample_count: 1,
        dimension: TextureDimension::D2,
        format: TextureFormat::Rgba8UnormSrgb,
        usage: TextureUsages::TEXTURE_BINDING | TextureUsages::COPY_DST,
        view_formats: &[],
    });
    queue.write_texture(
        texture.as_image_copy(),
        &pixels,
        ImageDataLayout {
            offset: 0,
            bytes_per_row: Some(size.width * 4),
            rows_per_image: None,
        },
        size,
    );
    let view = texture.create_view(&Default::default());
    let sampler = device.create_sampler(&SamplerDescriptor {
        mag_filter: FilterMode::Linear,
        min_filter: FilterMode::Linear,
        ..Default::default()
    });
    Ok((
        device.create_bind_group(&BindGroupDescriptor {
            label: None,
            layout: &pipeline.get_bind_group_layout(0),
            entries: &[
                BindGroupEntry {
                    binding: 0,
                    resource: BindingResource::TextureView(&view),
                },
                BindGroupEntry {
                    binding: 1,
                    resource: BindingResource::Sampler(&sampler),
                },
            ],
        }),
        pixels.len(),
    ))
}
