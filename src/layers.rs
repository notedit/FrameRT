use super::Header;
use serde::Deserialize;
use wgpu::*;

fn default_align() -> String {
    "left".into()
}

#[derive(Clone, Debug, Deserialize, Hash, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum Layer {
    #[serde(skip)]
    Surface(usize),
    Video {
        src: String,
        frame: u32,
        width: u32,
        height: u32,
    },
    Path {
        d: String,
        width: u32,
        height: u32,
        stroke: u32,
        filled: bool,
    },
    Image {
        src: String,
    },
    Text {
        font: String,
        text: String,
        size: u32,
        width: u32,
        height: u32,
        #[serde(default = "default_align")]
        align: String,
        #[serde(default)]
        line_height: Option<u32>,
        #[serde(default)]
        wrap: bool,
    },
}

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
fn raster(
    layer: &Layer,
    h: &Header,
    videos: &mut crate::video::Videos,
    text_engine: &mut crate::text::TextEngine,
) -> Result<image::RgbaImage> {
    match layer {
        Layer::Surface(_) => Err("missing mesh surface".into()),
        Layer::Video {
            src,
            frame,
            width,
            height,
        } => videos.frame(h, src, *frame, *width, *height),
        Layer::Path {
            d,
            width,
            height,
            stroke,
            filled,
        } => {
            if !(1..=4096).contains(width)
                || !(1..=4096).contains(height)
                || !d
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b" .,+-\n".contains(&b))
            {
                return Err("invalid path".into());
            }
            let fill = if *filled { "white" } else { "none" };
            let svg = format!(
                r#"<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}"><path d="{d}" fill="{fill}" stroke="white" stroke-width="{stroke}"/></svg>"#
            );
            let tree = resvg::usvg::Tree::from_str(&svg, &Default::default())?;
            if tree.root().children().is_empty() {
                return Err("empty or invalid SVG path".into());
            }
            let mut pixels =
                resvg::tiny_skia::Pixmap::new(*width, *height).ok_or("invalid path size")?;
            resvg::render(&tree, Default::default(), &mut pixels.as_mut());
            let mut data = pixels.take();
            for pixel in data.chunks_exact_mut(4) {
                pixel[..3].fill(255);
            }
            Ok(image::RgbaImage::from_raw(*width, *height, data).unwrap())
        }
        Layer::Text {
            font,
            text,
            size,
            width,
            height,
            align,
            line_height,
            wrap,
        } => text_engine.rasterize(
            &h.fonts,
            font,
            text,
            *size,
            *width,
            *height,
            align,
            *line_height,
            *wrap,
        ),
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
    sampler: &Sampler,
    layer: Option<&Layer>,
    h: &Header,
    videos: &mut crate::video::Videos,
    text_engine: &mut crate::text::TextEngine,
) -> Result<(BindGroup, usize)> {
    let pixels = match layer {
        Some(layer) => raster(layer, h, videos, text_engine)?,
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
        texture_binding_view_dimension: None,
    });
    queue.write_texture(
        texture.as_image_copy(),
        &pixels,
        TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(size.width * 4),
            rows_per_image: None,
        },
        size,
    );
    let view = texture.create_view(&Default::default());
    Ok((bind(device, pipeline, sampler, &view), pixels.len()))
}

pub fn bind(
    device: &Device,
    pipeline: &RenderPipeline,
    sampler: &Sampler,
    view: &TextureView,
) -> BindGroup {
    device.create_bind_group(&BindGroupDescriptor {
        label: None,
        layout: &pipeline.get_bind_group_layout(0),
        entries: &[
            BindGroupEntry {
                binding: 0,
                resource: BindingResource::TextureView(view),
            },
            BindGroupEntry {
                binding: 1,
                resource: BindingResource::Sampler(sampler),
            },
        ],
    })
}
