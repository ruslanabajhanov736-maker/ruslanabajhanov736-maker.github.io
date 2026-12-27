(() => {
  const orbit = document.querySelector('.orbit');
  if (!orbit) return;
  const canvas = orbit.querySelector('canvas');
  const sequence = document.querySelector('.studio-sequence');
  const scene = document.querySelector('.studio-scene');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 700px)');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true });

  // One continuous strip of rounded, twisted fins. Vertices are shared at each seam.
  function createRing() {
    const rows = 72 * 12;
    const columns = 48;
    const vertices = new Float32Array(rows * columns * 6);
    const indices = new Uint16Array(rows * columns * 6);
    const turn = 2 * Math.PI;
    const index = (i, j) => ((i + rows) % rows) * columns + (j + columns) % columns;
    for (let i = 0; i < rows; i++) {
      const angle = turn * i / rows;
      const twist = angle * .75;
      const groove = (.5 + .5 * Math.cos(72 * angle)) ** 3;
      for (let j = 0; j < columns; j++) {
        const at = index(i, j) * 6;
        const phi = turn * j / columns;
        const radius = (.294 - groove * .047) * (1 - .101 * Math.cos(4 * (phi - twist)));
        const distance = .59 + Math.cos(phi) * radius;
        vertices[at] = distance * Math.cos(angle);
        vertices[at + 1] = distance * Math.sin(angle);
        vertices[at + 2] = radius * Math.sin(phi) + .064 * Math.sin(angle * 3);
        indices.set([index(i, j), index(i + 1, j), index(i, j + 1),
          index(i, j + 1), index(i + 1, j), index(i + 1, j + 1)], at);
      }
    }

    // Central differences give continuous normals across both periodic directions.
    function tangent(a, b) {
      return [0, 1, 2].map(axis => vertices[a * 6 + axis] - vertices[b * 6 + axis]);
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < columns; j++) {
        const [x, y, z] = tangent(index(i + 1, j), index(i - 1, j));
        const [u, v, w] = tangent(index(i, j + 1), index(i, j - 1));
        vertices.set([y*w - z*v, z*u - x*w, x*v - y*u], index(i, j) * 6 + 3);
      }
    }
    return { vertices, indices };
  }

  function renderer() {
    const program = gl.createProgram();
    function attach(type, code) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return false;
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
      return true;
    }
    const vertex = attach(gl.VERTEX_SHADER, `
      attribute vec3 position, normal;
      uniform vec3 angle;
      varying vec3 n, p;
      varying float ao;
      mat2 rotate(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }
      vec3 orient(vec3 v) {
        v.xy = rotate(angle.z) * v.xy;
        v.xz = rotate(angle.x) * v.xz;
        v.yz = rotate(angle.y) * v.yz;
        return v;
      }
      void main() {
        p = orient(position);
        n = orient(normalize(normal));
        ao = smoothstep(.26, .67, length(position.xy));
        gl_Position = vec4(p.xy, -p.z * .7, 1. - p.z * .18);
      }
    `);
    const fragment = attach(gl.FRAGMENT_SHADER, `
      precision mediump float;
      varying vec3 n, p;
      varying float ao;
      uniform float dark;
      void main() {
        vec3 N = normalize(n);
        vec3 view = normalize(vec3(0.,0.,5.55) - p);
        vec3 r = reflect(-view, N);
        float sky = .5 + .5 * r.y;
        float falloff = pow(1. - clamp(dot(view,N),0.,1.), 3.);
        vec3 pigment = mix(vec3(.045,.175,.99), vec3(.38,.47,.68), dark);
        vec3 color = pigment * (.16 + .94 * sky * sky + .22 * N.z);
        color += vec3(.09,.13,.23) * smoothstep(.2,.8,r.x);
        float softbox = 1. - smoothstep(.03,.16,abs(r.y - .37*r.x - .56));
        float strip = 1. - smoothstep(.02,.095,abs(r.x + .26*r.y + .68));
        float edge = 1. - smoothstep(.0,.055,abs(r.y + .78));
        color += vec3(.88,.94,1.) * (softbox * (.63 + .46*r.z) + strip * .62 + edge * .41);
        color = mix(color, vec3(.84,.9,1.), falloff * .88);
        gl_FragColor = vec4(color * (.48 + .52*ao),1.);
      }
    `);
    if (!vertex || !fragment) return;
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    const { vertices, indices } = createRing();
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    for (const [name, offset] of [['position', 0], ['normal', 12]]) {
      const attr = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(attr, 3, gl.FLOAT, false, 24, offset);
    }
    const angle = gl.getUniformLocation(program, 'angle');
    const dark = gl.getUniformLocation(program, 'dark');
    return (x, y, z, progress) => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform3f(angle, x, y, z);
      gl.uniform1f(dark, progress);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    };
  }

  let draw = gl && renderer();
  let pointerX = 0, pointerY = 0, yaw = 0, pitch = 0;
  let visible = false, frame = 0;
  let distance = 0, travel = 0, lastAmount = -1;
  function requestFrame() {
    if (visible && !frame) frame = requestAnimationFrame(render);
  }
  function measure() {
    lastAmount = -1;
    if (motion.matches && scene) {
      scene.style.removeProperty('--shift');
      scene.style.removeProperty('--lift');
    }
    const size = Math.min(1152, Math.ceil(orbit.offsetWidth * Math.min(devicePixelRatio, 2) * (scene ? 2 : 1)));
    canvas.width = canvas.height = size;
    if (scene) {
      travel = scene.offsetHeight;
      distance = travel - orbit.offsetTop;
    }
    requestFrame();
  }
  function render(now) {
    frame = 0;
    const still = motion.matches;
    const time = still ? 0 : now * .001;
    const amount = scene && !still ? Math.min(1, Math.max(0, scrollY / travel)) : 0;
    const progress = amount * amount * (3 - 2 * amount);
    yaw += (pointerX - yaw) * .075;
    pitch += (pointerY - pitch) * .075;
    if (scene && progress !== lastAmount) {
      lastAmount = progress;
      // Move through the gap between the actions before expanding into the dark section.
      const target = narrow.matches ? Math.max(84, innerWidth * .225) : innerWidth * .22;
      const sweep = progress ** 4;
      const x = narrow.matches ? 0 : -innerWidth * .25 * sweep;
      const y = (distance + target) * progress;
      const scale = 1 + sweep * (narrow.matches ? .32 : innerWidth * .42 / orbit.offsetWidth - 1);
      orbit.style.transform = `translate(-50%, -50%) translate3d(${x}px, ${y}px, 0) scale(${scale})`;
      scene.style.setProperty('--retreat', (progress * 24) + 'vw');
    }
    if (scene && !still && progress < 1 && (Math.abs(pointerX-yaw) + Math.abs(pointerY-pitch)) > .0001) {
      scene.style.setProperty('--shift', (yaw * 1.3) + 'vw');
      scene.style.setProperty('--lift', (pitch * 1.6) + 'vh');
    }
    if (draw) {
      draw(.52 + (still ? 0 : yaw * .64) + progress * 2.95 + .13 * Math.sin(time * .65),
           -.41 + (still ? 0 : pitch * .58) + progress * .87, .27 + time * .24 + progress * 2, progress);
      orbit.classList.add('rendered');
      if (!still) requestFrame();
    }
  }

  window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || motion.matches) return;
    pointerX = event.clientX / innerWidth - .5;
    pointerY = event.clientY / innerHeight - .5;
    requestFrame();
  }, { passive: true });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    draw = null;
    orbit.classList.remove('rendered');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    draw = renderer();
    requestFrame();
  });
  if (sequence) {
    window.addEventListener('scroll', requestFrame, { passive: true });
    new IntersectionObserver(([entry]) => {
      entry.target.classList.toggle('past', !entry.isIntersecting);
    }).observe(scene.parentElement);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) requestFrame();
  }).observe(sequence || orbit);
  motion.addEventListener('change', measure);
  window.addEventListener('resize', measure);
  measure();
})();
