import * as THREE from 'three';

/** HD presentation only. Angles/distance never become exploration inputs. */
export class AdventureCamera {
  mode: 'first-person' | 'third-person' = 'first-person';
  orbit = 0;
  elevation = .2;
  distance = 160;
  actualDistance = 0;
  private previous = new THREE.Vector3();
  private blendFrom = new THREE.Vector3();
  private changeTime = -Infinity;
  private subject?:string;
  private lastDistance=0;
  private ray = new THREE.Raycaster();
  private target = new THREE.Vector3();
  private direction = new THREE.Vector3();
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private origin = new THREE.Vector3();
  private hits: THREE.Intersection[] = [];
  recenter() { this.orbit = 0; this.elevation = .2; this.distance = 160; }
  rotate(dx: number, dy: number) {
    this.orbit = THREE.MathUtils.euclideanModulo(this.orbit - dx * .005 + Math.PI, Math.PI * 2) - Math.PI;
    this.elevation = THREE.MathUtils.clamp(this.elevation + dy * .005, -.15, 1.05);
  }
  zoom(delta: number) { this.distance = THREE.MathUtils.clamp(this.distance * Math.exp(delta * .001), 48, 300); }
  pose(camera: THREE.PerspectiveCamera, p: { x: number; y: number; floor: number; yaw: number; pitch: number }, eye: number, obstacles: THREE.Object3D[], subject?:string) {
    const yaw = p.yaw * Math.PI / 1800, pitch = p.pitch * Math.PI / 1800;
    this.actualDistance = 0;
    camera.up.set(0, 1, 0);
    if (this.mode === 'third-person') {
      const angle = yaw + this.orbit, c = Math.cos(this.elevation);
      this.target.set(p.x, p.floor + eye * .75, -p.y);
      // Offset towards the right shoulder, testing the offset itself for clearance.
      const boom=angle-(subject ? .32 : 0);
      this.direction.set(-Math.cos(boom) * c, Math.sin(this.elevation), Math.sin(boom) * c);
      this.right.crossVectors(this.direction, camera.up).normalize();
      this.up.crossVectors(this.right, this.direction).normalize();
      let distance = this.distance;
      // Parallel probes cover the near plane and leave eight map units of clearance.
      // Door meshes are updated before this call, including their raycast bounds.
      for (const [x, y] of [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        this.origin.copy(this.target).addScaledVector(this.right, x! * 8).addScaledVector(this.up, y! * 8);
        this.ray.set(this.origin, this.direction);
        this.ray.far = this.distance + 8;
        this.hits.length = 0;
        this.ray.intersectObjects(obstacles, true, this.hits);
        distance = Math.min(distance, Math.max(0, (this.hits[0]?.distance ?? Infinity) - 8));
      }
      if(distance>=48){
        // Compress immediately on obstruction. Ease back out on clearing a door.
        if(this.lastDistance>=48&&this.subject===subject)distance=Math.min(distance,this.lastDistance+12);
        this.lastDistance=distance;
        if(subject && this.subject && subject!==this.subject){
          this.blendFrom.copy(camera.position);
          this.changeTime=performance.now();
        }
        this.subject=subject;
        this.actualDistance = distance;
        camera.position.copy(this.target).addScaledVector(this.direction, distance);
        const t=Math.min(1,(performance.now()-this.changeTime)/210);
        if(t<1 && this.blendFrom.distanceTo(camera.position)<280){
          this.previous.lerpVectors(this.blendFrom,camera.position,t*t*(3-2*t));
          const span=this.previous.distanceTo(this.target);
          this.direction.subVectors(this.previous,this.target).normalize();
          this.ray.set(this.target,this.direction);
          this.ray.far=span+12;
          this.hits.length=0;
          this.ray.intersectObjects(obstacles,true,this.hits);
          if(!this.hits.length&&span>60)camera.position.copy(this.previous);
          else this.changeTime=-Infinity;
        }
        if(subject){
          const lead=Math.min(100,distance*.9);
          this.target.x+=Math.cos(angle)*lead;
          this.target.z-=Math.sin(angle)*lead;
        }
        camera.lookAt(this.target);
        camera.updateMatrixWorld();
        return;
      }
    }
    // A very tight corner/low passage temporarily uses the character's own eyes.
    this.subject=undefined;this.lastDistance=0;this.changeTime=-Infinity;
    camera.position.set(p.x, p.floor + eye, -p.y);
    const bearing = yaw + (this.mode === 'third-person' ? this.orbit : 0);
    camera.lookAt(p.x + Math.cos(bearing) * Math.cos(pitch), p.floor + eye + Math.sin(pitch), -p.y - Math.sin(bearing) * Math.cos(pitch));
    camera.updateMatrixWorld();
  }
}
