using System;
using System.Collections.Generic;
using UnityEngine;

namespace Trail
{
    [Serializable] public struct Point
    {
        public float x, z;
        public Vector3 Position => new Vector3(x, 0, z);
    }

    [Serializable] public class Feature
    {
        public int symbol;
        public string kind;
        public Point[] points;
    }

    [Serializable] public class Elevation
    {
        public int cols, rows;
        public float[] values;
    }

    [Serializable] public class Land
    {
        public int cols, rows;
        public int[] values;

        // Category order: forest, open, light green, dense, water, path.
        static readonly float[] Speeds = { 1f, 1f, .78f, .48f, .35f, 1f };
        public bool Valid => cols > 0 && rows > 0 && values?.LongLength == (long)cols * rows;

        public int Category(int index)
        {
            int id = values[index];
            return id >= 0 && id < Speeds.Length ? id : 0;
        }

        // Unlike the height grid these samples cover whole cells. South is row zero.
        public float Speed(float u, float v, bool walking)
        {
            int col = Mathf.Min((int)(Mathf.Clamp01(u) * cols), cols - 1);
            int row = Mathf.Min((int)(Mathf.Clamp01(v) * rows), rows - 1);
            int category = Category(row * cols + col);
            if (!walking && category == 5) return 1.5f;
            if (!walking && category == 1) return 1.15f;
            return Speeds[category];
        }
    }

    [Serializable] public class World
    {
        public string name;
        public float width, height;
        public Point spawn;
        public Point[] controls, trees;
        public Feature[] features;
        public Elevation elevation;
        public Land land;
        public float SpeedAt(Vector3 p, bool walking) => land != null && land.Valid
            ? land.Speed(p.x / width, p.z / height, walking) : 1f;
        public bool HasGrid => elevation != null && elevation.cols > 1 && elevation.rows > 1
            && elevation.values?.Length == elevation.cols * elevation.rows;

        // Both rendered triangles and player height use the SW to NE diagonal.
        public Vector3 Surface(Vector3 p)
        {
            if (!HasGrid) return p;
            int nx = elevation.cols, nz = elevation.rows;
            float x = Mathf.Clamp01(p.x / width) * (nx-1);
            float z = Mathf.Clamp01(p.z / height) * (nz-1);
            int i = Mathf.Min((int)x, nx-2), j = Mathf.Min((int)z, nz-2);
            int k = j * nx + i;
            x -= i;
            z -= j;
            var h = elevation.values;
            p.y = h[k] * (1 - Mathf.Max(x,z)) + h[k+nx+1] * Mathf.Min(x,z)
                + (x > z ? h[k+1] * (x-z) : h[k+nx] * (z-x));
            return p;
        }
    }

    // Batch the low-poly geometry by colour. Never allocate a GameObject per tree.
    internal class Forest
    {
        readonly Transform root;
        readonly Material template;
        readonly Texture2D groundTexture;
        readonly Vector2 groundSize;
        const string Ground = "92A763";
        readonly System.Random random = new System.Random(73);
        readonly Dictionary<string, List<Vector3>> batches = new Dictionary<string, List<Vector3>>();
        readonly List<UnityEngine.Object> generated = new List<UnityEngine.Object>();
        public readonly List<Vector4> Obstacles = new List<Vector4>();

        public Forest(Transform root, World world)
        {
            this.root = root;
            template = Resources.Load<Material>("TrailLit");
            if (!template)
            {
                var shader = Shader.Find("Universal Render Pipeline/Lit");
                if (!shader) throw new InvalidOperationException("Include a URP Lit material at Resources/TrailLit.mat");
                template = new Material(shader);
                generated.Add(template);
            }

            if (world.land != null && world.land.Valid)
            {
                groundSize = new Vector2(world.width, world.height);
                groundTexture = PaintLand(world.land);
                generated.Add(groundTexture);
            }
            int cols = world.HasGrid ? world.elevation.cols : 2;
            int rows = world.HasGrid ? world.elevation.rows : 2;
            Vector3 Grid(int i, int j) => new Vector3(world.width*i/(cols-1),
                world.HasGrid ? world.elevation.values[j*cols+i] : 0, world.height*j/(rows-1));
            for (int j = 1; j < rows; j++)
                for (int i = 1; i < cols; i++)
                    Quad(Ground, Grid(i-1,j-1), Grid(i-1,j), Grid(i,j), Grid(i,j-1));
            foreach (var feature in world.features)
            {
                int id = feature.symbol / 1000;
                var points = feature.points;
                if (id >= 504 && id <= 509 && feature.kind == "line")
                {
                    for (int i = 1; i < points.Length; i++)
                    {
                        var a = points[i-1].Position;
                        var b = points[i].Position;
                        var along = (b-a).normalized;
                        var across = Vector3.Cross(Vector3.up, along) * (id == 504 ? 2f : 1f);
                        a -= along * .45f;
                        b += along * .45f;
                        int steps = world.HasGrid ? Mathf.CeilToInt((b-a).magnitude) : 1;
                        Vector3 Raised(Vector3 p) => world.Surface(p) + Vector3.up*.08f;
                        for (int j = 0; j < steps; j++)
                        {
                            var u = Vector3.Lerp(a,b,(float)j/steps);
                            var v = Vector3.Lerp(a,b,(float)(j+1)/steps);
                            Quad("DDB884", Raised(u-across), Raised(v-across), Raised(v+across), Raised(u+across));
                        }
                    }
                }
                else if (id >= 206 && id <= 207 && feature.kind == "point" && points.Length > 0)
                {
                    var p = world.Surface(points[0].Position);
                    float r = id == 207 ? 1.65f : 1.1f;
                    Obstacles.Add(new Vector4(p.x, 0, p.z, r));
                    Frustum("68716F", p, r, .7f*r, r, 7);
                    Frustum("828B85", p + Vector3.up*r, .7f*r, 0, .35f*r, 7);
                }
            }

            foreach (var tree in world.trees) Plant(tree);
            foreach (var f in world.features)
                if (f.symbol/1000 == 419 && f.kind == "point" && f.points.Length > 0) Plant(f.points[0]);

            void Plant(Point tree)
            {
                var p = world.Surface(tree.Position);
                float s = .7f + (float)random.NextDouble() * .85f;
                Obstacles.Add(new Vector4(p.x, 0, p.z, .19f*s));
                Frustum("68503B", p, .19f*s, .11f*s, 4*s, 5);
                Frustum(random.Next(2) == 1 ? "315C43" : "386D4E", p+Vector3.up*2.7f*s, 2*s, 0, 5*s, 7);
                Frustum(random.Next(2) == 1 ? "477A4E" : "53885A", p+Vector3.up*4.9f*s, 1.5f*s, 0, 4.5f*s, 7);
            }

            // Display the start beside the runner without adding a punch.
            var start = world.spawn.Position;
            start.x += start.x + 1.15f <= world.width ? 1.15f : -1.15f;
            start.z += start.z + 2.77f <= world.height ? 2.77f : -2.77f;
            for (int index = -1; index < world.controls.Length; index++)
            {
                var p = world.Surface(index < 0 ? start : world.controls[index].Position);
                Frustum("373F44", p, .04f, .04f, 1.6f, 5);
                // Square flag with a diagonal orange/white split on each side.
                for (int i = 0; i < 4; i++)
                {
                    var a = p + Vector3.up + Ring(i, 4) * .38f;
                    var b = p + Vector3.up + Ring(i+1, 4) * .38f;
                    var up = Vector3.up * .56f;
                    Tri("FF540D", a, a+up, b+up);
                    Tri("FFFEF6", a, b+up, b);
                }
            }
            foreach (var entry in batches) Flush(entry.Key, entry.Value);
        }

        static Texture2D PaintLand(Land land)
        {
            // Each texel maps to exactly one gameplay cell, independent of elevation resolution.
            Color32[] palette = {
                new Color32(146,167,99,255), new Color32(221,198,112,255),
                new Color32(111,157,80,255), new Color32(64,112,65,255),
                new Color32(64,156,204,255), new Color32(221,184,132,255)
            };
            var pixels = new Color32[land.values.Length];
            for (int i = 0; i < pixels.Length; i++) pixels[i] = palette[land.Category(i)];
            var texture = new Texture2D(land.cols, land.rows, TextureFormat.RGBA32, false)
            {
                filterMode = FilterMode.Point,
                wrapMode = TextureWrapMode.Clamp
            };
            texture.SetPixels32(pixels);
            texture.Apply(false, true);
            return texture;
        }

        static Vector3 Ring(int index, int sides)
        {
            float angle = 2 * Mathf.PI * index / sides;
            return new Vector3(Mathf.Cos(angle), 0, Mathf.Sin(angle));
        }

        void Frustum(string colour, Vector3 p, float bottom, float top, float h, int sides)
        {
            var q = p + Vector3.up*h;
            for (int i = 0; i < sides; i++)
            {
                var a = Ring(i, sides);
                var b = Ring(i+1, sides);
                if (top > 0) Tri(colour, p+a*bottom, q+a*top, q+b*top);
                Tri(colour, p+a*bottom, q+b*top, p+b*bottom);
            }
        }

        void Quad(string colour, Vector3 a, Vector3 b, Vector3 c, Vector3 d)
        {
            Tri(colour, a, b, c);
            Tri(colour, a, c, d);
        }

        void Tri(string colour, Vector3 a, Vector3 b, Vector3 c)
        {
            if (!batches.TryGetValue(colour, out var vertices))
                batches[colour] = vertices = new List<Vector3>();
            vertices.Add(a);
            vertices.Add(b);
            vertices.Add(c);
            if (vertices.Count >= 60000) Flush(colour, vertices);
        }

        void Flush(string colour, List<Vector3> vertices)
        {
            if (vertices.Count == 0) return;
            var mesh = new Mesh();
            var indices = new int[vertices.Count];
            for (int i = 0; i < indices.Length; i++) indices[i] = i;
            mesh.SetVertices(vertices);
            mesh.SetTriangles(indices, 0);
            var material = new Material(template);
            ColorUtility.TryParseHtmlString("#" + colour, out var tint);
            if (colour == Ground && groundTexture)
            {
                var uv = new Vector2[vertices.Count];
                for (int i = 0; i < uv.Length; i++)
                    uv[i] = new Vector2(vertices[i].x / groundSize.x, vertices[i].z / groundSize.y);
                mesh.uv = uv;
                material.SetTexture("_BaseMap", groundTexture);
                tint = Color.white;
            }
            mesh.RecalculateNormals();
            mesh.UploadMeshData(true);
            vertices.Clear();
            material.SetColor("_BaseColor", tint);
            material.SetFloat("_Smoothness", .03f);
            generated.Add(mesh);
            generated.Add(material);
            var chunk = new GameObject("Forest " + colour);
            chunk.transform.SetParent(root, false);
            chunk.AddComponent<MeshFilter>().sharedMesh = mesh;
            chunk.AddComponent<MeshRenderer>().sharedMaterial = material;
        }

        public void Dispose()
        {
            foreach (var asset in generated) UnityEngine.Object.Destroy(asset);
        }
    }
}
