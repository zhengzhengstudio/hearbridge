/**
 * 联机僚机渲染器。
 *
 * 中继只转发 presence 帧，之前 coopRemote 存了却没人渲染 —— 联机等于没联机。
 * 本类用 Cocos 内建 primitives + builtin-unlit 画一架青绿色友军机：
 * - 不依赖 GLB / Asset Bundle（避免 iCloud 卸载资源导致僚机消失）；
 * - 只用 builtin 白纹理/材质，遵守原生 HUD 的渲染铁律；
 * - 位置/朝向/速度/开火全部来自远端真实 presence，不再写死。
 */

import { Color, Material, MeshRenderer, Node, utils, Vec3, Quat } from 'cc';
import type { CoopPresence } from '../core/CoopNetwork';
import {
  applyRemoteFrame,
  createRemotePose,
  stepRemotePose,
  type RemotePose,
} from '../core/CoopSharedLoot';

const FRIENDLY_COLOR = new Color(96, 224, 196, 255);
const FIRING_COLOR = new Color(255, 214, 120, 255);

export class WingmanPresenter {
  private node: Node | null = null;
  private body: MeshRenderer | null = null;
  private pose: RemotePose | null = null;
  private lastSeq = -1;
  private material: Material | null = null;
  private readonly tmpVec = new Vec3();

  public constructor(private readonly parent: Node) {}

  /** 创建僚机节点；失败时静默降级为「不渲染」，不影响本机战斗。 */
  public initialize(): void {
    if (this.node) return;
    try {
      const node = new Node('Wingman');
      node.setParent(this.parent);
      const renderer = node.addComponent(MeshRenderer);
      // 程序化三角机翼：不依赖任何 GLB 资源，iCloud 卸载资源也不会让僚机消失。
      const mesh = utils.createMesh({
        positions: [-0.6, 0, 0, 0.6, 0, 0, 0, 1.7, 0],
        indices: [0, 1, 2],
      });
      renderer.mesh = mesh;
      const material = new Material();
      material.initialize({ effectName: 'builtin-unlit' });
      material.setProperty('mainColor', FRIENDLY_COLOR);
      renderer.setMaterial(material, 0);
      node.setScale(1.4, 1.4, 1.4);
      node.active = false;
      this.node = node;
      this.body = renderer;
      this.material = material;
    } catch (error) {
      console.warn('[SpaceFight coop] wingman visual unavailable', error);
    }
  }

  /** 每帧同步：有新帧就平滑趋近，没帧就用速度做航位推算。 */
  public sync(presence: CoopPresence | null, deltaTime: number): void {
    if (!this.node) return;
    if (!presence) {
      this.node.active = false;
      this.pose = null;
      this.lastSeq = -1;
      return;
    }
    if (!this.pose) {
      this.pose = createRemotePose(presence);
      this.lastSeq = presence.seq;
    } else if (presence.seq !== this.lastSeq) {
      // 收到新 presence（序号变化）时平滑趋近，避免 6Hz 帧率下的瞬移。
      this.pose = applyRemoteFrame(this.pose, presence, 0.55);
      this.lastSeq = presence.seq;
    } else {
      this.pose = stepRemotePose(this.pose, deltaTime);
    }
    this.node.active = true;
    const position = this.pose.position;
    this.node.setPosition(position.x, position.y, position.z);
    // 用 forward 朝向：机头 +Y 对齐 forward。
    const forward = this.pose.forward;
    this.tmpVec.set(forward.x, forward.y, forward.z);
    if (this.tmpVec.lengthSqr() > 0.0001) {
      const quaternion = new Quat();
      Quat.fromViewUp(quaternion, this.tmpVec, Vec3.UP);
      this.node.setRotation(quaternion);
    }
    if (this.material && this.body) {
      this.material.setProperty('mainColor', this.pose.firing ? FIRING_COLOR : FRIENDLY_COLOR);
      this.body.setMaterial(this.material, 0);
    }
  }

  /** 联机断开时清空僚机，避免残留一架「幽灵船」。 */
  public clear(): void {
    if (this.node) this.node.active = false;
    this.pose = null;
    this.lastSeq = -1;
  }
}
