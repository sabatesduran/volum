pub mod obj;
pub mod three_mf;

pub const MOBILE_TRIANGLES: usize = 1_250_000;
pub const DESKTOP_TRIANGLES: usize = 10_000_000;

#[derive(Default)]
pub struct Geometry {
    pub vertices: Vec<Vec3>,
    pub triangles: Vec<[usize; 3]>,
}

impl Geometry {
    pub fn points(&self) -> impl Iterator<Item = Vec3> + '_ {
        self.triangles.iter().flatten().map(|&i| self.vertices[i])
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Vec3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl Vec3 {
    pub fn new(x: f32, y: f32, z: f32) -> Self {
        Self { x, y, z }
    }

    pub fn dot(self, other: Self) -> f32 {
        self.x * other.x + self.y * other.y + self.z * other.z
    }

    pub fn cross(self, other: Self) -> Self {
        Self::new(
            self.y * other.z - self.z * other.y,
            self.z * other.x - self.x * other.z,
            self.x * other.y - self.y * other.x,
        )
    }

    pub fn normalized(self) -> Self {
        let length = self.dot(self).sqrt();
        if length > f32::EPSILON {
            Self::new(self.x / length, self.y / length, self.z / length)
        } else {
            Self::default()
        }
    }

    pub fn finite(self) -> bool {
        self.x.is_finite() && self.y.is_finite() && self.z.is_finite()
    }
}

impl std::ops::Sub for Vec3 {
    type Output = Self;

    fn sub(self, other: Self) -> Self {
        Self::new(self.x - other.x, self.y - other.y, self.z - other.z)
    }
}
