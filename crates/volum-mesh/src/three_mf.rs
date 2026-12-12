use crate::{Geometry, Vec3, DESKTOP_TRIANGLES, MOBILE_TRIANGLES};
use quick_xml::{events::Event, Reader};
use std::{
    collections::HashMap,
    io::{BufReader, Read, Seek},
};
use zip::ZipArchive;

const MAX_COMPONENT_DEPTH: usize = 256;
const MAX_INDEX_XML_BYTES: u64 = 128 * 1024 * 1024;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Mobile,
    Index,
    Analysis,
    Viewer,
}

struct Budget {
    vertices: usize,
    triangles: usize,
    instances: usize,
    mode: Mode,
}

impl Budget {
    fn new(mode: Mode) -> Self {
        let triangles = if mode == Mode::Mobile {
            MOBILE_TRIANGLES
        } else {
            DESKTOP_TRIANGLES
        };
        Self {
            vertices: triangles * 3,
            triangles,
            instances: triangles,
            mode,
        }
    }

    fn consume(&mut self, vertices: usize, triangles: usize) -> Result<(), String> {
        if self.vertices < vertices || self.triangles < triangles {
            return Err(if self.mode == Mode::Mobile {
                "This 3MF is too detailed for an on-device preview. You can still save it to Volum Desktop."
            } else {
                "3MF exceeds the geometry safety limit"
            }.into());
        }
        self.vertices -= vertices;
        self.triangles -= triangles;
        Ok(())
    }
}

#[derive(Clone, Copy)]
pub struct Transform([f32; 12]);

impl Transform {
    fn identity() -> Self {
        Self([1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0])
    }

    fn parse(value: Option<String>, translation_scale: f32) -> Result<Self, String> {
        let Some(value) = value else {
            return Ok(Self::identity());
        };
        let values = value
            .split_whitespace()
            .map(str::parse::<f32>)
            .collect::<Result<Vec<_>, _>>()
            .map_err(|_| "3MF contains an invalid transform".to_string())?;
        if values.len() != 12 || !values.iter().all(|value| value.is_finite()) {
            return Err("3MF contains an invalid transform".into());
        }
        Ok(Self([
            values[0],
            values[3],
            values[6],
            values[9] * translation_scale,
            values[1],
            values[4],
            values[7],
            values[10] * translation_scale,
            values[2],
            values[5],
            values[8],
            values[11] * translation_scale,
        ]))
    }

    pub fn apply(self, point: Vec3) -> Vec3 {
        let m = self.0;
        Vec3::new(
            m[0] * point.x + m[1] * point.y + m[2] * point.z + m[3],
            m[4] * point.x + m[5] * point.y + m[6] * point.z + m[7],
            m[8] * point.x + m[9] * point.y + m[10] * point.z + m[11],
        )
    }

    fn then(self, child: Self) -> Self {
        let a = self.0;
        let b = child.0;
        let mut c = [0.0; 12];
        for row in 0..3 {
            for column in 0..3 {
                c[row * 4 + column] = (0..3)
                    .map(|axis| a[row * 4 + axis] * b[axis * 4 + column])
                    .sum();
            }
            c[row * 4 + 3] =
                a[row * 4] * b[3] + a[row * 4 + 1] * b[7] + a[row * 4 + 2] * b[11] + a[row * 4 + 3];
        }
        Self(c)
    }

    pub fn translation(self) -> Vec3 {
        Vec3::new(self.0[3], self.0[7], self.0[11])
    }
}

#[derive(Default)]
pub struct ThreeMfObject {
    pub name: Option<String>,
    pub mesh: Geometry,
    pub triangle_paint: Vec<Option<String>>,
    components: Vec<ThreeMfInstance>,
}

pub struct ThreeMfInstance {
    pub object_id: u32,
    path: Option<String>,
    pub transform: Transform,
}

#[derive(Default)]
struct ThreeMfPart {
    objects: HashMap<u32, ThreeMfObject>,
    build: Vec<ThreeMfInstance>,
}

pub struct Model {
    root_path: String,
    parts: HashMap<String, ThreeMfPart>,
    mode: Mode,
}

fn normalize_path(path: &str) -> String {
    path.trim_start_matches('/')
        .replace('\\', "/")
        .to_ascii_lowercase()
}

fn resolve<'a>(
    parts: &'a HashMap<String, ThreeMfPart>,
    path: &str,
) -> Result<(&'a String, &'a ThreeMfPart), String> {
    parts
        .get_key_value(path)
        .or_else(|| {
            let decoded = percent_encoding::percent_decode_str(path)
                .decode_utf8()
                .ok()?;
            parts.get_key_value(&normalize_path(&decoded))
        })
        .ok_or_else(|| format!("3MF model part is missing: {path}"))
}

fn three_mf_start_part(source: impl Read) -> Result<Option<String>, String> {
    let mut reader = Reader::from_reader(BufReader::new(source));
    let mut buffer = Vec::new();
    let mut target = None;
    loop {
        match reader.read_event_into(&mut buffer) {
            Ok(Event::Start(event) | Event::Empty(event))
                if xml_name(event.name().as_ref()) == "Relationship"
                    && xml_attr(&event, "Type").as_deref()
                        == Some("http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel") =>
            {
                if target.is_some() || xml_attr(&event, "TargetMode").as_deref() == Some("External")
                {
                    return Err("3MF has an invalid StartPart relationship".into());
                }
                let path = xml_attr(&event, "Target")
                    .and_then(|path| {
                        quick_xml::escape::unescape(&path)
                            .ok()
                            .map(|path| normalize_path(&path))
                    })
                    .filter(|path| !path.is_empty())
                    .ok_or_else(|| "3MF StartPart has no model path".to_string())?;
                target = Some(path);
            }
            Ok(Event::Eof) => return Ok(target),
            Err(error) => return Err(format!("Invalid 3MF relationships: {error}")),
            _ => {}
        }
        buffer.clear();
    }
}

fn parse_3mf_part<R: Read>(source: R, budget: &mut Budget) -> Result<ThreeMfPart, String> {
    let mut reader = Reader::from_reader(BufReader::new(source));
    reader.config_mut().trim_text(true);
    reader.config_mut().expand_empty_elements = true;
    let mut part = ThreeMfPart::default();
    let mut current: Option<(u32, ThreeMfObject)> = None;
    let mut unit_scale = 1.0_f32;
    let mut buffer = Vec::new();
    loop {
        match reader.read_event_into(&mut buffer) {
            Ok(Event::Start(event)) => match xml_name(event.name().as_ref()) {
                "model" => {
                    unit_scale = three_mf_unit_scale(xml_attr(&event, "unit").as_deref())?;
                }
                "object" => {
                    if current.is_some() {
                        return Err("3MF contains nested objects".into());
                    }
                    let id = xml_attr(&event, "id")
                        .ok_or_else(|| "3MF object is missing its id".to_string())?
                        .parse()
                        .map_err(|_| "3MF object has an invalid id".to_string())?;
                    current = Some((
                        id,
                        ThreeMfObject {
                            name: xml_attr(&event, "name")
                                .as_deref()
                                .and_then(viewer_object_name),
                            ..Default::default()
                        },
                    ));
                }
                "vertex" => {
                    if let Some((_, object)) = current.as_mut() {
                        let point = Vec3::new(
                            xml_float(&event, "x")? * unit_scale,
                            xml_float(&event, "y")? * unit_scale,
                            xml_float(&event, "z")? * unit_scale,
                        );
                        if !point.finite() {
                            return Err("3MF contains invalid coordinates".into());
                        }
                        budget.consume(1, 0)?;
                        object.mesh.vertices.push(point);
                    }
                }
                "triangle" => {
                    if let Some((_, object)) = current.as_mut() {
                        budget.consume(0, 1)?;
                        if budget.mode == Mode::Viewer {
                            if let Some(paint) = xml_attr(&event, "paint_color")
                                .or_else(|| xml_attr(&event, "mmu_segmentation"))
                            {
                                object
                                    .triangle_paint
                                    .resize(object.mesh.triangles.len(), None);
                                object.triangle_paint.push(Some(paint));
                            }
                        }
                        object.mesh.triangles.push([
                            xml_usize(&event, "v1")?,
                            xml_usize(&event, "v2")?,
                            xml_usize(&event, "v3")?,
                        ]);
                    }
                }
                "component" => {
                    if let Some((_, object)) = current.as_mut() {
                        object
                            .components
                            .push(parse_3mf_instance(&event, unit_scale)?);
                    }
                }
                "item" => {
                    part.build.push(parse_3mf_instance(&event, unit_scale)?);
                }
                _ => {}
            },
            Ok(Event::End(event)) if xml_name(event.name().as_ref()) == "object" => {
                if let Some((id, object)) = current.take() {
                    if part.objects.insert(id, object).is_some() {
                        return Err(format!("3MF contains duplicate object id {id}"));
                    }
                }
            }
            Ok(Event::Eof) => break,
            Err(error) => return Err(format!("Invalid 3MF XML: {error}")),
            _ => {}
        }
        buffer.clear();
    }
    if current.is_some() {
        return Err("3MF object is not closed".into());
    }
    Ok(part)
}

fn parse_3mf_instance(
    event: &quick_xml::events::BytesStart<'_>,
    unit_scale: f32,
) -> Result<ThreeMfInstance, String> {
    Ok(ThreeMfInstance {
        object_id: xml_attr(event, "objectid")
            .ok_or_else(|| "3MF component is missing its object id".to_string())?
            .parse()
            .map_err(|_| "3MF component has an invalid object id".to_string())?,
        path: xml_attr(event, "path")
            .map(|path| {
                quick_xml::escape::unescape(&path)
                    .map(|path| normalize_path(&path))
                    .map_err(|_| "3MF component has an invalid path".to_string())
            })
            .transpose()?,
        transform: Transform::parse(xml_attr(event, "transform"), unit_scale)?,
    })
}

fn xml_name(name: &str) -> &str {
    name.rsplit(':').next().unwrap_or(name)
}

fn xml_attr(event: &quick_xml::events::BytesStart<'_>, name: &str) -> Option<String> {
    event.attributes().flatten().find_map(|attribute| {
        (xml_name(attribute.key.as_ref()) == name).then(|| attribute.value.as_ref().to_string())
    })
}

fn xml_float(event: &quick_xml::events::BytesStart<'_>, name: &str) -> Result<f32, String> {
    let value = xml_attr(event, name)
        .ok_or_else(|| format!("3MF vertex is missing its {name} coordinate"))?
        .parse::<f32>()
        .map_err(|_| format!("3MF vertex has an invalid {name} coordinate"))?;
    value
        .is_finite()
        .then_some(value)
        .ok_or_else(|| format!("3MF vertex has an invalid {name} coordinate"))
}

fn xml_usize(event: &quick_xml::events::BytesStart<'_>, name: &str) -> Result<usize, String> {
    xml_attr(event, name)
        .ok_or_else(|| format!("3MF triangle is missing index {name}"))?
        .parse()
        .map_err(|_| format!("3MF triangle has an invalid index {name}"))
}

fn three_mf_unit_scale(unit: Option<&str>) -> Result<f32, String> {
    match unit.unwrap_or("millimeter").to_ascii_lowercase().as_str() {
        "micron" => Ok(0.001),
        "millimeter" => Ok(1.0),
        "centimeter" => Ok(10.0),
        "inch" => Ok(25.4),
        "foot" => Ok(304.8),
        "meter" => Ok(1_000.0),
        value => Err(format!("3MF uses an unsupported unit: {value}")),
    }
}

pub fn viewer_object_name(value: &str) -> Option<String> {
    let unescaped = quick_xml::escape::unescape(value).ok()?;
    let name = unescaped
        .trim()
        .chars()
        .filter(|character| !character.is_control())
        .take(160)
        .collect::<String>();
    (!name.is_empty()).then_some(name)
}

impl Model {
    /// The caller validates archive paths and the total expanded size before opening model parts.
    pub fn read<R: Read + Seek>(archive: &mut ZipArchive<R>, mode: Mode) -> Result<Self, String> {
        let declared = match archive.by_name("_rels/.rels") {
            Ok(relationships) => three_mf_start_part(relationships)?,
            Err(zip::result::ZipError::FileNotFound) => None,
            Err(error) => return Err(error.to_string()),
        };
        let mut budget = Budget::new(mode);
        let mut parts = HashMap::new();
        let mut paths = Vec::new();
        for index in 0..archive.len() {
            let entry = archive.by_index(index).map_err(|error| error.to_string())?;
            let path = normalize_path(&entry.name().map_err(|error| error.to_string())?);
            if !path.ends_with(".model") {
                continue;
            }
            if mode == Mode::Index && entry.size() > MAX_INDEX_XML_BYTES {
                return Err("3MF model document is too large for indexed geometry metadata".into());
            }
            let part = parse_3mf_part(entry, &mut budget)?;
            if parts.insert(path.clone(), part).is_some() {
                return Err("3MF contains duplicate model documents".into());
            }
            paths.push(path);
        }
        let root_path = if let Some(path) = declared {
            resolve(&parts, &path)?.0.clone()
        } else {
            paths
                .iter()
                .find(|path| *path == "3d/3dmodel.model")
                .or_else(|| paths.iter().find(|path| !path.contains("/objects/")))
                .or_else(|| paths.first())
                .ok_or("3MF has no model document")?
                .clone()
        };
        let root = parts.get_mut(&root_path).expect("resolved root");
        if root.build.is_empty() {
            // Some exporters omit the build section. Do not emit referenced children twice.
            let mut ids = root.objects.keys().copied().collect::<Vec<_>>();
            ids.sort_unstable();
            let children = root
                .objects
                .values()
                .flat_map(|o| &o.components)
                .filter(|child| child.path.is_none() || child.path.as_deref() == Some(&root_path))
                .map(|child| child.object_id)
                .collect::<std::collections::HashSet<_>>();
            root.build = ids
                .into_iter()
                .filter(|id| !children.contains(id))
                .map(|object_id| ThreeMfInstance {
                    object_id,
                    path: None,
                    transform: Transform::identity(),
                })
                .collect();
        }
        Ok(Self {
            root_path,
            parts,
            mode,
        })
    }

    pub fn build(&self) -> &[ThreeMfInstance] {
        &self.parts[&self.root_path].build
    }

    pub fn has_paint(&self) -> bool {
        self.parts
            .values()
            .any(|part| part.objects.values().any(|o| !o.triangle_paint.is_empty()))
    }

    pub fn object(&self, item: &ThreeMfInstance) -> Result<&ThreeMfObject, String> {
        let (_, part) = resolve(&self.parts, item.path.as_deref().unwrap_or(&self.root_path))?;
        part.objects
            .get(&item.object_id)
            .ok_or_else(|| format!("3MF object is missing: {}", item.object_id))
    }

    pub fn expansion(&self) -> Expansion<'_> {
        Expansion {
            model: self,
            budget: Budget::new(self.mode),
            stack: Vec::new(),
        }
    }

    pub fn geometry(&self) -> Result<Geometry, String> {
        let mut geometry = Geometry::default();
        let mut expansion = self.expansion();
        for item in self.build() {
            expansion.visit(item, |object, transform, _| {
                let base = geometry.vertices.len();
                geometry
                    .vertices
                    .extend(object.mesh.vertices.iter().map(|&v| transform.apply(v)));
                geometry.triangles.extend(
                    object
                        .mesh
                        .triangles
                        .iter()
                        .map(|tri| tri.map(|i| base + i)),
                );
                Ok(())
            })?;
        }
        if geometry.triangles.is_empty() {
            return Err("Model contains no renderable triangles".into());
        }
        Ok(geometry)
    }
}

/// One budget spans all build items, including repeated instances of the same mesh.
pub struct Expansion<'a> {
    model: &'a Model,
    budget: Budget,
    stack: Vec<(&'a str, u32)>,
}

impl<'a> Expansion<'a> {
    pub fn visit(
        &mut self,
        item: &ThreeMfInstance,
        mut emit: impl FnMut(&ThreeMfObject, Transform, &[(&str, u32)]) -> Result<(), String>,
    ) -> Result<(), String> {
        self.walk(
            &self.model.root_path,
            item,
            Transform::identity(),
            &mut emit,
        )
    }

    fn walk(
        &mut self,
        part_path: &str,
        item: &ThreeMfInstance,
        parent: Transform,
        emit: &mut impl FnMut(&ThreeMfObject, Transform, &[(&str, u32)]) -> Result<(), String>,
    ) -> Result<(), String> {
        self.budget.instances = self
            .budget
            .instances
            .checked_sub(1)
            .ok_or("3MF contains too many component instances to preview")?;
        if self.stack.len() >= MAX_COMPONENT_DEPTH {
            return Err("3MF component nesting exceeds the preview safety limit".into());
        }
        let (path, part) = resolve(&self.model.parts, item.path.as_deref().unwrap_or(part_path))?;
        let key = (path.as_str(), item.object_id);
        if self.stack.contains(&key) {
            return Err("3MF contains a component cycle".into());
        }
        let object = part
            .objects
            .get(&item.object_id)
            .ok_or_else(|| format!("3MF object is missing: {}", item.object_id))?;
        let mesh = &object.mesh;
        self.budget
            .consume(mesh.vertices.len(), mesh.triangles.len())?;
        let transform = parent.then(item.transform);
        if !mesh
            .vertices
            .iter()
            .all(|&point| transform.apply(point).finite())
        {
            return Err("3MF transform produces invalid coordinates".into());
        }
        if mesh
            .triangles
            .iter()
            .flatten()
            .any(|&i| i >= mesh.vertices.len())
        {
            return Err("3MF triangle references a missing vertex".into());
        }
        self.stack.push(key);
        if !mesh.triangles.is_empty() {
            emit(object, transform, &self.stack)?;
        }
        for child in &object.components {
            self.walk(path, child, transform, emit)?;
        }
        self.stack.pop();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fallback_build_does_not_duplicate_a_component() {
        use std::io::{Cursor, Write};
        let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
        writer
            .start_file("3D/3dmodel.model", zip::write::SimpleFileOptions::default())
            .unwrap();
        writer.write_all(br#"<model><resources>
            <object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices>
            <triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>
            <object id="2"><components><component objectid="1" transform="1 0 0 0 1 0 0 0 1 10 0 0"/></components></object>
        </resources></model>"#).unwrap();
        let mut archive = ZipArchive::new(writer.finish().unwrap()).unwrap();
        let model = Model::read(&mut archive, Mode::Mobile).unwrap();
        let mesh = model.geometry().unwrap();
        assert_eq!(mesh.triangles.len(), 1);
        assert_eq!(mesh.vertices[0].x, 10.);
    }

    #[test]
    fn parses_3mf_geometry_and_instances_with_separate_end_tags() {
        let model = br#"<model><resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"></vertex><vertex x="1" y="0" z="0"></vertex><vertex x="0" y="1" z="0"></vertex></vertices><triangles><triangle v1="0" v2="1" v3="2"></triangle></triangles></mesh></object><object id="2"><components><component objectid="1"></component></components></object></resources><build><item objectid="2"></item></build></model>"#;
        let part = parse_3mf_part(model.as_slice(), &mut Budget::new(Mode::Mobile)).unwrap();
        assert_eq!(part.objects[&1].mesh.vertices.len(), 3);
        assert_eq!(part.objects[&1].mesh.triangles, [[0, 1, 2]]);
        assert_eq!(part.objects[&2].components[0].object_id, 1);
        assert_eq!(part.build[0].object_id, 2);
    }

    #[test]
    fn bounds_3mf_component_expansion_independently_of_geometry() {
        let path = "3D/3dmodel.model";
        let model = br#"<model><resources><object id="1"/><object id="2"><components><component objectid="1"/><component objectid="1"/></components></object></resources><build><item objectid="2"/></build></model>"#;
        let part = parse_3mf_part(model.as_slice(), &mut Budget::new(Mode::Mobile)).unwrap();
        let model = Model {
            root_path: path.into(),
            parts: HashMap::from([(path.into(), part)]),
            mode: Mode::Mobile,
        };
        let mut expansion = model.expansion();
        expansion.budget.instances = 2;
        let result = expansion.visit(&model.build()[0], |_, _, _| Ok(()));
        assert_eq!(
            result.unwrap_err(),
            "3MF contains too many component instances to preview"
        );
    }
}
