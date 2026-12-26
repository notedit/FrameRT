use super::Header;
use serde::Deserialize;
use wgpu::*;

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
    },
}

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
fn raster(
    layer: &Layer,
    h: &Header,
    videos: &mut crate::video::Videos,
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
        } => text_layer(h, font, text, *size, *width, *height),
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
    videos: &mut crate::video::Videos,
) -> Result<(BindGroup, usize)> {
    let pixels = match layer {
        Some(layer) => raster(layer, h, videos)?,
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
    Ok((bind(device, pipeline, &view), pixels.len()))
}

pub fn bind(device: &Device, pipeline: &RenderPipeline, view: &TextureView) -> BindGroup {
    let sampler = device.create_sampler(&SamplerDescriptor {
        mag_filter: FilterMode::Linear,
        min_filter: FilterMode::Linear,
        ..Default::default()
    });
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
                resource: BindingResource::Sampler(&sampler),
            },
        ],
    })
}

fn text_layer(
    h: &Header,
    font: &str,
    text: &str,
    size: u32,
    width: u32,
    height: u32,
) -> Result<image::RgbaImage> {
    if !(1..=512).contains(&size) || !(1..=4096).contains(&width) || !(1..=4096).contains(&height) {
        return Err("invalid text dimensions".into());
    }
    let path = h
        .fonts
        .get(font)
        .ok_or_else(|| format!("undeclared font {font}"))?;
    let face = fontdue::Font::from_bytes(std::fs::read(path)?, fontdue::FontSettings::default())?;
    let mut bitmap = image::RgbaImage::from_pixel(width, height, image::Rgba([255, 255, 255, 0]));
    for (i, line) in text.split('\n').enumerate() {
        let mut pen = 0f32;
        let baseline = size as i32 + i as i32 * (size * 5 / 4) as i32;
        for ch in line.chars() {
            if !face.has_glyph(ch) {
                return Err(format!("missing glyph {ch} in {font}").into());
            }
            let (m, alpha) = face.rasterize(ch, size as f32);
            for (offset, a) in alpha.into_iter().enumerate() {
                let x = pen.round() as i32 + m.xmin + (offset % m.width) as i32;
                let y = baseline - m.ymin - m.height as i32 + (offset / m.width) as i32;
                if let Some(pixel) = bitmap.get_pixel_mut_checked(x as u32, y as u32) {
                    pixel[3] = pixel[3].max(a)
                }
            }
            pen += m.advance_width;
        }
    }
    Ok(bitmap)
}
