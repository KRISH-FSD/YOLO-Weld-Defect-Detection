import {
  ACESFilmicToneMapping, Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color,
  DirectionalLight, GridHelper, Group, Mesh, MeshStandardMaterial, PerspectiveCamera,
  PMREMGenerator, Scene, SphereGeometry, Spherical, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { gsap } from 'gsap'

const seam = { start: -3.84, end: 3.84, base: 0.18, wall: -0.53 }
const pits = [
  [0.29, 0.49, 0.105], [0.78, 0.53, 0.095], [1.19, 0.35, 0.07],
  [1.57, 0.55, 0.14], [2.18, 0.42, 0.085], [2.57, 0.52, 0.12], [3.2, 0.4, 0.09],
] as const

function buildBead(start: number, end: number, uniform: boolean) {
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  const lengthSteps = 300
  const crossSteps = 36
  const stride = crossSteps + 1
  const light = new Color()
  const color = uniform ? new Color('#aab2bc') : new Color('#676771')

  for (let i = 0; i <= lengthSteps; i++) {
    const x = start + (end - start) * i / lengthSteps
    const scale = uniform ? 1 : 1 + 0.17 * Math.sin(x * 5.4) + 0.19 * Math.sin(x * 12.9)
    for (let j = 0; j <= crossSteps; j++) {
      const across = j / crossSteps
      const center = Math.sin(Math.PI * across)
      const ripple = Math.pow(0.5 + 0.5 * Math.cos(x * 39 - center * 2.6), 4)
      const texture = uniform
        ? ripple * 0.047
        : (Math.sin(x * 45 + across * 19) + Math.sin(x * 26 - across * 25)) * 0.035
      const roughness = texture * center
      let depth = 0
      if (!uniform) {
        for (const [px, py, radius] of pits) {
          const distance = Math.hypot((x - px) / radius, (across - py) / (radius * 1.65))
          depth = Math.max(depth, 1 - distance)
        }
      }

      const y = seam.base + 0.44 * scale * Math.pow(1 - across, 1.7)
        + 0.083 * center + roughness - 0.14 * Math.pow(depth, 0.7) * center
      const z = seam.wall + 0.54 * scale * across + roughness * 0.48 - 0.057 * depth
      positions.push(x, y, z)
      light.copy(color).multiplyScalar(Math.max(0.06, 0.87 + texture * 3.4 - depth * 0.91))
      colors.push(light.r, light.g, light.b)

      if (i < lengthSteps && j < crossSteps) {
        const v = i * stride + j
        indices.push(v, v + 1, v + stride, v + 1, v + stride + 1, v + stride)
      }
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function steelTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const context = canvas.getContext('2d')!
  for (let line = 0; line < canvas.height; line++) {
    const shade = Math.round(219 + 13 * Math.sin(line * 43.76) + 7 * Math.cos(line * 8.18))
    context.fillStyle = 'rgb(' + shade + ',' + shade + ',' + shade + ')'
    context.fillRect(0, line, canvas.width, 1)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function joint(texture: CanvasTexture) {
  const group = new Group()
  const steel = new MeshStandardMaterial({ color: '#aebacb', map: texture, metalness: 0.85, roughness: 0.36 })
  const goodMaterial = new MeshStandardMaterial({ vertexColors: true, metalness: 0.84, roughness: 0.27 })
  const badMaterial = new MeshStandardMaterial({ vertexColors: true, metalness: 0.56, roughness: 0.5 })
  const spatter = new MeshStandardMaterial({ color: '#606674', metalness: 0.6, roughness: 0.44 })
  const base = new Mesh(new RoundedBoxGeometry(8.33, 0.27, 2.23, 3, 0.045), steel)
  base.position.set(0, 0.045, 0.15)
  const upright = new Mesh(new RoundedBoxGeometry(7.94, 2.05, 0.25, 3, 0.036), steel)
  upright.position.set(0, seam.base + 1.025, seam.wall - 0.125)
  group.add(base, upright,
    new Mesh(buildBead(seam.start, 0.012, true), goodMaterial),
    new Mesh(buildBead(-0.012, seam.end, false), badMaterial),
  )
  const beadChip = new SphereGeometry(1, 9, 7)
  for (let i = 0; i < 33; i++) {
    const random = (Math.sin((i + 4) * 38.918) + 1) / 2
    const chip = new Mesh(beadChip, spatter)
    const size = 0.012 + random * 0.035
    chip.position.set(0.2 + i * 0.108, seam.base + size * 0.2, 0.075 + random * 0.35)
    chip.scale.set(size * 1.45, size * 0.62, size)
    group.add(chip)
  }
  return group
}

const bounds = [
  new Box3(new Vector3(-3.94, 0.14, -0.57), new Vector3(-0.04, 0.66, 0.07)),
  new Box3(new Vector3(0.04, 0.14, -0.57), new Vector3(3.94, 0.71, 0.17)),
]

function positionBox(box: Box3, camera: PerspectiveCamera, element: HTMLElement) {
  const point = new Vector3()
  let left = 1
  let top = 1
  let right = 0
  let bottom = 0
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        point.set(x, y, z).project(camera)
        const fractionX = (point.x + 1) / 2
        const fractionY = (1 - point.y) / 2
        left = Math.min(left, fractionX)
        top = Math.min(top, fractionY)
        right = Math.max(right, fractionX)
        bottom = Math.max(bottom, fractionY)
      }
    }
  }
  element.style.setProperty('--box-left', left * 100 + '%')
  element.style.setProperty('--box-top', top * 100 + '%')
  element.style.setProperty('--box-width', (right - left) * 100 + '%')
  element.style.setProperty('--box-height', (bottom - top) * 100 + '%')
}

export function mountWeldScene(host: HTMLDivElement, labels: [HTMLButtonElement, HTMLButtonElement], onContextLost: () => void) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75))
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.06
  renderer.setClearColor(0x000000, 0)
  renderer.domElement.setAttribute('aria-hidden', 'true')
  host.append(renderer.domElement)

  const scene = new Scene()
  const room = new RoomEnvironment()
  const environmentGenerator = new PMREMGenerator(renderer)
  const environment = environmentGenerator.fromScene(room, 0.035)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.85
  room.dispose()
  environmentGenerator.dispose()
  const texture = steelTexture()
  const model = joint(texture)
  const sampleBounds = new Box3().setFromObject(model)
  const corners = [sampleBounds.min.x, sampleBounds.max.x].flatMap((x) =>
    [sampleBounds.min.y, sampleBounds.max.y].flatMap((y) =>
      [sampleBounds.min.z, sampleBounds.max.z].map((z) => new Vector3(x, y, z)),
    ),
  )
  scene.add(model)
  const grid = new GridHelper(19, 38, '#7189bc', '#8196bf')
  grid.position.y = -0.11
  grid.material.transparent = true
  grid.material.opacity = 0.115
  scene.add(grid)

  const key = new DirectionalLight('#e3ebff', 1.5)
  key.position.set(-3, 6, 5)
  const rim = new DirectionalLight('#80d5ff', 1.35)
  rim.position.set(3, 3, -5)
  scene.add(key, rim)

  const camera = new PerspectiveCamera(37, 1, 0.05, 80)
  camera.position.set(2.7, 4.6, 9)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.set(0, 0.95, -0.05)
  controls.enableZoom = false
  controls.enablePan = false
  controls.minAzimuthAngle = -0.83
  controls.maxAzimuthAngle = 0.83
  controls.minPolarAngle = 0.67
  controls.maxPolarAngle = 1.34
  controls.rotateSpeed = 0.55

  let frame = 0
  let turn: gsap.core.Tween | undefined
  const backward = new Vector3()
  const right = new Vector3()
  const up = new Vector3()
  const offset = new Vector3()

  function fitCamera() {
    backward.subVectors(camera.position, controls.target).normalize()
    right.crossVectors(camera.up, backward).normalize()
    up.crossVectors(backward, right)
    const halfHeight = Math.tan(camera.fov * Math.PI / 360)
    const halfWidth = halfHeight * camera.aspect
    let distance = 6.5
    for (const corner of corners) {
      offset.subVectors(corner, controls.target)
      const depth = offset.dot(backward)
      distance = Math.max(
        distance,
        depth + Math.abs(offset.dot(right)) / (halfWidth * 0.86),
        depth + Math.abs(offset.dot(up)) / (halfHeight * 0.85),
      )
    }
    camera.position.copy(controls.target).addScaledVector(backward, distance)
    camera.updateMatrixWorld()
  }

  function draw() {
    frame = 0
    fitCamera()
    renderer.render(scene, camera)
    bounds.forEach((box, index) => positionBox(box, camera, labels[index]))
  }

  function scheduleDraw() {
    if (!frame) frame = requestAnimationFrame(draw)
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = host
    if (!width || !height) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setSize(width, height)
    controls.update()
    scheduleDraw()
  }

  function rotate(degrees: number, duration = 0.48) {
    turn?.kill()
    const angle = new Spherical().setFromVector3(camera.position.clone().sub(controls.target))
    const next = Math.min(controls.maxAzimuthAngle, Math.max(controls.minAzimuthAngle, angle.theta + degrees * Math.PI / 180))
    const move = () => {
      camera.position.setFromSpherical(angle).add(controls.target)
      controls.update()
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      angle.theta = next
      move()
      return
    }
    turn = gsap.to(angle, { theta: next, duration, ease: 'power2.out', onUpdate: move })
  }

  function contextLost() {
    turn?.kill()
    cancelAnimationFrame(frame)
    onContextLost()
  }

  controls.addEventListener('change', scheduleDraw)
  controls.addEventListener('start', () => turn?.kill())
  renderer.domElement.addEventListener('webglcontextlost', contextLost)
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) rotate(-9, 1.15)

  return {
    rotate,
    destroy() {
      turn?.kill()
      cancelAnimationFrame(frame)
      observer.disconnect()
      controls.dispose()
      renderer.domElement.removeEventListener('webglcontextlost', contextLost)
      renderer.domElement.remove()
      const geometries = new Set<BufferGeometry>()
      const materials = new Set<MeshStandardMaterial>()
      model.traverse((child) => {
        if (child instanceof Mesh) {
          geometries.add(child.geometry)
          materials.add(child.material)
        }
      })
      geometries.forEach((geometry) => geometry.dispose())
      materials.forEach((material) => material.dispose())
      grid.geometry.dispose()
      grid.material.dispose()
      environment.dispose()
      texture.dispose()
      renderer.dispose()
    },
  }
}
