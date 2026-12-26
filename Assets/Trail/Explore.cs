using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.Rendering;

namespace Trail
{
    public sealed class Explore : MonoBehaviour
    {
        World world;
        Forest forest;
        Camera eye;
        Texture2D map;
        Vector3 position;
        float yaw, pitch, seconds;
        bool showMap;
        float mapZoom = 1;
        Vector2 mapOffset;
        int next;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Boot()
        {
            if (!Object.FindFirstObjectByType<Explore>())
                new GameObject("Trail").AddComponent<Explore>();
        }

        void Start()
        {
            var json = Resources.Load<TextAsset>("World");
            map = Resources.Load<Texture2D>("Map");
            if (!json || !map)
            {
                Debug.LogError("Missing Resources/World.json or Resources/Map.png");
                enabled = false;
                return;
            }
            world = JsonUtility.FromJson<World>(json.text);
            forest = new Forest(transform, world);
            eye = Camera.main;
            if (!eye)
            {
                eye = new GameObject("Eye").AddComponent<Camera>();
                eye.tag = "MainCamera";
                eye.gameObject.AddComponent<AudioListener>();
            }
            eye.nearClipPlane = .05f;
            eye.farClipPlane = 350;
            eye.fieldOfView = 72;
            eye.clearFlags = CameraClearFlags.SolidColor;
            eye.backgroundColor = new Color(.78f, .89f, .94f);
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogColor = eye.backgroundColor;
            RenderSettings.fogStartDistance = 32;
            RenderSettings.fogEndDistance = 270;
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(.6f, .65f, .66f);
            if (!Object.FindFirstObjectByType<Light>())
            {
                var sun = new GameObject("Sun").AddComponent<Light>();
                sun.type = LightType.Directional;
                sun.transform.rotation = Quaternion.Euler(43, -30, 0);
                sun.intensity = 1.15f;
                sun.shadows = LightShadows.Soft;
            }
            Restart();
        }

        void Restart()
        {
            position = world.spawn.Position;
            yaw = 0;
            pitch = 5;
            next = 0;
            seconds = 0;
            showMap = false;
            ResetMap();
            Pose();
        }

        void ResetMap()
        {
            mapZoom = 1;
            mapOffset = Vector2.zero;
        }

        void NavigateMap(Keyboard key, Mouse mouse)
        {
            if (key.digit0Key.wasPressedThisFrame) ResetMap();
            float zoom = System.Math.Sign(mouse.scroll.ReadValue().y);
            if (key.equalsKey.wasPressedThisFrame || key.numpadPlusKey.wasPressedThisFrame) zoom++;
            if (key.minusKey.wasPressedThisFrame || key.numpadMinusKey.wasPressedThisFrame) zoom--;
            float previous = mapZoom;
            mapZoom = Mathf.Clamp(mapZoom * Mathf.Pow(1.3f, zoom), 1f, 16f);
            mapOffset *= mapZoom / previous;

            var pan = new Vector2((key.aKey.isPressed ? 1 : 0) - (key.dKey.isPressed ? 1 : 0),
                                  (key.wKey.isPressed ? 1 : 0) - (key.sKey.isPressed ? 1 : 0));
            mapOffset += pan.normalized * (Screen.height * .8f * Time.deltaTime);
            if (mouse.leftButton.isPressed)
            {
                var drag = mouse.delta.ReadValue();
                mapOffset += new Vector2(drag.x, -drag.y);
            }
        }

        void DrawMap()
        {
            var viewport = new Rect(15, 54, Mathf.Max(1, Screen.width-30), Mathf.Max(1, Screen.height-112));
            float fit = Mathf.Min(viewport.width / map.width, viewport.height / map.height);
            var size = new Vector2(map.width, map.height) * (fit * mapZoom);
            var limit = Vector2.Max(Vector2.zero, (size - viewport.size) * .5f);
            mapOffset.x = Mathf.Clamp(mapOffset.x, -limit.x, limit.x);
            mapOffset.y = Mathf.Clamp(mapOffset.y, -limit.y, limit.y);
            GUI.BeginGroup(viewport);
            GUI.DrawTexture(new Rect((viewport.size - size) * .5f + mapOffset, size), map);
            GUI.EndGroup();
        }

        void Pose()
        {
            eye.transform.SetPositionAndRotation(world.Surface(position) + Vector3.up*1.72f,
                Quaternion.Euler(pitch, yaw, 0));
        }

        bool Finished => next >= world.controls.Length;
        bool CanPunch => !Finished && (position-world.controls[next].Position).sqrMagnitude <= 25;

        void Update()
        {
            var mouse = Mouse.current;
            var key = Keyboard.current;
            if (key == null || mouse == null) return;
            if (mouse.leftButton.wasPressedThisFrame) Cursor.lockState = CursorLockMode.Locked;
            if (key.escapeKey.wasPressedThisFrame) Cursor.lockState = CursorLockMode.None;
            if (key.mKey.wasPressedThisFrame) showMap = !showMap;
            if (key.rKey.wasPressedThisFrame) Restart();
            if (Cursor.lockState != CursorLockMode.Locked) return;
            if (!Finished) seconds += Time.deltaTime;
            if (showMap)
            {
                NavigateMap(key, mouse);
                return;
            }

            var delta = mouse.delta.ReadValue() * .11f;
            yaw = Mathf.Repeat(yaw + delta.x, 360);
            pitch = Mathf.Clamp(pitch - delta.y, -85, 85);
            var input = new Vector3((key.dKey.isPressed ? 1 : 0) - (key.aKey.isPressed ? 1 : 0), 0,
                (key.wKey.isPressed || key.upArrowKey.isPressed ? 1 : 0) -
                (key.sKey.isPressed || key.downArrowKey.isPressed ? 1 : 0));
            bool walking = key.leftShiftKey.isPressed || key.rightShiftKey.isPressed;
            float kmh = walking ? 15 : 35;
            float step = kmh / 3.6f * Mathf.Min(.1f, Time.deltaTime);
            position += Quaternion.Euler(0, yaw, 0) * input.normalized * (step * world.SpeedAt(position, walking));
            foreach (var obstacle in forest.Obstacles)
            {
                var offset = position - new Vector3(obstacle.x, 0, obstacle.z);
                float radius = obstacle.w + .25f;
                if (offset.sqrMagnitude < radius*radius)
                    position += offset.normalized * (radius - offset.magnitude);
            }
            position.x = Mathf.Clamp(position.x, 0, world.width);
            position.z = Mathf.Clamp(position.z, 0, world.height);
            Pose();
            if (CanPunch) next++;
        }

        void OnGUI()
        {
            if (!map || world == null) return;
            float w = Screen.width, h = Screen.height;
            if (showMap) DrawMap();

            int heading = Mathf.RoundToInt(yaw) % 360;
            string compass = heading < 45 || heading >= 315 ? "N" :
                heading < 135 ? "E" : heading < 225 ? "S" : "W";
            string target = Finished ? "Finished" : $"Control {next+1} / {world.controls.Length}";
            GUI.Box(new Rect(w/2-145,12,290,32),
                $"{compass}   {heading:000}°       {target}       {(int)seconds/60:00}:{(int)seconds%60:00}");
            string hint = Cursor.lockState != CursorLockMode.Locked ? "Click to explore" :
                showMap ? "Wheel / +/-   Zoom     WASD / drag   Pan     0   Fit     M   Close" :
                "WASD / ↑↓   Move     Shift   Walk     M   Map     R   Restart     Esc   Release";
            GUI.Box(new Rect(w/2-215,h-46,430,33), hint);
        }

        void OnDestroy()
        {
            Cursor.lockState = CursorLockMode.None;
            forest?.Dispose();
        }
    }
}
