use cosmic_text::{
    fontdb, Align, Attrs, Buffer, Family, FontSystem, Metrics, Shaping, SwashCache, SwashContent,
    Wrap,
};
use std::collections::HashMap;
use std::sync::Arc;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

struct Loaded {
    font_system: FontSystem,
    swash_cache: SwashCache,
    families: HashMap<String, String>,
}

#[derive(Default)]
pub struct TextEngine {
    inner: Option<Loaded>,
}

impl TextEngine {
    fn ensure(&mut self) -> &mut Loaded {
        self.inner.get_or_insert_with(|| Loaded {
            font_system: FontSystem::new(),
            swash_cache: SwashCache::new(),
            families: HashMap::new(),
        })
    }

    pub fn rasterize(
        &mut self,
        fonts: &HashMap<String, String>,
        font: &str,
        text: &str,
        size: u32,
        width: u32,
        height: u32,
        align: &str,
        line_height: Option<u32>,
        wrap: bool,
    ) -> Result<image::RgbaImage> {
        if !(1..=512).contains(&size)
            || !(1..=4096).contains(&width)
            || !(1..=4096).contains(&height)
        {
            return Err("invalid text dimensions".into());
        }
        let lh = line_height.unwrap_or_else(|| (size * 5 / 4).max(1));
        if !(1..=1024).contains(&lh) {
            return Err("invalid text line_height".into());
        }
        let align_opt = match align {
            "" | "left" => Some(Align::Left),
            "center" => Some(Align::Center),
            "right" => Some(Align::Right),
            other => return Err(format!("invalid text align {other}").into()),
        };

        let loaded = self.ensure();
        let custom_family: Option<String> = match font {
            "sans-serif" | "serif" | "monospace" => None,
            id => {
                if !loaded.families.contains_key(id) {
                    let path = fonts
                        .get(id)
                        .ok_or_else(|| format!("undeclared font {id}"))?;
                    let bytes = std::fs::read(path)?;
                    let ids = loaded
                        .font_system
                        .db_mut()
                        .load_font_source(fontdb::Source::Binary(Arc::new(bytes)));
                    let family = ids
                        .iter()
                        .find_map(|fid| loaded.font_system.db().face(*fid))
                        .and_then(|face| face.families.first().map(|(name, _)| name.clone()))
                        .ok_or_else(|| format!("invalid font file for {id}"))?;
                    loaded.families.insert(id.to_string(), family);
                }
                Some(loaded.families[id].clone())
            }
        };

        let family = match (font, custom_family.as_deref()) {
            ("sans-serif", _) => Family::SansSerif,
            ("serif", _) => Family::Serif,
            ("monospace", _) => Family::Monospace,
            (_, Some(name)) => Family::Name(name),
            _ => Family::SansSerif,
        };

        let metrics = Metrics::new(size as f32, lh as f32);
        let mut buffer = Buffer::new(&mut loaded.font_system, metrics);
        buffer.set_wrap(if wrap {
            Wrap::WordOrGlyph
        } else {
            Wrap::None
        });
        buffer.set_size(Some(width as f32), Some(height as f32));
        let attrs = Attrs::new().family(family);
        buffer.set_text(text, &attrs, Shaping::Advanced, align_opt);
        buffer.shape_until_scroll(&mut loaded.font_system, false);

        // Preserve FrameRT's baseline convention: line 0 baseline sits at y = size inside bitmap.
        let first_line_y = buffer
            .layout_runs()
            .next()
            .map(|r| r.line_y)
            .unwrap_or(size as f32);
        let y_offset = size as f32 - first_line_y;

        let mut bitmap = image::RgbaImage::from_pixel(width, height, image::Rgba([255, 255, 255, 0]));
        for run in buffer.layout_runs() {
            for glyph in run.glyphs.iter() {
                let physical = glyph.physical((0.0, run.line_y + y_offset), 1.0);
                let Some(img) = loaded
                    .swash_cache
                    .get_image(&mut loaded.font_system, physical.cache_key)
                else {
                    continue;
                };
                let gx = physical.x + img.placement.left;
                let gy = physical.y - img.placement.top;
                let iw = img.placement.width as usize;
                let ih = img.placement.height as usize;
                if iw == 0 || ih == 0 {
                    continue;
                }
                match img.content {
                    SwashContent::Mask => {
                        for iy in 0..ih {
                            let y = gy + iy as i32;
                            if y < 0 || y >= height as i32 {
                                continue;
                            }
                            for ix in 0..iw {
                                let x = gx + ix as i32;
                                if x < 0 || x >= width as i32 {
                                    continue;
                                }
                                let a = img.data[iy * iw + ix];
                                if a > 0 {
                                    let p = bitmap.get_pixel_mut(x as u32, y as u32);
                                    p[3] = p[3].max(a);
                                }
                            }
                        }
                    }
                    SwashContent::SubpixelMask => {
                        for iy in 0..ih {
                            let y = gy + iy as i32;
                            if y < 0 || y >= height as i32 {
                                continue;
                            }
                            for ix in 0..iw {
                                let x = gx + ix as i32;
                                if x < 0 || x >= width as i32 {
                                    continue;
                                }
                                let idx = (iy * iw + ix) * 4;
                                let a = ((img.data[idx] as u16
                                    + img.data[idx + 1] as u16
                                    + img.data[idx + 2] as u16)
                                    / 3) as u8;
                                if a > 0 {
                                    let p = bitmap.get_pixel_mut(x as u32, y as u32);
                                    p[3] = p[3].max(a);
                                }
                            }
                        }
                    }
                    SwashContent::Color => {
                        for iy in 0..ih {
                            let y = gy + iy as i32;
                            if y < 0 || y >= height as i32 {
                                continue;
                            }
                            for ix in 0..iw {
                                let x = gx + ix as i32;
                                if x < 0 || x >= width as i32 {
                                    continue;
                                }
                                let idx = (iy * iw + ix) * 4;
                                let a = img.data[idx + 3];
                                if a > 0 {
                                    let p = bitmap.get_pixel_mut(x as u32, y as u32);
                                    p[0] = img.data[idx];
                                    p[1] = img.data[idx + 1];
                                    p[2] = img.data[idx + 2];
                                    p[3] = a;
                                }
                            }
                        }
                    }
                }
            }
        }
        Ok(bitmap)
    }
}
