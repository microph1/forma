/**
 * The 3D view: the meshes of the last build in a three.js scene with orbit
 * controls, edges and role tints. Renders on demand, not in a loop.
 */
import {
  AmbientLight, Box3, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, GridHelper, Group,
  HemisphereLight, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Sphere,
  Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Role, SolidMesh } from '../model';

/** Tints for roles with no colour given: picked by the role's name, stable across builds. */
const PALETTE = ['#c9a27e', '#7fb3d5', '#9cc69b', '#e3a1a8', '#c3aed6', '#e8c872', '#8fc9c3', '#d79f6d'];
const DEFAULT_COLOURS: Record<string, string> = { solid: '#b9c2cf' };

export function colourOf(role: Role, colours: Record<string, string> = {}): string {
  const given = colours[role] ?? DEFAULT_COLOURS[role];
  if (given) return given;
  let hash = 0;
  for (const char of role) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length]!;
}

export interface ViewOptions {
  transparent: boolean;
  edges: boolean;
  colours: Record<string, string>;
}

export class Viewer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(40, 1, 0.1, 1e6);
  private readonly controls: OrbitControls;
  private readonly model = new Group();
  private grid?: GridHelper;
  private readonly resize: ResizeObserver;
  private frame = 0;
  private fitted = false;
  private options: ViewOptions = { transparent: false, edges: true, colours: {} };

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);

    this.scene.add(new HemisphereLight(0xffffff, 0x8a8f99, 1.1));
    this.scene.add(new AmbientLight(0xffffff, 0.25));
    const key = new DirectionalLight(0xffffff, 1.4);
    key.position.set(1, 2, 3);
    this.camera.add(key); // the key light follows the view
    this.scene.add(this.camera);
    this.scene.add(this.model);

    this.camera.position.set(1, 0.8, 1.6);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.addEventListener('change', () => this.request());

    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(container);
    this.layout();
  }

  /** Draws these meshes in place of the previous ones; frames them on the first build. */
  show(meshes: SolidMesh[]): void {
    this.clear();
    for (const solid of meshes) {
      if (solid.hidden) continue;
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(solid.vertices, 3));
      geometry.setAttribute('normal', new BufferAttribute(solid.normals, 3));
      geometry.setIndex(new BufferAttribute(solid.triangles, 1));
      const surface = new Mesh(geometry, new MeshStandardMaterial({
        roughness: 0.75,
        metalness: 0.05,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }));
      surface.userData = { id: solid.id, role: solid.role };
      surface.renderOrder = 1;

      const lines = new BufferGeometry();
      lines.setAttribute('position', new BufferAttribute(solid.edges, 3));
      const edges = new LineSegments(lines, new LineBasicMaterial({ color: 0x1d232b, transparent: true }));
      edges.userData = { edges: true };
      edges.renderOrder = 2;

      const group = new Group();
      group.name = solid.id;
      group.add(surface, edges);
      this.model.add(group);
    }
    this.style();
    if (!this.fitted && this.model.children.length) {
      this.fit();
      this.fitted = true;
    }
    this.placeGrid();
    this.request();
  }

  set(options: Partial<ViewOptions>): void {
    this.options = { ...this.options, ...options };
    this.style();
    this.request();
  }

  /** Frames the whole model from a three-quarter view. */
  fit(): void {
    const box = new Box3().setFromObject(this.model);
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new Sphere());
    const distance = sphere.radius / Math.sin((this.camera.fov * Math.PI) / 360) * 1.15;
    const direction = new Vector3(1, 0.75, 1.5).normalize();
    this.camera.position.copy(sphere.center).addScaledVector(direction, distance);
    this.camera.near = distance / 100;
    this.camera.far = distance * 100;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(sphere.center);
    this.controls.update();
    this.request();
  }

  /** The current frame as a PNG data URL. */
  snapshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.controls.dispose();
    this.clear();
    this.grid?.geometry.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private style(): void {
    const { transparent, edges, colours } = this.options;
    for (const group of this.model.children) {
      const [surface, lines] = group.children as [Mesh<BufferGeometry, MeshStandardMaterial>, LineSegments<BufferGeometry, LineBasicMaterial>];
      const material = surface.material;
      material.color = new Color(colourOf(surface.userData['role'] as string, colours));
      material.transparent = transparent;
      material.opacity = transparent ? 0.28 : 1;
      material.depthWrite = !transparent;
      material.needsUpdate = true;
      lines.visible = edges || transparent;
      lines.material.opacity = transparent ? 0.9 : 0.75;
    }
  }

  private placeGrid(): void {
    const box = new Box3().setFromObject(this.model);
    if (box.isEmpty()) return;
    const size = box.getSize(new Vector3());
    const span = Math.max(size.x, size.z) * 2;
    const step = 10 ** Math.floor(Math.log10(span / 4));
    const extent = Math.ceil(span / step) * step;
    if (!this.grid || this.grid.userData['extent'] !== extent) {
      if (this.grid) {
        this.scene.remove(this.grid);
        this.grid.geometry.dispose();
      }
      this.grid = new GridHelper(extent, Math.round(extent / step), 0x9aa3ad, 0xd5dae0);
      this.grid.userData['extent'] = extent;
      const material = this.grid.material as LineBasicMaterial;
      material.transparent = true;
      material.opacity = 0.5;
      this.scene.add(this.grid);
    }
    const centre = box.getCenter(new Vector3());
    this.grid.position.set(centre.x, box.min.y - size.y * 0.002, centre.z);
  }

  private clear(): void {
    for (const group of [...this.model.children]) {
      group.traverse((child) => {
        const object = child as Mesh;
        object.geometry?.dispose();
        (object.material as MeshStandardMaterial | undefined)?.dispose?.();
      });
      this.model.remove(group);
    }
  }

  private layout(): void {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.request();
  }

  private request(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      // damping keeps moving for a few frames after the pointer stops
      if (this.controls.update()) this.request();
      this.renderer.render(this.scene, this.camera);
    });
  }
}
