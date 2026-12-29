// 3D money for the send card. The money on the table adds up to the typed amount:
// 100 × 1,000,000 toman = one 100,000,000 pack, 1,000 packs = the limit.
(() => {
  const T = THREE,
    NOTE_W = 0.455,
    PACK_H = 0.115,
    PACK_VALUE = 1e8,
    MAX_PACKS = 1000;
  const FACES = [1000000, 500000, 200000, 100000, 50000, 10000, 5000, 2000, 1000, 500]; // toman, row order in the atlas
  const NONE = FACES.map(() => 0),
    sum = (a) => a.reduce((x, y) => x + y, 0);
  const MAX_BILLS = 1400,
    rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // amount -> the notes and packs that make it up
  function breakdown(v) {
    v = Math.min(v, PACK_VALUE * MAX_PACKS);
    if (v <= 0) return { packs: 0, notes: NONE };
    const packs = Math.floor(v / PACK_VALUE);
    let r = v % PACK_VALUE;
    if (packs >= 10) return { packs, notes: NONE }; // loose change is invisible at that zoom
    const notes = FACES.map((f) => {
      const n = Math.floor(r / f);
      r %= f;
      return n;
    });
    if (!packs && !sum(notes)) notes[FACES.length - 1] = 1; // under the smallest note: still show money
    return { packs, notes };
  }
  function layout(packs) {
    return packs <= 12 ? [1, 1] : packs <= 40 ? [1, 2] : packs <= 200 ? [2, 4] : [4, 7];
  }

  function create(canvas, scans, opts) {
    const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    renderer.setClearColor(0xffffff, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const scene = new T.Scene(),
      cam = new T.PerspectiveCamera(20, 2, 0.1, 2000);
    const sky = new T.HemisphereLight(0xffffff, 0xece8e2, 1.95);
    scene.add(sky);
    const sun = new T.DirectionalLight(0xffffff, 1.7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.012;
    sun.shadow.radius = 5;
    scene.add(sun, sun.target);
    const floor = new T.Mesh(
      new T.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2),
      new T.ShadowMaterial({ opacity: 0.17 }),
    );
    floor.receiveShadow = true;
    scene.add(floor);

    // ---------- textures ----------
    const aniso = renderer.capabilities.getMaxAnisotropy();
    const tex = (w, h, paint) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      paint(c.getContext("2d"));
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = aniso;
      return t;
    };
    const atlas = tex(1536, 350 * FACES.length, (g) =>
      FACES.forEach((f, r) =>
        ["f", "b"].forEach((side, c) => g.drawImage(scans[f + side], c * 768, r * 350, 768, 350)),
      ),
    );
    const packTex = tex(1024, 1280, (g) => {
      g.drawImage(scans["1000000f"], 0, 0, 1024, 484);
      g.drawImage(scans["1000000b"], 0, 780, 1024, 484);
      // long edge (y 500-620) and short edge (y 640-760): the cut edges of a hundred notes
      for (const y0 of [500, 640]) {
        g.fillStyle = "#f7ece6";
        g.fillRect(0, y0, 1024, 120);
        for (let y = 0; y < 120; y += 3) {
          g.fillStyle = ["#cfaaa4", "#fbf0ea", "#e6c8be", "#fffaf6"][(rnd() * 4) | 0];
          g.globalAlpha = rnd(0.35, 0.8);
          g.fillRect(0, y0 + y, 1024, rnd(1, 2.4));
        }
        g.globalAlpha = 1;
      }
      const x = 430,
        w = 164; // paper band, wraps over the long edges
      for (const [y, h] of [
        [0, 484],
        [500, 120],
        [780, 484],
      ]) {
        g.fillStyle = "#fffdf6";
        g.fillRect(x, y, w, h);
        g.fillStyle = "#2b4fa3";
        g.fillRect(x + 8, y, 20, h);
        g.fillRect(x + w - 28, y, 20, h);
        g.fillStyle = "rgba(60,25,30,.28)";
        g.fillRect(x - 3, y, 3, h);
        g.fillRect(x + w, y, 3, h);
      }
      g.save();
      g.translate(x + w / 2, 242);
      g.rotate(-Math.PI / 2);
      g.fillStyle = "#22418a";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.direction = "rtl";
      g.font = "800 54px Vazirmatn, Tahoma, sans-serif";
      g.fillText("۱۰۰ میلیون تومان", 0, 4);
      g.restore();
    });

    // ---------- bills: one bending sheet, instanced ----------
    const sheet = new T.PlaneGeometry(1, NOTE_W, 18, 6).rotateX(-Math.PI / 2);
    const bend = new T.InstancedBufferAttribute(new Float32Array(MAX_BILLS * 4), 4).setUsage(T.DynamicDrawUsage); // curl, axis, face, ripple
    sheet.setAttribute("aB", bend);
    // isometric curl: the sheet rolls along an axis without stretching, as paper does
    const BEND = `attribute vec4 aB;
    vec3 bendPos(vec3 p, out vec3 n){
      vec2 d=vec2(cos(aB.y),sin(aB.y)); float u=dot(p.xz,d), w=dot(p.xz,vec2(-d.y,d.x)), k=aB.x, t=k*u;
      float s=abs(k)<.002?u:sin(t)/k, h=abs(k)<.002?0.:(1.-cos(t))/k;
      h+=aB.w*sin(u*8.+w*3.); t+=aB.w*8.*cos(u*8.+w*3.);
      n=normalize(vec3(-d.x*sin(t),cos(t),-d.y*sin(t)));
      return vec3(d.x*s-d.y*w,h,d.y*s+d.x*w); }
    `;
    const billMat = new T.MeshLambertMaterial({ map: atlas, side: T.DoubleSide });
    billMat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vFace;\n" + BEND)
        .replace(
          "#include <beginnormal_vertex>",
          "vec3 objectNormal; vec3 bent=bendPos(position,objectNormal); vFace=aB.z;",
        )
        .replace("#include <begin_vertex>", "vec3 transformed=bent;")
        // offset shadows towards the light even when the sheet is back side up, or it shades itself
        .replace(
          "#include <shadowmap_vertex>",
          "if(inverseTransformDirection(transformedNormal,viewMatrix).y<0.) transformedNormal=-transformedNormal;\n#include <shadowmap_vertex>",
        );
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vFace;")
        .replace(
          "#include <map_fragment>",
          `vec2 q=clamp(vMapUv,.006,.994); float bk=gl_FrontFacing?0.:1.; if(bk>.5) q.x=1.-q.x;
        diffuseColor*=texture2D(map,vec2((bk+q.x)*.5,1.-(floor(vFace+.5)+1.-q.y)/${FACES.length}.));`,
        );
    };
    const billDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide });
    billDepth.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\n" + BEND)
        .replace("#include <begin_vertex>", "vec3 nn; vec3 transformed=bendPos(position,nn);");
    };
    const packDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    const castBelow = [billDepth, packDepth].map((m, i) => {
      const u = { value: 1 },
        prev = m.onBeforeCompile;
      m.onBeforeCompile = (s) => {
        prev(s);
        s.uniforms.maxY = u;
        s.vertexShader = s.vertexShader
          .replace("#include <common>", "#include <common>\nvarying float vY;")
          .replace(
            "#include <project_vertex>",
            "#include <project_vertex>\nvY=(modelMatrix*instanceMatrix*vec4(transformed,1.)).y;",
          );
        s.fragmentShader = s.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying float vY; uniform float maxY;")
          .replace("void main() {", "void main() { if(vY>maxY) discard;");
      };
      m.customProgramCacheKey = () => "cast" + i;
      return u;
    });
    const billMesh = new T.InstancedMesh(sheet, billMat, MAX_BILLS);
    billMesh.customDepthMaterial = billDepth;

    // ---------- packs ----------
    const box = new T.BoxGeometry(1, PACK_H, NOTE_W),
      uv = box.attributes.uv;
    const cells = [
      [0, 640, 484, 120],
      [0, 640, 484, 120],
      [0, 0, 1024, 484],
      [0, 780, 1024, 484],
      [0, 500, 1024, 120],
      [0, 500, 1024, 120],
    ];
    for (let i = 0; i < 24; i++) {
      const [x, y, w, h] = cells[(i / 4) | 0];
      uv.setXY(i, (x + 1 + uv.getX(i) * (w - 2)) / 1024, 1 - (y + 1 + (1 - uv.getY(i)) * (h - 2)) / 1280);
    }
    const packMesh = new T.InstancedMesh(box, new T.MeshLambertMaterial({ map: packTex }), MAX_PACKS * 2);
    packMesh.customDepthMaterial = packDepth;
    for (const m of [billMesh, packMesh]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      scene.add(m);
    }
    for (let i = 0; i < MAX_PACKS * 2; i++) packMesh.setColorAt(i, new T.Color().setScalar(rnd(0.86, 1)));

    // ---------- state ----------
    let bills = [],
      packs = [],
      W = 560,
      H = 280,
      slot = { x: 95, y: 95, w: 124, h: 120 };
    let goal = null,
      raf = 0,
      last = 0,
      acc = 0,
      sendDone = null,
      debrisDebt = 0;
    const view = { S: 120, pitch: 1.05, az: 0.25, y: 0 },
      aim = { ...view };
    const v1 = new T.Vector3(),
      v2 = new T.Vector3(),
      v3 = new T.Vector3(),
      q1 = new T.Quaternion(),
      q2 = new T.Quaternion(),
      m4 = new T.Matrix4(),
      one = new T.Vector3(1, 1, 1),
      UP = new T.Vector3(0, 1, 0),
      OVER = new T.Quaternion(0, 0, 1, 0);
    const right = () => v3.set(Math.cos(view.az), 0, -Math.sin(view.az));
    const topOfView = () => view.y + (slot.y + 25) / view.S / Math.cos(view.pitch) + 0.1;

    function frameFor(np, nn) {
      // zoom so whatever is there fills the same slot
      const [nx, nz] = layout(np),
        high = Math.ceil(np / (nx * nz)) * PACK_H;
      const X = np ? nx * 1.02 : 1.04,
        Z = np ? nz * 0.47 : NOTE_W * (nn > 1 ? 1.5 : 1),
        Y = high + (nn ? 0.06 : 0);
      aim.pitch = np === 0 ? 1.02 : np === 1 ? 0.84 : np <= 12 ? 0.66 : 0.58;
      aim.az = np === 0 ? 0.2 : np <= 12 ? 0.3 : 0.36;
      const s = Math.sin(aim.az),
        c = Math.cos(aim.az);
      aim.S = Math.min(
        slot.w / (X * c + Z * s),
        slot.h / (Y * Math.cos(aim.pitch) + (X * s + Z * c) * Math.sin(aim.pitch)),
      );
      if (np > 1 && np <= 12) aim.S *= 0.86;
      aim.y = Y / 2;
    }
    function placeCamera() {
      const D = H / (2 * Math.tan((cam.fov * Math.PI) / 360) * view.S),
        cp = Math.cos(view.pitch);
      cam.position.set(Math.sin(view.az) * cp * D, view.y + Math.sin(view.pitch) * D, Math.cos(view.az) * cp * D);
      cam.near = D * 0.2;
      cam.far = D * 4;
      cam.aspect = W / H;
      cam.lookAt(0, view.y, 0);
      cam.setViewOffset(W, H, W / 2 - slot.x, H / 2 - slot.y, W, H);
      const r = Math.max(1.6, 190 / view.S),
        sc = sun.shadow.camera;
      sun.position.set(-0.52 * r * 3, r * 3 + view.y, 0.12 * r * 3);
      sun.target.position.set(r * 0.35, 0, 0);
      sc.left = sc.bottom = -r * 1.5;
      sc.right = sc.top = r * 1.5;
      sc.near = 0.1;
      sc.far = r * 8;
      sc.updateProjectionMatrix();
    }

    const newBill = (face, x, y, z) => ({
      face,
      p: new T.Vector3(x, y, z),
      v: new T.Vector3(),
      q: new T.Quaternion(),
      w: new T.Vector3(),
      wind: new T.Vector3(),
      windT: 0.5,
      k: rnd(-0.6, 0.6),
      kv: 0,
      ax: rnd(-0.5, 0.5),
      rest: rnd(0.12, 0.5),
      rip: rnd(0.002, 0.008),
      seed: rnd(99),
      mode: "fall",
      wait: 0,
      age: 0,
      slot: null,
      still: false,
    });
    const newPack = (i) => ({
      p: new T.Vector3(),
      v: new T.Vector3(),
      yaw: rnd(-0.035, 0.035),
      jx: rnd(-0.018, 0.018),
      jz: rnd(-0.012, 0.012),
      tilt: new T.Vector3(),
      tw: new T.Vector3(),
      mode: "drop",
      wait: 0,
      i,
      hit: false,
      flip: i > 0 && rnd() < 0.22,
    });

    function packSlot(i, n, out) {
      const [nx, nz] = layout(n),
        per = nx * nz,
        c = i % per;
      return out.set(
        ((c % nx) - (nx - 1) / 2) * 1.02,
        (Math.floor(i / per) + 0.5) * PACK_H,
        (Math.floor(c / nx) - (nz - 1) / 2) * 0.47,
      );
    }
    const restQ = (b, q) => {
      q.setFromAxisAngle(UP, b.slot.yaw);
      return b.flip ? q.multiply(OVER) : q;
    }; // some notes lie back side up
    function billSlots() {
      // resting pose of every loose note, bottom to top
      const live = bills.filter((b) => b.mode === "fall"),
        n = live.length,
        np = packs.length;
      const [nx, nz] = layout(np),
        base = np ? Math.ceil(np / (nx * nz)) * PACK_H : 0,
        gap = Math.min(0.022, 0.42 / Math.max(1, n));
      live
        .sort((a, b) => b.face - a.face)
        .forEach((b, i) => {
          if (!b.r) b.r = [rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)];
          const m = n === 1 ? 0 : 1,
            y = base + 0.008 + i * gap;
          const s = { x: b.r[0] * 0.1 * m, y, z: b.r[1] * 0.09 * m, yaw: b.r[2] * 0.24 * m };
          if (n > 1) {
            // every note in a pile takes the same curl about the same line on the table,
            // whatever way it is turned, so the sheets nest instead of cutting through each other
            b.rest = 0.16;
            b.ax = 0.12 + s.yaw;
            if (b.flip) {
              b.rest *= -1;
              b.ax *= -1;
            }
          }
          if (!b.slot || Math.abs(b.slot.y - y) > 1e-4 || b.slot.x !== s.x) b.still = false;
          b.slot = s;
        });
    }

    // ---------- events ----------
    function blow(b, vx, vy, vz, t) {
      b.mode = "loose";
      b.age = 0;
      b.still = false;
      b.wind.set(vx, vy, vz).divideScalar(view.S);
      b.windT = t;
      b.w.set(rnd(-5, 5), rnd(-3, 3), rnd(-5, 5));
    }

    function set(value, back) {
      // back: the money returns from the right, where a failed send took it
      const g = breakdown(value);
      goal = g;
      frameFor(g.packs, sum(g.notes));
      // the loose notes: swap faces that no longer belong, keep the ones that do
      const fresh = [],
        loose = bills.filter((b) => b.mode === "fall");
      FACES.forEach((_, f) => {
        const have = loose.filter((b) => b.face === f),
          d = g.notes[f] - have.length;
        if (d < 0)
          have.slice(d).forEach((b) => {
            if (!g.packs || packs.length) {
              // pulled out sideways, flat, not up through the notes lying on top of it
              blow(b, -rnd(700, 1000), rnd(120, 320), rnd(40, 200), 0.6);
              b.w.multiplyScalar(0.15);
              b.v.copy(b.wind).multiplyScalar(0.5);
              b.gone = true;
            } else b.crush = true;
          });
        for (let i = 0; i < d; i++) fresh.push(f);
      });
      const keep = Math.min(packs.length, g.packs),
        extra = packs.splice(g.packs);
      extra.reverse().forEach((p, k) => {
        p.mode = "fly";
        p.wait = (k / extra.length) * 0.5;
        leaving.push(p);
      });
      const add = g.packs - keep,
        dur = add <= 1 ? 0 : add <= 12 ? 0.13 * add : clamp(0.9 + add / 700, 1, 2.3);
      const y0 = Math.max(aim.y * 2, view.y) + (slot.y + 50) / aim.S / Math.cos(aim.pitch) + 0.4;
      for (let k = 0; k < add; k++) {
        const p = newPack(keep + k);
        packSlot(p.i, g.packs, p.p);
        p.p.y = y0;
        if (back) {
          p.p.addScaledVector(right(), (W - slot.x + 90) / aim.S);
          packSlot(p.i, g.packs, v1);
          p.p.y = v1.y + 70 / aim.S;
        }
        p.wait = 0.05 + (dur * k) / add;
        p.vmax = add > 40 ? 430 : 900;
        packs.push(p);
      }
      gust = back ? 0 : add ? (add === 1 ? 9 : add <= 12 ? 11 : clamp(190 + add * 0.75, 0, opts.debris) / add) : 0;
      const thrown = fresh.map((f) => {
        const b = newBill(f, rnd(-0.4, 0.35), 0, rnd(-0.3, 0.2));
        b.launch = true;
        b.back = back;
        b.flip = fresh.length > 2 && FACES[f] !== 100000 && rnd() < 0.35;
        bills.push(b);
        return b;
      });
      billSlots();
      // the note that lies lowest lands first, so none has to pass through another to reach its place
      thrown
        .sort((a, b) => a.slot.y - b.slot.y)
        .forEach((b, k) => {
          b.wait = (g.packs && add ? 0.3 + dur : 0.03) + (Math.min(1.5, fresh.length * 0.15) * k) / fresh.length; // far enough apart not to meet in the air
        });
      if (opts.still()) snap();
      wake();
    }
    let gust = 0;
    let leaving = [];

    function burst(p, n) {
      // a landing pack pushes air out from under it, and notes with it
      const [nx, nz] = layout(goal.packs);
      for (let i = 0; i < n && bills.length < MAX_BILLS - 1; i++) {
        const a = rnd() < 0.45 ? rnd(-1.1, 1.1) : rnd(Math.PI * 2),
          c = Math.cos(a),
          s = Math.sin(a),
          sp = 120 + rnd() * (goal.packs > 40 ? 1650 : goal.packs > 1 ? 1050 : 520);
        const b = newBill(0, c * nx * 0.5, rnd(0.03, 0.2), s * nz * 0.26);
        b.q.setFromEuler(new T.Euler(rnd(-1, 1) + (rnd() < 0.5 ? Math.PI : 0), rnd(6.28), rnd(-1, 1)));
        blow(b, c * sp * (c > 0 ? 1.15 : 0.6), rnd(20, goal.packs > 40 ? 520 : 300), s * sp * 0.4, rnd(0.35, 0.7));
        b.v.copy(b.wind).multiplyScalar(0.6);
        b.rest = rnd(0.4, 1.7);
        bills.push(b);
      }
    }
    function land(p) {
      p.hit = true;
      opts.onLand(goal.packs);
      for (const b of bills)
        if (b.crush) {
          b.crush = false;
          const a = rnd(6.28);
          blow(b, Math.cos(a) * 620, rnd(250, 900), Math.sin(a) * 300, rnd(0.3, 0.5));
          b.v.copy(b.wind).multiplyScalar(0.7);
        }
      debrisDebt += gust;
      const n = Math.floor(debrisDebt);
      debrisDebt -= n;
      burst(p, n);
    }
    function send() {
      const loose = bills.filter((b) => b.mode === "fall").sort((a, b) => b.slot.y - a.slot.y), // top note leaves first
        n = loose.length + packs.length,
        dur = clamp(0.25 + n / 450, 0.3, 1.35);
      loose.forEach((b, i) => {
        b.mode = "sent";
        b.wait = (dur * i) / n;
        b.still = false;
      });
      packs
        .slice()
        .reverse()
        .forEach((p, i) => {
          p.mode = "fly";
          p.wait = (dur * (loose.length + i)) / n;
          leaving.push(p);
        });
      packs = [];
      goal = breakdown(0);
      return new Promise((r) => {
        sendDone = r;
        if (opts.still()) snap();
        wake();
      });
    }
    function snap() {
      // reduced motion: no flight, just the result
      leaving = [];
      bills = bills.filter((b) => b.mode === "fall");
      billSlots();
      bills.forEach((b) => {
        b.p.set(b.slot.x, b.slot.y, b.slot.z);
        restQ(b, b.q);
        b.k = b.rest;
        b.wait = 0;
        b.launch = false;
        b.still = true;
      });
      packs.forEach((p) => {
        packSlot(p.i, packs.length, p.p);
        p.p.x += p.jx;
        p.p.z += p.jz;
        p.mode = "rest";
        p.wait = 0;
      });
      Object.assign(view, aim);
    }

    // ---------- physics (fixed step) ----------
    const G = 1500,
      VT = 250; // px/s², px/s: gravity and a note's terminal speed, in screen space so every zoom feels alike
    function stepBill(b, dt) {
      if (b.wait > 0) {
        b.wait -= dt;
        return true;
      }
      if (b.launch) {
        b.launch = false;
        b.p.y = topOfView();
        b.q.setFromEuler(new T.Euler(rnd(-0.5, 0.5), rnd(-0.6, 0.6), rnd(-0.7, 0.7)));
        if (b.flip) b.q.multiply(OVER);
        b.v.set(rnd(-60, 60) / view.S, -380 / view.S, 0);
        b.w.set(rnd(-1.5, 1.5), rnd(-1, 1), rnd(-1.5, 1.5));
        if (b.back) {
          right();
          b.p.set(b.slot.x, b.slot.y + rnd(70, 120) / view.S, b.slot.z).addScaledVector(v3, (W - slot.x + 40) / view.S);
          b.wind.copy(v3).multiplyScalar(-rnd(1300, 1700) / view.S);
          b.windT = 0.42;
          b.v.copy(b.wind);
          // comes in nearly flat and barely turning, so it slides onto the pile instead of slicing it
          restQ(b, b.q).multiply(q1.setFromEuler(new T.Euler(rnd(-0.25, 0.25), 0, rnd(-0.3, 0.3))));
          b.w.multiplyScalar(0.3);
        }
      }
      if (b.still) return false;
      const S = view.S,
        g = G / S,
        kn = (G * S) / (VT * VT);
      b.age += dt;
      const falling = b.mode === "fall",
        floorY = falling ? b.slot.y : 0.01;
      if (b.mode === "sent") {
        right();
        b.wind.copy(v3).multiplyScalar(1500 / S);
        b.wind.y = (b.age < 0.25 ? 620 : 120) / S;
      } else b.wind.multiplyScalar(Math.exp(-dt / b.windT));
      // flat plate in moving air: the broad face catches it, the edge slips through
      const n = v1.set(0, 1, 0).applyQuaternion(b.q),
        rel = v2.copy(b.v).sub(b.wind),
        sp = rel.length(),
        vn = rel.dot(n);
      const h = b.p.y - floorY,
        cushion = falling ? 1 + 2.2 * Math.exp((-h * S) / 26) : 1;
      b.v.addScaledVector(n, -clamp(kn * cushion * sp * dt, 0, 0.9) * vn);
      rel.addScaledVector(n, -vn);
      const vt = rel.length();
      b.v.addScaledVector(rel, -clamp(kn * 0.07 * sp * dt, 0, 0.5));
      b.v.y -= g * dt;
      // lift acts ahead of centre, which is what tips a falling note into its swoop
      if (vt > 1e-5)
        b.w.addScaledVector(rel.divideScalar(vt).cross(n), -clamp((26 * vn * vt * S * S) / (VT * VT), -90, 90) * dt);
      let damp = 1.7;
      if (falling) {
        const near = clamp(1 - (h * S - 14) / 105, 0, 1),
          k = near * near * 95 + 3;
        b.v.x += ((b.slot.x - b.p.x) * k - b.v.x * near * 9) * dt;
        b.v.z += ((b.slot.z - b.p.z) * k - b.v.z * near * 9) * dt;
        restQ(b, q1);
        q2.copy(b.q).invert();
        q1.multiply(q2);
        if (q1.w < 0) q1.set(-q1.x, -q1.y, -q1.z, -q1.w);
        const kr = near * near * 190 + 9;
        b.w.x += q1.x * kr * dt;
        b.w.y += q1.y * kr * dt;
        b.w.z += q1.z * kr * dt;
        damp += near * 12;
      }
      b.w.multiplyScalar(Math.exp(-damp * dt)).clampLength(0, 15);
      b.p.addScaledVector(b.v, dt);
      const wl = b.w.length();
      if (wl > 1e-6) b.q.premultiply(q1.setFromAxisAngle(v2.copy(b.w).divideScalar(wl), wl * dt)).normalize();
      // contact: the lowest edge rests on the table
      const lx = Math.abs(v2.set(0.5, 0, 0).applyQuaternion(b.q).y),
        lz = Math.abs(v2.set(0, 0, NOTE_W / 2).applyQuaternion(b.q).y);
      const lo = floorY + (falling ? 0.5 : 0.8) * (lx + lz) + Math.max(0, b.flip ? b.k : -b.k) * 0.1;
      let ground = false;
      if (b.p.y <= lo && b.mode !== "sent") {
        ground = true;
        b.p.y = falling ? b.p.y + (lo - b.p.y) * 0.35 : lo;
        if (b.v.y < 0) b.v.y *= falling ? 0.5 : -0.12;
        if (!falling) {
          // slides forward and drains out of the card
          b.v.z += (175 / S - b.v.z) * 2.2 * dt;
          b.v.x *= Math.exp(-2.4 * dt);
          v2.set(0, n.y < 0 ? -1 : 1, 0);
          b.w.addScaledVector(v1.cross(v2), 34 * dt);
          b.w.multiplyScalar(Math.exp(-5 * dt));
        }
      }
      // bending: a damped spring loaded by the air on the face
      const load = clamp((-vn * S) / VT, -2, 2) * 1.9,
        want = ground || (falling && h * S < 5) ? b.rest : load + 0.35 * Math.sin(b.age * 9 + b.seed);
      b.kv += ((want - b.k) * 260 - b.kv * 17) * dt;
      b.k = clamp(b.k + b.kv * dt, -3.2, 3.2);
      if (falling && Math.abs(h) * S < 1.2 && b.v.length() * S < 5 && b.w.length() < 0.05 && Math.abs(b.kv) < 0.05) {
        b.still = true;
        b.p.set(b.slot.x, b.slot.y, b.slot.z);
        b.v.set(0, 0, 0);
        b.w.set(0, 0, 0);
      }
      return true;
    }
    function stepPack(p, dt) {
      if (p.wait > 0) {
        p.wait -= dt;
        return true;
      }
      const S = view.S;
      if (p.mode === "fly") {
        p.t = (p.t || 0) + dt;
        right();
        const lift = p.t < 0.22 ? 900 : -240;
        if (p.t === dt) p.tw.set(rnd(-1.6, 1.6), rnd(-2, 2), rnd(-2.6, 0.4));
        p.v.addScaledVector(v3, (2300 / S) * dt);
        p.v.y += (lift / S) * dt;
        p.v.z += (rnd(-260, 200) / S) * dt;
        p.p.addScaledVector(p.v, dt);
        p.tilt.addScaledVector(p.tw, dt);
        return true;
      }
      packSlot(p.i, packs.length, v2);
      v2.x += p.jx;
      v2.z += p.jz;
      const e = 1 - Math.exp(-11 * dt);
      p.p.x += (v2.x - p.p.x) * e;
      p.p.z += (v2.z - p.p.z) * e;
      if (p.mode === "drop") {
        p.v.y = Math.max(p.v.y - (2100 / S) * dt, -p.vmax / S);
        p.p.y += p.v.y * dt;
        if (p.p.y <= v2.y) {
          p.p.y = v2.y;
          if (!p.hit) land(p);
          p.v.y *= -0.13;
          if (Math.abs(p.v.y) * S < 26) {
            p.mode = "rest";
            p.v.y = 0;
          }
        }
        return true;
      }
      p.p.y += (v2.y - p.p.y) * e;
      return Math.abs(v2.x - p.p.x) + Math.abs(v2.y - p.p.y) + Math.abs(v2.z - p.p.z) > 0.0008;
    }
    const px = (v, out) => {
      out.copy(v).project(cam);
      out.x = ((out.x + 1) * W) / 2;
      out.y = ((1 - out.y) * H) / 2;
      return out;
    };
    function step(dt) {
      let busy = false;
      const e = 1 - Math.exp(-6.5 * dt);
      for (const k in aim) {
        const d = aim[k] - view[k];
        view[k] += d * e;
        if (Math.abs(d) > Math.abs(aim[k]) * 0.0008 + 1e-5) busy = true;
      }
      for (const p of packs) if (stepPack(p, dt)) busy = true;
      for (const p of leaving) {
        stepPack(p, dt);
        busy = true;
      }
      for (const b of bills) if (stepBill(b, dt)) busy = true;
      return busy;
    }
    function cull() {
      const out = v2;
      leaving = leaving.filter((p) => p.wait > 0 || (px(p.p, out).x < W + view.S && p.t < 4));
      bills = bills.filter((b) => {
        if (b.mode === "fall" || b.wait > 0) return true;
        px(b.p, out);
        const m = view.S;
        return b.age < 7 && out.x > -m && out.x < W + m && out.y < H + m && (!b.gone || out.y > -m);
      });
      if (sendDone && !leaving.length && !bills.some((b) => b.mode === "sent")) {
        const f = sendDone;
        sendDone = null;
        f();
      }
    }
    function draw() {
      placeCamera();
      let n = 0;
      castBelow[0].value = (packs.length < 10 ? aim.y * 2 : 0) + 34 / view.S;
      let top = 0;
      for (const p of packs) if (p.hit || p.mode === "rest") top = Math.max(top, p.p.y);
      for (const p of leaving) if (p.wait > 0) top = Math.max(top, p.p.y);
      castBelow[1].value = top + PACK_H;
      for (const b of bills) {
        if (b.launch) continue; // not thrown yet: a frame can land between physics steps
        billMesh.setMatrixAt(n, m4.compose(b.p, b.q, one));
        bend.setXYZW(n++, b.k, b.ax, b.face, b.rip);
      }
      billMesh.count = n;
      billMesh.instanceMatrix.needsUpdate = bend.needsUpdate = true;
      n = 0;
      const e = new T.Euler();
      for (const list of [packs, leaving])
        for (const p of list) {
          if (p.wait > 0 && p.mode === "drop") continue;
          q1.setFromEuler(e.set(p.tilt.x, p.yaw + p.tilt.y, p.tilt.z));
          if (p.flip) q1.multiply(OVER);
          packMesh.setMatrixAt(n++, m4.compose(p.p, q1, one));
        }
      packMesh.count = n;
      packMesh.instanceMatrix.needsUpdate = true;
      renderer.render(scene, cam);
    }
    const DT = 1 / 120;
    let slow = 0,
      ratio = Math.min(2, devicePixelRatio || 1);
    function pace(ms) {
      if (ms > 200) return;
      slow = Math.max(0, slow + (ms > 24 ? 1 : -0.5));
      if (slow > 24) {
        slow = 0;
        opts.debris *= 0.6;
        if (ratio > 1) {
          ratio = Math.max(1, ratio - 0.5);
          renderer.setPixelRatio(ratio);
          renderer.setSize(W, H, false);
        }
      }
    }
    function theme(dark) {
      floor.material.opacity = dark ? 0.5 : 0.17;
      sky.intensity = dark ? 1.55 : 1.95;
      sun.intensity = dark ? 1.4 : 1.7;
      wake();
    }
    canvas.addEventListener("webglcontextrestored", () => wake());
    function loop(ts) {
      if (last) pace(ts - last);
      acc += Math.min(0.05, last ? (ts - last) / 1000 : DT);
      last = ts;
      let busy = true;
      while (acc >= DT) {
        busy = step(DT);
        acc -= DT;
      }
      cull();
      draw();
      raf = busy || sendDone ? requestAnimationFrame(loop) : 0; // at rest: no frames, no battery
    }
    function wake() {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(loop);
      }
    }
    function resize(w, h, s) {
      W = w;
      H = h;
      slot = s;
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      const g = goal || breakdown(0);
      frameFor(g.packs, sum(g.notes));
      if (!raf) Object.assign(view, aim);
      wake();
    }
    return {
      set,
      send,
      resize,
      theme,
      stats: () => ({
        idle: !raf,
        packs: packs.length,
        notes: FACES.map((_, f) => bills.filter((b) => b.mode === "fall" && b.face === f).length),
        debris: bills.filter((b) => b.mode !== "fall").length,
      }),
    };
  }
  window.Money = { create, breakdown, FACES, PACK_VALUE, MAX: PACK_VALUE * MAX_PACKS };
})();
