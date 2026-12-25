/** A 360 degree picture, looked at from inside, with one shader and no library. */
const VS = "attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}";
const FS = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 look;uniform float zoom,shape;
void main(){vec3 d=normalize(vec3(v.x*shape,v.y,-zoom));float c=cos(look.y),s=sin(look.y);d=vec3(d.x,d.y*c-d.z*s,d.y*s+d.z*c);
c=cos(look.x);s=sin(look.x);d=vec3(d.x*c-d.z*s,d.y,d.x*s+d.z*c);
gl_FragColor=texture2D(t,vec2(atan(d.x,-d.z)/6.2831853+.5,acos(clamp(d.y,-1.,1.))/3.1415927));}`;

export class Sphere {
  private gl: WebGLRenderingContext;
  private at: Record<string, WebGLUniformLocation | null> = {};
  yaw = 0; pitch = 0; zoom = 1.2;
  private frame = 0;
  constructor(private canvas: HTMLCanvasElement, picture: ImageBitmap) {
    const gl = (this.gl = canvas.getContext("webgl", { antialias: false, preserveDrawingBuffer: true })!);
    if (!gl) throw new Error("no WebGL");
    const p = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, code); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader"); gl.attachShader(p, s); }
    gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, "p");
    const loc = gl.getAttribLocation(p, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const u of ["look", "zoom", "shape"]) this.at[u] = gl.getUniformLocation(p, u);
    // A power of two repeats, so there is no seam behind you.
    const w = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 2 ** Math.round(Math.log2(Math.min(8192, picture.width))));
    const c = document.createElement("canvas"); c.width = w; c.height = w / 2; c.getContext("2d")!.drawImage(picture, 0, 0, w, w / 2);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.draw();
  }
  turn(dx: number, dy: number): void { const k = 2 / this.canvas.clientHeight / this.zoom; this.yaw -= dx * k; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + dy * k)); this.draw(); }
  closer(f: number): void { this.zoom = Math.max(0.5, Math.min(5, this.zoom * f)); this.draw(); }
  draw(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const c = this.canvas, gl = this.gl, d = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d);
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(this.at.look!, this.yaw, this.pitch); gl.uniform1f(this.at.zoom!, this.zoom); gl.uniform1f(this.at.shape!, w / h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
  }
  end(): void { cancelAnimationFrame(this.frame); this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
