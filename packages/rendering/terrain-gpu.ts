import {
  paintTerrainPage, TERRAIN_GUTTER, TERRAIN_TILE_SIZE, type BaseTerrainModel, type TerrainPage,
} from './base-terrain';

export type TerrainMode = 'cpu' | 'gpu' | 'auto' | 'compare';
type Pixels = ReturnType<typeof paintTerrainPage>;

// The worker owns just one offscreen WebGL2 context for synthesis. Pixi draws
// the finished, transferable bitmap exactly as it draws a packed page.
const vertex = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D grid, coast, meadow, lowlands, woodland, hills, granite, marsh, sierra;
uniform vec2 origin;
uniform float resolution;
layout(location=0) out uvec4 ground;
layout(location=1) out uvec4 water;

// Explicit filtering keeps the precision of fractional material coordinates
// independent of the driver's fixed-point texture filtering.
vec4 sample4(sampler2D t, ivec2 i, vec2 f) {
  return mix(mix(texelFetch(t,i,0), texelFetch(t,i+ivec2(1,0),0), f.x),
             mix(texelFetch(t,i+ivec2(0,1),0), texelFetch(t,i+ivec2(1),0), f.x), f.y);
}
ivec2 mirrorUV(ivec2 p, ivec2 size) {
  ivec2 period = 2 * size;
  ivec2 a = (p % period + period) % period;
  return min(a, period - a - 1);
}
vec3 paint(sampler2D t, vec2 uv) {
  ivec2 size = textureSize(t, 0);
  vec2 p = uv * vec2(size);
  ivec2 a = mirrorUV(ivec2(floor(p)), size);
  ivec2 b = mirrorUV(ivec2(floor(p)) + 1, size);
  vec2 f = fract(p);
  return 255.0 * mix(mix(texelFetch(t,a,0).rgb, texelFetch(t,ivec2(b.x,a.y),0).rgb, f.x),
                     mix(texelFetch(t,ivec2(a.x,b.y),0).rgb, texelFetch(t,b,0).rgb, f.x), f.y);
}
uvec3 rgb(vec3 value) { return uvec3(roundEven(clamp(value,0.0,255.0))); }
vec4 field(int k, vec2 p) {
  return sample4(grid, ivec2(floor(p)) + ivec2(0, k * (textureSize(grid,0).y / 6)), fract(p));
}

void main() {
  vec2 local = (gl_FragCoord.xy - float(${TERRAIN_GUTTER})) / resolution;
  vec2 p = origin + local;
  vec2 st = local * 0.25 + 1.0;
  vec4 a = field(0,st), b = field(1,st), c = field(2,st);
  vec2 q = local + 1.5;
  float dist = sample4(coast, ivec2(floor(q)), fract(q)).r;
  float alpha = 1.0 - smoothstep(-0.45,0.45,dist);
  float foam = (1.0 - smoothstep(0.3,1.1,abs(dist + 1.2))) * 6.0;
  vec3 ocean = vec3(37,72,79) + (1.0-smoothstep(0.0,24.0,-dist))*vec3(18,25,15)
               + (b.z-0.5)*6.0 + foam;
  water = uvec4(rgb(ocean), uint(floor(alpha*255.0+0.5)));
  if (dist <= -0.45) {
    ground = water;
    return;
  }
  bool unified = texelFetch(coast, ivec2(floor(local))+2, 0).g > 0.0;
  vec4 land = field(3,st), weights = field(4,st), t = field(5,st);
  float mip = 4.0 / resolution;
  vec2 m = (p * 3.6 + b.zw * 90.0) / mip;
  vec2 n = (vec2(p.x*1.3-p.y*0.73, p.y*1.3+p.x*0.73) + vec2(1731,853)) / mip;
  ivec2 size = textureSize(meadow,0);
  vec3 grass = 255.0 * mix(texelFetch(meadow,mirrorUV(ivec2(floor(m)),size),0).rgb,
                           texelFetch(meadow,mirrorUV(ivec2(floor(n)),size),0).rgb,0.3);
  float detail = (grass.r+grass.g+grass.b-300.0)*0.14;
  float broad = (b.z-0.5)*12.0;
  float wood = unified ? 0.0 : a.x, arid = a.z * (1.0 - wood*0.65);
  float dread = max(0.0,-c.z), blight = max(0.0,c.z);
  vec3 color = grass * vec3(0.82,0.86,0.85) + vec3(21,25,17) + broad;
  color = mix(color, vec3(58,80,43) - dread*vec3(19,28,3) + blight*vec3(1,-26,2) + detail, wood*0.85);
  color = mix(color, vec3(157,119,92)+detail+broad, arid);
  color = mix(color, (arid>0.0 ? vec3(155,121,100) : vec3(123,119,91)) + detail*vec3(1.7,1.5,1.3),
              a.y*(1.0-wood*0.5)*0.7);
  float light = (b.w-0.5)*b.x*18.0 + c.y*24.0;
  vec2 warp = p + (b.zw-0.5)*vec2(12,10);
  float harsh = land.z, shade = land.w*24.0;
  float moisture = unified ? t.y : 0.0;
  float hill = unified ? weights.z : smoothstep(0.03,0.84,land.x)*(1.0-wood*0.55);
  float rock = unified ? weights.w : smoothstep(0.025,0.83,land.y)*(1.0-wood*0.38);
  vec3 slope = vec3(0), peak = vec3(0);
  if (hill > (unified ? 0.001 : 0.0))
    slope = paint(hills,warp/vec2(224,160))*vec3(0.9,0.97,1.08)+harsh*vec3(13,-11,3)+shade;
  if (rock > (unified ? 0.001 : 0.0))
    peak = paint(granite,vec2(warp.x+warp.y*0.08,warp.y)/vec2(238,168))
           *vec3(0.97,0.97-harsh*0.14,1.05-harsh*0.16)+vec3(harsh*18.0,0,0)+shade;
  if (unified) {
    if (weights.x > 0.001) {
      float dry = clamp(arid*0.75+(b.w-0.45)*0.3,0.0,1.0);
      vec3 soil = paint(lowlands,warp/vec2(240,160))*vec3(0.9,0.99,1.08) + dry*vec3(27,-9,12);
      color = mix(color,soil,(0.35+t.z*0.6)*(1.0-moisture*0.5));
    }
    color = mix(color,vec3(76,96,59)+detail,moisture*0.2)*weights.x;
    if (weights.y > 0.001)
      color += (paint(woodland,warp/vec2(132,92))*vec3(0.7,0.85,1.04)
              + dread*vec3(-11,-14,2) + blight*vec3(14,-16,7))*weights.y;
    color += slope*hill + peak*rock;
    if (t.x > 0.001) {
      vec3 wet = paint(marsh,warp/vec2(148,104));
      vec3 fine = paint(sierra,p*3.1/vec2(textureSize(sierra,0)));
      float grain = ((fine.r+fine.g+fine.b)/3.0-45.0)*0.06;
      float pool = smoothstep(2.0,16.0,wet.b-wet.r)*smoothstep(2.0,20.0,wet.g-wet.r);
      color += (mix(wet, vec3(66,82,44)+detail, pool*(1.0-t.w)) + grain +
               (b.w-0.5)*9.0*vec3(1,-0.4,0) + vec3(12,14,9))*t.x;
    }
    color = (color+light)*(1.0-c.x);
  } else {
    color = (mix(color,vec3(70,103,65)+detail,a.w*0.55)+light)*(1.0-c.x);
    color = mix(mix(color,slope,hill),peak,rock);
  }
  float sea = smoothstep(0.22,0.6,b.y);
  float bank = (1.0-smoothstep(0.4,2.0+sea*2.2,dist))*(1.0-alpha);
  color = mix(color, vec3(115,124,86)+sea*vec3(59,28,23)+detail-moisture*vec3(47,39,32),bank);

  // Near a discrete texel or alpha rounding boundary, float32 may disagree
  // with the reference painter. Mark just these samples for exact resolution.
  vec2 edge = abs(m-round(m));
  bool exact = min(edge.x,edge.y)<0.001 || abs(fract(alpha*255.0)-0.5)<0.0002;
  ground = uvec4(rgb(mix(color,ocean,alpha)),exact ? 0u : 255u);
}`;

const side = TERRAIN_TILE_SIZE + 4;
const gridSide = TERRAIN_TILE_SIZE / 4 + 3;
const maxPixels = (TERRAIN_TILE_SIZE * 4 + 2 * TERRAIN_GUTTER) ** 2;
const pause = () => new Promise<void>(resolve => setTimeout(resolve, 1));

export function gpuCandidate(model: BaseTerrainModel, p: TerrainPage) {
  // The cropped grid includes the interpolation apron on all four sides.
  return (p.resolution === 2 || p.resolution === 4) &&
    p.width === TERRAIN_TILE_SIZE && p.height === TERRAIN_TILE_SIZE &&
    p.x % 4 === 0 && p.y % 4 === 0 && p.x >= 4 && p.y >= 4 &&
    p.x + p.width + 4 <= model.width && p.y + p.height + 4 <= model.height &&
    !!model.transitions?.coverage && !!model.landscape?.materials.ground &&
    !!model.landscape.materials.wetland && !model.surface && !model.pilot &&
    !model.origin && !model.distanceStep && (model.step ?? 4) === 4;
}

export class TerrainGPU {
  private readonly gl: WebGL2RenderingContext;
  private program?: WebGLProgram;
  private completion?: number;
  private frame?: WebGLFramebuffer;
  private pack?: WebGLBuffer;
  private textures: WebGLTexture[] = [];
  private fields = new Float32Array(gridSide * gridSide * 24);
  private shore = new Float32Array(side * side * 2);
  private ready = false;
  bytes = 0;

  constructor() {
    const canvas = new OffscreenCanvas(1, 1);
    const gl = canvas.getContext('webgl2', {
      antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true,
    });
    if (!gl || gl.getParameter(gl.MAX_DRAW_BUFFERS) < 2 || gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < 12 ||
        gl.getParameter(gl.MAX_TEXTURE_SIZE) < 1536 ||
        (gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision ?? 0) < 23)
      throw Error('WebGL2 terrain unavailable');
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); this.destroy(); });
    canvas.addEventListener('webglcontextrestored', () => { this.ready = false; });
    this.compile();
  }

  private compile() {
    const gl = this.gl;
    this.completion = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
    const program = gl.createProgram()!;
    this.program = program;
    for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    gl.flush();
  }

  // While the driver links the first program the worker can still return CPU
  // pages. Diagnostic comparisons deliberately include the cold start cost.
  get compiling() {
    if (this.ready) return false;
    if (!this.program) this.compile();
    return this.completion !== undefined && !this.gl.getProgramParameter(this.program!, this.completion);
  }

  private init(model: BaseTerrainModel) {
    const gl = this.gl;
    if (!this.program) this.compile();
    const program = this.program!;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getAttachedShaders(program)?.map(s => gl.getShaderInfoLog(s)).join(' ');
      throw Error(message || gl.getProgramInfoLog(program) || 'Terrain shader link failed');
    }
    gl.useProgram(program);
    const texture = (w: number, h: number, format: number, bytes = 4) => {
      const tex = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + this.textures.length);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      this.bytes += w * h * bytes;
      this.textures.push(tex);
      return tex;
    };
    this.frame = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    for (const attachment of [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]) {
      const tex = texture(Math.sqrt(maxPixels), Math.sqrt(maxPixels), gl.RGBA8UI);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, attachment, gl.TEXTURE_2D, tex, 0);
    }
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('Incomplete terrain targets');
    this.pack = gl.createBuffer()!;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pack);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, maxPixels * 8, gl.STREAM_READ);
    this.bytes += maxPixels * 8;
    const sampler = (name: string) => gl.uniform1i(gl.getUniformLocation(program, name), this.textures.length);
    sampler('grid');
    texture(gridSide, gridSide * 6, gl.RGBA32F, 16);
    sampler('coast');
    texture(side, side, gl.RG32F, 8);
    const materials = model.landscape!.materials;
    for (const [name, mat] of Object.entries({
      ...materials.ground!, hills: materials.hills, granite: materials.granite, ...materials.wetland!,
      full: model.materials[0]!, half: model.materials[1]!,
    })) {
      if (name !== 'full' && name !== 'half') sampler(name);
      texture(mat.width, mat.height, gl.RGBA8);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, mat.width, mat.height, gl.RGBA, gl.UNSIGNED_BYTE, mat.pixels);
    }
    if (gl.getError() !== gl.NO_ERROR) throw Error('Terrain texture allocation failed');
    this.ready = true;
  }

  private upload(model: BaseTerrainModel, p: TerrainPage) {
    // Crop only the world samples contributing to this tile. Never mirror the
    // complete CPU model, distance transform or expanded scenery in VRAM.
    const gl = this.gl, field = this.fields, stride = gridSide * gridSide * 4;
    for (let y = 0; y < gridSide; y++) {
      for (let x = 0; x < gridSide; x++) {
        const i = (p.y / 4 - 1 + y) * model.columns + p.x / 4 - 1 + x;
        const j = (y * gridSide + x) * 4;
        for (let k = 0; k < 11; k++) field[j + (k >> 2)*stride + (k & 3)] = model.fields[i*11+k]!;
        for (let k = 0; k < 4; k++) {
          field[j+stride*3+k] = model.landscape!.fields[i*4+k]!;
          field[j+stride*4+k] = model.transitions!.fields[i*8+k]!;
          field[j+stride*5+k] = model.transitions!.fields[i*8+k+4]!;
        }
      }
    }
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const i = (p.y - 2 + y)*model.width + p.x - 2 + x, j = (y*side+x)*2;
        this.shore[j] = model.distance[i]!;
        this.shore[j+1] = model.transitions!.coverage![i]!;
      }
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gridSide, gridSide*6, gl.RGBA, gl.FLOAT, field);
    gl.activeTexture(gl.TEXTURE3);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, side, side, gl.RG, gl.FLOAT, this.shore);
    gl.uniform2f(gl.getUniformLocation(this.program!, 'origin'), p.x, p.y);
    gl.uniform1f(gl.getUniformLocation(this.program!, 'resolution'), p.resolution);
    gl.uniform1i(gl.getUniformLocation(this.program!, 'meadow'), this.textures.length - (p.resolution === 4 ? 2 : 1));
  }

  async paint(model: BaseTerrainModel, page: TerrainPage): Promise<Pixels> {
    const gl = this.gl;
    if (gl.isContextLost()) throw Error('Terrain context lost');
    if (!this.ready) this.init(model);
    this.upload(model, page);
    const width = page.width * page.resolution + 2 * TERRAIN_GUTTER, height = width;
    const length = width * height * 4;
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Both integer targets go into a pixel pack buffer. Yield until the fence
    // signals. No client-memory readPixels, gl.finish or Pixi readback.
    for (let plane = 0; plane < 2; plane++) {
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + plane);
      gl.readPixels(0, 0, width, height, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, plane * length);
    }
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) throw Error('No terrain fence');
    gl.flush();
    const start = performance.now();
    try {
      for (;;) {
        await pause();
        const status = gl.clientWaitSync(fence, 0, 0);
        if (status === gl.WAIT_FAILED || gl.isContextLost() || performance.now() - start > 1000)
          throw Error('Terrain draw unavailable');
        if (status !== gl.TIMEOUT_EXPIRED) break;
      }
    } finally { gl.deleteSync(fence); }
    const ground = new Uint8ClampedArray(length), water = new Uint8ClampedArray(length);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, ground);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, length, water);
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('Terrain read failed');
    let wet = false;
    for (let i = 0; i < length; i += 4) {
      if (!ground[i+3]) {
        const r = page.resolution;
        const sample = paintTerrainPage(model, {
          x: page.x + ((i/4) % width - TERRAIN_GUTTER)/r,
          y: page.y + (Math.floor(i/4/width) - TERRAIN_GUTTER)/r,
          width: 1/r, height: 1/r, resolution: r,
        }, 0);
        ground.set(sample.ground, i);
        if (sample.water) water.set(sample.water, i);
        else water[i+3] = 0;
      }
      if (water[i+3]) wet = true;
    }
    return { width, height, ground, water: wet ? water : null };
  }

  get lost() { return this.gl.isContextLost(); }

  destroy() {
    const gl = this.gl;
    gl.useProgram(null);
    for (const tex of this.textures) gl.deleteTexture(tex);
    if (this.frame) gl.deleteFramebuffer(this.frame);
    if (this.program) gl.deleteProgram(this.program);
    if (this.pack) gl.deleteBuffer(this.pack);
    this.frame = this.program = this.pack = undefined;
    this.textures.length = this.bytes = 0;
    this.ready = false;
  }
}
