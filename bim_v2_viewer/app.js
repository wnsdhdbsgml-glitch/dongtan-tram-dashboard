/* 동탄도시철도(트램) 전 구간 34.4km 지하지장물 3D BIM v2 웹 뷰어 + 실시간 2D CAD 횡단면도 엔진 */
(function () {
  "use strict";

  const EMBED_PARAMS = new URLSearchParams(window.location.search);
  const SEGMENT_KEY = EMBED_PARAMS.get("segment") === "1" ? (EMBED_PARAMS.has("lot") ? "lot_" + EMBED_PARAMS.get("lot") : (EMBED_PARAMS.has("intersection") ? "int_" + EMBED_PARAMS.get("intersection") : "depot_DEPOT")) : null;

  function loadCompressedGLB(url, onLoad, onProgress, onError) {
    fetch(url).then(async response => {
      if (!response.ok) throw new Error("BIM GLB HTTP " + response.status);
      if (!response.body || typeof DecompressionStream === "undefined") throw new Error("이 브라우저는 압축 BIM 모델을 지원하지 않습니다.");
      return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    }).then(bytes => gltfLoader.parse(bytes, new URL("./", location.href).href, onLoad, onError)).catch(onError);
  }

  const FAC_SPECS = [
    { key: "광역상수관로", short: "광역상수", color: "#1d5ef0" },
    { key: "송전전력구",   short: "송전전력구", color: "#c91c26" },
    { key: "배전전력구",   short: "배전전력구", color: "#dc3530" },
    { key: "상수관로",     short: "상수관로", color: "#1c90fa" },
    { key: "급수관로",     short: "급수관로", color: "#52c7ff" },
    { key: "난방관로",     short: "난방관로", color: "#b838e0" },
    { key: "하수관로",     short: "하수·암거", color: "#9c5e2c" },
    { key: "하수연결관",   short: "하수연결관", color: "#b87a42" },
    { key: "전기관로",     short: "전기관로", color: "#f53829" },
    { key: "가스관로",     short: "가스관로", color: "#facc15" },
    { key: "통신관로",     short: "통신관로", color: "#29c75c" },
  ];
  const FAC_COLOR = Object.fromEntries(FAC_SPECS.map(f => [f.key, f.color]));
  const FAC_SHORT = Object.fromEntries(FAC_SPECS.map(f => [f.key, f.short]));

  const LAYER_GROUPS = [
    { id: "track",   label: "궤도·도상·노반", color: "#94a3b8", on: true },
    { id: "elplane", label: "★ 굴착면(-0.68m)", color: "#06b6d4", on: true },
    { id: "pipes",   label: "지하지장물 관로", color: "#38bdf8", on: true },
    { id: "manhole", label: "실규격 맨홀", color: "#a1a1aa", on: true },
    { id: "clash",   label: "간섭마커(1·2급)", color: "#ef4444", on: true },
    { id: "ic",      label: "교차로 영역·명판", color: "#f59e0b", on: true },
    { id: "road",    label: "CAD 도로경계선", color: "#34d399", on: true },
    { id: "gate",    label: "3D 단면 절단틀", color: "#22d3ee", on: true },
  ];

  // 동탄2 차량기지 궤도·도상·분기기·차막이 정밀 좌표·방위각 정합 (3D 건축물·단지·트램 제외, 궤도·도상·지하지장물 전용)
  // - 본선 1호선 종점 복선중심(-87.58, -929.38, 방위 -117.93°) ↔ 기지 입출고선 시점(-217.65, +75.44, 방위 +0.03°) 1:1 정합
  // - 회전각 θ = -117.96° (Blender CCW = Three.js Y회전), 이동량 Blender(-256.26, -1086.26, -0.370) -> Three.js(-256.26, -0.370, +1086.26)
  const DEPOT_GLB_URL = "./data/depot_master_v3.glb?v=20261208_bldg";
  const DEPOT_UTIL_URL = "./data/depot_utilities.json?v=20261208_5";
  const DEPOT_THREE_OFFSET = new THREE.Vector3(-256.26, -0.370, 1086.26);
  const DEPOT_THREE_ROT_Y = -117.96 * Math.PI / 180;
  const DEPOT_TRACK_ONLY_NODES = new Set([
    "BIM_04_궤도_자갈도상_및_콘크리트도상",
    "BIM_04_궤도_PC침목",
    "BIM_04_궤도_표준궤1435mm_레일",
    "BIM_04_차막이_유압식버퍼스톱_16개소",
    "BIM_04_분기기_전기선로전환기_17개소",
  ]);
  const DEPOT_FACILITY_VIEWS = [
    { id: "전체",   name: "동탄2 차량기지 궤도·지장물 전체",     sub: "L=4.5km",  dx: 0.0,    dy: 0.0,   dist: 300, raw: "동탄2_차량기지_궤도_도상_전체" },
    { id: "입출고", name: "본선 1호선 ↔ 기지 입출고선 접속부",   sub: "17+818",   dx: -185.0, dy: 74.0,  dist: 110, raw: "BIM_04_궤도_표준궤1435mm_레일" },
    { id: "유치선", name: "유치선 8선 · 분기기 17 · 차막이 16",  sub: "주박궤도", dx: -10.0,  dy: -80.0, dist: 135, raw: "BIM_04_궤도_자갈도상_및_콘크리트도상" },
    { id: "검수선", name: "검수고 내 검수선 6선 (콘크리트도상)", sub: "실내궤도", dx: 0.3,    dy: -9.0,  dist: 125, raw: "BIM_04_궤도_자갈도상_및_콘크리트도상" },
    { id: "세척선", name: "차체세척선 · 동측 루프 궤도",         sub: "루프선",   dx: 105.9,  dy: 80.1,  dist: 110, raw: "BIM_04_분기기_전기선로전환기_17개소" },
    { id: "모터카", name: "모터카선 · 남동 분기 궤도",           sub: "분기궤도", dx: 121.6,  dy: -45.4, dist: 105, raw: "BIM_04_분기기_전기선로전환기_17개소" },
  ];

  function depotLocalToZone8(dx, dy) {
    const c = Math.cos(DEPOT_THREE_ROT_Y), s = Math.sin(DEPOT_THREE_ROT_Y);
    return {
      lx: c * dx - s * dy + DEPOT_THREE_OFFSET.x,
      ly: s * dx + c * dy - DEPOT_THREE_OFFSET.z,
    };
  }

  // 전역 상태
  let masterMeta = null;
  let curZoneNum = 0;
  let curBundle = null;
  let curGltfRoot = null;
  let curDepotRoot = null;
  let curDepotUtilGroup = null;
  let curSta = 0;
  let curFilter = "ALL";
  let curLineTab = "LINE2";
  let curKindTab = "ST"; // "ST" | "LOT" | "IC"
  let curFullSta = 0;    // 전 노선(0~13.8km / 0~17.7km) 연속 STA
  let kpiScopeAll = true; // true: 전구간 34.4km 합계, false: 현재 로드 구간
  let curActiveTargetKey = "";
  let curSelectedLot = null; // 선택된 예정공정표 본선 Lot 객체
  let curLotStats = null;    // 선택된 본선 Lot 구간 내 실측 지장물 집계 및 관로 ID 셋
  let curLotPose = null;     // 본선 Lot 선택 시 호장(arc-length) 정밀 보간 단면 포즈 [sta, cx, cy, tx, ty, xUp, xDn, secMode, nearLbl]
  let curMapTm = null; // [tm_x, tm_y] 현재 위치 맵 핀 좌표
  let clip3DEnabled = false;
  let sectionZoomActive = false;
  let savedCamState = null;
  const sectionClipPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let mapBounds = null;
  let mapStationPts = [];
  let facVisible = Object.fromEntries(FAC_SPECS.map(f => [f.key, true]));
  let layerVisible = Object.fromEntries(LAYER_GROUPS.map(g => [g.id, g.on]));
  let pipeByName = new Map();
  let pipeById = new Map();
  let meshByName = new Map();
  let nodeGroupMap = new Map();
  let savedMaterials = new Map();
  let selectedMesh = null;
  let selectedOrigMat = null;

  // Three.js 핵심 객체 (Ultra-HD 2x~3x SSAA 슈퍼샘플링 + 로그 깊이 버퍼 + ACES Filmic PBR)
  const canvas = document.getElementById("three-canvas");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    logarithmicDepthBuffer: true, // 근접/원거리 Z-fighting 및 표면 노이즈 완전 제거
    powerPreference: "high-performance",
  });
  const ultraDpr = Math.max(2.0, Math.min((window.devicePixelRatio || 1) * 1.75, 3.0));
  renderer.setPixelRatio(ultraDpr);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.physicallyCorrectLights = true;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0c1322, 0.00022);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.2, 25000);
  camera.position.set(160, 140, 180);

  // 절차적 물리 스튜디오·하늘 IBL 환경맵 (외부 HDRI 없이 오프라인 100% 금속·반광 PBR 반사)
  (function buildProceduralEnvMap() {
    if (!THREE.PMREMGenerator) return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x131d30);

    // 하늘광 소프트박스 (상단 쿨화이트 + 측면 웜/쿨 림라이트)
    const skyGeo = new THREE.SphereGeometry(50, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({ color: 0x3b557a, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    const panelGeo = new THREE.PlaneGeometry(36, 18);
    const pTop = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xfff8eb, side: THREE.DoubleSide }));
    pTop.position.set(12, 24, 10); pTop.lookAt(0, 0, 0); envScene.add(pTop);

    const pCool = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0x93c5fd, side: THREE.DoubleSide }));
    pCool.position.set(-24, 10, -14); pCool.lookAt(0, 0, 0); envScene.add(pCool);

    const pWarm = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xfde68a, side: THREE.DoubleSide }));
    pWarm.position.set(22, 6, -18); pWarm.lookAt(0, 0, 0); envScene.add(pWarm);

    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();
  })();

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enableRotate = true;
  controls.enableZoom = true;
  controls.enablePan = true;
  controls.rotateSpeed = 0.90;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.PAN,
  };
  controls.minAzimuthAngle = -Infinity;
  controls.maxAzimuthAngle = Infinity;
  controls.minPolarAngle = 0.0;
  controls.maxPolarAngle = Math.PI;
  controls.screenSpacePanning = true;
  controls.autoRotate = false;
  controls.maxDistance = 12000;
  controls.minDistance = 4;

  // 3점 건축·토목 BIM 스튜디오 조명 (태양 주광 + 하늘 보조광 + 측면 림라이트)
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
  scene.add(hemi);
  const dir1 = new THREE.DirectionalLight(0xfff7ed, 2.35);
  dir1.position.set(320, 560, 260);
  scene.add(dir1);
  const dir2 = new THREE.DirectionalLight(0x93c5fd, 0.95);
  dir2.position.set(-380, 260, -320);
  scene.add(dir2);
  const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.55);
  rimLight.position.set(0, -180, 240); // 지하 하부에서 올려다볼 때도 관로 음영 입체감 유지
  scene.add(rimLight);

  // 기준 그리드 (차분한 건축 도면 톤)
  const gridHelper = new THREE.GridHelper(4000, 80, 0x263b5c, 0x142033);
  gridHelper.position.y = -4.5;
  scene.add(gridHelper);

  // 3D 단면 절단 게이트 (현재 STA 위치 표시 — WebGL 1px 제한 우회용 입체 두꺼운 테두리 프레임)
  const gateGroup = new THREE.Group();
  const gateW = 18.0, gateH = 6.2, barT = 0.14;
  const gatePlaneGeo = new THREE.PlaneGeometry(gateW, gateH);
  const gatePlaneMat = new THREE.MeshBasicMaterial({
    color: 0x06b6d4, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false
  });
  gateGroup.add(new THREE.Mesh(gatePlaneGeo, gatePlaneMat));

  const frameMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
  const barTop = new THREE.Mesh(new THREE.BoxGeometry(gateW + barT, barT, barT), frameMat);
  barTop.position.set(0, gateH / 2, 0);
  const barBot = new THREE.Mesh(new THREE.BoxGeometry(gateW + barT, barT, barT), frameMat);
  barBot.position.set(0, -gateH / 2, 0);
  const barL = new THREE.Mesh(new THREE.BoxGeometry(barT, gateH, barT), frameMat);
  barL.position.set(-gateW / 2, 0, 0);
  const barR = new THREE.Mesh(new THREE.BoxGeometry(barT, gateH, barT), frameMat);
  barR.position.set(gateW / 2, 0, 0);
  gateGroup.add(barTop, barBot, barL, barR);
  scene.add(gateGroup);

  // 3D 단면확대 시 절단면 위에 정밀 표시되는 0단계 양측 공동관로(3×2공 Φ150 전력·신호·통신 케이블 구멍) 캡 그룹
  const sectionCapGroup = new THREE.Group();
  sectionCapGroup.visible = false;
  scene.add(sectionCapGroup);

  function rebuildDuctSectionCaps(xUp, xDn) {
    while (sectionCapGroup.children.length) {
      const ch = sectionCapGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
    const leftDc = Math.min(xUp, xDn) - 1.55;
    const rightDc = Math.max(xUp, xDn) + 1.55;
    const sides = [
      { dc: leftDc,  isLeft: true  }, // 좌측(상선 외측): 전력 6공
      { dc: rightDc, isLeft: false }, // 우측(하선 외측): 상단 신호 3공 / 하단 통신 3공
    ];

    const capMat = new THREE.MeshBasicMaterial({ color: 0x4b5c72, side: THREE.DoubleSide });
    const borderMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });
    const lidMat = new THREE.MeshBasicMaterial({ color: 0x7b8794, side: THREE.DoubleSide });
    const boreMat = new THREE.MeshBasicMaterial({ color: 0x070c16, side: THREE.DoubleSide });
    const ringPowerMat = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
    const ringSignalMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide });
    const ringCommMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1, side: THREE.DoubleSide });

    // gateGroup 중심 Y = -1.3m 이므로 로컬 Y 오프셋 = targetZ + 1.3
    // 카메라는 +eZ(+16.5m)에 있고, 절단 평면은 z <= 0 을 유지하므로
    // boxMesh(-0.022)보다 카메라 쪽(+Z 방향: -0.016, -0.013, -0.010)에 관공·케이블을 배치해야 앞면에 보임!
    const zBaseOff = 1.3;
    const zFront = -0.022;

    for (const s of sides) {
      // 1) 상부 공동관로 뚜껑 단면 (폭 0.90m × 높이 0.20m, Z = -0.48 ~ -0.68)
      const lidMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.90, 0.20), lidMat);
      lidMesh.position.set(s.dc, -0.58 + zBaseOff, zFront);
      sectionCapGroup.add(lidMesh);

      // 2) 보호콘크리트 덕트 본체 단면 (폭 0.75m × 높이 0.50m, Z = -0.78 ~ -1.28)
      const boxMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.50), capMat);
      boxMesh.position.set(s.dc, -1.03 + zBaseOff, zFront);
      sectionCapGroup.add(boxMesh);

      const boxEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.75, 0.50)), borderMat);
      boxEdge.position.set(s.dc, -1.03 + zBaseOff, zFront + 0.003);
      sectionCapGroup.add(boxEdge);

      // 3) 3열 × 2단 Φ150 원형 케이블 관공 (dx = -0.24, 0.0, +0.24m | Z = -0.905, -1.155m)
      const zRows = [-0.905, -1.155];
      const xCols = [-0.24, 0.0, +0.24];
      for (let ri = 0; ri < 2; ri++) {
        const ringMat = s.isLeft ? ringPowerMat : (ri === 0 ? ringSignalMat : ringCommMat);
        for (let ci = 0; ci < 3; ci++) {
          const hx = s.dc + xCols[ci];
          const hy = zRows[ri] + zBaseOff;

          // 외측 PVC 관벽 링 (Φ150: r=0.060~0.084m) — boxMesh 앞면(카메라 쪽)
          const ring = new THREE.Mesh(new THREE.RingGeometry(0.060, 0.084, 24), ringMat);
          ring.position.set(hx, hy, zFront + 0.006);
          sectionCapGroup.add(ring);

          // 내부 중공 케이블 구멍 (어두운 관공)
          const bore = new THREE.Mesh(new THREE.CircleGeometry(0.060, 24), boreMat);
          bore.position.set(hx, hy, zFront + 0.009);
          sectionCapGroup.add(bore);

          // 구멍 내부 3심 케이블 다발 디테일
          for (let k = 0; k < 3; k++) {
            const ang = (k * Math.PI * 2) / 3 + 0.3;
            const cDot = new THREE.Mesh(new THREE.CircleGeometry(0.017, 12), coreMat);
            cDot.position.set(hx + Math.cos(ang) * 0.022, hy + Math.sin(ang) * 0.022, zFront + 0.012);
            sectionCapGroup.add(cDot);
          }
        }
      }
    }
    // 4) 공식 노반굴착면(E.L -0.680m) + 양측 공동관로 굴착선(-1.280m) 단면 프로파일 표시
    const sgL = Math.min(xUp, xDn) - 1.10;
    const sgR = Math.max(xUp, xDn) + 1.10;
    const dL_in = leftDc + 0.375, dL_out = leftDc - 0.45;
    const dR_in = rightDc - 0.375, dR_out = rightDc + 0.45;
    const zLine = zFront + 0.014;

    const elCyanMat = new THREE.MeshBasicMaterial({ color: 0x00f5ff, side: THREE.DoubleSide });
    const elPinkMat = new THREE.MeshBasicMaterial({ color: 0xff3b9a, side: THREE.DoubleSide });
    const elZoneMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false
    });

    function addCutBar(x0, z0, x1, z1, thick, mat) {
      const dx = x1 - x0, dz = z1 - z0;
      const ln = Math.hypot(dx, dz);
      if (ln < 1e-4) return;
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(ln, thick), mat);
      bar.position.set((x0 + x1) * 0.5, (z0 + z1) * 0.5 + zBaseOff, zLine);
      bar.rotation.z = Math.atan2(dz, dx);
      sectionCapGroup.add(bar);
    }

    // 노반 굴착 영역 은은한 시안 음영 (R.L 0.0 ~ E.L -0.680m)
    const sgZone = new THREE.Mesh(new THREE.PlaneGeometry(sgR - sgL, 0.68), elZoneMat);
    sgZone.position.set((sgL + sgR) * 0.5, -0.34 + zBaseOff, zFront + 0.002);
    sectionCapGroup.add(sgZone);

    // ★ 공식 노반굴착저면 E.L = -0.680m (굵은 시안 수평선 + 양측 수직 굴착벽)
    addCutBar(dL_out - 0.6, -0.680, dR_out + 0.6, -0.680, 0.045, elCyanMat);
    addCutBar(sgL, 0.000, sgL, -0.680, 0.032, elCyanMat);
    addCutBar(sgR, 0.000, sgR, -0.680, 0.032, elCyanMat);

    // 양측 0단계 공동관로 굴착 단차선 (E.L -0.680m -> 저면 Z = -1.280m, 선명한 핑크-마젠타)
    for (const [xa, xb] of [[dL_out, dL_in], [dR_in, dR_out]]) {
      addCutBar(xa, -0.680, xa, -1.280, 0.032, elPinkMat);
      addCutBar(xb, -0.680, xb, -1.280, 0.032, elPinkMat);
      addCutBar(xa, -1.280, xb, -1.280, 0.045, elPinkMat);
    }
    // 전체 폭 기준 공동관로 저면 연장선 (-1.280m)
    addCutBar(dL_out - 0.6, -1.280, dR_out + 0.6, -1.280, 0.022, elPinkMat);
  }

  // 선택된 예정공정표 본선 Lot 구간 3D 하이라이트 리본 그룹
  const lotHighlightGroup = new THREE.Group();
  scene.add(lotHighlightGroup);

  function clearLot3DHighlight() {
    while (lotHighlightGroup.children.length) {
      const ch = lotHighlightGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) ch.material.dispose();
    }
  }

  function renderLot3DHighlight(lt) {
    clearLot3DHighlight();
    if (!lt || !curBundle || !lt.pts_tm || lt.pts_tm.length < 2) return;

    // 선택한 본선 Lot 시점~종점을 3m 간격으로 호장 샘플링하여 복선 정중앙 기준 평면 구간 카펫(폭 7.8m) 생성
    const nSteps = Math.max(8, Math.min(80, Math.ceil(lt.len / 4.0)));
    const samples = [];
    for (let i = 0; i <= nSteps; i++) {
      const sVal = lt.st + (lt.ed - lt.st) * (i / nSteps);
      const pose = evalLotArcPose(lt, sVal);
      if (pose) samples.push(pose); // [sta, cx, cy, tx, ty, ...]
    }
    if (samples.length < 2) return;

    const halfW = 3.9; // 복선 전체(공동관로 포함 7.8m)를 덮는 평면 구간 하이라이트 폭
    const zSurf = 0.035;
    const positions = [];
    const indices = [];
    const leftEdge = [];
    const rightEdge = [];

    for (let i = 0; i < samples.length; i++) {
      const [, cx, cy, tx, ty] = samples[i];
      const rx = ty, ry = -tx;
      const pL = blToThree(cx - rx * halfW, cy - ry * halfW, zSurf);
      const pR = blToThree(cx + rx * halfW, cy + ry * halfW, zSurf);
      positions.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
      leftEdge.push(pL);
      rightEdge.push(pR);
      if (i > 0) {
        const b = (i - 1) * 2;
        indices.push(b, b + 1, b + 3, b, b + 3, b + 2);
      }
    }

    // 좌·우·시점·종점 고휘도 빨간 테두리선 프레임만 표시 (내부 반투명 채우기 없음)
    const redEdgeMat = new THREE.MeshBasicMaterial({ color: 0xff1e38 });
    for (const edgePts of [leftEdge, rightEdge]) {
      for (let i = 0; i < edgePts.length - 1; i++) {
        const a = edgePts[i], b = edgePts[i + 1];
        const segLen = a.distanceTo(b);
        if (segLen < 0.05) continue;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, segLen + 0.15), redEdgeMat);
        bar.position.copy(a).add(b).multiplyScalar(0.5);
        bar.position.y += 0.06;
        bar.lookAt(b.x, b.y + 0.06, b.z);
        lotHighlightGroup.add(bar);
      }
    }

    // 시점 / 종점 횡단 빨간 경계 바 (두께 42cm × 높이 20cm)
    for (const capIdx of [0, samples.length - 1]) {
      const a = leftEdge[capIdx], b = rightEdge[capIdx];
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.20, a.distanceTo(b) + 0.4), redEdgeMat);
      bar.position.copy(a).add(b).multiplyScalar(0.5);
      bar.position.y += 0.08;
      bar.lookAt(b.x, b.y + 0.08, b.z);
      lotHighlightGroup.add(bar);
    }
  }

  const alertRedMat = new THREE.MeshStandardMaterial({
    color: 0xff1122, emissive: 0xcc0011, emissiveIntensity: 0.7, roughness: 0.3
  });
  const selectYellowMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a, emissive: 0xeab308, emissiveIntensity: 0.8, roughness: 0.25
  });

  const gltfLoader = new THREE.GLTFLoader();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  // 좌표 변환: Blender (lx, ly, lz) -> Three.js (lx, lz, -ly)
  function blToThree(lx, ly, lz) {
    return new THREE.Vector3(lx, lz, -ly);
  }

  function fmtSta(staM) {
    const sign = staM < 0 ? "-" : "";
    const v = Math.abs(Number(staM) || 0);
    const km = Math.floor(v / 1000);
    const rem = (v - km * 1000).toFixed(2).padStart(6, "0");
    return `STA. ${sign}${km}+${rem}`;
  }

  function flyToBlenderPt(lx, ly, lz = -0.5, dist = 65) {
    const tgt = blToThree(lx, ly, lz);
    controls.target.copy(tgt);
    camera.position.set(tgt.x + dist * 0.48, tgt.y + dist * 0.62, tgt.z + dist * 0.52);
    controls.update();
  }

  function classifyNodeGroup(name) {
    if (!name) return "other";
    if (pipeByName.has(name)) return "pipes";
    if (name.startsWith("Clash_")) return "clash";
    if (name.includes("맨홀")) return "manhole";
    if (name.startsWith("06_노반굴착") || name.startsWith("EL_")) return "elplane";
    if (name.startsWith("교차로")) return "ic";
    if (name.startsWith("CAD_")) return "road";
    if (
      name.startsWith("01_홈레일") || name.startsWith("01_차량기지") || name.startsWith("02_도상") ||
      name.startsWith("03_기초") || name.startsWith("04_강화노반") ||
      name.startsWith("05_공동관로") || name.startsWith("정거장승강장") ||
      name.startsWith("노선중심선")
    ) return "track";
    return "other";
  }

  // 로드된 GLB 재질을 실사급 토목·BIM PBR 톤으로 정밀 보정 (만화 같은 원색 채도 억제 + 재질별 질감 차별화)
  function enhanceMaterialPBR(obj, grp) {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nm = obj.name || "";
    const hsl = {};

    for (const m of mats) {
      if (!m || m.userData._pbrUpgraded) continue;
      m.userData._pbrUpgraded = true;

      if (grp === "pipes") {
        // 지하지장물 관로: 과도한 네온 채도를 실무 토목도면·공업용 도장관(덕타일주철/PE/콘크리트) 톤으로 보정
        const pInfo = pipeByName.get(obj.userData.pipeName || nm);
        const isBoxCulvert = (pInfo && pInfo[4] === "BOX") || (nm.includes("하수") && nm.includes("x"));
        const isSewer = nm.includes("하수") || nm.includes("암거");

        if (isBoxCulvert) {
          // 하수암거(BOX): 어두운 배경에서도 각진 박스 구조가 선명하게 드러나도록 밝은 웜 샌드스톤 콘크리트 + 모서리 외곽선 추가
          if (m.color) m.color.setHex(0xd49a5a);
          if ("metalness" in m) m.metalness = 0.08;
          if ("roughness" in m) m.roughness = 0.62;
          if ("envMapIntensity" in m) m.envMapIntensity = 0.95;
          if (m.emissive) { m.emissive.setHex(0x523110); m.emissiveIntensity = 0.28; }
          if (!obj.userData._culvertEdgesAdded && obj.geometry) {
            obj.userData._culvertEdgesAdded = true;
            const eGeo = new THREE.EdgesGeometry(obj.geometry, 25);
            const eMat = new THREE.LineBasicMaterial({ color: 0xfbd38d, transparent: true, opacity: 0.72 });
            obj.add(new THREE.LineSegments(eGeo, eMat));
          }
        } else if (isSewer) {
          // 원형 하수관로: 어두운 배경과 구분되는 밝은 테라코타 브라운
          if (m.color) m.color.setHex(0xb87642);
          if ("metalness" in m) m.metalness = 0.08;
          if ("roughness" in m) m.roughness = 0.65;
          if ("envMapIntensity" in m) m.envMapIntensity = 0.80;
          if (m.emissive) { m.emissive.setHex(0x3a200a); m.emissiveIntensity = 0.18; }
        } else {
          // 범례 색상과 1:1 정확히 일치하도록 관종별 고유 색상 적용 (PBR 반광 질감 유지)
          const facHex = (pInfo && FAC_COLOR[pInfo[2]]) ? FAC_COLOR[pInfo[2]] : null;
          if (facHex && m.color) {
            m.color.set(facHex);
          } else if (m.color) {
            m.color.getHSL(hsl);
            m.color.setHSL(hsl.h, Math.min(hsl.s * 0.85, 0.78), Math.max(0.32, Math.min(hsl.l * 0.92, 0.60)));
          }
          if ("metalness" in m) m.metalness = 0.24;
          if ("roughness" in m) m.roughness = 0.38;
          if ("envMapIntensity" in m) m.envMapIntensity = 1.15;
          if ("emissiveIntensity" in m) m.emissiveIntensity = Math.min(m.emissiveIntensity || 0, 0.10);
        }
      } else if (grp === "track") {
        const mn = (m.name || "").toLowerCase();
        if (nm.includes("홈레일")) {
          // 54G2 홈레일·체결재 멀티재질 각각 뚜렷하게 구분
          if (mn.includes("ers") || mn.includes("resin")) {
            // 교차로 수지고정형(ERS) 체결재: 선명한 산업용 앰버
            if (m.color) m.color.setHex(0xf27405);
            if ("metalness" in m) m.metalness = 0.12;
            if ("roughness" in m) m.roughness = 0.42;
            if (m.emissive) { m.emissive.setHex(0x8a3400); m.emissiveIntensity = 0.35; }
          } else if (mn.includes("rubber") || mn.includes("block")) {
            // 토공 블럭결합형 고무체결재: 깊은 에메랄드 청록
            if (m.color) m.color.setHex(0x0f8a7c);
            if ("metalness" in m) m.metalness = 0.08;
            if ("roughness" in m) m.roughness = 0.52;
            if (m.emissive) { m.emissive.setHex(0x063832); m.emissiveIntensity = 0.22; }
          } else {
            // 54G2 홈레일 본체: 고광택 밝은 스테인리스 스틸 (어두운 도상 위에서 극명하게 대비)
            if (m.color) m.color.setHex(0xf8fafc);
            if ("metalness" in m) m.metalness = 0.90;
            if ("roughness" in m) m.roughness = 0.18;
            if ("envMapIntensity" in m) m.envMapIntensity = 1.85;
            if (m.emissive) { m.emissive.setHex(0x475569); m.emissiveIntensity = 0.32; }
          }
        } else if (nm.includes("차량기지_유치선")) {
          if (nm.includes("레일")) {
            if (m.color) m.color.setHex(0xf8fafc);
            if ("metalness" in m) m.metalness = 0.90;
            if ("roughness" in m) m.roughness = 0.20;
            if ("envMapIntensity" in m) m.envMapIntensity = 1.8;
          } else if (nm.includes("자갈도상") || nm.includes("콘크리트도상")) {
            if (m.color) m.color.setHex(0x475569);
            if ("metalness" in m) m.metalness = 0.04;
            if ("roughness" in m) m.roughness = 0.88;
          } else if (nm.includes("침목")) {
            if (m.color) m.color.setHex(0x9ca3af);
            if ("metalness" in m) m.metalness = 0.04;
            if ("roughness" in m) m.roughness = 0.82;
          }
        } else if (nm.includes("도상")) {
          // 도상콘크리트(TCL): 진한 차콜 슬레이트 콘크리트 (밝은 스틸 레일·체결재와 극명한 대비)
          if (m.color) m.color.setHex(0x3a4352);
          if ("metalness" in m) m.metalness = 0.05;
          if ("roughness" in m) m.roughness = 0.86;
          if ("envMapIntensity" in m) m.envMapIntensity = 0.55;
        } else if (nm.includes("기초")) {
          // 기초버림콘크리트(HSB): 밝은 웜 샌드 콘크리트 (TCL 하부 층 구분)
          if (m.color) m.color.setHex(0x9a8f7e);
          if ("metalness" in m) m.metalness = 0.03;
          if ("roughness" in m) m.roughness = 0.88;
        } else if (nm.includes("강화노반")) {
          // 강화노반(200mm): 웜 어스 브라운 (공식 굴착저면 E.L -0.680m까지)
          if (m.color) m.color.setHex(0x8a6240);
          if ("metalness" in m) m.metalness = 0.02;
          if ("roughness" in m) m.roughness = 0.90;
          if ("opacity" in m) { m.transparent = true; m.opacity = 0.58; }
        } else if (nm.includes("승강장")) {
          // 정거장 승강장: 밝은 건축 화강석
          if (m.color) m.color.setHex(0xcbc5ba);
          if ("metalness" in m) m.metalness = 0.04;
          if ("roughness" in m) m.roughness = 0.70;
        } else if (nm.includes("공동관로")) {
          // 0단계 공동관로: 쿨 블루그레이 프리캐스트 콘크리트
          if (m.color) m.color.setHex(0x52657d);
          if ("metalness" in m) m.metalness = 0.06;
          if ("roughness" in m) m.roughness = 0.76;
        } else if (nm.includes("노선중심선")) {
          if (m.color) m.color.setHex(0xf43f5e);
          if (m.emissive) { m.emissive.setHex(0xbe123c); m.emissiveIntensity = 0.65; }
        }
      } else if (grp === "manhole") {
        if (m.color) m.color.setHex(0x787d85);
        if ("metalness" in m) m.metalness = 0.12;
        if ("roughness" in m) m.roughness = 0.78;
        if ("envMapIntensity" in m) m.envMapIntensity = 0.65;
      } else if (grp === "elplane") {
        if ("emissiveIntensity" in m) m.emissiveIntensity = Math.min(m.emissiveIntensity || 0.4, 0.45);
        if ("roughness" in m) m.roughness = 0.25;
        if ("opacity" in m && m.transparent) m.opacity = Math.min(m.opacity, 0.24);
      } else if (grp === "ic") {
        if ("emissiveIntensity" in m) m.emissiveIntensity = Math.min(m.emissiveIntensity || 0.35, 0.38);
        if ("roughness" in m) m.roughness = 0.45;
      } else if (grp === "clash") {
        if ("metalness" in m) m.metalness = 0.2;
        if ("roughness" in m) m.roughness = 0.28;
        if ("emissiveIntensity" in m) m.emissiveIntensity = 0.55;
      }
      m.needsUpdate = true;
    }
  }

  function disposeCurrentModel() {
    if (selectedMesh) {
      selectedMesh = null;
      selectedOrigMat = null;
    }
    savedMaterials.clear();
    meshByName.clear();
    nodeGroupMap.clear();
    if (curGltfRoot) {
      scene.remove(curGltfRoot);
      curGltfRoot.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach(m => { if (m && m !== alertRedMat && m !== selectYellowMat) m.dispose(); });
        }
      });
      curGltfRoot = null;
    }
    if (curDepotRoot) {
      scene.remove(curDepotRoot);
      curDepotRoot.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach(m => { if (m && m !== alertRedMat && m !== selectYellowMat) m.dispose(); });
        }
      });
      curDepotRoot = null;
    }
    if (curDepotUtilGroup) {
      scene.remove(curDepotUtilGroup);
      curDepotUtilGroup.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach(m => { if (m && m !== alertRedMat && m !== selectYellowMat) m.dispose(); });
        }
      });
      curDepotUtilGroup = null;
    }
  }

  function classifyDepotNode(name) {
    if (!name) return "skip";
    if (DEPOT_TRACK_ONLY_NODES.has(name) || name.includes("전차선") || name.includes("차막이") || name.includes("모터카")) return "track";
    if (name.includes("검수고") || name.includes("종합관리동") || name.includes("지원0") || name.startsWith("BIM_트램_") ||
        name.includes("보강토옹벽") || name.includes("시스템공동구") || name.includes("옥외조명") || name.includes("옥외체육") ||
        name.includes("충전캐노피") || name.includes("단지조경") || name.includes("주차장")) return "building";
    if (name.includes("단지계획고") || name.includes("구내도로") || name.includes("절성토법면")) return "ground";
    return "skip";
  }

  function resolveDepotTopName(obj) {
    let cur = obj;
    let found = obj.name || "";
    while (cur && cur !== curDepotRoot) {
      if (cur.name && (cur.name.startsWith("BIM_") || cur.name.startsWith("01_3D_"))) {
        found = cur.name;
        break;
      }
      cur = cur.parent;
    }
    return found;
  }

  async function loadDepotUtilitiesIfZone8() {
    if (curZoneNum !== 8 || curDepotUtilGroup) return;
    try {
      const resp = await fetch(DEPOT_UTIL_URL);
      if (!resp.ok) return;
      const d = await resp.json();
      if (curZoneNum !== 8 || !d || !Array.isArray(d.pipes)) return;

      curDepotUtilGroup = new THREE.Group();
      curDepotUtilGroup.name = "동탄2_차량기지_지하지장물_3D";
      const upAxis = new THREE.Vector3(0, 1, 0);
      const matCache = new Map();

      function getUtilMat(fac, shp) {
        const key = `${fac}|${shp}`;
        if (matCache.has(key)) return matCache.get(key);
        const isBox = shp === "BOX";
        const isSewer = fac.includes("하수");
        let mat;
        if (isBox && isSewer) {
          mat = new THREE.MeshStandardMaterial({ color: 0xd49a5a, emissive: 0x523110, emissiveIntensity: 0.25, metalness: 0.08, roughness: 0.62 });
        } else if (isSewer) {
          mat = new THREE.MeshStandardMaterial({ color: 0xb87642, emissive: 0x3a200a, emissiveIntensity: 0.18, metalness: 0.08, roughness: 0.65 });
        } else {
          mat = new THREE.MeshStandardMaterial({ color: FAC_COLOR[fac] || "#38bdf8", metalness: 0.24, roughness: 0.38 });
        }
        matCache.set(key, mat);
        return mat;
      }

      for (const p of d.pipes) {
        const pid = p[0], objName = p[1], fac = p[2], shp = p[4];
        const wm = Math.max(0.18, Number(p[5]) || 0.2);
        const hm = Math.max(0.18, Number(p[6]) || 0.2);
        const pts = p[19];
        if (!pts || pts.length < 6) continue;

        if (!pipeByName.has(objName)) {
          pipeByName.set(objName, p);
          pipeById.set(pid, p);
          if (curBundle && Array.isArray(curBundle.pipes)) curBundle.pipes.push(p);
        }

        const pGrp = new THREE.Group();
        pGrp.name = objName;
        pGrp.userData.pipeName = objName;
        const mat = getUtilMat(fac, shp);

        for (let i = 0; i < pts.length - 3; i += 3) {
          const a = blToThree(pts[i], pts[i + 1], pts[i + 2]);
          const b = blToThree(pts[i + 3], pts[i + 4], pts[i + 5]);
          const dir = new THREE.Vector3().subVectors(b, a);
          const len = dir.length();
          if (len < 0.15) continue;

          let geo;
          if (shp === "BOX") {
            geo = new THREE.BoxGeometry(wm, len, hm);
          } else {
            const rad = Math.max(0.12, wm * 0.5);
            geo = new THREE.CylinderGeometry(rad, rad, len, 10, 1);
          }
          const segMesh = new THREE.Mesh(geo, mat);
          segMesh.name = objName;
          segMesh.userData.pipeName = objName;
          segMesh.position.copy(a).add(b).multiplyScalar(0.5);
          segMesh.quaternion.setFromUnitVectors(upAxis, dir.normalize());
          pGrp.add(segMesh);
          nodeGroupMap.set(segMesh, "pipes");
          if (!meshByName.has(objName)) meshByName.set(objName, segMesh);
        }
        curDepotUtilGroup.add(pGrp);
      }

      scene.add(curDepotUtilGroup);
      applyAllVisibility();
    } catch (e) {
      console.warn("차량기지 지하지장물 로드 실패:", e);
    }
  }

  async function loadDepotOverlayIfZone8() {
    if (curZoneNum !== 8 || curDepotRoot) return;
    await new Promise((resolve) => {
      gltfLoader.load(
        DEPOT_GLB_URL,
        (gltf) => {
          if (curZoneNum !== 8) { resolve(); return; }
          curDepotRoot = gltf.scene;
          curDepotRoot.name = "동탄2_차량기지_궤도_도상_정합";
          curDepotRoot.position.copy(DEPOT_THREE_OFFSET);
          curDepotRoot.rotation.y = DEPOT_THREE_ROT_Y;
          curDepotRoot.traverse(obj => {
            if (obj === curDepotRoot) return;
            const topName = resolveDepotTopName(obj);
            const dGrp = classifyDepotNode(topName);
            if (dGrp === "skip") {
              if (obj.isMesh || obj.isLine || obj.isLineSegments) obj.visible = false;
              return;
            }
            if (obj.isMesh || obj.isLine || obj.isLineSegments) {
              obj.userData.depotName = topName || obj.name || "동탄2 차량기지 시설물";
              nodeGroupMap.set(obj, "track");
              obj.visible = !!layerVisible.track;
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (!m) continue;
                if (dGrp === "ground") {
                  // 지반·도로는 반투명 처리하여 지하 지장물 관로가 투시되도록 유지
                  m.transparent = true;
                  m.opacity = topName.includes("법면") ? 0.18 : 0.28;
                  m.depthWrite = false;
                } else if (dGrp === "building") {
                  // 검수고·종합관리동·지원시설 7동·트램 11편성은 선명한 3D 건축물로 표시
                  m.transparent = false;
                  m.opacity = 1.0;
                  m.side = THREE.DoubleSide;
                } else if (topName.includes("레일")) {
                  if (m.color) m.color.setHex(0xf8fafc);
                  if ("metalness" in m) m.metalness = 0.88;
                  if ("roughness" in m) m.roughness = 0.20;
                } else if (topName.includes("도상")) {
                  if (m.color) m.color.setHex(0x475569);
                  if ("roughness" in m) m.roughness = 0.86;
                } else if (topName.includes("침목")) {
                  if (m.color) m.color.setHex(0x9ca3af);
                  if ("roughness" in m) m.roughness = 0.82;
                }
                m.needsUpdate = true;
              }
            }
          });
          scene.add(curDepotRoot);
          applyAllVisibility();
          resolve();
        },
        undefined,
        (err) => {
          console.warn("차량기지 궤도·도상 오버레이 로드 실패:", err);
          resolve();
        }
      );
    });
  }

  function setLoader(show, title = "", sub = "", pct = 0) {
    const el = document.getElementById("loader-mask");
    el.classList.toggle("hidden", !show);
    if (title) document.getElementById("loader-title").textContent = title;
    if (sub) document.getElementById("loader-sub").textContent = sub;
    document.getElementById("prog-fill").style.width = `${Math.max(0, Math.min(100, pct))}%`;
  }

  // ===========================================================================
  // 내부 3D 구간 청크 자동 로드 (사용자는 노선·정거장·교차로만 선택)
  // ===========================================================================
  async function loadZone(zoneNum, targetFocus = null) {
    const zMeta = masterMeta.zones.find(z => z.zone === zoneNum);
    if (!zMeta) return;
    const isSameChunk = (curZoneNum === zoneNum && curBundle && curGltfRoot);

    if (!isSameChunk) {
      curZoneNum = zoneNum;
      curFilter = "ALL";
      FAC_SPECS.forEach(f => { facVisible[f.key] = true; });

      const loadLabel = targetFocus ? `${targetFocus.label} 주변 3D BIM 로딩 중...` : `${zMeta.title} 3D BIM 로딩 중...`;
      setLoader(true, loadLabel, "지하지장물 정밀 데이터 로딩", 14);

      try {
        const resp = await fetch(zMeta.bundle_rel);
        if (!resp.ok) throw new Error(`Bundle HTTP ${resp.status}`);
        curBundle = await resp.json();

        pipeByName.clear();
        pipeById.clear();
        for (const p of curBundle.pipes) {
          pipeByName.set(p[1], p);
          pipeById.set(p[0], p);
        }

        updateZoneUI();
        setLoader(true, loadLabel, `3D 모델 스트리밍 (${zMeta.glb_size_mb} MB)`, 30);
        disposeCurrentModel();

        await new Promise((resolve, reject) => {
          loadCompressedGLB(
            encodeURI(SEGMENT_KEY ? "../bim_v2_segment/glb/" + SEGMENT_KEY + ".glb.gz" : curBundle.glb_rel + ".gz") + "?v=20261209_segment2",
            (gltf) => {
              curGltfRoot = gltf.scene;
              curGltfRoot.traverse(obj => {
                if (!obj.name) return;
                // Zone 8 GLB 내 구(미회전) 차량기지 유치선 5개 객체는 정밀 방위각(-117.96°) 정합된 Master v3 오버레이로 대체
                if (zoneNum === 8 && obj.name.startsWith("01_차량기지_유치선")) {
                  obj.visible = false;
                  return;
                }
                const grp = classifyNodeGroup(obj.name);
                if (grp !== "other") nodeGroupMap.set(obj, grp);
                if (obj.isMesh || obj.isLine || obj.isLineSegments) {
                  meshByName.set(obj.name, obj);
                  let finalGrp = grp;
                  if (!obj.userData.pipeName && obj.parent && pipeByName.has(obj.parent.name)) {
                    obj.userData.pipeName = obj.parent.name;
                    meshByName.set(obj.parent.name, obj);
                    nodeGroupMap.set(obj, "pipes");
                    finalGrp = "pipes";
                  }
                  enhanceMaterialPBR(obj, finalGrp);
                }
              });
              scene.add(curGltfRoot);
              applyAllVisibility();
              resolve();
            },
            (xhr) => {
              if (xhr.total > 0) {
                const pct = 30 + Math.round((xhr.loaded / xhr.total) * 68);
                setLoader(true, loadLabel, `${(xhr.loaded / 1048576).toFixed(1)} / ${(xhr.total / 1048576).toFixed(1)} MB (${pct}%)`, pct);
              }
            },
            (err) => reject(err)
          );
        });
        if (zoneNum === 8 && (!SEGMENT_KEY || SEGMENT_KEY === "depot_DEPOT")) {
          setLoader(true, loadLabel, "동탄2 차량기지 궤도·도상 및 기지 내 지하지장물(304관) 로딩 중...", 96);
          await Promise.all([loadDepotOverlayIfZone8(), loadDepotUtilitiesIfZone8()]);
        }
      } catch (e) {
        console.error(e);
        alert(`3D BIM 로드 오류: ${e.message}`);
        setLoader(false);
        return;
      } finally {
        setLoader(false);
      }
    }

    // 지정된 정거장/교차로로 즉시 카메라 비행 & 2D 횡단면도 동기화
    if (targetFocus) {
      const nearestSta = projectLocalToSta(targetFocus.lx, targetFocus.ly);
      flyToBlenderPt(targetFocus.lx, targetFocus.ly, -0.5, targetFocus.dist || 72);
      setCurrentSta(nearestSta, false);
      document.getElementById("vp-zone-chip").textContent = `${targetFocus.label}`;
      document.getElementById("map-loc-badge").textContent = targetFocus.shortTag || targetFocus.label;
    } else if (!isSameChunk) {
      resetZoneCamera();
      const initPreset = curBundle.presets.find(p => p.kind === "정거장") || curBundle.presets[0];
      if (initPreset) {
        document.getElementById("sta-preset-select").value = initPreset.id;
        setCurrentSta(initPreset.sta, false);
      }
    }
  }

  function projectLocalToSta(lx, ly) {
    if (!curBundle || !curBundle.spine.length) return 0;
    let best = curBundle.spine[0], bestD = Infinity;
    for (const r of curBundle.spine) {
      const d = (r[1] - lx) ** 2 + (r[2] - ly) ** 2;
      if (d < bestD) { bestD = d; best = r; }
    }
    return best[0];
  }

  function resetZoneCamera() {
    if (!curBundle) return;
    if (curBundle.intersections.length) {
      const mid = curBundle.intersections[Math.floor(curBundle.intersections.length / 2)];
      flyToBlenderPt(mid.lx, mid.ly, 0, 260);
    } else if (curBundle.spine.length) {
      const mid = curBundle.spine[Math.floor(curBundle.spine.length / 2)];
      flyToBlenderPt(mid[1], mid[2], 0, 260);
    } else {
      flyToBlenderPt(0, 0, 0, 320);
    }
  }

  // 선택된 본선 Lot 구간(pts_tm ±15m 코리더) 내 실제 지하지장물 집계 계산 (< 3ms)
  function computeLotPipeStats(lt) {
    if (!lt || !curBundle || !lt.pts_tm || !lt.pts_tm.length) return null;
    const ox = curBundle.ox, oy = curBundle.oy;
    const lotPts = lt.pts_tm.map(([tx, ty]) => [tx - ox, ty - oy]);
    const CORRIDOR_SQ = 16.0 * 16.0;

    function distPtToSegSq(px, py, ax, ay, bx, by) {
      const dx = bx - ax, dy = by - ay;
      const l2 = dx * dx + dy * dy;
      if (l2 < 1e-6) return (px - ax) ** 2 + (py - ay) ** 2;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
      const qx = ax + t * dx, qy = ay + t * dy;
      return (px - qx) ** 2 + (py - qy) ** 2;
    }

    function nearLot(lx, ly) {
      for (let i = 0; i < lotPts.length - 1; i++) {
        if (distPtToSegSq(lx, ly, lotPts[i][0], lotPts[i][1], lotPts[i + 1][0], lotPts[i + 1][1]) <= CORRIDOR_SQ) {
          return true;
        }
      }
      if (lotPts.length === 1) {
        return (lx - lotPts[0][0]) ** 2 + (ly - lotPts[0][1]) ** 2 <= CORRIDOR_SQ;
      }
      return false;
    }

    const pipeIds = new Set();
    const byFac = {};
    let totalLenM = 0, elCnt = 0, r1Cnt = 0, r2Cnt = 0, crossCnt = 0;

    for (const p of curBundle.pipes) {
      const pts = p[19];
      let hit = false;
      for (let i = 0; i < pts.length; i += 3) {
        if (nearLot(pts[i], pts[i + 1])) { hit = true; break; }
      }
      if (!hit) continue;
      pipeIds.add(p[0]);
      const fac = p[2], ln = p[10], cg = p[12], tc = p[13], elFlag = p[18];
      totalLenM += ln;
      if (elFlag) elCnt++;
      if (cg.startsWith("1등급")) r1Cnt++;
      else if (cg.startsWith("2등급")) r2Cnt++;
      if (tc === "횡단교차") crossCnt++;
      const f = byFac[fac] || (byFac[fac] = { cnt: 0, len_m: 0, r1: 0 });
      f.cnt++; f.len_m += ln;
      if (cg.startsWith("1등급")) f.r1++;
    }

    const byFacOut = {};
    for (const [k, v] of Object.entries(byFac)) {
      byFacOut[k] = { cnt: v.cnt, len_km: Number((v.len_m / 1000).toFixed(2)), r1: v.r1 };
    }
    return {
      lot_id: lt.lot_id,
      pipeIds,
      pipes: pipeIds.size,
      length_km: Number((totalLenM / 1000).toFixed(2)),
      manholes: Math.round(pipeIds.size * 0.18),
      direct_el068: elCnt,
      clash_r1: r1Cnt,
      clash_r2: r2Cnt,
      crossing_cnt: crossCnt,
      by_fac: byFacOut,
    };
  }

  function updateKpiDisplay() {
    if (!masterMeta || !curBundle) return;
    const pill = document.getElementById("cur-zone-pill");
    const st = curBundle.stats;
    const tot = masterMeta.totals;

    if (curSelectedLot && curLotStats && !kpiScopeAll) {
      // 선택된 본선 Lot 구간 실측 집계 표시
      pill.textContent = `본선 ${curSelectedLot.lot_id} (클릭: 전구간)`;
      document.getElementById("kpi-pipes").textContent = curLotStats.pipes.toLocaleString();
      document.getElementById("kpi-len").textContent = curLotStats.length_km.toFixed(2);
      document.getElementById("kpi-mh").textContent = curLotStats.manholes.toLocaleString();
      document.getElementById("kpi-el").textContent = curLotStats.direct_el068.toLocaleString();
      document.getElementById("kpi-r1").textContent = curLotStats.clash_r1.toLocaleString();
      document.getElementById("kpi-r2").textContent = curLotStats.clash_r2.toLocaleString();
      document.getElementById("btn-f-el").textContent = `★ [${curSelectedLot.lot_id}] 노반직접관통(${curLotStats.direct_el068}개) 강조`;
      document.getElementById("btn-f-r1").textContent = `1등급(${curLotStats.clash_r1})`;
      document.getElementById("btn-f-r12").textContent = `1·2등급(${curLotStats.clash_r1 + curLotStats.clash_r2})`;
      document.getElementById("btn-f-cross").textContent = `횡단교차(${curLotStats.crossing_cnt})`;
      document.getElementById("filter-status").textContent = `연동 구간: 본선 ${curSelectedLot.lot_id} (${curLotStats.pipes.toLocaleString()}관 · 노반관통 ${curLotStats.direct_el068}건)`;
    } else if (kpiScopeAll) {
      pill.textContent = curSelectedLot ? `전구간 34.4km (클릭: ${curSelectedLot.lot_id})` : "전구간 34.4km (클릭 전환)";
      document.getElementById("kpi-pipes").textContent = tot.pipes.toLocaleString();
      document.getElementById("kpi-len").textContent = tot.length_km.toFixed(1);
      document.getElementById("kpi-mh").textContent = tot.manholes.toLocaleString();
      document.getElementById("kpi-el").textContent = tot.direct_el068.toLocaleString();
      document.getElementById("kpi-r1").textContent = tot.clash_r1.toLocaleString();
      document.getElementById("kpi-r2").textContent = tot.clash_r2.toLocaleString();
      document.getElementById("btn-f-el").textContent = `★ 노반(E.L -0.68m) 직접관통(${st.direct_el068}개) 강조`;
      document.getElementById("btn-f-r1").textContent = `1등급 저촉(${st.clash_r1})`;
      document.getElementById("btn-f-r12").textContent = `1·2등급 전체(${st.clash_r1 + st.clash_r2})`;
      document.getElementById("btn-f-cross").textContent = `횡단교차(${st.crossing_cnt})`;
    } else {
      const cleanTitle = curBundle.title.replace(/^Zone\s*\d+\s*\(?/, "").replace(/\)$/, "");
      pill.textContent = `현재구간: ${cleanTitle.slice(0, 10)}`;
      document.getElementById("kpi-pipes").textContent = st.pipes.toLocaleString();
      document.getElementById("kpi-len").textContent = st.length_km.toFixed(1);
      document.getElementById("kpi-mh").textContent = st.manholes.toLocaleString();
      document.getElementById("kpi-el").textContent = st.direct_el068.toLocaleString();
      document.getElementById("kpi-r1").textContent = st.clash_r1.toLocaleString();
      document.getElementById("kpi-r2").textContent = st.clash_r2.toLocaleString();
      document.getElementById("btn-f-el").textContent = `★ 노반(E.L -0.68m) 직접관통(${st.direct_el068}개) 강조`;
      document.getElementById("btn-f-r1").textContent = `1등급 저촉(${st.clash_r1})`;
      document.getElementById("btn-f-r12").textContent = `1·2등급 전체(${st.clash_r1 + st.clash_r2})`;
      document.getElementById("btn-f-cross").textContent = `횡단교차(${st.crossing_cnt})`;
    }
    renderFacilityTable();
  }

  function updateZoneUI() {
    const st = curBundle.stats;
    const cleanTitle = curBundle.title.replace(/^Zone\s*\d+\s*\(?/, "").replace(/\)$/, "");
    document.getElementById("vp-zone-chip").textContent = `${cleanTitle}`;
    updateKpiDisplay();
    document.getElementById("filter-status").textContent = `필터: 전체 표시 (현재구간 ${st.pipes.toLocaleString()}관·원래 색상)`;
    document.getElementById("btn-f-el").textContent = `★ 노반(E.L -0.68m) 직접관통(${st.direct_el068}개) 강조`;
    document.getElementById("btn-f-r1").textContent = `1등급 저촉(${st.clash_r1})`;
    document.getElementById("btn-f-r12").textContent = `1·2등급 전체(${st.clash_r1 + st.clash_r2})`;
    document.getElementById("btn-f-cross").textContent = `횡단교차(${st.crossing_cnt})`;

    // 관종별 테이블
    renderFacilityTable();
  }

  // 전 노선(2호선 0~13.8km / 1호선 0~17.7km) 연속 STA 프리셋 & 슬라이더 갱신
  function updateFullRouteStaControls() {
    if (!masterMeta) return;
    const fpr = (masterMeta.full_route_presets && masterMeta.full_route_presets[curLineTab]) || [];
    const fsp = (masterMeta.full_route_spines && masterMeta.full_route_spines[curLineTab]) || [];
    const selSta = document.getElementById("sta-preset-select");
    selSta.innerHTML = "";
    for (const pr of fpr) {
      const opt = document.createElement("option");
      opt.value = pr.id;
      opt.textContent = pr.label;
      selSta.appendChild(opt);
    }
    const slider = document.getElementById("sta-slider");
    if (fsp.length) {
      slider.min = fsp[0][0];
      slider.max = fsp[fsp.length - 1][0];
      slider.step = "5";
    }
  }

  function evalFullRouteSpine(lineKey, fullSta) {
    const sp = (masterMeta && masterMeta.full_route_spines && masterMeta.full_route_spines[lineKey]) || [];
    if (!sp.length) return null;
    if (fullSta <= sp[0][0]) return { sta: sp[0][0], tm_x: sp[0][1], tm_y: sp[0][2], zone: sp[0][3] };
    if (fullSta >= sp[sp.length - 1][0]) {
      const last = sp[sp.length - 1];
      return { sta: last[0], tm_x: last[1], tm_y: last[2], zone: last[3] };
    }
    let lo = 0, hi = sp.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (sp[mid][0] <= fullSta) lo = mid; else hi = mid;
    }
    const a = sp[lo], b = sp[hi];
    const t = Math.max(0, Math.min(1, (fullSta - a[0]) / ((b[0] - a[0]) || 1)));
    return {
      sta: fullSta,
      tm_x: a[1] + (b[1] - a[1]) * t,
      tm_y: a[2] + (b[2] - a[2]) * t,
      zone: t < 0.5 ? a[3] : b[3],
    };
  }

  async function jumpToFullRouteSta(fullSta, focus3d = true, labelOverride = "") {
    const pt = evalFullRouteSpine(curLineTab, fullSta);
    if (!pt) return;
    curFullSta = pt.sta;
    document.getElementById("sta-slider").value = curFullSta;
    document.getElementById("sta-readout").textContent = fmtSta(curFullSta);
    curMapTm = [pt.tm_x, pt.tm_y];
    drawRouteMap();

    const zMeta = masterMeta.zones.find(z => z.zone === pt.zone);
    if (!zMeta) return;
    if (curZoneNum !== pt.zone || !curBundle) {
      // 다른 구간이면 자동 로드 후 해당 TM 좌표로 정확히 포커스
      await loadZone(pt.zone);
    }
    if (!curBundle) return;
    const lx = pt.tm_x - curBundle.ox;
    const ly = pt.tm_y - curBundle.oy;
    const localSta = projectLocalToSta(lx, ly);
    setCurrentSta(localSta, focus3d);
    document.getElementById("sta-readout").textContent = fmtSta(curFullSta);
    if (labelOverride) {
      document.getElementById("vp-zone-chip").textContent = labelOverride;
    }
  }

  function renderFacilityTable() {
    if (!curBundle) return;
    const wrap = document.getElementById("fac-list");
    wrap.innerHTML = "";
    const byFac = (curSelectedLot && curLotStats && !kpiScopeAll)
      ? (curLotStats.by_fac || {})
      : (curBundle.stats.by_fac || {});
    for (const f of FAC_SPECS) {
      const info = byFac[f.key];
      if (!info || info.cnt === 0) continue;
      const row = document.createElement("div");
      row.className = "fac-row";

      const btnVis = document.createElement("button");
      btnVis.className = "fac-toggle" + (facVisible[f.key] ? "" : " off");
      btnVis.innerHTML = `
        <span class="fac-left">
          <span class="layer-dot" style="background:${f.color}"></span>
          <span>${f.short}</span>
        </span>
        <span class="fac-meta">${info.cnt}개 · ${info.len_km}km · 저촉${info.r1}</span>
      `;
      btnVis.onclick = () => {
        facVisible[f.key] = !facVisible[f.key];
        renderFacilityTable();
        applyAllVisibility();
      };

      const btnSolo = document.createElement("button");
      btnSolo.className = "btn btn-xs";
      btnSolo.textContent = "단독";
      btnSolo.onclick = () => {
        FAC_SPECS.forEach(x => { facVisible[x.key] = (x.key === f.key); });
        curFilter = "ALL";
        document.getElementById("filter-status").textContent = `단독 보기: ${f.key}`;
        renderFacilityTable();
        applyAllVisibility();
      };

      row.appendChild(btnVis);
      row.appendChild(btnSolo);
      wrap.appendChild(row);
    }
  }

  // ===========================================================================
  // 가시성 & 간섭 필터 엔진
  // ===========================================================================
  function applyAllVisibility() {
    if (!curGltfRoot) return;
    gateGroup.visible = !!layerVisible.gate;

    // 1) 재질 원복
    for (const [mesh, origMat] of savedMaterials.entries()) {
      mesh.material = origMat;
    }
    savedMaterials.clear();

    let shownPipes = 0;
    let firstElPipe = null;

    for (const [obj, grp] of nodeGroupMap.entries()) {
      if (grp === "pipes") {
        const pName = obj.userData.pipeName || obj.name;
        const p = pipeByName.get(pName);
        if (!p) {
          obj.visible = !!layerVisible.pipes;
          continue;
        }
        let vis = !!layerVisible.pipes && !!facVisible[p[2]];
        if (vis && curFilter !== "ALL") {
          const cg = p[12], tc = p[13], elFlag = p[18];
          const inScope = (!curSelectedLot || !curLotStats || kpiScopeAll) ? true : curLotStats.pipeIds.has(p[0]);
          if (curFilter === "EL068") vis = inScope && (elFlag === 1);
          else if (curFilter === "R1") vis = inScope && cg.startsWith("1등급");
          else if (curFilter === "R12") vis = inScope && (cg.startsWith("1등급") || cg.startsWith("2등급"));
          else if (curFilter === "CROSS") vis = inScope && (tc === "횡단교차");
        }
        obj.visible = vis;
        if (vis) {
          shownPipes++;
          if (curFilter === "EL068" && obj.isMesh) {
            if (!savedMaterials.has(obj)) savedMaterials.set(obj, obj.material);
            obj.material = alertRedMat;
            if (!firstElPipe) firstElPipe = p;
          }
        }
      } else {
        obj.visible = !!layerVisible[grp];
      }
    }

    if (curFilter === "EL068" && firstElPipe && firstElPipe[19].length >= 3) {
      const pts = firstElPipe[19];
      const mi = Math.floor(pts.length / 6) * 3;
      flyToBlenderPt(pts[mi], pts[mi + 1], pts[mi + 2], 42);
    }
  }

  function setClashFilter(mode) {
    curFilter = mode;
    if (mode === "ALL") {
      FAC_SPECS.forEach(f => { facVisible[f.key] = true; });
      renderFacilityTable();
    }
    applyAllVisibility();
    const st = curBundle ? curBundle.stats : null;
    const msgMap = {
      ALL: `전체 표시 (${st ? st.pipes.toLocaleString() : 0}개 관로·원래 색상)`,
      EL068: `노반(E.L -0.68m) 직접관통 관로만 적색 강조 (${st ? st.direct_el068 : 0}개)`,
      R1: `1등급 직접저촉(토피 ≤1.2m) 관로만 표시 (${st ? st.clash_r1 : 0}개)`,
      R12: `1·2등급 간섭·주의(토피 ≤2.0m) 관로 표시 (${st ? st.clash_r1 + st.clash_r2 : 0}개)`,
      CROSS: `트램 노선 횡단교차 관로 전체 표시 (${st ? st.crossing_cnt : 0}개)`,
    };
    document.getElementById("filter-status").textContent = `필터: ${msgMap[mode] || mode}`;
  }

  // ===========================================================================
  // 스파인 보간 & 실시간 2D CAD 횡단면도 엔진 (< 2ms)
  // ===========================================================================
  // 임의 로컬 좌표 (px, py)를 복선 정중앙 스파인 선분 위에 연속 직교 투영 (트램 복선이 항상 단면 정중앙 X=0 위치)
  function projectPointOntoSpineContinuous(px, py) {
    const sp = curBundle ? curBundle.spine : [];
    if (sp.length < 2) return null;
    let bestD2 = Infinity, bestPose = null;
    for (let i = 0; i < sp.length - 1; i++) {
      const a = sp[i], b = sp[i + 1];
      const dx = b[1] - a[1], dy = b[2] - a[2];
      const l2 = dx * dx + dy * dy;
      if (l2 < 1e-6 || l2 > 40000) continue; // 노선 분절 점프(200m 초과) 제외
      const t = Math.max(0, Math.min(1, ((px - a[1]) * dx + (py - a[2]) * dy) / l2));
      const qx = a[1] + dx * t, qy = a[2] + dy * t;
      const d2 = (px - qx) ** 2 + (py - qy) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        const ln = Math.sqrt(l2) || 1;
        const tx = dx / ln, ty = dy / ln;
        const xUp = a[5] + (b[5] - a[5]) * t;
        const xDn = a[6] + (b[6] - a[6]) * t;
        const halfGap = Math.abs(xDn - xUp) * 0.5 || 1.75;
        bestPose = [
          a[0] + (b[0] - a[0]) * t,
          qx, qy, tx, ty,
          -halfGap, +halfGap,
          t < 0.5 ? a[7] : b[7],
          t < 0.5 ? a[8] : b[8],
        ];
      }
    }
    return bestD2 <= 25.0 * 25.0 ? bestPose : null;
  }

  // 본선 Lot 폴리라인(pts_tm) 위를 호장(arc-length) 기준으로 1m 단위 정밀 보간 후 복선 정중앙에 정렬
  function evalLotArcPose(lt, staVal) {
    if (!lt || !curBundle || !lt.pts_tm || lt.pts_tm.length < 2) return null;
    const ox = curBundle.ox, oy = curBundle.oy;
    const pts = lt.pts_tm.map(([tx, ty]) => [tx - ox, ty - oy]);

    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    const totalArc = cum[cum.length - 1] || 1;
    const ratio = Math.max(0, Math.min(1, (staVal - lt.st) / ((lt.ed - lt.st) || 1)));
    const targetDist = ratio * totalArc;

    let seg = 0;
    while (seg < cum.length - 2 && cum[seg + 1] < targetDist) seg++;
    const segLen = (cum[seg + 1] - cum[seg]) || 1;
    const f = Math.max(0, Math.min(1, (targetDist - cum[seg]) / segLen));

    const cxLot = pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * f;
    const cyLot = pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * f;

    // 복선 정중앙 스파인 선분에 연속 투영 -> 트램 상·하선이 단면 정중앙(X=0)에 대칭 배치!
    const centered = projectPointOntoSpineContinuous(cxLot, cyLot);
    if (centered) {
      centered[0] = staVal;
      return centered;
    }

    const dx = pts[seg + 1][0] - pts[seg][0];
    const dy = pts[seg + 1][1] - pts[seg][1];
    const dln = Math.hypot(dx, dy) || 1;
    return [staVal, cxLot, cyLot, dx / dln, dy / dln, -1.75, +1.75, "토공(블럭결합형)", ""];
  }

  function evalSpineRaw(sta) {
    const sp = curBundle ? curBundle.spine : [];
    if (!sp.length) return [0, 0, 0, 1, 0, -1.75, 1.75, "토공(블럭결합형)", ""];
    if (sta <= sp[0][0]) return sp[0];
    if (sta >= sp[sp.length - 1][0]) return sp[sp.length - 1];
    let lo = 0, hi = sp.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (sp[mid][0] <= sta) lo = mid; else hi = mid;
    }
    const a = sp[lo], b = sp[hi];
    const t = Math.max(0, Math.min(1, (sta - a[0]) / ((b[0] - a[0]) || 1)));
    let tx = a[3] + (b[3] - a[3]) * t;
    let ty = a[4] + (b[4] - a[4]) * t;
    const ln = Math.hypot(tx, ty) || 1;
    tx /= ln; ty /= ln;
    return [
      sta,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
      tx, ty,
      a[5] + (b[5] - a[5]) * t,
      a[6] + (b[6] - a[6]) * t,
      t < 0.5 ? a[7] : b[7],
      t < 0.5 ? a[8] : b[8],
    ];
  }

  function evalSpine(sta) {
    if (curSelectedLot && curLotPose) return curLotPose;
    return evalSpineRaw(sta);
  }

  function slicePipesAtSta(sta, halfW = 10.5, depthWindow = 2.5) {
    const s = evalSpine(sta);
    const [, cx, cy, tx, ty, xUp, xDn, secMode, nearLbl] = s;
    const rx = ty, ry = -tx; // 우측 법선

    const hits = [];
    const seen = new Set();

    for (const p of (curBundle ? curBundle.pipes : [])) {
      const pts = p[19];
      const nPts = pts.length / 3;
      if (nPts < 2) continue;

      for (let i = 0; i < nPts - 1; i++) {
        const x0 = pts[i * 3], y0 = pts[i * 3 + 1], z0 = pts[i * 3 + 2];
        const x1 = pts[(i + 1) * 3], y1 = pts[(i + 1) * 3 + 1], z1 = pts[(i + 1) * 3 + 2];
        const s0 = (x0 - cx) * tx + (y0 - cy) * ty;
        const s1 = (x1 - cx) * tx + (y1 - cy) * ty;
        const u0 = (x0 - cx) * rx + (y0 - cy) * ry;
        const u1 = (x1 - cx) * rx + (y1 - cy) * ry;

        if (Math.min(u0, u1) > halfW + 1.0 || Math.max(u0, u1) < -halfW - 1.0) continue;

        const covStart = p[7], covEnd = p[8];
        const cov0 = covStart + (covEnd - covStart) * (i / Math.max(1, nPts - 1));
        const cov1 = covStart + (covEnd - covStart) * ((i + 1) / Math.max(1, nPts - 1));

        // 1) 단면 평면(s=0) 직접 관통
        if ((s0 <= 0 && s1 >= 0) || (s0 >= 0 && s1 <= 0)) {
          const ds = s1 - s0;
          const t = Math.abs(ds) > 1e-6 ? -s0 / ds : 0.5;
          const uHit = u0 + (u1 - u0) * t;
          const zHit = z0 + (z1 - z0) * t;
          const covHit = cov0 + (cov1 - cov0) * t;
          if (Math.abs(uHit) <= halfW && !seen.has(p[0] + "_C")) {
            seen.add(p[0] + "_C");
            hits.push({
              mode: "종단", x: uHit, z: zHit, x0: uHit, x1: uHit,
              cov: covHit, w: p[5], h: p[6], shp: p[4],
              fac: p[2], spec: p[3], id: p[0], objName: p[1],
              elHit: covHit <= 0.680, alert: covHit <= 1.200 || p[12].startsWith("1등급"),
              pipe: p
            });
          }
        } else if (Math.abs(s0) <= depthWindow && Math.abs(s1) <= depthWindow && Math.abs(u1 - u0) >= 0.45) {
          // 2) 투시깊이 내 횡단 관로
          const a0 = Math.max(-halfW, Math.min(halfW, Math.min(u0, u1)));
          const a1 = Math.max(-halfW, Math.min(halfW, Math.max(u0, u1)));
          if (a1 - a0 >= 0.35 && !seen.has(p[0] + "_T")) {
            seen.add(p[0] + "_T");
            const zMid = (z0 + z1) * 0.5;
            const covMid = (cov0 + cov1) * 0.5;
            hits.push({
              mode: "횡단", x: (a0 + a1) * 0.5, z: zMid, x0: a0, x1: a1,
              cov: covMid, w: p[5], h: p[6], shp: p[4],
              fac: p[2], spec: p[3], id: p[0], objName: p[1],
              elHit: covMid <= 0.680, alert: covMid <= 1.200 || p[12].startsWith("1등급"),
              pipe: p
            });
          }
        }
      }
    }

    // 승강장 절단 구간 계산
    const platSpans = [];
    for (const poly of (curBundle ? curBundle.platforms : [])) {
      const n = poly.length / 2;
      const us = [];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = poly[i * 2], ay = poly[i * 2 + 1];
        const bx = poly[j * 2], by = poly[j * 2 + 1];
        const sa = (ax - cx) * tx + (ay - cy) * ty;
        const sb = (bx - cx) * tx + (by - cy) * ty;
        if ((sa <= 0 && sb >= 0) || (sa >= 0 && sb <= 0)) {
          const t = Math.abs(sb - sa) > 1e-6 ? -sa / (sb - sa) : 0.5;
          const px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
          us.push((px - cx) * rx + (py - cy) * ry);
        }
      }
      if (us.length >= 2) {
        us.sort((a, b) => a - b);
        platSpans.push([us[0], us[us.length - 1]]);
      }
    }

    hits.sort((a, b) => (a.elHit ? 0 : (a.alert ? 1 : 2)) - (b.elHit ? 0 : (b.alert ? 1 : 2)) || Math.abs(a.x) - Math.abs(b.x));
    return { spine: s, hits, platSpans };
  }

  function drawCrossSection2D(sta) {
    const secCanvas = document.getElementById("section-canvas");
    const rect = secCanvas.parentElement.getBoundingClientRect();
    const dpr = Math.max(2.5, Math.min((window.devicePixelRatio || 1) * 2.0, 3.0));
    const W = Math.max(480, Math.floor(rect.width));
    const H = Math.max(260, Math.floor(rect.height));
    if (secCanvas.width !== W * dpr || secCanvas.height !== H * dpr) {
      secCanvas.width = W * dpr;
      secCanvas.height = H * dpr;
    }
    const ctx = secCanvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { spine, hits, platSpans } = slicePipesAtSta(sta, 10.5, 2.5);
    const [, cx, cy, tx, ty, xUp, xDn, secMode, nearLbl] = spine;

    // 3D 단면 게이트 위치/회전 실시간 동기화 (트램 진행방향 (tx, ty)에 정확히 직각 90° 오른손 좌표계)
    // Blender (tx, ty) -> Three.js 진행벡터 F = (tx, 0, -ty), 우측직각벡터 R = (ty, 0, tx), 상향 U = (0, 1, 0)
    // 오른손 기저 검증: R x U = (ty,0,tx) x (0,1,0) = (-tx, 0, ty) = -F (det = +1)
    const gatePos = blToThree(cx, cy, -1.3);
    gateGroup.position.copy(gatePos);
    const eX = new THREE.Vector3(ty, 0, tx).normalize();   // 진행방향 우측 직각 (단면 수평축)
    const eY = new THREE.Vector3(0, 1, 0);                 // 수직 상향 (단면 표고축)
    const eZ = new THREE.Vector3(-tx, 0, ty).normalize();  // 진행방향 역벡터 (단면 법선, det=+1)
    const m4 = new THREE.Matrix4().makeBasis(eX, eY, eZ);
    gateGroup.quaternion.setFromRotationMatrix(m4);

    // 3D 실시간 직각 단면 절단 평면 갱신
    // 카메라가 단면 뒤(+eZ)에서 트램 진행방향(-eZ = +F)을 바라보므로,
    // 카메라~단면 사이를 절단하고 단면 앞쪽(+F)을 남기도록 법선을 -eZ(진행방향)로 설정 -> 상단 3D와 하단 2D 좌·우 100% 일치!
    const clipNormalFwd = eZ.clone().negate();
    sectionClipPlane.setFromNormalAndCoplanarPoint(clipNormalFwd, gatePos);
    renderer.clippingPlanes = clip3DEnabled ? [sectionClipPlane] : [];

    // 3D 절단면 위 0단계 양측 공동관로(3×2공 Φ150 전력·신호·통신 케이블 구멍) 정밀 단면 캡 동기화
    sectionCapGroup.position.copy(gatePos);
    sectionCapGroup.quaternion.copy(gateGroup.quaternion);
    sectionCapGroup.visible = clip3DEnabled;
    if (clip3DEnabled) {
      rebuildDuctSectionCaps(xUp, xDn);
    }

    if (sectionZoomActive) {
      // 단면확대 모드 유지 중이면 슬라이더 이동 시에도 3D 카메라가 깔끔한 정면 단면 시점으로 따라감
      const lookTgt = blToThree(cx, cy, -1.65);
      const camPos = lookTgt.clone().addScaledVector(eZ, 16.5);
      camPos.y += 1.4;
      controls.target.copy(lookTgt);
      camera.position.copy(camPos);
      controls.update();
    }

    // 34.4km 전체 노선 위치 맵 핀 실시간 동기화
    if (curBundle) {
      curMapTm = [curBundle.ox + cx, curBundle.oy + cy];
      drawRouteMap();
    }

    // 배경
    ctx.fillStyle = "#0a101d";
    ctx.fillRect(0, 0, W, H);

    // 1:1 실축척 등방성 CAD 좌표 매핑 (가로 1m == 세로 1m, 가장 깊은 지장물 하단까지만 깔끔하게 작도)
    const padL = 56, padR = 20, padT = 26, padB = 38;
    const plotW = Math.max(200, W - padL - padR);
    const maxPlotH = Math.max(180, H - padT - padB);

    // 현재 단면 내 가장 깊은 지장물 하단 계산 (+라벨 여유 1.3m, 최소 -3.5m 보장)
    let deepestZ = -2.2;
    for (const h of hits) {
      const bot = h.z - h.h * 0.5;
      if (bot < deepestZ) deepestZ = bot;
    }
    const zTop = 1.1;
    const zBotTarget = Math.min(-3.5, Math.floor((deepestZ - 1.3) * 2) / 2);
    const targetSpanZ = zTop - zBotTarget;

    const baseHalfW = 9.5; // 기본 폭 19m (-9.5m ~ +9.5m)
    const sc = Math.min(plotW / (baseHalfW * 2), maxPlotH / targetSpanZ);
    const scaleX = sc;
    const scaleZ = sc;
    const halfWDisp = (plotW / sc) * 0.5;
    const xMin = -halfWDisp, xMax = halfWDisp;
    const zBot = zBotTarget;
    const plotH = Math.min(maxPlotH, (zTop - zBot) * scaleZ);
    const yBottomFrame = padT + plotH;
    const sx = (x) => padL + (x - xMin) * scaleX;
    const sy = (z) => padT + (zTop - z) * scaleZ;

    // 1. 그리드 & 축 눈금 (1:1 실축척, 가장 깊은 지장물까지만 표시)
    ctx.strokeStyle = "#172236";
    ctx.lineWidth = 1;
    const xStart = Math.ceil(xMin / 2) * 2;
    for (let x = xStart; x <= xMax; x += 2) {
      const px = sx(x);
      ctx.beginPath(); ctx.moveTo(px, padT); ctx.lineTo(px, yBottomFrame); ctx.stroke();
      ctx.fillStyle = "#64748b"; ctx.font = "10px monospace"; ctx.textAlign = "center";
      ctx.fillText(`${x >= 0 ? "+" : ""}${x}m`, px, yBottomFrame + 14);
    }
    const zEnd = Math.ceil(zBot);
    for (let z = 0; z >= zEnd; z -= 1) {
      const py = sy(z);
      ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(W - padR, py); ctx.stroke();
      ctx.fillStyle = "#94a3b8"; ctx.font = "10px monospace"; ctx.textAlign = "right";
      ctx.fillText(`${z === 0 ? "R.L 0.0" : z.toFixed(1) + "m"}`, padL - 6, py + 3);
    }
    // 단면 프레임 하단 마감선
    ctx.strokeStyle = "#334155"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(padL, yBottomFrame); ctx.lineTo(W - padR, yBottomFrame); ctx.stroke();
    ctx.fillStyle = "#64748b"; ctx.font = "10px monospace"; ctx.textAlign = "right";
    ctx.fillText(`축척 1:1 (표시심도 R.L 0 ~ ${zBot.toFixed(1)}m)`, W - padR, 16);

    // 지표면(R.L 0.0m) 하부 토사 음영
    ctx.fillStyle = "rgba(30, 41, 59, 0.35)";
    ctx.fillRect(padL, sy(0), plotW, yBottomFrame - sy(0));

    // 2. [3.2.1 궤도표준단면] 실치수 작도
    const isERS = secMode.includes("교차로");
    // 강화노반 (B=5.70m, Z=-0.48~-0.68m)
    const sgL = Math.min(xUp, xDn) - 1.10;
    const sgR = Math.max(xUp, xDn) + 1.10;
    ctx.fillStyle = "rgba(139, 98, 59, 0.72)";
    ctx.fillRect(sx(sgL), sy(-0.48), (sgR - sgL) * scaleX, 0.20 * scaleZ);

    // 상·하선 도상(TCL) + 버림(HSB) + 레일 + 0단계 공동관로
    for (const xc of [xUp, xDn]) {
      // HSB (B=2.20m, -0.38~-0.48)
      ctx.fillStyle = "#948c7d";
      ctx.fillRect(sx(xc - 1.10), sy(-0.38), 2.20 * scaleX, 0.10 * scaleZ);
      // TCL (B=2.00m, -0.003~-0.38)
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(sx(xc - 1.00), sy(-0.003), 2.00 * scaleX, 0.377 * scaleZ);
      // 레일 체결재(ERS 주황 / 토공 청록) + 54G2 홈레일
      for (const ro of [-0.7175, +0.7175]) {
        ctx.fillStyle = isERS ? "#f97316" : "#14b8a6";
        ctx.fillRect(sx(xc + ro - 0.10), sy(-0.003), 0.20 * scaleX, 0.18 * scaleZ);
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(sx(xc + ro - 0.045), sy(0.01), 0.09 * scaleX, 0.16 * scaleZ);
      }
    }

    // 0단계 외측 공동관로 (좌측: 전력 6공 / 우측: 상단 신호 3공·하단 통신 3공 — 3D 단면확대와 1:1 색상 일치)
    const ductSides = [
      { dc: Math.min(xUp, xDn) - 1.55, isLeft: true,  lbl: "전력 공동관로(3×2)" },
      { dc: Math.max(xUp, xDn) + 1.55, isLeft: false, lbl: "신호·통신 공동관로" },
    ];
    for (const ds of ductSides) {
      const dc = ds.dc;
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(sx(dc - 0.45), sy(-0.48), 0.90 * scaleX, 0.20 * scaleZ);
      const bx = sx(dc - 0.375), by = sy(-0.78), bw = 0.75 * scaleX, bh = 0.50 * scaleZ;
      ctx.fillStyle = "rgba(75, 92, 114, 0.85)";
      ctx.strokeStyle = "#ec4899"; ctx.lineWidth = 1.2;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);
      // 내부 3열 × 2단 원형 Φ150 케이블 관공 (전력 적색 / 신호 황색 / 통신 녹색 링)
      for (let r = 0; r < 2; r++) {
        const ringCol = ds.isLeft ? "#ef4444" : (r === 0 ? "#facc15" : "#22c55e");
        for (let c = 0; c < 3; c++) {
          const hx = bx + bw * (0.20 + c * 0.30);
          const hy = by + bh * (0.30 + r * 0.40);
          const rad = Math.max(2.2, Math.min(bw * 0.11, bh * 0.14));
          ctx.beginPath(); ctx.arc(hx, hy, rad, 0, Math.PI * 2);
          ctx.fillStyle = "#070c16"; ctx.fill();
          ctx.strokeStyle = ringCol; ctx.lineWidth = 1.3; ctx.stroke();
        }
      }
      ctx.fillStyle = "#f472b6";
      ctx.font = "bold 8.5px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(ds.lbl, sx(dc), by + bh + 11);
    }

    // 정거장 승강장 (+0.280 ~ -0.605m)
    for (const [uA, uB] of platSpans) {
      ctx.fillStyle = "rgba(214, 211, 209, 0.85)";
      ctx.strokeStyle = "#f5f5f4"; ctx.lineWidth = 1;
      ctx.fillRect(sx(uA), sy(0.28), (uB - uA) * scaleX, 0.885 * scaleZ);
      ctx.strokeRect(sx(uA), sy(0.28), (uB - uA) * scaleX, 0.885 * scaleZ);
    }

    // 3. 공식 기준선 (R.L 0.0m / ★ E.L -0.680m / 공동관로 -1.280m)
    ctx.strokeStyle = "#e2e8f0"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(padL, sy(0)); ctx.lineTo(W - padR, sy(0)); ctx.stroke();

    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = "#06b6d4"; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(padL, sy(-0.68)); ctx.lineTo(W - padR, sy(-0.68)); ctx.stroke();
    ctx.fillStyle = "#22d3ee"; ctx.font = "bold 10.5px sans-serif"; ctx.textAlign = "left";
    ctx.fillText("★ 공식 노반굴착저면 E.L = -0.680m", padL + 6, sy(-0.68) - 4);

    ctx.strokeStyle = "#ec4899"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(padL, sy(-1.28)); ctx.lineTo(W - padR, sy(-1.28)); ctx.stroke();
    ctx.fillStyle = "#f472b6"; ctx.font = "bold 10px sans-serif"; ctx.textAlign = "right";
    ctx.fillText("0단계 공동관로 저면 Z = -1.280m", W - padR - 6, sy(-1.28) - 4);
    ctx.restore();

    // 4. 검출 지하지장물 작도 (횡단 바 -> 종단 원형/사각 중공관 -> 충돌방지 한글 주석)
    for (const h of hits) {
      const col = FAC_COLOR[h.fac] || "#94a3b8";
      if (h.mode === "횡단") {
        const yTop = sy(h.z + h.h * 0.5);
        const hPx = Math.max(4, h.h * scaleZ);
        ctx.fillStyle = col + "66";
        ctx.strokeStyle = h.elHit ? "#ff2233" : col;
        ctx.lineWidth = h.elHit ? 2 : 1.2;
        ctx.fillRect(sx(h.x0), yTop, (h.x1 - h.x0) * scaleX, hPx);
        ctx.strokeRect(sx(h.x0), yTop, (h.x1 - h.x0) * scaleX, hPx);
      } else if (h.shp === "BOX") {
        const pw = Math.max(10, h.w * scaleX);
        const ph = Math.max(10, h.h * scaleZ);
        const bx = sx(h.x) - pw / 2, by = sy(h.z) - ph / 2;
        ctx.fillStyle = h.fac.includes("하수") ? "#d99a52" : col;
        ctx.fillRect(bx, by, pw, ph);
        ctx.fillStyle = "#0a101d";
        ctx.fillRect(bx + 3, by + 3, Math.max(3, pw - 6), Math.max(3, ph - 6));
        ctx.strokeStyle = h.elHit ? "#ff2233" : (h.alert ? "#f59e0b" : "#fbd38d");
        ctx.lineWidth = (h.elHit || h.alert) ? 2.4 : 1.5;
        ctx.strokeRect(bx - 1, by - 1, pw + 2, ph + 2);
      } else {
        const rPx = Math.max(4.5, (h.w * 0.5) * Math.min(scaleX, scaleZ));
        const px = sx(h.x), py = sy(h.z);
        ctx.beginPath(); ctx.arc(px, py, rPx, 0, Math.PI * 2);
        ctx.fillStyle = col; ctx.fill();
        ctx.beginPath(); ctx.arc(px, py, Math.max(1.8, rPx * 0.58), 0, Math.PI * 2);
        ctx.fillStyle = "#0a101d"; ctx.fill();
        if (h.elHit || h.alert) {
          ctx.beginPath(); ctx.arc(px, py, rPx + 2.5, 0, Math.PI * 2);
          ctx.strokeStyle = h.elHit ? "#ff2233" : "#f59e0b";
          ctx.lineWidth = 2.2; ctx.stroke();
        }
      }
    }

    // 5. 겹침 방지 한글 지시선 주석 (상위 12개)
    const placed = [];
    for (const h of hits.slice(0, 12)) {
      const px = sx(h.x);
      const py = sy(h.z - h.h * 0.5);
      let lx = px, ly = Math.min(yBottomFrame - 10, py + 24);
      for (let attempt = 0; attempt < 18; attempt++) {
        const ox = (attempt % 3 === 0 ? 0 : (attempt % 3 === 1 ? 52 : -52));
        const oy = Math.floor(attempt / 3) * 16;
        const cxTry = Math.max(padL + 42, Math.min(W - padR - 42, px + ox));
        const cyTry = Math.min(yBottomFrame - 8, py + 22 + oy);
        if (!placed.some(b => Math.abs(b[0] - cxTry) < 88 && Math.abs(b[1] - cyTry) < 15)) {
          lx = cxTry; ly = cyTry; break;
        }
      }
      placed.push([lx, ly]);

      ctx.strokeStyle = h.elHit ? "#ef4444" : (h.alert ? "#f59e0b" : "#64748b");
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px, py + 2); ctx.lineTo(lx, ly - 8); ctx.stroke();

      const tag = h.elHit ? "★관통 " : (h.alert ? "★저촉 " : "");
      const txt = `${tag}${FAC_SHORT[h.fac] || h.fac} ${h.spec} (${h.cov.toFixed(2)}m)`;
      ctx.font = "bold 9.5px sans-serif";
      const tw = ctx.measureText(txt).width + 8;
      ctx.fillStyle = h.elHit ? "rgba(127, 29, 29, 0.92)" : "rgba(15, 23, 42, 0.88)";
      ctx.fillRect(lx - tw / 2, ly - 10, tw, 13);
      ctx.fillStyle = h.elHit ? "#fecaca" : (h.alert ? "#fde68a" : "#e2e8f0");
      ctx.textAlign = "center";
      ctx.fillText(txt, lx, ly);
    }

    // 6. 헤더 및 검출 지장물 클릭 칩 갱신 (본선 Lot 선택 시 공식 Lot STA 기준으로 3D·2D·슬라이더 100% 일치)
    const alertN = hits.filter(h => h.alert).length;
    const dispStaStr = curSelectedLot ? fmtSta(curFullSta) : fmtSta(sta);
    const locTag = curSelectedLot ? `[본선 ${curSelectedLot.lot_id}] ${nearLbl || secMode}` : (nearLbl || secMode);
    document.getElementById("sta-readout").textContent = curSelectedLot ? `${dispStaStr} (${curSelectedLot.lot_id})` : dispStaStr;
    document.getElementById("sta-hit-badge").textContent = `${hits.length}개 검출`;
    document.getElementById("vp-sta-chip").textContent = `${dispStaStr} | ${locTag} (${hits.length}관)`;
    document.getElementById("sec-popup-title").textContent = `[실시간 2D CAD 횡단면도] ${dispStaStr}  |  ${locTag}`;
    document.getElementById("sec-popup-sub").textContent = `공식 E.L -0.680m · 공동관로 -1.280m  |  검출 지장물 ${hits.length}개 (저촉주의 ${alertN}개)`;

    const hitsBar = document.getElementById("sec-hits-bar");
    hitsBar.innerHTML = "";
    if (!hits.length) {
      hitsBar.innerHTML = `<span style="color:#94a3b8;font-size:11px;">현재 단면 범위(±10.5m) 내 검출 지장물 없음</span>`;
    } else {
      for (const h of hits) {
        const chip = document.createElement("button");
        chip.className = "hit-chip" + (h.elHit ? " el-hit" : (h.alert ? " r1-hit" : ""));
        chip.innerHTML = `<span class="layer-dot" style="background:${FAC_COLOR[h.fac] || '#94a3b8'}"></span>[X${h.x >= 0 ? "+" : ""}${h.x.toFixed(1)}m] ${FAC_SHORT[h.fac] || h.fac} ${h.spec} · 토피 ${h.cov.toFixed(2)}m`;
        chip.onclick = () => selectAndFocusPipe(h.pipe);
        hitsBar.appendChild(chip);
      }
    }
  }

  function setCurrentSta(sta, focus3d = false) {
    curSta = Number(sta) || 0;
    drawCrossSection2D(curSta);
    // 본선 Lot 선택 중이면 Lot 구간 STA 유지, 아니면 전 노선 연속 슬라이더 동기화
    if (!curSelectedLot && curBundle && curMapTm && masterMeta && masterMeta.full_route_spines) {
      const sp = masterMeta.full_route_spines[curLineTab] || [];
      if (sp.length) {
        let best = sp[0], bestD = Infinity;
        for (const r of sp) {
          const d = (r[1] - curMapTm[0]) ** 2 + (r[2] - curMapTm[1]) ** 2;
          if (d < bestD) { bestD = d; best = r; }
        }
        curFullSta = best[0];
        document.getElementById("sta-slider").value = curFullSta;
        document.getElementById("sta-readout").textContent = fmtSta(curFullSta);
      }
    }
    if (focus3d && curBundle) {
      const [, cx, cy] = evalSpine(curSta);
      flyToBlenderPt(cx, cy, -0.5, 58);
    }
  }

  // ===========================================================================
  // 부재 선택 & 인스펙터
  // ===========================================================================
  function selectAndFocusPipe(p) {
    if (!p) return;
    showPipeInspector(p);
    const mesh = meshByName.get(p[1]);
    if (selectedMesh && selectedOrigMat) {
      selectedMesh.material = selectedOrigMat;
      selectedMesh = null; selectedOrigMat = null;
    }
    if (mesh && mesh.isMesh) {
      selectedMesh = mesh;
      selectedOrigMat = mesh.material;
      mesh.material = selectYellowMat;
    }
    const pts = p[19];
    if (pts && pts.length >= 3) {
      const mi = Math.floor(pts.length / 6) * 3;
      flyToBlenderPt(pts[mi], pts[mi + 1], pts[mi + 2], 32);
    }
  }

  function showPipeInspector(p) {
    const clrEl = (p[9] - 0.680).toFixed(2);
    const elWarn = p[18] ? `<span class="pill pill-danger">★ 노반 직접관통</span>` : "";
    document.getElementById("inspector-body").innerHTML = `
      <div class="insp-head">[${p[2]}] ${p[3]} (${p[4]}) ${elWarn}</div>
      <table class="insp-table">
        <tr><td>관로 ID</td><td>${p[0]} (${p[15]})</td></tr>
        <tr><td>관리기관</td><td>${p[14]}</td></tr>
        <tr><td>연장 / 구배</td><td>${p[10]} m / ${p[11]}%</td></tr>
        <tr><td>매설토피</td><td>시점 ${p[7]}m → 종점 ${p[8]}m (평균 ${p[9]}m)</td></tr>
        <tr><td>노반E.L 대비</td><td>${Number(clrEl) >= 0 ? "+" : ""}${clrEl} m (기준 E.L -0.680m)</td></tr>
        <tr><td>심도근거</td><td>${p[17]}</td></tr>
        <tr><td>신뢰등급</td><td>${p[16]}</td></tr>
        <tr><td>간섭판정</td><td>${p[12]} (${p[13]})</td></tr>
      </table>
    `;
  }

  function showDepotInspector(rawName) {
    const clean = String(rawName || "동탄2 차량기지 시설")
      .replace(/^BIM_0\d_/, "")
      .replace(/^01_3D_/, "")
      .replace(/^BIM_/, "")
      .replace(/_/g, " ");
    let cat = "차량기지 부대·단지시설";
    if (rawName.includes("검수고")) cat = "핵심 건축시설 (검수고)";
    else if (rawName.includes("종합관리동")) cat = "핵심 건축시설 (종합관리동 B1/3F)";
    else if (rawName.includes("지원0")) cat = "지원시설동 (7개동)";
    else if (rawName.includes("트램_")) cat = "동탄트램 차량 편성 (무가선 저상트램)";
    else if (rawName.includes("전차선") || rawName.includes("모터카") || rawName.includes("차량기지_유치선")) cat = "기지 궤도·전차선·유치선";
    else if (rawName.includes("옹벽") || rawName.includes("법면") || rawName.includes("지반")) cat = "단지 토공·계획고 지반";
    document.getElementById("inspector-body").innerHTML = `
      <div class="insp-head">[동탄2 차량기지 BIM] ${clean}</div>
      <table class="insp-table">
        <tr><td>시설 분류</td><td>${cat}</td></tr>
        <tr><td>위치 / 노선</td><td>1호선 종점부 (화성 방교동 · STA. 17+818.31)</td></tr>
        <tr><td>좌표 정합</td><td>EPSG:5186 (R.L 0.000m 본선 궤도 정밀 연동)</td></tr>
        <tr><td>원본 객체명</td><td>${rawName}</td></tr>
      </table>
    `;
  }

  function getPickableRoots() {
    const roots = [];
    if (curGltfRoot) roots.push(...curGltfRoot.children);
    if (curDepotRoot) roots.push(...curDepotRoot.children);
    if (curDepotUtilGroup) roots.push(...curDepotUtilGroup.children);
    return roots;
  }

  function isEffectivelyVisible(obj) {
    let c = obj;
    while (c) {
      if (!c.visible) return false;
      c = c.parent;
    }
    return true;
  }

  // 3D 뷰포트 더블클릭: 클릭 지점을 360도 회전 피벗으로 즉시 설정
  canvas.addEventListener("dblclick", (e) => {
    if (!curGltfRoot) return;
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(getPickableRoots(), true).filter(h => isEffectivelyVisible(h.object));
    if (hits.length) {
      controls.target.copy(hits[0].point);
      controls.update();
    }
  });

  // 3D 뷰포트 클릭 Raycast
  let downPos = { x: 0, y: 0 };
  canvas.addEventListener("pointerdown", (e) => { downPos = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointerup", (e) => {
    if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5 || !curGltfRoot) return;
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(getPickableRoots(), true).filter(h => isEffectivelyVisible(h.object));
    if (!hits.length) return;

    const hitObj = hits[0].object;
    const pName = hitObj.userData.pipeName || hitObj.name || (hitObj.parent ? hitObj.parent.name : "");
    if (pipeByName.has(pName)) {
      selectAndFocusPipe(pipeByName.get(pName));
    } else if (hitObj.userData.depotName || pName.includes("차량기지_유치선")) {
      showDepotInspector(hitObj.userData.depotName || pName);
    } else if (pName.startsWith("Clash_")) {
      // Clash_R1_관종_ID 에서 ID 역추출
      const parts = pName.split("_");
      const guessId = parts.slice(-3).join("_");
      if (pipeById.has(guessId)) {
        selectAndFocusPipe(pipeById.get(guessId));
      } else {
        document.getElementById("inspector-body").innerHTML = `<div class="insp-head">간섭 위험 마커</div><div class="insp-empty">${pName}</div>`;
      }
    } else {
      document.getElementById("inspector-body").innerHTML = `<div class="insp-head">선택 부재</div><div class="insp-empty">${pName}</div>`;
    }
  });

  // ===========================================================================
  // 34.4km 전체 노선 인터랙티브 위치 맵 (1·2호선 실좌표 + 현재 STATION 핀)
  // ===========================================================================
  function computeMapBounds() {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const rl = masterMeta.route_lines || {};
    for (const lkey of ["LINE1", "LINE2"]) {
      for (const poly of (rl[lkey] || [])) {
        for (const [x, y] of poly) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    for (const st of (masterMeta.stations || [])) {
      if (st.tm_x < minX) minX = st.tm_x; if (st.tm_x > maxX) maxX = st.tm_x;
      if (st.tm_y < minY) minY = st.tm_y; if (st.tm_y > maxY) maxY = st.tm_y;
    }
    mapBounds = { minX, maxX, minY, maxY };
  }

  function drawRouteMap() {
    if (!masterMeta || !mapBounds) return;
    const c = document.getElementById("route-map-canvas");
    if (!c) return;
    const rect = c.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.max(220, Math.floor(rect.width));
    const H = Math.max(180, Math.floor(rect.height));
    if (c.width !== W * dpr || c.height !== H * dpr) {
      c.width = W * dpr; c.height = H * dpr;
    }
    const ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#070d1a";
    ctx.fillRect(0, 0, W, H);

    // 은은한 방위 그리드
    ctx.strokeStyle = "rgba(51, 65, 85, 0.35)";
    ctx.lineWidth = 1;
    for (let x = 24; x < W; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 24; y < H; y += 36) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const pad = 20;
    const spanX = (mapBounds.maxX - mapBounds.minX) || 1;
    const spanY = (mapBounds.maxY - mapBounds.minY) || 1;
    const sc = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanY);
    const offX = (W - spanX * sc) * 0.5;
    const offY = (H - spanY * sc) * 0.5;
    const mx = (tx) => offX + (tx - mapBounds.minX) * sc;
    const my = (ty) => H - (offY + (ty - mapBounds.minY) * sc);

    // 1호선(앰버) & 2호선(시안) 전체 노선 그리기
    const lineStyles = [
      { key: "LINE1", color: "#f59e0b", w: 2.6 },
      { key: "LINE2", color: "#06b6d4", w: 2.6 },
    ];
    const rl = masterMeta.route_lines || {};
    for (const ls of lineStyles) {
      ctx.strokeStyle = ls.color;
      ctx.lineWidth = ls.w;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const poly of (rl[ls.key] || [])) {
        if (poly.length < 2) continue;
        ctx.beginPath();
        ctx.moveTo(mx(poly[0][0]), my(poly[0][1]));
        for (let i = 1; i < poly.length; i++) ctx.lineTo(mx(poly[i][0]), my(poly[i][1]));
        ctx.stroke();
      }
    }

    // 정거장 33개소 점 & 주요 거점 라벨
    mapStationPts = [];
    const keyLabels = {
      "S01": "망포 S01", "301": "병점 301", "107": "동탄역",
      "111": "호수공원", "차량기지": "동탄2 차량기지", "114": "오산 114", "206": "신동 206"
    };
    for (const st of masterMeta.stations) {
      const px = mx(st.tm_x), py = my(st.tm_y);
      mapStationPts.push({ st, px, py });
      ctx.beginPath();
      ctx.arc(px, py, 3.0, 0, Math.PI * 2);
      ctx.fillStyle = st.line === "LINE2" ? "#e0f2fe" : "#fef3c7";
      ctx.fill();
      ctx.strokeStyle = st.line === "LINE2" ? "#0284c7" : "#d97706";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (keyLabels[st.id]) {
        ctx.font = "bold 9.5px sans-serif";
        ctx.fillStyle = "#cbd5e1";
        ctx.textAlign = px > W * 0.72 ? "right" : "left";
        const dx = px > W * 0.72 ? -6 : 6;
        ctx.fillText(keyLabels[st.id], px + dx, py + 3);
      }
    }

    // 선택된 예정공정표 본선 Lot 구간 하이라이트 (시점~종점 굵은 형광 그린 선분)
    if (curSelectedLot && curSelectedLot.pts_tm && curSelectedLot.pts_tm.length >= 2) {
      ctx.save();
      ctx.strokeStyle = "#22ff88";
      ctx.lineWidth = 5.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(mx(curSelectedLot.pts_tm[0][0]), my(curSelectedLot.pts_tm[0][1]));
      for (let i = 1; i < curSelectedLot.pts_tm.length; i++) {
        ctx.lineTo(mx(curSelectedLot.pts_tm[i][0]), my(curSelectedLot.pts_tm[i][1]));
      }
      ctx.stroke();
      ctx.restore();
    }

    // 현재 선택 STATION / STA 실시간 위치 핀 (강조 링 + 붉은 중심점)
    if (curMapTm) {
      const px = mx(curMapTm[0]), py = my(curMapTm[1]);
      ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(239, 68, 68, 0.24)"; ctx.fill();
      ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.strokeStyle = "#f87171"; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.beginPath(); ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = "#ef4444"; ctx.fill();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.4; ctx.stroke();
    }

    // 방위표 (N)
    ctx.fillStyle = "#64748b"; ctx.font = "bold 9.5px monospace"; ctx.textAlign = "right";
    ctx.fillText("N ▲", W - 7, 14);
  }

  function bindRouteMapClick() {
    const c = document.getElementById("route-map-canvas");
    if (!c) return;
    c.addEventListener("click", (e) => {
      if (!mapStationPts.length) return;
      const r = c.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      let best = null, bestD = 26;
      for (const pt of mapStationPts) {
        const d = Math.hypot(pt.px - x, pt.py - y);
        if (d < bestD) { bestD = d; best = pt.st; }
      }
      if (best) {
        curLineTab = best.line;
        curKindTab = "ST";
        syncRouteTabsUI();
        selectStationItem(best);
      }
    });
  }

  // ===========================================================================
  // 노선별 정거장 / 주요교차로 직접 선택 리스트
  // ===========================================================================
  function syncRouteTabsUI() {
    document.getElementById("tab-line2").className = "seg-tab" + (curLineTab === "LINE2" ? " active-l2" : "");
    document.getElementById("tab-line1").className = "seg-tab" + (curLineTab === "LINE1" ? " active-l1" : "");
    document.getElementById("tab-kind-st").className = "seg-tab" + (curKindTab === "ST" ? " active" : "");
    document.getElementById("tab-kind-lot").className = "seg-tab" + (curKindTab === "LOT" ? " active" : "");
    document.getElementById("tab-kind-ic").className = "seg-tab" + (curKindTab === "IC" ? " active" : "");
    const tDep = document.getElementById("tab-kind-depot");
    if (tDep) tDep.className = "seg-tab" + (curKindTab === "DEPOT" ? " active-depot" : "");
    renderStationList();
    updateFullRouteStaControls();
  }

  function fmtShortSta(m) {
    const v = Math.max(0, Math.round(Number(m) || 0));
    return `${Math.floor(v / 1000)}+${String(v % 1000).padStart(3, "0")}`;
  }

  function renderStationList() {
    if (!masterMeta) return;
    const wrap = document.getElementById("station-list");
    const q = (document.getElementById("st-search").value || "").trim().toLowerCase();
    wrap.innerHTML = "";

    let items = [];
    if (curKindTab === "DEPOT") {
      items = DEPOT_FACILITY_VIEWS.filter(d => !q || d.id.toLowerCase().includes(q) || d.name.toLowerCase().includes(q) || d.sub.toLowerCase().includes(q));
      document.getElementById("st-count-pill").textContent = `차량기지 ${items.length}`;
    } else if (curKindTab === "ST") {
      items = (masterMeta.stations || []).filter(s => s.line === curLineTab && (!q || s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)));
      document.getElementById("st-count-pill").textContent = `${items.length} 정거장`;
    } else if (curKindTab === "LOT") {
      items = (masterMeta.lots || []).filter(lt =>
        lt.line === curLineTab && (!q || lt.lot_id.toLowerCase().includes(q) || lt.cond.toLowerCase().includes(q) || lt.stp.toLowerCase().includes(q) || lt.wz_id.toLowerCase().includes(q))
      );
      document.getElementById("st-count-pill").textContent = `${items.length} 본선Lot`;
    } else {
      items = (masterMeta.intersections || []).filter(ic => ic.line === curLineTab && (!q || ic.code.toLowerCase().includes(q) || ic.name.toLowerCase().includes(q)));
      document.getElementById("st-count-pill").textContent = `${items.length} 교차로`;
    }

    for (const it of items) {
      const btn = document.createElement("button");
      const key = curKindTab === "DEPOT" ? `DEPOT_${it.id}` : (curKindTab === "ST" ? `ST_${it.id}` : (curKindTab === "LOT" ? `LOT_${it.lot_id}` : `IC_${it.code}`));
      btn.className = "st-item" + (curActiveTargetKey === key ? " active" : "");
      const codeCls = curKindTab === "DEPOT" ? "l1" : (it.line === "LINE2" ? "l2" : "l1");
      if (curKindTab === "DEPOT") {
        btn.innerHTML = `<span class="st-code ${codeCls}">${it.id}</span><span class="st-name">${it.name}</span><span class="st-sta">${it.sub}</span>`;
        btn.onclick = () => selectDepotViewItem(it);
      } else if (curKindTab === "ST") {
        btn.innerHTML = `<span class="st-code ${codeCls}">${it.id}</span><span class="st-name">${it.name}</span><span class="st-sta">${it.sta_label || ""}</span>`;
        btn.onclick = () => selectStationItem(it);
      } else if (curKindTab === "LOT") {
        const staRng = `${fmtShortSta(it.st)}~${fmtShortSta(it.ed)}`;
        btn.title = `[${it.lot_id}] ${it.cond}\n시공기간: ${it.sd} ~ ${it.ed_date} | ${it.prio}`;
        btn.innerHTML = `<span class="st-code ${codeCls}">${it.lot_id}</span><span class="st-name">${staRng} (${it.stp || "본선"})</span><span class="st-sta">${it.len}m</span>`;
        btn.onclick = () => selectLotItem(it);
      } else {
        btn.innerHTML = `<span class="st-code ${codeCls}">${it.code}</span><span class="st-name">${it.name}</span><span class="st-sta">${it.length_m}m</span>`;
        btn.onclick = () => selectIntersectionItem(it);
      }
      wrap.appendChild(btn);
    }
  }

  async function selectDepotViewItem(dv) {
    curLineTab = "LINE1";
    curKindTab = "DEPOT";
    curActiveTargetKey = `DEPOT_${dv.id}`;
    curSelectedLot = null;
    curLotStats = null;
    curLotPose = null;
    clearLot3DHighlight();
    syncRouteTabsUI();
    const pt = depotLocalToZone8(dv.dx, dv.dy);
    curMapTm = [209200.0 + pt.lx, 507400.0 + pt.ly];
    drawRouteMap();
    await loadZone(8, {
      lx: pt.lx,
      ly: pt.ly,
      dist: dv.dist,
      label: `[동탄2 차량기지] ${dv.name} (${dv.sub})`,
      shortTag: `차량기지 · ${dv.id}`,
    });
    updateKpiDisplay();
    showDepotInspector(dv.raw || dv.name);
  }

  async function selectStationItem(st) {
    curActiveTargetKey = `ST_${st.id}`;
    curSelectedLot = null;
    curLotStats = null;
    curLotPose = null;
    clearLot3DHighlight();
    renderStationList();
    updateFullRouteStaControls();
    curMapTm = [st.tm_x, st.tm_y];
    drawRouteMap();
    const isDepot = (st.id === "차량기지" || String(st.name || "").includes("차량기지"));
    await loadZone(st.zone, {
      lx: isDepot ? -256.3 : st.lx,
      ly: isDepot ? -1086.3 : st.ly,
      dist: isDepot ? 320 : 76,
      label: isDepot ? `[동탄2 차량기지] 궤도·도상·분기기·지하지장물 (${st.sta_label || ""})` : `[정거장 ${st.id}] ${st.name} (${st.sta_label || ""})`,
      shortTag: isDepot ? "동탄2 차량기지" : `${st.id} ${st.name.replace(" 정거장", "").slice(0, 6)}`,
    });
    updateKpiDisplay();
    const selSta = document.getElementById("sta-preset-select");
    const matchId = `F_ST_${st.id}`;
    if ([...selSta.options].some(o => o.value === matchId)) selSta.value = matchId;
  }

  async function selectLotItem(lt) {
    curActiveTargetKey = `LOT_${lt.lot_id}`;
    curSelectedLot = lt;
    kpiScopeAll = false; // 본선 Lot 선택 시 우측 현황·필터·관종표를 해당 Lot 기준으로 자동 전환!
    renderStationList();

    // 시점 좌표 (lt.pts_tm[0], 즉 해당 Lot의 시작 STA = lt.st) 기준으로 초기 위치 설정!
    const stTm = (lt.pts_tm && lt.pts_tm.length) ? lt.pts_tm[0] : [lt.tm_x, lt.tm_y];
    curMapTm = [stTm[0], stTm[1]];
    curFullSta = Number(lt.st) || 0;
    drawRouteMap();

    const staRng = `STA. ${fmtShortSta(lt.st)}~${fmtShortSta(lt.ed)}`;
    const zMeta = masterMeta.zones.find(z => z.zone === lt.zone);
    await loadZone(lt.zone);
    if (!curBundle) return;

    const stLx = stTm[0] - curBundle.ox;
    const stLy = stTm[1] - curBundle.oy;
    const startLocalSta = projectLocalToSta(stLx, stLy);

    // 1. 우측 STA 드롭다운 및 슬라이더를 해당 Lot의 시점(lt.st)부터 종점(lt.ed)까지로 정확히 셋팅
    const selSta = document.getElementById("sta-preset-select");
    const lotOptId = `LOT_CUR_${lt.lot_id}`;
    let opt = [...selSta.options].find(o => o.value === lotOptId);
    if (!opt) {
      opt = document.createElement("option");
      opt.value = lotOptId;
      selSta.insertBefore(opt, selSta.firstChild);
    }
    opt.textContent = `[본선 ${lt.lot_id}] ${staRng} (L=${lt.len}m · ${lt.stp})`;
    selSta.value = lotOptId;

    const slider = document.getElementById("sta-slider");
    slider.min = lt.st;
    slider.max = lt.ed;
    slider.step = "1";
    slider.value = lt.st;
    curFullSta = Number(lt.st) || 0;

    // 2. 3D 카메라: 해당 본선 Lot 시점~종점 전체가 한 화면에 들어오도록 자동 프레이밍
    //    단면틀·2D CAD 횡단면도·슬라이더는 시점(lt.st, 예: 0+000.00)부터 시작
    renderLot3DHighlight(lt);
    curLotPose = evalLotArcPose(lt, curFullSta);
    const midPose = evalLotArcPose(lt, (lt.st + lt.ed) * 0.5);
    const frameCx = midPose ? midPose[1] : (lt.lx || stLx);
    const frameCy = midPose ? midPose[2] : (lt.ly || stLy);
    let lotSpan = Math.max(40, Number(lt.len) || 120);
    if (lt.pts_tm && lt.pts_tm.length >= 2) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const [px, py] of lt.pts_tm) {
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (py < minY) minY = py; if (py > maxY) maxY = py;
      }
      lotSpan = Math.max(lotSpan, Math.hypot(maxX - minX, maxY - minY));
    }
    const fitDist = Math.max(75, lotSpan * 1.15);
    flyToBlenderPt(frameCx, frameCy, -0.5, fitDist);
    drawCrossSection2D(curFullSta);
    document.getElementById("vp-zone-chip").textContent = `[본선 ${lt.lot_id}] ${staRng} (L=${lt.len}m · ${lt.stp})`;
    document.getElementById("map-loc-badge").textContent = `${lt.lot_id} (${fmtShortSta(lt.st)})`;

    // 3. 우측 현황 KPI · 간섭필터 · 11개 관종별 집계를 선택 Lot 기준으로 즉시 연동
    curLotStats = computeLotPipeStats(lt);
    curFilter = "ALL";
    applyAllVisibility();
    updateKpiDisplay();

    // 4. 우측 선택 부재 상세 제원에 Lot 공정 + 지장물 요약 표시
    document.getElementById("inspector-body").innerHTML = `
      <div class="insp-head">[예정공정표 본선 ${lt.lot_id}] ${lt.sec} · ${lt.stp}</div>
      <table class="insp-table">
        <tr><td>관리 STA</td><td>${staRng} (연장 ${lt.len} m)</td></tr>
        <tr><td>구간 지장물</td><td>${curLotStats ? curLotStats.pipes : 0}관 · 노반관통 ${curLotStats ? curLotStats.direct_el068 : 0}건 · 1급 ${curLotStats ? curLotStats.clash_r1 : 0}건</td></tr>
        <tr><td>시공 조건</td><td>${lt.cond}</td></tr>
        <tr><td>시공 기간</td><td>${lt.sd} ~ ${lt.ed_date}</td></tr>
        <tr><td>착공 순위</td><td>${lt.prio} (${lt.wz_id})</td></tr>
      </table>
    `;
  }

  async function selectIntersectionItem(ic) {
    curActiveTargetKey = `IC_${ic.code}`;
    curSelectedLot = null;
    curLotStats = null;
    curLotPose = null;
    clearLot3DHighlight();
    renderStationList();
    updateFullRouteStaControls();
    curMapTm = [ic.tm_x, ic.tm_y];
    drawRouteMap();
    await loadZone(ic.zone, {
      lx: ic.lx, ly: ic.ly, dist: 68,
      label: `[교차로 ${ic.code}] ${ic.name} (L=${ic.length_m}m)`,
      shortTag: `${ic.code} ${ic.name.slice(0, 6)}`,
    });
    updateKpiDisplay();
    const selSta = document.getElementById("sta-preset-select");
    const matchId = `F_IC_${ic.code}`;
    if ([...selSta.options].some(o => o.value === matchId)) selSta.value = matchId;
  }

  // ===========================================================================
  // 3D ↔ 2D 비겹침 2분할 창 드래그 리사이저
  // ===========================================================================
  (function initSplitResizer() {
    const splitEl = document.getElementById("center-split");
    const vpEl = document.getElementById("viewport-wrap");
    const secEl = document.getElementById("sec-pane");
    const resizer = document.getElementById("split-resizer");
    let dragging = false;

    resizer.addEventListener("pointerdown", () => {
      dragging = true;
      resizer.classList.add("dragging");
    });
    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const r = splitEl.getBoundingClientRect();
      if (splitEl.classList.contains("split-vertical")) {
        const pct = Math.max(25, Math.min(75, ((e.clientY - r.top) / r.height) * 100));
        vpEl.style.flex = `0 0 ${pct}%`;
        secEl.style.flex = `1 1 ${100 - pct}%`;
      } else {
        const pct = Math.max(28, Math.min(74, ((e.clientX - r.left) / r.width) * 100));
        vpEl.style.flex = `0 0 ${pct}%`;
        secEl.style.flex = `1 1 ${100 - pct}%`;
      }
      resizeRenderer();
      if (curBundle) drawCrossSection2D(curSta);
    });
    window.addEventListener("pointerup", () => {
      if (dragging) { dragging = false; resizer.classList.remove("dragging"); }
    });

    new ResizeObserver(() => {
      resizeRenderer();
      if (!secEl.classList.contains("hidden") && curBundle) drawCrossSection2D(curSta);
    }).observe(splitEl);
  })();

  // ===========================================================================
  // 이벤트 바인딩 & 초기화
  // ===========================================================================
  function setSplitVisible(show) {
    const secEl = document.getElementById("sec-pane");
    const resizer = document.getElementById("split-resizer");
    const btn = document.getElementById("btn-toggle-split");
    secEl.classList.toggle("hidden", !show);
    resizer.classList.toggle("hidden", !show);
    btn.textContent = show ? "2D 단면 2분할 ON" : "2D 단면 2분할 열기";
    btn.classList.toggle("btn-primary", show);
    requestAnimationFrame(() => {
      resizeRenderer();
      if (show && curBundle) drawCrossSection2D(curSta);
    });
  }

  function bindEvents() {
    function setSectionZoomMode(enable) {
      sectionZoomActive = enable;
      const btn = document.getElementById("btn-section-zoom");
      const clipBtn = document.getElementById("btn-3d-clip");
      if (enable) {
        if (!savedCamState) {
          savedCamState = { pos: camera.position.clone(), tgt: controls.target.clone() };
        }
        clip3DEnabled = true;
        gateGroup.visible = false; // 단면확대 시 반투명 시안 막을 숨겨 절단면 자체가 유리처럼 선명하게 보이도록 처리
        btn.classList.add("active");
        btn.textContent = "↩ 단면확대 복귀";
        if (clipBtn) { clipBtn.classList.add("active"); clipBtn.textContent = "3D 직각절단 ON"; }
        drawCrossSection2D(curSelectedLot ? curFullSta : curSta);
      } else {
        clip3DEnabled = false;
        renderer.clippingPlanes = [];
        sectionCapGroup.visible = false;
        gateGroup.visible = !!layerVisible.gate;
        btn.classList.remove("active");
        btn.textContent = "🔍 단면확대";
        if (clipBtn) { clipBtn.classList.remove("active"); clipBtn.textContent = "3D 직각절단"; }
        if (savedCamState) {
          camera.position.copy(savedCamState.pos);
          controls.target.copy(savedCamState.tgt);
          controls.update();
          savedCamState = null;
        }
      }
    }

    document.getElementById("btn-section-zoom").onclick = () => setSectionZoomMode(!sectionZoomActive);
    document.getElementById("btn-toggle-split").onclick = () => {
      const isHidden = document.getElementById("sec-pane").classList.contains("hidden");
      setSplitVisible(isHidden);
    };
    document.getElementById("btn-flip-split").onclick = () => {
      const splitEl = document.getElementById("center-split");
      splitEl.classList.toggle("split-vertical");
      document.getElementById("viewport-wrap").style.flex = "";
      document.getElementById("sec-pane").style.flex = "";
      requestAnimationFrame(() => {
        resizeRenderer();
        if (curBundle) drawCrossSection2D(curSta);
      });
    };
    document.getElementById("btn-sec-close").onclick = () => setSplitVisible(false);
    document.getElementById("btn-3d-clip").onclick = () => {
      clip3DEnabled = !clip3DEnabled;
      const btn = document.getElementById("btn-3d-clip");
      btn.classList.toggle("active", clip3DEnabled);
      btn.textContent = clip3DEnabled ? "3D 직각절단 ON" : "3D 직각절단";
      renderer.clippingPlanes = clip3DEnabled ? [sectionClipPlane] : [];
      sectionCapGroup.visible = clip3DEnabled;
      if (clip3DEnabled && curBundle) drawCrossSection2D(curSelectedLot ? curFullSta : curSta);
    };
    document.getElementById("btn-sec-png").onclick = () => {
      const a = document.createElement("a");
      a.download = `동탄트램_${fmtSta(curSta).replace(/\s+/g, "_")}.png`;
      a.href = document.getElementById("section-canvas").toDataURL("image/png");
      a.click();
    };
    const btnGoDepot = document.getElementById("btn-go-depot");
    if (btnGoDepot) {
      btnGoDepot.onclick = async () => {
        if (sectionZoomActive) setSectionZoomMode(false);
        await selectDepotViewItem(DEPOT_FACILITY_VIEWS[0]);
      };
    }
    document.getElementById("btn-reset-cam").onclick = () => {
      if (sectionZoomActive) setSectionZoomMode(false);
      resetZoneCamera();
    };
    document.getElementById("btn-theme").onclick = () => {
      const isLight = document.body.classList.toggle("light-theme");
      scene.fog.color.setHex(isLight ? 0xdbe4f0 : 0x0c1322);
      renderer.toneMappingExposure = isLight ? 1.12 : 1.04;
    };

    // 좌측 노선/정거장/본선Lot/교차로 선택 탭 및 검색
    document.getElementById("tab-line2").onclick = () => { curLineTab = "LINE2"; syncRouteTabsUI(); };
    document.getElementById("tab-line1").onclick = () => { curLineTab = "LINE1"; syncRouteTabsUI(); };
    document.getElementById("tab-kind-st").onclick = () => { curKindTab = "ST"; syncRouteTabsUI(); };
    document.getElementById("tab-kind-lot").onclick = () => { curKindTab = "LOT"; syncRouteTabsUI(); };
    document.getElementById("tab-kind-ic").onclick = () => { curKindTab = "IC"; syncRouteTabsUI(); };
    const tabDepot = document.getElementById("tab-kind-depot");
    if (tabDepot) {
      tabDepot.onclick = async () => {
        curLineTab = "LINE1";
        curKindTab = "DEPOT";
        syncRouteTabsUI();
        await selectDepotViewItem(DEPOT_FACILITY_VIEWS[0]);
      };
    }
    document.getElementById("st-search").oninput = () => renderStationList();
    bindRouteMapClick();

    document.getElementById("btn-f-el").onclick = () => setClashFilter("EL068");
    document.getElementById("btn-f-r1").onclick = () => setClashFilter("R1");
    document.getElementById("btn-f-r12").onclick = () => setClashFilter("R12");
    document.getElementById("btn-f-cross").onclick = () => setClashFilter("CROSS");
    document.getElementById("btn-f-all").onclick = () => setClashFilter("ALL");
    document.getElementById("btn-fac-all").onclick = () => {
      FAC_SPECS.forEach(f => { facVisible[f.key] = true; });
      renderFacilityTable();
      applyAllVisibility();
    };

    document.getElementById("cur-zone-pill").style.cursor = "pointer";
    document.getElementById("cur-zone-pill").onclick = () => {
      kpiScopeAll = !kpiScopeAll;
      updateKpiDisplay();
    };

    document.getElementById("sta-preset-select").onchange = async (e) => {
      if (e.target.value.startsWith("LOT_CUR_") && curSelectedLot) {
        await selectLotItem(curSelectedLot);
        return;
      }
      curSelectedLot = null;
      curLotStats = null;
      curLotPose = null;
      clearLot3DHighlight();
      updateFullRouteStaControls();
      const fpr = (masterMeta.full_route_presets && masterMeta.full_route_presets[curLineTab]) || [];
      const pr = fpr.find(p => p.id === e.target.value);
      if (pr) {
        setSplitVisible(true);
        await jumpToFullRouteSta(pr.sta, true, pr.label);
        updateKpiDisplay();
      }
    };

    function moveLotStaSmooth(v, focus3d = false) {
      if (!curSelectedLot || !curBundle) return;
      curFullSta = v;
      curLotPose = evalLotArcPose(curSelectedLot, v);
      if (!curLotPose) return;
      drawCrossSection2D(v);
      if (focus3d) {
        flyToBlenderPt(curLotPose[1], curLotPose[2], -0.5, 58);
      }
    }

    document.getElementById("sta-slider").oninput = (e) => {
      const v = Number(e.target.value);
      curFullSta = v;
      if (curSelectedLot) {
        moveLotStaSmooth(v, false);
      } else {
        document.getElementById("sta-readout").textContent = fmtSta(v);
        const pt = evalFullRouteSpine(curLineTab, v);
        if (pt) {
          curMapTm = [pt.tm_x, pt.tm_y];
          drawRouteMap();
          if (curBundle && pt.zone === curZoneNum) {
            const localSta = projectLocalToSta(pt.tm_x - curBundle.ox, pt.tm_y - curBundle.oy);
            curSta = localSta;
            drawCrossSection2D(localSta);
            document.getElementById("sta-readout").textContent = fmtSta(curFullSta);
          }
        }
      }
    };
    document.getElementById("sta-slider").onchange = async (e) => {
      const v = Number(e.target.value);
      if (curSelectedLot) {
        moveLotStaSmooth(v, true);
      } else {
        await jumpToFullRouteSta(v, true);
      }
    };
    document.querySelectorAll("[data-step]").forEach(btn => {
      btn.onclick = async () => {
        const dm = Number(btn.dataset.step);
        const sl = document.getElementById("sta-slider");
        const nxt = Math.max(Number(sl.min), Math.min(Number(sl.max), curFullSta + dm));
        curFullSta = nxt;
        sl.value = nxt;
        if (curSelectedLot) {
          moveLotStaSmooth(nxt, true);
        } else {
          await jumpToFullRouteSta(nxt, true);
        }
      };
    });
    document.getElementById("btn-focus-sta").onclick = () => {
      if (!curBundle) return;
      const [, cx, cy] = evalSpine(curSta);
      flyToBlenderPt(cx, cy, -0.5, 55);
    };
  }

  function buildLayerGrid() {
    const grid = document.getElementById("layer-grid");
    grid.innerHTML = "";
    for (const g of LAYER_GROUPS) {
      const btn = document.createElement("button");
      btn.className = "layer-btn" + (layerVisible[g.id] ? " on" : "");
      btn.innerHTML = `<span class="layer-dot" style="background:${g.color}"></span><span>${g.label}</span>`;
      btn.onclick = () => {
        layerVisible[g.id] = !layerVisible[g.id];
        btn.classList.toggle("on", layerVisible[g.id]);
        applyAllVisibility();
      };
      grid.appendChild(btn);
    }
  }

  function resizeRenderer() {
    const wrap = canvas.parentElement;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (w > 0 && h > 0) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  }
  window.addEventListener("resize", resizeRenderer);

  function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }

  async function init() {
    // file:// 로 index.html을 직접 더블클릭한 경우: 사내 포털(8080) 자동 연결 또는 안내
    if (window.location.protocol === "file:") {
      setLoader(true, "사내 포털 웹 서버로 자동 연결 중...", "http://192.168.0.151:8080/utility-bim-v2/", 40);
      for (const base of ["http://127.0.0.1:8080", "http://192.168.0.151:8080", "http://127.0.0.1:8787"]) {
        try {
          const checkUrl = base.endsWith(":8787")
            ? `${base}/web_viewer/data/master_meta.json`
            : `${base}/utility-bim-v2/web_viewer/data/master_meta.json`;
          await fetch(checkUrl, { mode: "no-cors" });
          const targetUrl = base.endsWith(":8787")
            ? `${base}/web_viewer/index.html`
            : `${base}/utility-bim-v2/web_viewer/index.html`;
          window.location.replace(targetUrl);
          return;
        } catch (_) {}
      }
      document.getElementById("loader-title").textContent = "웹 서버를 통해 열어주세요 (브라우저 보안 제한)";
      document.getElementById("loader-sub").innerHTML =
        `index.html을 탐색기에서 직접 열면(file://) 브라우저 보안 정책으로 3D 모델(.glb) 로딩이 차단됩니다.<br><br>` +
        `1) 사내 포털 주소로 접속: <a href="http://192.168.0.151:8080/utility-bim-v2/" style="color:#38bdf8;font-weight:700;">http://192.168.0.151:8080/utility-bim-v2/</a><br>` +
        `2) 또는 같은 폴더의 <strong>start_utility_bim_viewer.bat</strong> 파일을 더블클릭하세요.`;
      return;
    }

    resizeRenderer();
    buildLayerGrid();
    bindEvents();
    animate();

    const resp = await fetch(`./data/master_meta.json?v=20261207_7`, { cache: "no-store" });
    masterMeta = await resp.json();

    const tot = masterMeta.totals;
    document.getElementById("top-grand-summary").textContent =
      `전구간 ${tot.pipes.toLocaleString()}관 (${tot.length_km}km) · 맨홀 ${tot.manholes.toLocaleString()} · 노반관통 ${tot.direct_el068}건 · 1등급 ${tot.clash_r1}`;

    computeMapBounds();
    syncRouteTabsUI();
    drawRouteMap();

    const params = new URLSearchParams(window.location.search);
    const reqLotId = (params.get("lot") || "").toUpperCase();
    const reqIcId = (params.get("intersection") || "").toUpperCase();
    const initLot = masterMeta.lots.find(x => x.lot_id.toUpperCase() === reqLotId);
    const initIc = masterMeta.intersections.find(x => x.code.toUpperCase() === reqIcId);
    if (initLot) { curLineTab = initLot.line; curKindTab = "LOT"; syncRouteTabsUI(); await selectLotItem(initLot); return; }
    if (initIc) { curLineTab = initIc.line; curKindTab = "IC"; syncRouteTabsUI(); await selectIntersectionItem(initIc); return; }
    const reqStId = (params.get("station") || "S01").toUpperCase();
    const initSt = masterMeta.stations.find(s => s.id.toUpperCase() === reqStId) || masterMeta.stations[0];
    if (initSt) {
      curLineTab = initSt.line;
      curKindTab = "ST";
      syncRouteTabsUI();
      await selectStationItem(initSt);
    } else {
      await loadZone(1);
    }
  }

  window.addEventListener("message", async event => {
    if (!masterMeta || event.data?.type !== "bim-v2-select") return;
    const id = String(event.data.id || "").toUpperCase();
    if (event.data.kind === "lot") {
      const lot = masterMeta.lots.find(x => x.lot_id.toUpperCase() === id);
      if (lot) { curLineTab = lot.line; curKindTab = "LOT"; syncRouteTabsUI(); await selectLotItem(lot); }
    } else if (event.data.kind === "int") {
      const ic = masterMeta.intersections.find(x => x.code.toUpperCase() === id);
      if (ic) { curLineTab = ic.line; curKindTab = "IC"; syncRouteTabsUI(); await selectIntersectionItem(ic); }
    }
  });

  init().then(() => { if (window.parent !== window) window.parent.postMessage({type:"bim-v2-ready"}, "*"); }).catch(err => {
    console.error(err);
    setLoader(true, "초기화 실패", err.message, 0);
  });
})();
