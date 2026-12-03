/**
 * Cảnh three.js của trang giới thiệu: các khối đặc xếp thành một hình ứng với mục đang đọc. Khi
 * cuộn sang mục khác, khối tan thành hạt nhỏ bay sang hình kế rồi đặc lại. Chỉ vẽ khi có thay đổi
 * (cuộn, đổi cỡ, đổi giao diện), không có chuyển động chạy nền. Nạp bằng import() để three.js không
 * nằm trong gói của ứng dụng.
 */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, HemisphereLight, InstancedMesh,
  MeshLambertMaterial, Object3D, OrthographicCamera, Points, Scene, ShaderMaterial, WebGLRenderer,
} from 'three'
import { BLOCKS, STAGES } from './shapes'

/** Nửa cạnh của vùng luôn phải nằm trọn trong khung. */
const EXTENT = 3.5
/** Hạt bụi của mỗi khối. */
const PER_BLOCK = 90
const PARTICLES = BLOCKS * PER_BLOCK
/** Số mục mỗi giây khi chuyển hình. */
const SPEED = 1 / 1.1

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x) }

/** Số ngẫu nhiên có hạt giống: mỗi lần mở trang các hạt rải giống hệt nhau. */
function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const VERTEX = `
  attribute vec3 aColor;
  attribute float aSize;
  uniform float uSize;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    gl_PointSize = uSize * aSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
const FRAGMENT = `
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(vColor, 1.0 - smoothstep(0.3, 0.5, d));
    #include <colorspace_fragment>
  }`

export type LandingScene = {
  /** Vị trí hình cần hiện, từ 0 đến STAGES.length - 1; số lẻ là đang chuyển giữa hai hình. */
  setProgress: (progress: number) => void
  /** Đọc lại màu từ theme sau khi đổi sáng/tối. */
  refreshColors: () => void
  dispose: () => void
}

/** `initial`: hình hiện ngay từ đầu, không bay từ hình đầu tiên. Ném lỗi khi trình duyệt không có WebGL. */
export function createLandingScene(container: HTMLElement, { reducedMotion, initial = 0 }: { reducedMotion: boolean; initial?: number }): LandingScene {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true })
  const ratio = Math.min(window.devicePixelRatio, 2)
  renderer.setPixelRatio(ratio)
  renderer.domElement.className = 'block size-full'
  container.appendChild(renderer.domElement)

  const scene = new Scene()
  const camera = new OrthographicCamera(-EXTENT, EXTENT, EXTENT, -EXTENT, 0.1, 50)
  camera.position.set(0, 0, 12)
  const sky = new HemisphereLight(0xffffff, 0xffffff, 2.2)
  const sun = new DirectionalLight(0xffffff, 1.4)
  sun.position.set(3, 6, 5)
  scene.add(sky, sun)

  const group = new Group()
  scene.add(group)

  // Khối đặc.
  const boxes = new BoxGeometry(1, 1, 1)
  const boxMaterial = new MeshLambertMaterial()
  const mesh = new InstancedMesh(boxes, boxMaterial, BLOCKS)
  group.add(mesh)

  // Hạt bụi: chỉ hiện khi khối đang tan ra (kích thước 0 lúc hình đã đặc).
  const random = seeded(20261202)
  const offset = new Float32Array(PARTICLES * 3)
  const drift = new Float32Array(PARTICLES * 3)
  const shade = new Float32Array(PARTICLES)
  const wait = new Float32Array(PARTICLES)
  for (let i = 0; i < PARTICLES; i++) {
    for (let k = 0; k < 3; k++) { offset[i * 3 + k] = random() - 0.5; drift[i * 3 + k] = random() * 2 - 1 }
    shade[i] = random()
    wait[i] = random()
  }
  const positions = new Float32Array(PARTICLES * 3)
  const colors = new Float32Array(PARTICLES * 3)
  const sizes = new Float32Array(PARTICLES)
  const dust = new BufferGeometry()
  dust.setAttribute('position', new BufferAttribute(positions, 3))
  dust.setAttribute('aColor', new BufferAttribute(colors, 3))
  dust.setAttribute('aSize', new BufferAttribute(sizes, 1))
  const dustMaterial = new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
    uniforms: { uSize: { value: 2.2 * ratio } },
  })
  const points = new Points(dust, dustMaterial)
  points.frustumCulled = false
  group.add(points)

  const base = new Color(), accent = new Color(), dustBase = new Color(), canvas = new Color(), color = new Color()
  const dummy = new Object3D()
  let target = initial, current = initial, frame = 0, last = 0

  function readColors() {
    const style = getComputedStyle(document.documentElement)
    const token = (name: string) => new Color(style.getPropertyValue(name).trim())
    accent.copy(token('--brand'))
    canvas.copy(token('--app-canvas'))
    // Khối thường: nền thẻ pha màu logo, đủ tách khỏi nền trang ở cả hai giao diện.
    base.copy(token('--app-surface')).lerp(accent, document.documentElement.classList.contains('dark') ? 0.3 : 0.22)
    // Hạt đậm hơn để còn đọc được khi rất nhỏ.
    dustBase.copy(accent).lerp(token('--foreground'), 0.45)
    sky.groundColor.copy(token('--app-surface')).lerp(accent, 0.35)
  }

  function draw() {
    const from = Math.min(STAGES.length - 1, Math.floor(current))
    const a = STAGES[from], b = STAGES[Math.min(STAGES.length - 1, from + 1)]
    const f = current - from
    for (let j = 0; j < BLOCKS; j++) {
      const p = a.blocks[j], q = b.blocks[j]
      // Các khối đi lệch nhau một chút nên hình tan ra rồi mới ghép lại.
      const lag = (j % 8) * 0.04
      const t = smooth((f - lag) / 0.62)
      // 1 khi đang đặc (đầu và cuối đoạn chuyển), 0 khi đã tan hết thành hạt.
      const solid = 1 - smooth(Math.sin(Math.PI * t) * 1.6)
      dummy.position.set(mix(p.position[0], q.position[0], t), mix(p.position[1], q.position[1], t), mix(p.position[2], q.position[2], t))
      dummy.scale.set(mix(p.scale[0], q.scale[0], t) * solid, mix(p.scale[1], q.scale[1], t) * solid, mix(p.scale[2], q.scale[2], t) * solid)
      dummy.updateMatrix()
      mesh.setMatrixAt(j, dummy.matrix)
      color.copy(p.accent ? accent : base).lerp(q.accent ? accent : base, t)
      mesh.setColorAt(j, color)

      for (let n = 0; n < PER_BLOCK; n++) {
        const i = j + n * BLOCKS
        const ti = smooth((f - lag - wait[i] * 0.12) / 0.62)
        const lift = Math.sin(Math.PI * ti)
        for (let k = 0; k < 3; k++) {
          positions[i * 3 + k] = mix(p.position[k] + offset[i * 3 + k] * p.scale[k], q.position[k] + offset[i * 3 + k] * q.scale[k], ti) + drift[i * 3 + k] * lift * 1.1
        }
        color.copy(p.accent ? accent : dustBase).lerp(q.accent ? accent : dustBase, ti).lerp(canvas, 0.5 - shade[i] * 0.4)
        colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b
        // Khối nào không dùng ở hình này hoặc hình kia thì không có hạt tại đầu đó.
        sizes[i] = smooth(lift * 1.6) * (0.6 + shade[i] * 0.6)
      }
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    dust.attributes.position.needsUpdate = true
    dust.attributes.aColor.needsUpdate = true
    dust.attributes.aSize.needsUpdate = true
    const turn = smooth(f)
    group.rotation.set(mix(a.tilt, b.tilt, turn), mix(a.turn, b.turn, turn), 0)
    renderer.render(scene, camera)
  }

  /** Chuyển sang hình đích với tốc độ đều, rồi dừng hẳn. */
  function step() {
    frame = 0
    // Cùng một đồng hồ với `last`. Mốc thời gian mà requestAnimationFrame đưa vào có thể nhỏ hơn mốc này.
    const now = performance.now()
    const seconds = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    const gap = target - current
    // Bám sát vị trí cuộn: càng xa đích càng nhanh, gần đích vẫn đi đều rồi dừng hẳn.
    const move = Math.max(SPEED, Math.abs(gap) * 6) * seconds
    current = Math.abs(gap) <= move ? target : current + Math.sign(gap) * move
    draw()
    if (current !== target) schedule()
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(step) }

  function resize() {
    const { clientWidth: width, clientHeight: height } = container
    if (!width || !height) return
    renderer.setSize(width, height, false)
    const aspect = width / height
    camera.left = -EXTENT * Math.max(1, aspect)
    camera.right = -camera.left
    camera.top = EXTENT * Math.max(1, 1 / aspect)
    camera.bottom = -camera.top
    camera.updateProjectionMatrix()
    draw()
  }

  readColors()
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  resize()

  return {
    setProgress(progress) {
      const clamped = Math.min(STAGES.length - 1, Math.max(0, progress))
      // Giảm chuyển động: sang thẳng hình đích, không tan thành hạt.
      target = reducedMotion ? Math.round(clamped) : clamped
      if (current === target) return
      if (reducedMotion) { current = target; draw() } else if (!frame) { last = performance.now(); schedule() }
    },
    refreshColors() { readColors(); draw() },
    dispose() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      mesh.dispose()
      boxes.dispose()
      boxMaterial.dispose()
      dust.dispose()
      dustMaterial.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}
