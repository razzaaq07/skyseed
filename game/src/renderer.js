// Draws Skyseed with WebGL2 and no library: a painted sky, the island's chunk meshes with their
// texture atlas and baked ambient occlusion, translucent water, amber crystal entities, debris and
// the selection box. Only plain files under game/ are used; nothing is fetched over the network.
import { BLOCKS, CHUNK, SKY, WORLD } from './config.js';
import { buildBox, buildClouds, buildGem, buildLineCube, buildRing } from './entities.js';
import { invert, lookAt, modelMatrix, multiply, perspective } from './math.js';
import { buildChunk } from './mesher.js';
import { paintAtlas } from './texture.js';

const TERRAIN_VS = `#version 300 es
in vec3 aPos;
in vec2 aUv;
in vec3 aColor;
in float aLight;
uniform mat4 uViewProj;
out vec2 vUv;
out vec3 vColor;
out float vLight;
out vec3 vWorld;
void main() {
  vUv = aUv;
  vColor = aColor;
  vLight = aLight;
  vWorld = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const TERRAIN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vColor;
in float vLight;
in vec3 vWorld;
uniform sampler2D uTex;
uniform vec3 uFogColor;
uniform vec3 uCamPos;
uniform float uFogNear;
uniform float uFogFar;
uniform float uAlpha;
out vec4 outColor;
void main() {
  vec4 texel = texture(uTex, vUv);
  vec3 lit = texel.rgb * vColor * vLight;
  float fog = smoothstep(uFogNear, uFogFar, distance(uCamPos, vWorld));
  outColor = vec4(mix(lit, uFogColor, fog), texel.a * uAlpha);
}`;

const SKY_VS = `#version 300 es
out vec2 vNdc;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vNdc = p * 2.0 - 1.0;
  gl_Position = vec4(vNdc, 0.999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSun;
out vec4 outColor;
void main() {
  vec4 far = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(far.xyz / far.w - uCamPos);
  float up = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(up, 0.55));
  col = mix(col, uHorizon * 0.9, smoothstep(0.0, -0.55, dir.y));
  float sun = max(dot(dir, uSunDir), 0.0);
  col += uSun * pow(sun, 900.0) * 0.9;
  col += uSun * pow(sun, 90.0) * 0.1;
  outColor = vec4(col, 1.0);
}`;

const SOLID_VS = `#version 300 es
in vec3 aPos;
in vec3 aColor;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec3 vColor;
out vec3 vWorld;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vColor = aColor;
  gl_Position = uViewProj * world;
}`;

const SOLID_FS = `#version 300 es
precision highp float;
in vec3 vColor;
in vec3 vWorld;
uniform vec4 uColor;
uniform vec3 uFogColor;
uniform vec3 uCamPos;
uniform float uFogNear;
uniform float uFogFar;
out vec4 outColor;
void main() {
  vec3 c = vColor * uColor.rgb;
  float fog = smoothstep(uFogNear, uFogFar, distance(uCamPos, vWorld));
  c = mix(c, uFogColor, fog);
  outColor = vec4(c, uColor.a);
}`;

const LINE_VS = `#version 300 es
in vec3 aPos;
uniform mat4 uViewProj;
uniform mat4 uModel;
void main() {
  gl_Position = uViewProj * uModel * vec4(aPos, 1.0);
}`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() {
  outColor = uColor;
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error('Skyseed shader: ' + gl.getShaderInfoLog(shader));
  }
  return shader;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('Skyseed program: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

function uniforms(gl, p, names) {
  const map = {};
  for (const name of names) map[name] = gl.getUniformLocation(p, name);
  return map;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Skyseed needs a browser with WebGL2');
    this.gl = gl;
    this.chunks = new Map();
    this.width = 1;
    this.height = 1;
    this.viewProj = new Float32Array(16);
    this.invViewProj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.model = new Float32Array(16);

    this.terrain = program(gl, TERRAIN_VS, TERRAIN_FS);
    this.terrainU = uniforms(gl, this.terrain, ['uViewProj', 'uTex', 'uFogColor', 'uCamPos', 'uFogNear', 'uFogFar', 'uAlpha']);
    this.sky = program(gl, SKY_VS, SKY_FS);
    this.skyU = uniforms(gl, this.sky, ['uInvViewProj', 'uCamPos', 'uTop', 'uHorizon', 'uSunDir', 'uSun']);
    this.solid = program(gl, SOLID_VS, SOLID_FS);
    this.solidU = uniforms(gl, this.solid, ['uViewProj', 'uModel', 'uColor', 'uFogColor', 'uCamPos', 'uFogNear', 'uFogFar']);
    this.line = program(gl, LINE_VS, LINE_FS);
    this.lineU = uniforms(gl, this.line, ['uViewProj', 'uModel', 'uColor']);
    this.skyVao = gl.createVertexArray();

    this.atlas = this.makeAtlas();
    this.gem = this.makeSolid(buildGem(1));
    this.clouds = this.makeSolid(buildClouds(1234));
    this.particleCube = this.makeSolid(buildBox(1, 1, 1, [1, 1, 1]));
    this.ring = this.makeSolid(buildRing(2.2, 3.1, 48));
    this.lines = this.makeLines(buildLineCube());

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(SKY.dayHorizon[0], SKY.dayHorizon[1], SKY.dayHorizon[2], 1);
  }

  /** Upload the painted atlas as a nearest-filtered texture, crisp like painted blocks. */
  makeAtlas() {
    const gl = this.gl;
    const canvas = paintAtlas();
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** A vertex array for interleaved position/uv/colour/light terrain vertices. */
  makeTerrainMesh() {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 36, 32);
    const ibo = gl.createBuffer();
    gl.bindVertexArray(null);
    return { vao, vbo, ibo, count: 0 };
  }

  uploadTerrain(mesh, data) {
    const gl = this.gl;
    gl.bindVertexArray(mesh.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const quads = data.length / 36;
    const indices = new Uint32Array(quads * 6);
    for (let q = 0; q < quads; q += 1) {
      const base = q * 4;
      indices[q * 6] = base;
      indices[q * 6 + 1] = base + 1;
      indices[q * 6 + 2] = base + 2;
      indices[q * 6 + 3] = base;
      indices[q * 6 + 4] = base + 2;
      indices[q * 6 + 5] = base + 3;
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    mesh.count = indices.length;
    gl.bindVertexArray(null);
  }

  /** A vertex array for position/colour geometry: gems, rings, clouds, particles. */
  makeSolid(geometry) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    const colors = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, colors);
    gl.bufferData(gl.ARRAY_BUFFER, geometry.col, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);
    return { vao, vbo, colors, count: geometry.pos.length / 3 };
  }

  makeLines(positions) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: positions.length / 3 };
  }

  /** Mesh every chunk of a freshly generated island. */
 meshWorld(world) {
    this.chunks.clear();
    const nx = Math.ceil(WORLD.x / CHUNK);
    const nz = Math.ceil(WORLD.z / CHUNK);
    for (let cz = 0; cz < nz; cz += 1) {
      for (let cx = 0; cx < nx; cx += 1) this.meshChunk(world, cx, cz);
    }
  }

  meshChunk(world, cx, cz) {
    const key = `${cx},${cz}`;
    let entry = this.chunks.get(key);
    if (!entry) {
      entry = { solid: this.makeTerrainMesh(), water: this.makeTerrainMesh() };
      this.chunks.set(key, entry);
    }
    const mesh = buildChunk(world, cx, cz);
    this.uploadTerrain(entry.solid, mesh.solid);
    this.uploadTerrain(entry.water, mesh.water);
  }

  /** Rebuild only the chunks the last frame's edits touched. */
  updateDirty(world) {
    if (!world.dirty.size) return;
    for (const key of world.dirty) {
      const [cx, cz] = key.split(',').map(Number);
      this.meshChunk(world, cx, cz);
    }
    world.dirty.clear();
  }

  resize() {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    gl.viewport(0, 0, w, h);
  }

  /** Aim the camera: yaw and pitch in radians, eye in world units, fov in radians. */
  setCamera(eye, yaw, pitch, fov) {
    const cp = Math.cos(pitch);
    const forward = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
    lookAt(this.view, eye, [eye[0] + forward[0], eye[1] + forward[1], eye[2] + forward[2]]);
    perspective(this.proj, fov, this.width / this.height, 0.07, 400);
    multiply(this.viewProj, this.proj, this.view);
    invert(this.invViewProj, this.viewProj);
  }

  drawSky(sky, camPos) {
    const gl = this.gl;
    const u = this.skyU;
    gl.useProgram(this.sky);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.uniformMatrix4fv(u.uInvViewProj, false, this.invViewProj);
    gl.uniform3fv(u.uCamPos, camPos);
    gl.uniform3fv(u.uTop, sky.top);
    gl.uniform3fv(u.uHorizon, sky.horizon);
    gl.uniform3fv(u.uSunDir, sky.sunDir);
    gl.uniform3fv(u.uSun, sky.sun);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }

  drawTerrain(camPos, fogColor, waterPass, alpha) {
    const gl = this.gl;
    const u = this.terrainU;
    gl.useProgram(this.terrain);
    gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
    gl.uniform3fv(u.uFogColor, fogColor);
    gl.uniform3fv(u.uCamPos, camPos);
    gl.uniform1f(u.uFogNear, 70);
    gl.uniform1f(u.uFogFar, 190);
    gl.uniform1f(u.uAlpha, alpha);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(u.uTex, 0);
    for (const entry of this.chunks.values()) {
      const mesh = waterPass ? entry.water : entry.solid;
      if (!mesh.count) continue;
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }

  drawSolid(mesh, model, color) {
    const gl = this.gl;
    gl.bindVertexArray(mesh.vao);
    gl.uniformMatrix4fv(this.solidU.uModel, false, model);
    gl.uniform4fv(this.solidU.uColor, color);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  /** Everything not made of world blocks: crystal, shards, clouds, particles, selection box. */
  drawEntities(game, camPos, fogColor) {
    const gl = this.gl;
    const u = this.solidU;
    const t = game.animTime;
    gl.useProgram(this.solid);
    gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
    gl.uniform3fv(u.uFogColor, fogColor);
    gl.uniform3fv(u.uCamPos, camPos);
    gl.uniform1f(u.uFogNear, 90);
    gl.uniform1f(u.uFogFar, 240);
    gl.disable(gl.CULL_FACE);

    // Clouds first: pale slabs that fog into the horizon.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    modelMatrix(this.model, 0, 0, 0, 1, 0);
    this.drawSolid(this.clouds, this.model, [1, 1, 1, 0.72]);
    gl.depthMask(true);

    // The Sky Crystal: sealed and grey until the five shards are in, then amber and haloed.
    const c = game.crystal;
    const sealed = game.shardsCollected() < 5;
    const bob = Math.sin(t * 1.1) * 0.35;
    modelMatrix(this.model, c.x, c.y + bob, c.z, 2.0, t * 0.45);
    this.drawSolid(this.gem, this.model, sealed ? [0.72, 0.78, 0.86, 1] : [1.55, 1.12, 0.46, 1]);

    if (!sealed) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      modelMatrix(this.model, c.x, c.y + bob, c.z, 3.0 + Math.sin(t * 2.4) * 0.16, -t * 0.25);
      this.drawSolid(this.gem, this.model, [1, 0.58, 0.16, 0.2]);
      modelMatrix(this.model, c.x, c.y + bob - 1.3, c.z, 1, t * 0.9);
      this.drawSolid(this.ring, this.model, [1, 0.72, 0.3, 0.45]);
      gl.depthMask(true);
    }

    // Shards: small spinning gems, each a little above its resting place.
    for (const shard of game.shards) {
      if (shard.collected) continue;
      const rise = Math.sin(t * 2 + shard.phase) * 0.22;
      modelMatrix(this.model, shard.x, shard.y + 0.3 + rise, shard.z, 0.6, t * 1.7 + shard.phase);
      this.drawSolid(this.gem, this.model, [1.35, 0.98, 0.36, 1]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      modelMatrix(this.model, shard.x, shard.y + 0.3 + rise, shard.z, 0.95, -t * 1.1 + shard.phase);
      this.drawSolid(this.gem, this.model, [1, 0.72, 0.24, 0.4]);
      gl.depthMask(true);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    // Debris from mining, placing and growing: short-lived bright cube bits.
    if (game.particles.length) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (const p of game.particles) {
        modelMatrix(this.model, p.x, p.y, p.z, p.size, p.spin);
        this.drawSolid(this.particleCube, this.model, [p.color[0], p.color[1], p.color[2], 1]);
      }
    }

    // The block under the crosshair, boxed in white.
    if (game.target) {
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(this.line);
      gl.uniformMatrix4fv(this.lineU.uViewProj, false, this.viewProj);
      modelMatrix(this.model, game.target.x - 0.004, game.target.y - 0.004, game.target.z - 0.004, 1.008, 0);
      gl.uniformMatrix4fv(this.lineU.uModel, false, this.model);
      gl.uniform4fv(this.lineU.uColor, [1, 1, 1, 0.85]);
      gl.bindVertexArray(this.lines.vao);
      gl.drawArrays(gl.LINES, 0, this.lines.count);
      gl.bindVertexArray(null);
      gl.useProgram(this.solid);
    }
    gl.enable(gl.CULL_FACE);
  }

  /** Draw one whole frame of the game. */
  render(game) {
    const gl = this.gl;
    this.resize();
    const cam = game.camera();
    this.setCamera(cam.eye, cam.yaw, cam.pitch, cam.fov);
    const fog = game.sky.horizon;
    gl.clearColor(fog[0], fog[1], fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawSky(game.sky, cam.eye);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    this.drawTerrain(cam.eye, fog, false, 1);
    this.drawEntities(game, cam.eye, fog);

    // Water last: translucent, and it leaves the depth buffer alone.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.drawTerrain(cam.eye, fog, true, 0.76);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  }
}
