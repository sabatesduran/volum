use crate::{Geometry, Vec3};

pub fn parse(
    bytes: &[u8],
    max_triangles: usize,
    mut material: impl FnMut(String),
) -> Result<Geometry, String> {
    let too_large = if max_triangles == crate::MOBILE_TRIANGLES {
        "This OBJ is too detailed for an on-device preview. You can still save it to Volum Desktop."
    } else {
        "OBJ exceeds the geometry safety limit"
    };
    let source = std::str::from_utf8(bytes).map_err(|_| "OBJ is not valid UTF-8".to_string())?;
    let mut mesh = Geometry::default();
    for line in source.lines() {
        let mut values = line
            .split('#')
            .next()
            .unwrap_or_default()
            .split_whitespace();
        match values.next() {
            Some("usemtl") => {
                let name = values.collect::<Vec<_>>().join(" ");
                if !name.is_empty() {
                    material(name);
                }
            }
            Some("v") => {
                let (Some(x), Some(y), Some(z)) = (values.next(), values.next(), values.next())
                else {
                    continue;
                };
                if mesh.vertices.len() >= max_triangles * 3 {
                    return Err(too_large.into());
                }
                let point = Vec3::new(
                    x.parse().map_err(|_| "Invalid OBJ vertex")?,
                    y.parse().map_err(|_| "Invalid OBJ vertex")?,
                    z.parse().map_err(|_| "Invalid OBJ vertex")?,
                );
                if !point.finite() {
                    return Err("OBJ contains invalid coordinates".into());
                }
                mesh.vertices.push(point);
            }
            Some("f") => {
                let face_limit = max_triangles - mesh.triangles.len() + 2;
                let mut face = Vec::new();
                for value in values {
                    if face.len() == face_limit {
                        return Err(too_large.into());
                    }
                    let raw: i64 = value
                        .split('/')
                        .next()
                        .unwrap_or_default()
                        .parse()
                        .map_err(|_| "Invalid OBJ face")?;
                    let index = if raw < 0 {
                        mesh.vertices.len() as i64 + raw
                    } else {
                        raw - 1
                    };
                    if index < 0 || index as usize >= mesh.vertices.len() {
                        return Err("OBJ face references a missing vertex".into());
                    }
                    face.push(index as usize);
                }
                if face.len() < 3 {
                    continue;
                }
                triangulate_obj_face(&face, &mesh.vertices, &mut mesh.triangles)?;
            }
            _ => {}
        }
    }
    Ok(mesh)
}

fn triangulate_obj_face(
    face: &[usize],
    vertices: &[Vec3],
    triangles: &mut Vec<[usize; 3]>,
) -> Result<(), String> {
    if face.len() == 3 {
        triangles.push([face[0], face[1], face[2]]);
        return Ok(());
    }
    let position = |index: usize| {
        let p = vertices[face[index]];
        [f64::from(p.x), f64::from(p.y), f64::from(p.z)]
    };
    let mut normal = [0.0_f64; 3];
    for index in 0..face.len() {
        let p = position(index);
        let q = position((index + 1) % face.len());
        for (axis, component) in normal.iter_mut().enumerate() {
            let a = (axis + 1) % 3;
            let b = (axis + 2) % 3;
            *component += p[a] * q[b] - p[b] * q[a];
        }
    }
    let axis = (0..3)
        .max_by(|&a, &b| normal[a].abs().total_cmp(&normal[b].abs()))
        .unwrap();
    if normal[axis] == 0.0 {
        return Ok(());
    }
    let winding = normal[axis].signum();
    let turn = |a, b, c| {
        let [p, q, r] = [position(a), position(b), position(c)];
        let x = (axis + 1) % 3;
        let y = (axis + 2) % 3;
        winding * ((q[x] - p[x]) * (r[y] - p[y]) - (q[y] - p[y]) * (r[x] - p[x]))
    };
    if (0..face.len()).all(|i| turn(i, (i + 1) % face.len(), (i + 2) % face.len()) >= 0.0) {
        triangles.extend((1..face.len() - 1).map(|i| [face[0], face[i], face[i + 1]]));
        return Ok(());
    }
    let mut corners = (0..face.len()).collect::<Vec<_>>();
    let mut checks = 0;
    while corners.len() > 3 {
        let mut ear = None;
        for i in 0..corners.len() {
            let a = corners[(i + corners.len() - 1) % corners.len()];
            let b = corners[i];
            let c = corners[(i + 1) % corners.len()];
            if turn(a, b, c) <= 0.0 {
                continue;
            }
            checks += corners.len();
            if checks > 5_000_000 {
                return Err("OBJ polygon is too complex to triangulate".into());
            }
            if !corners.iter().copied().any(|p| {
                p != a
                    && p != b
                    && p != c
                    && turn(a, b, p) >= 0.0
                    && turn(b, c, p) >= 0.0
                    && turn(c, a, p) >= 0.0
            }) {
                ear = Some((i, [face[a], face[b], face[c]]));
                break;
            }
        }
        let Some((index, triangle)) = ear else {
            return Err("OBJ polygon could not be triangulated".into());
        };
        triangles.push(triangle);
        corners.remove(index);
    }
    triangles.push([face[corners[0]], face[corners[1]], face[corners[2]]]);
    Ok(())
}
