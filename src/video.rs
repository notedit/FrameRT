use crate::Header;
use std::collections::HashMap;
use std::io::Read;
use std::process::{Child, Command, Stdio};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

struct Decoder {
    child: Child,
    next: u32,
    dimensions: (u32, u32),
}
impl Drop for Decoder {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[derive(Default)]
pub struct Videos(HashMap<String, Decoder>);
impl Videos {
    pub fn frame(
        &mut self,
        h: &Header,
        src: &str,
        index: u32,
        width: u32,
        height: u32,
    ) -> Result<image::RgbaImage> {
        let path = h
            .videos
            .get(src)
            .ok_or_else(|| format!("undeclared video {src}"))?;
        let [n, d] = h.fps;
        if n == 0
            || d == 0
            || index > 10_000_000
            || !(1..=4096).contains(&width)
            || !(1..=4096).contains(&height)
        {
            return Err("invalid video request".into());
        }
        // Replay from frame zero on backward seeks to preserve VFR sampling.
        if self
            .0
            .get(src)
            .is_none_or(|v| v.next > index || v.dimensions != (width, height))
        {
            if self.0.len() >= 8 {
                self.0.clear()
            }
            let filter = format!("setpts=PTS-STARTPTS,fps={n}/{d},scale={width}:{height}");
            let child = Command::new("ffmpeg")
                .args([
                    "-nostdin",
                    "-v",
                    "error",
                    "-protocol_whitelist",
                    "file,pipe",
                    "-i",
                    path,
                    "-map",
                    "0:v:0",
                    "-vf",
                    &filter,
                    "-pix_fmt",
                    "rgba",
                    "-f",
                    "rawvideo",
                    "pipe:1",
                ])
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .spawn()?;
            self.0.insert(
                src.to_string(),
                Decoder {
                    child,
                    next: 0,
                    dimensions: (width, height),
                },
            );
        }
        let decoder = self.0.get_mut(src).unwrap();
        let mut pixels = image::RgbaImage::new(width, height);
        while decoder.next <= index {
            decoder
                .child
                .stdout
                .as_mut()
                .unwrap()
                .read_exact(&mut pixels)
                .map_err(|e| format!("video {src} at frame {}: {e}", decoder.next))?;
            decoder.next += 1;
        }
        Ok(pixels)
    }
}
