/* SILLAGE — RPG monde ouvert (prototype PAS)
   Monde ouvert explorable en 3D. Les combats reprennent le gameplay PAS :
   tracé des déplacements tour par tour avec le sillage (cercle virtuel qui
   rétrécit sur le pointeur à mesure que la distance est consommée), puis
   résolution simultanée des deux camps. */
(() => {
  "use strict";

  // ---------------------------------------------------------------- constantes
  const MONDE = 1200;                       // taille du monde (±600)
  const VILLAGE = { x: 0, z: 60, r: 34 };
  const CAMPS = [
    { nom: "Camp de bandits ★", x: 260, z: -200, danger: 1, nettoye: false },
    { nom: "Camp brigand ★★", x: -340, z: 140, danger: 2, nettoye: false },
    { nom: "Ruines du Colosse ★★★", x: 80, z: -460, danger: 3, nettoye: false },
  ];
  const TYPES = {
    rodeur:  { nom: "Rôdeur",  pv: 30,  cap: 42, degats: 6,  vitesse: 9,   aggro: 26, taille: 1.6, couleur: 0xf38ba8, xp: 22 },
    bandit:  { nom: "Bandit",  pv: 55,  cap: 46, degats: 10, vitesse: 9.5, aggro: 26, taille: 1.8, couleur: 0xfab387, xp: 38 },
    brigand: { nom: "Brigand", pv: 95,  cap: 40, degats: 14, vitesse: 8,   aggro: 28, taille: 2.2, couleur: 0xf9e2af, xp: 70 },
    colosse: { nom: "Colosse", pv: 240, cap: 34, degats: 24, vitesse: 6.5, aggro: 34, taille: 3.4, couleur: 0xcba6f7, xp: 220 },
  };
  const COMPOSITION_CAMPS = [
    [["rodeur", -18, -10], ["rodeur", 14, -16], ["bandit", 0, 8]],
    [["bandit", -16, -8], ["bandit", 16, -10], ["brigand", 0, 10]],
    [["colosse", 0, 0]],
  ];
  const DUREE_RESOLUTION = 3.2;
  const RAYON_COMBAT = 58;
  const STRIKE_RAYON = 9;

  // ---------------------------------------------------------------- état
  const state = {
    mode: "intro",            // intro | exploration | combat
    phase: null,              // planif | resolution
    combat: null,             // { camp, centre, entites, tour, stance }
    orbite: null,
    toucherSouris: false,
    aggroCooldown: {},
    nextId: 1,
  };
  const log = [];
  const logEl = document.getElementById("log");
  function journal(m) {
    log.push(m);
    if (log.length > 7) log.shift();
    logEl.innerHTML = log.map((l) => "› " + l).join("<br>");
  }
  let toastTimer = null;
  function toast(txt, ms = 2200) {
    const el = document.getElementById("toast");
    el.textContent = txt;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), ms);
  }

  // ---------------------------------------------------------------- scène
  const canvas = document.getElementById("scene");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0e14);
  scene.fog = new THREE.Fog(0x0b0e14, 260, 620);

  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 1400);
  const cam = { theta: Math.PI, phi: 0.95, dist: 34, cible: new THREE.Vector3(0, 0, 60) };
  function majCamera() {
    const t = cam.cible;
    camera.position.set(
      t.x + cam.dist * Math.sin(cam.phi) * Math.sin(cam.theta),
      Math.max(3, t.y + cam.dist * Math.cos(cam.phi)),
      t.z + cam.dist * Math.sin(cam.phi) * Math.cos(cam.theta)
    );
    camera.lookAt(t);
  }

  scene.add(new THREE.HemisphereLight(0x8fa3c7, 0x1a2b1a, 0.85));
  const solaire = new THREE.DirectionalLight(0xfff4e0, 0.9);
  solaire.position.set(-120, 180, 80);
  solaire.castShadow = true;
  solaire.shadow.mapSize.set(2048, 2048);
  solaire.shadow.camera.left = -400; solaire.shadow.camera.right = 400;
  solaire.shadow.camera.top = 400; solaire.shadow.camera.bottom = -400;
  solaire.shadow.camera.far = 900;
  scene.add(solaire);

  // ---------------------------------------------------------------- terrain
  function hauteur(x, z) {
    return 6 * Math.sin(x * 0.008) * Math.cos(z * 0.006)
         + 3.5 * Math.sin(x * 0.02 + 1.7) * Math.sin(z * 0.017 + 0.6)
         + 1.2 * Math.sin(x * 0.05 + 4.2) * Math.cos(z * 0.043 + 2.1);
  }
  const terrainGeo = new THREE.PlaneGeometry(MONDE, MONDE, 120, 120);
  terrainGeo.rotateX(-Math.PI / 2);
  {
    const pos = terrainGeo.attributes.position;
    const couleurs = new Float32Array(pos.count * 3);
    const c1 = new THREE.Color(0x2f5d3a), c2 = new THREE.Color(0x4a6b3a),
          c3 = new THREE.Color(0x6b6b52), c4 = new THREE.Color(0x8a8f98);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = hauteur(x, z);
      pos.setY(i, h);
      const c = h < 2 ? c1 : h < 6 ? c2 : h < 9 ? c3 : c4;
      couleurs[i * 3] = c.r; couleurs[i * 3 + 1] = c.g; couleurs[i * 3 + 2] = c.b;
    }
    terrainGeo.setAttribute("color", new THREE.BufferAttribute(couleurs, 3));
    terrainGeo.computeVertexNormals();
  }
  const terrain = new THREE.Mesh(terrainGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // ---------------------------------------------------------------- décor
  const decor = new THREE.Group();
  scene.add(decor);
  const rand = (a, b) => a + Math.random() * (b - a);
  function dansZoneVide(x, z, marge = 20) {
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE.r + marge) return false;
    for (const c of CAMPS) if (Math.hypot(x - c.x, z - c.z) < 40) return false;
    return true;
  }
  function arbre(x, z) {
    const g = new THREE.Group();
    const tronc = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 5, 6),
      new THREE.MeshLambertMaterial({ color: 0x5a4632 }));
    tronc.position.y = 2.5;
    const feuille = new THREE.Mesh(new THREE.ConeGeometry(3.2, 8, 7),
      new THREE.MeshLambertMaterial({ color: Math.random() < 0.5 ? 0x2e6b3e : 0x3e7a46 }));
    feuille.position.y = 8;
    tronc.castShadow = feuille.castShadow = true;
    g.add(tronc, feuille);
    g.position.set(x, hauteur(x, z), z);
    g.rotation.y = Math.random() * Math.PI * 2;
    decor.add(g);
  }
  function rocher(x, z) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(1.2, 3)),
      new THREE.MeshLambertMaterial({ color: 0x6f7480 }));
    m.position.set(x, hauteur(x, z) + 0.4, z);
    m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    m.castShadow = true;
    decor.add(m);
  }
  function cabane(x, z, teinte) {
    const g = new THREE.Group();
    const corps = new THREE.Mesh(new THREE.BoxGeometry(8, 5, 7),
      new THREE.MeshLambertMaterial({ color: teinte }));
    corps.position.y = 2.5;
    const toit = new THREE.Mesh(new THREE.ConeGeometry(6.5, 4, 4),
      new THREE.MeshLambertMaterial({ color: 0x7a4a30 }));
    toit.position.y = 7; toit.rotation.y = Math.PI / 4;
    corps.castShadow = toit.castShadow = true;
    g.add(corps, toit);
    g.position.set(x, hauteur(x, z), z);
    decor.add(g);
  }
  function feuDeCamp(x, z) {
    const g = new THREE.Group();
    const braise = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.2, 6),
      new THREE.MeshBasicMaterial({ color: 0xff8c42 }));
    braise.position.y = 1;
    const lumiere = new THREE.PointLight(0xff9c5a, 1.6, 40);
    lumiere.position.y = 3;
    g.add(braise, lumiere);
    g.position.set(x, hauteur(x, z), z);
    decor.add(g);
    return g;
  }
  function pilier(x, z) {
    const h = rand(4, 9);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, h, 8),
      new THREE.MeshLambertMaterial({ color: 0x9aa0b5 }));
    m.position.set(x, hauteur(x, z) + h / 2, z);
    m.rotation.z = rand(-0.12, 0.12);
    m.castShadow = true;
    decor.add(m);
  }

  // village
  const COULEURS_CABANE = [0x8a6a4a, 0x9a7a55, 0x7a5f45];
  [[-16, 12], [14, 14], [-20, -12], [18, -14], [0, -22]].forEach(([dx, dz], i) =>
    cabane(VILLAGE.x + dx, VILLAGE.z + dz, COULEURS_CABANE[i % 3]));
  feuDeCamp(VILLAGE.x, VILLAGE.z + 4);

  // camps + ruines
  CAMPS.forEach((camp, i) => {
    camp.feu = feuDeCamp(camp.x, camp.z);
    if (i === 2) {
      for (let a = 0; a < 8; a++) {
        const r = rand(14, 26), t = (a / 8) * Math.PI * 2;
        pilier(camp.x + Math.cos(t) * r, camp.z + Math.sin(t) * r);
      }
    } else {
      [[-10, -6], [10, -8]].forEach(([dx, dz]) => {
        const tente = new THREE.Mesh(new THREE.ConeGeometry(4, 5, 4),
          new THREE.MeshLambertMaterial({ color: 0x6e4f3a }));
        tente.position.set(camp.x + dx, hauteur(camp.x + dx, camp.z + dz) + 2.5, camp.z + dz);
        tente.castShadow = true;
        decor.add(tente);
      });
    }
  });

  for (let i = 0; i < 260; i++) {
    const x = rand(-560, 560), z = rand(-560, 560);
    if (dansZoneVide(x, z) && hauteur(x, z) < 9) arbre(x, z);
  }
  for (let i = 0; i < 90; i++) {
    const x = rand(-560, 560), z = rand(-560, 560);
    if (dansZoneVide(x, z)) rocher(x, z);
  }

  // coffres
  const coffres = [];
  [[120, 90], [-180, -260], [420, 240], [-420, -120], [300, 420], [-90, 380], [180, -300]].forEach(([x, z]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.5),
      new THREE.MeshLambertMaterial({ color: 0xc9a34e, emissive: 0x3a2c08 }));
    m.position.set(x, hauteur(x, z) + 0.7, z);
    m.castShadow = true;
    decor.add(m);
    coffres.push({ mesh: m, x, z, ouvert: false });
  });

  // soigneur (PNJ du village)
  const soigneur = new THREE.Group();
  {
    const corps = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 2.6, 10),
      new THREE.MeshLambertMaterial({ color: 0x89d4b4 }));
    corps.position.y = 1.3;
    const tete = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 12),
      new THREE.MeshLambertMaterial({ color: 0xf2e3c8 }));
    tete.position.y = 3.1;
    const halo = new THREE.PointLight(0x89d4b4, 1.2, 18);
    halo.position.y = 3.5;
    soigneur.add(corps, tete, halo);
    soigneur.position.set(VILLAGE.x + 6, hauteur(VILLAGE.x + 6, VILLAGE.z + 10), VILLAGE.z + 10);
    decor.add(soigneur);
  }

  // ---------------------------------------------------------------- entités
  function barrePV(taille) {
    const g = new THREE.Group();
    const fond = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x10141c }));
    fond.scale.set(taille * 1.3, 0.34, 1);
    const plein = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xf38ba8 }));
    plein.scale.set(taille * 1.3, 0.26, 1);
    plein.position.z = 0.01;
    g.add(fond, plein);
    g.userData.plein = plein;
    g.userData.largeur = taille * 1.3;
    return g;
  }
  function majBarre(barre, ratio) {
    const L = barre.userData.largeur;
    barre.userData.plein.scale.x = Math.max(0.01, ratio) * L;
    barre.userData.plein.position.x = -(1 - ratio) * L / 2;
  }

  const joueur = {
    id: 0, type: "joueur", nom: "Vous",
    pv: 100, pvMax: 100, sillage: 55, sillageMax: 55, degats: 12,
    niveau: 1, xp: 0, xpSuivant: 60,
    x: 0, z: 70, dir: 0, mesh: null, barre: null,
  };
  function xpSuivant(n) { return 60 + (n - 1) * 55; }
  joueur.xpSuivant = xpSuivant(1);

  {
    const g = new THREE.Group();
    const corps = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 2.4, 10),
      new THREE.MeshLambertMaterial({ color: 0x89b4fa }));
    corps.position.y = 1.2;
    const tete = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 12),
      new THREE.MeshLambertMaterial({ color: 0xf2e3c8 }));
    tete.position.y = 2.8;
    const lame = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.6, 0.4),
      new THREE.MeshLambertMaterial({ color: 0xdfe6f5, emissive: 0x223044 }));
    lame.position.set(0.85, 1.6, 0);
    corps.castShadow = true;
    g.add(corps, tete, lame);
    joueur.mesh = g;
    scene.add(g);
  }

  function creerEnnemi(type, camp, dx, dz) {
    const t = TYPES[type];
    const mesh = new THREE.Group();
    const corps = new THREE.Mesh(new THREE.ConeGeometry(t.taille * 0.55, t.taille * 2.2, 7),
      new THREE.MeshLambertMaterial({ color: t.couleur }));
    corps.position.y = t.taille * 1.1;
    corps.castShadow = true;
    const barre = barrePV(t.taille);
    barre.position.y = t.taille * 2.6;
    mesh.add(corps, barre);
    const x = camp.x + dx, z = camp.z + dz;
    mesh.position.set(x, hauteur(x, z), z);
    scene.add(mesh);
    return {
      id: state.nextId++, type: "ennemi", espece: type, nom: t.nom,
      pv: t.pv, pvMax: t.pv, cap: t.cap, degats: t.degats, vitesse: t.vitesse,
      aggro: t.aggro, xp: t.xp, taille: t.taille,
      camp, x, z, origine: { x, z }, angleOrbite: Math.random() * Math.PI * 2,
      mesh, barre, mort: false,
    };
  }
  CAMPS.forEach((camp, i) => {
    camp.ennemis = COMPOSITION_CAMPS[i].map(([type, dx, dz]) => creerEnnemi(type, camp, dx, dz));
  });

  // ---------------------------------------------------------------- UI
  const $ = (id) => document.getElementById(id);
  function majUI() {
    $("bar-pv").style.width = (100 * joueur.pv / joueur.pvMax) + "%";
    $("txt-pv").textContent = Math.ceil(joueur.pv) + "/" + joueur.pvMax;
    $("bar-sillage").style.width = (100 * joueur.sillage / joueur.sillageMax) + "%";
    $("txt-sillage").textContent = Math.ceil(joueur.sillage);
    $("bar-xp").style.width = (100 * joueur.xp / joueur.xpSuivant) + "%";
    $("txt-xp").textContent = joueur.niveau;
  }
  function zoneActuelle() {
    let meilleure = "Plaine de l'Aube", d = 90;
    for (const c of CAMPS) {
      const dd = Math.hypot(joueur.x - c.x, joueur.z - c.z);
      if (dd < d) { d = dd; meilleure = c.nettoye ? c.nom + " (nettoyé)" : c.nom; }
    }
    if (Math.hypot(joueur.x - VILLAGE.x, joueur.z - VILLAGE.z) < VILLAGE.r + 12) meilleure = "Bourg de Sillage";
    return meilleure;
  }
  function gagnerXP(n) {
    joueur.xp += n;
    journal("+" + n + " XP");
    while (joueur.xp >= joueur.xpSuivant) {
      joueur.xp -= joueur.xpSuivant;
      joueur.niveau++;
      joueur.xpSuivant = xpSuivant(joueur.niveau);
      joueur.pvMax += 15; joueur.pv = Math.min(joueur.pvMax, joueur.pv + 25);
      joueur.sillageMax += 4;
      joueur.degats += 2;
      toast("⭐ Niveau " + joueur.niveau + " — +PV, +sillage, +dégâts", 2800);
      journal("Niveau " + joueur.niveau + " atteint");
    }
    majUI();
  }
  function blesseJoueur(n, source) {
    joueur.pv = Math.max(0, joueur.pv - n);
    nombreFlottant("-" + n, joueur.mesh.position, "#f38ba8");
    journal(source + " vous inflige " + n + " dégâts");
    majUI();
    if (joueur.pv <= 0) mort();
  }
  function mort() {
    if (state.combat) {
      state.aggroCooldown[state.combat.camp.nom] = 8;
      quitterCombat(false);
    }
    state.mode = "fin";
    $("overlay-fin").classList.remove("hidden");
  }
  $("btn-reapparaitre").addEventListener("click", () => {
    joueur.pv = joueur.pvMax; joueur.sillage = joueur.sillageMax;
    joueur.x = VILLAGE.x; joueur.z = VILLAGE.z + 20;
    $("overlay-fin").classList.add("hidden");
    state.mode = "exploration";
    journal("Vous reprenez vos esprits au Bourg.");
    majUI();
  });

  // minimap
  const mm = $("minimap").getContext("2d");
  function dessinerMinimap() {
    const s = 150 / MONDE, c = 75;
    mm.fillStyle = "#0d1a12";
    mm.fillRect(0, 0, 150, 150);
    const pt = (x, z) => [c + x * s, c + z * s];
    mm.fillStyle = "#a6e3a1";
    let [vx, vz] = pt(VILLAGE.x, VILLAGE.z);
    mm.fillRect(vx - 3, vz - 3, 6, 6);
    for (const camp of CAMPS) {
      const [x, z] = pt(camp.x, camp.z);
      mm.fillStyle = camp.nettoye ? "#3f4a3f" : (camp.danger >= 3 ? "#cba6f7" : "#f38ba8");
      mm.beginPath(); mm.arc(x, z, camp.danger >= 3 ? 4.5 : 3.5, 0, 7); mm.fill();
    }
    mm.fillStyle = "#c9a34e";
    for (const cf of coffres) if (!cf.ouvert) {
      const [x, z] = pt(cf.x, cf.z);
      mm.fillRect(x - 1.5, z - 1.5, 3, 3);
    }
    const [px, pz] = pt(joueur.x, joueur.z);
    mm.strokeStyle = "#ffffff";
    mm.beginPath();
    mm.moveTo(px, pz);
    mm.lineTo(px + Math.sin(joueur.dir) * 7, pz + Math.cos(joueur.dir) * 7);
    mm.stroke();
    mm.fillStyle = "#ffffff";
    mm.beginPath(); mm.arc(px, pz, 2.6, 0, 7); mm.fill();
    if (state.mode === "combat" && state.combat) {
      const [cx, cz] = pt(state.combat.centre.x, state.combat.centre.z);
      mm.strokeStyle = "rgba(243,139,168,0.8)";
      mm.beginPath(); mm.arc(cx, cz, RAYON_COMBAT * s, 0, 7); mm.stroke();
    }
  }

  // ---------------------------------------------------------------- fx
  const fx = [];
  function nombreFlottant(txt, pos, couleur) {
    const cv = document.createElement("canvas");
    cv.width = 160; cv.height = 64;
    const ctx = cv.getContext("2d");
    ctx.font = "bold 40px Segoe UI";
    ctx.fillStyle = couleur;
    ctx.textAlign = "center";
    ctx.fillText(txt, 80, 46);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true }));
    sp.scale.set(7, 2.8, 1);
    sp.position.copy(pos).add(new THREE.Vector3(rand(-1, 1), 3.4, rand(-1, 1)));
    scene.add(sp);
    fx.push({ obj: sp, vie: 1, vel: 2.4 });
  }
  function anneauImpact(x, z, couleur, rayonMax = STRIKE_RAYON) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48),
      new THREE.MeshBasicMaterial({ color: couleur, transparent: true, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, hauteur(x, z) + 0.4, z);
    scene.add(m);
    fx.push({ obj: m, vie: 0.6, anneau: rayonMax });
  }
  function majFX(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.vie -= dt;
      if (f.anneau) {
        const k = 1 - f.vie / 0.6;
        f.obj.scale.setScalar(Math.max(0.01, k * f.anneau));
        f.obj.material.opacity = 1 - k;
      } else {
        f.obj.position.y += f.vel * dt;
        f.obj.material.opacity = f.vie;
      }
      if (f.vie <= 0) {
        scene.remove(f.obj);
        if (f.obj.material.map) f.obj.material.map.dispose();
        f.obj.material.dispose();
        f.obj.geometry && f.obj.geometry.dispose();
        fx.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- entrées
  const touches = new Set();
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
    touches.add(e.key.toLowerCase());
    if (e.key === "e" || e.key === "E") interagir();
    if (e.key === "Enter" && state.mode === "combat" && state.phase === "planif") lancerResolution();
  });
  window.addEventListener("keyup", (e) => touches.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => touches.clear());

  const raycaster = new THREE.Raycaster();
  const pointeur = new THREE.Vector2();
  function pointSol(e) {
    pointeur.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointeur.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointeur, camera);
    const hit = raycaster.intersectObject(terrain)[0];
    return hit ? hit.point : null;
  }

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    if (state.mode === "intro" || state.mode === "fin") return;
    if (e.button === 2) { state.orbite = { x: e.clientX, y: e.clientY }; return; }
    if (e.button === 0 && state.mode === "combat" && state.phase === "planif") commencerTrace(pointSol(e));
  });
  canvas.addEventListener("pointermove", (e) => {
    if (state.orbite) {
      cam.theta -= (e.clientX - state.orbite.x) * 0.006;
      cam.phi = Math.min(1.45, Math.max(0.25, cam.phi - (e.clientY - state.orbite.y) * 0.004));
      state.orbite = { x: e.clientX, y: e.clientY };
    }
    if (state.mode === "combat" && state.phase === "planif" && state.combat && state.combat.trace) {
      avancerTrace(pointSol(e));
    }
  });
  window.addEventListener("pointerup", (e) => {
    if (e.button === 2) state.orbite = null;
    if (e.button === 0 && state.combat && state.combat.trace) finirTrace();
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    cam.dist = Math.min(160, Math.max(10, cam.dist * (1 + Math.sign(e.deltaY) * 0.12)));
  }, { passive: false });

  document.querySelectorAll(".stance-btn").forEach((b) => {
    b.addEventListener("click", () => {
      if (!state.combat) return;
      state.combat.stance = b.dataset.stance;
      document.querySelectorAll(".stance-btn").forEach((x) => x.classList.toggle("active", x === b));
    });
  });
  $("btn-resolve").addEventListener("click", lancerResolution);
  $("btn-start").addEventListener("click", () => {
    $("overlay").classList.add("hidden");
    state.mode = "exploration";
    journal("Bienvenue au Bourg de Sillage. Les camps rôdent au loin…");
  });

  // ---------------------------------------------------------------- exploration
  function deplacementLibre(dt) {
    const sprint = touches.has("shift") && joueur.sillage > 1;
    const vitesse = sprint ? 22 : 11;
    if (sprint) joueur.sillage = Math.max(0, joueur.sillage - 9 * dt);
    else joueur.sillage = Math.min(joueur.sillageMax, joueur.sillage + 6 * dt);

    let dx = 0, dz = 0;
    if (touches.has("z") || touches.has("w") || touches.has("arrowup")) dz -= 1;
    if (touches.has("s") || touches.has("arrowdown")) dz += 1;
    if (touches.has("q") || touches.has("a") || touches.has("arrowleft")) dx -= 1;
    if (touches.has("d") || touches.has("arrowright")) dx += 1;
    if (dx || dz) {
      const l = Math.hypot(dx, dz);
      dx /= l; dz /= l;
      const cos = Math.cos(cam.theta), sin = Math.sin(cam.theta);
      const mx = dx * cos - dz * sin, mz = dx * sin + dz * cos;
      joueur.x = Math.min(570, Math.max(-570, joueur.x + mx * vitesse * dt));
      joueur.z = Math.min(570, Math.max(-570, joueur.z + mz * vitesse * dt));
      joueur.dir = Math.atan2(mx, mz);
    }
    joueur.mesh.position.set(joueur.x, hauteur(joueur.x, joueur.z), joueur.z);
    joueur.mesh.rotation.y = joueur.dir;
    cam.cible.lerp(new THREE.Vector3(joueur.x, hauteur(joueur.x, joueur.z) + 3, joueur.z), 0.12);
  }
  function interagir() {
    if (state.mode !== "exploration") return;
    const dSoigneur = Math.hypot(joueur.x - soigneur.position.x, joueur.z - soigneur.position.z);
    if (dSoigneur < 6) {
      if (joueur.pv < joueur.pvMax) {
        joueur.pv = joueur.pvMax;
        journal("Le soigneur vous régénère : PV au maximum.");
        toast("💚 Soins complets");
      } else journal("Le soigneur : « Tu es en pleine forme, va rather te battre. »");
      majUI();
      return;
    }
    for (const cf of coffres) {
      if (cf.ouvert) continue;
      if (Math.hypot(joueur.x - cf.x, joueur.z - cf.z) < 5) {
        cf.ouvert = true;
        decor.remove(cf.mesh);
        const r = Math.random();
        if (r < 0.4) { joueur.pv = joueur.pvMax; toast("💚 Coffre : PV restaurés"); journal("Coffre : soins complets."); }
        else if (r < 0.7) { joueur.sillageMax += 8; toast("💠 Coffre : sillage +8"); journal("Coffre : réserve de sillage augmentée (+8)."); }
        else { joueur.degats += 4; toast("⚔ Coffre : dégâts +4"); journal("Coffre : arme aiguisée (+4 dégâts)."); }
        majUI();
        return;
      }
    }
  }

  function verifAggro() {
    for (const camp of CAMPS) {
      if (camp.nettoye) continue;
      if ((state.aggroCooldown[camp.nom] || 0) > 0) continue;
      for (const e of camp.ennemis) {
        if (e.mort) continue;
        if (Math.hypot(joueur.x - e.x, joueur.z - e.z) < e.aggro) { entrerCombat(camp); return; }
      }
    }
  }
  function orbitEnnemis(dt) {
    for (const camp of CAMPS) {
      if ((state.aggroCooldown[camp.nom] || 0) > 0) state.aggroCooldown[camp.nom] -= dt;
      if (camp.nettoye) continue;
      for (const e of camp.ennemis) {
        if (e.mort) continue;
        e.angleOrbite += dt * 0.25;
        const r = 12;
        const tx = e.origine.x + Math.cos(e.angleOrbite) * r;
        const tz = e.origine.z + Math.sin(e.angleOrbite) * r;
        e.x += (tx - e.x) * Math.min(1, dt);
        e.z += (tz - e.z) * Math.min(1, dt);
        e.mesh.position.set(e.x, hauteur(e.x, e.z), e.z);
        e.mesh.position.y += Math.sin(performance.now() / 300 + e.id) * 0.25;
      }
    }
  }

  // ---------------------------------------------------------------- combat
  function entrerCombat(camp) {
    const vivants = camp.ennemis.filter((e) => !e.mort);
    if (!vivants.length) return;
    state.mode = "combat";
    state.phase = "planif";
    state.combat = {
      camp, centre: { x: camp.x, z: camp.z },
      ennemis: vivants,
      tour: 1, stance: "attaque",
      trace: null, tracePoints: [], traceDist: 0, consomme: 0,
      ligne: null, cercle: null, marqueur: null,
      fxTrace: null,
    };
    document.querySelectorAll(".stance-btn").forEach((b) =>
      b.classList.toggle("active", b.dataset.stance === "attaque"));
    $("phase-label").textContent = "PLANIFICATION — Tour 1";
    $("phase-label").className = "phase planif";
    $("stance").classList.remove("hidden");
    $("btn-resolve").classList.remove("hidden");
    $("hint").classList.add("hidden");
    $("hint-combat").classList.remove("hidden");
    cam.cible.set(camp.x, hauteur(camp.x, camp.z) + 2, camp.z);
    cam.dist = Math.max(cam.dist, 70);
    toast("⚔ Combat — " + vivants.length + " " + (vivants.length > 1 ? "ennemis" : "ennemi"), 2000);
    journal("⚔ Combat : " + vivants.map((e) => e.nom).join(", "));
    majUI();
  }

  function quitterCombat(gagne) {
    if (state.combat.ligne) scene.remove(state.combat.ligne);
    if (state.combat.cercle) scene.remove(state.combat.cercle);
    if (state.combat.marqueur) scene.remove(state.combat.marqueur);
    if (state.combat.fxTrace) scene.remove(state.combat.fxTrace);
    if (gagne) {
      state.combat.camp.nettoye = true;
      state.combat.camp.feu.children[0].material.color.set(0x89b4fa);
      journal("🏕 " + state.combat.camp.nom + " est nettoyé !");
      toast("🏕 Zone nettoyée : " + state.combat.camp.nom, 3000);
      if (CAMPS.every((c) => c.nettoye)) {
        setTimeout(() => toast("👑 Le royaume est apaisé — victoire du Sillage !", 5000), 3200);
        journal("👑 Tous les camps sont nettoyés. Le royaume est apaisé.");
      }
    }
    $("phase-label").textContent = "EXPLORATION";
    $("phase-label").className = "phase exploration";
    $("stance").classList.add("hidden");
    $("btn-resolve").classList.add("hidden");
    $("hint").classList.remove("hidden");
    $("hint-combat").classList.add("hidden");
    state.combat = null;
    state.mode = "exploration";
    state.phase = null;
  }

  // tracé sillage du joueur
  function creerCercle() {
    if (state.combat.cercle) scene.remove(state.combat.cercle);
    const g = new THREE.Group();
    const disque = new THREE.Mesh(new THREE.CircleGeometry(1, 48),
      new THREE.MeshBasicMaterial({ color: 0x89b4fa, transparent: true, opacity: 0.1 }));
    disque.rotation.x = -Math.PI / 2;
    const anneau = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 64),
      new THREE.MeshBasicMaterial({ color: 0x89b4fa, side: THREE.DoubleSide }));
    anneau.rotation.x = -Math.PI / 2;
    g.add(disque, anneau);
    state.combat.cercle = g;
    scene.add(g);
  }
  function majCercle(x, z, reste) {
    const c = state.combat.cercle;
    if (!c) return;
    c.position.set(x, hauteur(x, z) + 0.3, z);
    c.scale.setScalar(Math.max(0.3, reste));
    c.children[1].material.color.setHex(reste < 8 ? 0xf38ba8 : 0x89b4fa);
  }
  function majLigne() {
    const cb = state.combat;
    if (!cb.ligne) {
      cb.ligne = new THREE.Line(new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ color: 0xa6e3a1 }));
      scene.add(cb.ligne);
    }
    const pts = cb.tracePoints.map((p) => new THREE.Vector3(p.x, hauteur(p.x, p.z) + 0.5, p.z));
    cb.ligne.geometry.setFromPoints(pts);
  }
  function commencerTrace(p) {
    if (!p) return;
    const cb = state.combat;
    if (Math.hypot(p.x - joueur.x, p.z - joueur.z) > 7) return;
    cb.trace = true;
    cb.tracePoints = [{ x: joueur.x, z: joueur.z }];
    cb.traceDist = 0;
    cb.consomme = 0;
    joueur.sillage = joueur.sillageMax;
    creerCercle();
    majCercle(p.x, p.z, joueur.sillageMax - cb.consomme);
    avancerTrace(p);
    majUI();
  }
  function avancerTrace(p) {
    const cb = state.combat;
    if (!p || !cb.trace) return;
    const dernier = cb.tracePoints[cb.tracePoints.length - 1];
    let d = Math.hypot(p.x - dernier.x, p.z - dernier.z);
    if (d < 0.8) { majCercle(p.x, p.z, joueur.sillageMax - cb.consomme); return; }
    const reste = joueur.sillageMax - cb.consomme;
    if (d > reste) {
      const k = reste / d;
      p = { x: dernier.x + (p.x - dernier.x) * k, z: dernier.z + (p.z - dernier.z) * k };
      d = reste;
    }
    if (d <= 0) { finirTrace(); return; }
    cb.tracePoints.push(p);
    cb.consomme += d;
    majLigne();
    majCercle(p.x, p.z, joueur.sillageMax - cb.consomme);
    if (joueur.sillageMax - cb.consomme <= 0.05) finirTrace();
  }
  function finirTrace() {
    const cb = state.combat;
    if (!cb || !cb.trace) return;
    cb.trace = false;
    cb.traceDist = 0;
    for (let i = 1; i < cb.tracePoints.length; i++)
      cb.traceDist += Math.hypot(cb.tracePoints[i].x - cb.tracePoints[i - 1].x,
                                 cb.tracePoints[i].z - cb.tracePoints[i - 1].z);
    $("btn-resolve").textContent = cb.traceDist > 1
      ? "⚔ RÉSOLUTION (" + Math.round(cb.traceDist) + " m)"
      : "⚔ RÉSOLUTION";
    journal("Tracé : " + Math.round(cb.traceDist) + " m — posture " + cb.stance);
  }

  // IA ennemie : trace vers le joueur (ou fuit si blessé)
  function tracerEnnemis() {
    const cb = state.combat;
    for (const e of cb.ennemis) {
      if (e.mort) continue;
      const fuit = e.pv < e.pvMax * 0.3 && e.espece !== "colosse";
      const cible = fuit
        ? { x: e.x + (e.x - joueur.x), z: e.z + (e.z - joueur.z) }
        : { x: joueur.x, z: joueur.z };
      const dx = cible.x - e.x, dz = cible.z - e.z;
      const d = Math.hypot(dx, dz) || 1;
      const portee = Math.min(e.cap, d + (fuit ? 20 : rand(-3, 2)));
      const k = portee / d;
      const ex = e.x + dx * k, ez = e.z + dz * k;
      e.path = [{ x: e.x, z: e.z }, { x: ex, z: ez }];
      e.pathDist = portee;
    }
  }

  function lancerResolution() {
    const cb = state.combat;
    if (!cb || cb.trace) finirTrace();
    if (!cb.tracePoints.length || cb.traceDist < 0.5) {
      cb.tracePoints = [{ x: joueur.x, z: joueur.z }];
      cb.traceDist = 0;
    }
    tracerEnnemis();
    state.phase = "resolution";
    cb.tResolution = 0;
    cb.echange = new Set();
    cb.joueurDepart = { x: joueur.x, z: joueur.z };
    $("phase-label").textContent = "RÉSOLUTION — Tour " + cb.tour;
    $("phase-label").className = "phase resolution";
    if (cb.ligne) cb.ligne.visible = false;
    if (cb.cercle) cb.cercle.visible = false;
  }

  function posSurPath(points, dist) {
    let reste = dist;
    for (let i = 1; i < points.length; i++) {
      const dx = points[i].x - points[i - 1].x, dz = points[i].z - points[i - 1].z;
      const seg = Math.hypot(dx, dz);
      if (reste <= seg || i === points.length - 1) {
        const k = seg ? Math.min(1, reste / seg) : 0;
        return { x: points[i - 1].x + dx * k, z: points[i - 1].z + dz * k };
      }
      reste -= seg;
    }
    return points[points.length - 1];
  }

  function resolutionCombat(dt) {
    const cb = state.combat;
    cb.tResolution += dt;
    const t = Math.min(1, cb.tResolution / DUREE_RESOLUTION);

    const pj = posSurPath(cb.tracePoints, cb.traceDist * t);
    joueur.x = pj.x; joueur.z = pj.z;
    joueur.mesh.position.set(pj.x, hauteur(pj.x, pj.z), pj.z);

    for (const e of cb.ennemis) {
      if (e.mort) continue;
      const pe = posSurPath(e.path, e.pathDist * t);
      e.x = pe.x; e.z = pe.z;
      e.mesh.position.set(pe.x, hauteur(pe.x, pe.z), pe.z);
    }

    for (const e of cb.ennemis) {
      if (e.mort || cb.echange.has(e.id)) continue;
      if (Math.hypot(joueur.x - e.x, joueur.z - e.z) < 2.2 + e.taille * 0.5) {
        cb.echange.add(e.id);
        const stance = cb.stance;
        if (stance !== "fuite") {
          const recu = stance === "parade" ? Math.ceil(e.degats / 2) : e.degats;
          blesseJoueur(recu, e.nom);
        }
        if (stance !== "fuite") {
          const inflige = stance === "parade" ? Math.ceil(joueur.degats / 2) : joueur.degats;
          blesseEnnemi(e, inflige);
        } else {
          journal("Esquive : " + e.nom + " ne vous touche pas.");
        }
        if (state.mode !== "combat") return;
      }
    }

    if (t >= 1) finDeTour();
  }

  function blesseEnnemi(e, n) {
    e.pv = Math.max(0, e.pv - n);
    nombreFlottant("-" + n, e.mesh.position, "#f9e2af");
    majBarre(e.barre, e.pv / e.pvMax);
    journal(e.nom + " subit " + n + " dégâts");
    if (e.pv <= 0) {
      e.mort = true;
      scene.remove(e.mesh);
      journal("☠ " + e.nom + " tombe.");
      gagnerXP(e.xp);
    }
  }

  function finDeTour() {
    const cb = state.combat;
    if (cb.stance === "attaque" && cb.traceDist > 1) {
      const fin = cb.tracePoints[cb.tracePoints.length - 1];
      anneauImpact(fin.x, fin.z, 0xa6e3a1);
      let touches_ = 0;
      for (const e of cb.ennemis) {
        if (e.mort) continue;
        if (Math.hypot(fin.x - e.x, fin.z - e.z) < STRIKE_RAYON + e.taille) {
          blesseEnnemi(e, Math.round(joueur.degats * 1.5));
          touches_++;
        }
      }
      if (touches_) journal("Frappe de zone : " + touches_ + " cible(s).");
    }

    const vivants = cb.ennemis.filter((e) => !e.mort);
    if (state.mode !== "combat") return;
    if (!vivants.length) { quitterCombat(true); return; }

    if (cb.stance === "fuite") {
      const fin = cb.tracePoints[cb.tracePoints.length - 1];
      if (Math.hypot(fin.x - cb.centre.x, fin.z - cb.centre.z) > RAYON_COMBAT) {
        journal("Vous vous désengagez du combat.");
        for (const e of vivants) {
          e.x = e.origine.x; e.z = e.origine.z;
          e.mesh.position.set(e.x, hauteur(e.x, e.z), e.z);
        }
        state.aggroCooldown[cb.camp.nom] = 6;
        quitterCombat(false);
        return;
      }
      journal("Fuite manquée : restez dans le cercle de combat !");
    }

    cb.tour++;
    cb.tracePoints = [{ x: joueur.x, z: joueur.z }];
    cb.traceDist = 0;
    cb.consomme = 0;
    joueur.sillage = joueur.sillageMax;
    if (cb.ligne) cb.ligne.visible = true;
    if (cb.cercle) cb.cercle.visible = true;
    if (cb.ligne) {
      const pts = cb.tracePoints.map((p) => new THREE.Vector3(p.x, hauteur(p.x, p.z) + 0.5, p.z));
      cb.ligne.geometry.setFromPoints(pts);
    }
    $("btn-resolve").textContent = "⚔ RÉSOLUTION";
    state.phase = "planif";
    $("phase-label").textContent = "PLANIFICATION — Tour " + cb.tour;
    $("phase-label").className = "phase planif";
    majUI();
  }

  // ---------------------------------------------------------------- boucle
  const clock = new THREE.Clock();
  let mmTimer = 0;
  function boucle() {
    requestAnimationFrame(boucle);
    const dt = Math.min(0.05, clock.getDelta());

    if (state.mode === "exploration") {
      deplacementLibre(dt);
      orbitEnnemis(dt);
      verifAggro();
      $("zone-label").textContent = zoneActuelle();
    } else if (state.mode === "combat" && state.combat) {
      if (state.phase === "resolution") {
        resolutionCombat(dt);
        $("zone-label").textContent = state.combat.camp.nom;
      }
    } else if (state.mode === "fin") {
      orbitEnnemis(dt);
    }

    soigneur.position.y = hauteur(soigneur.position.x, soigneur.position.z)
      + Math.sin(performance.now() / 600) * 0.3;
    majFX(dt);
    mmTimer -= dt;
    if (mmTimer <= 0) { dessinerMinimap(); mmTimer = 0.2; }

    majCamera();
    renderer.render(scene, camera);
  }
  boucle();

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
})();
