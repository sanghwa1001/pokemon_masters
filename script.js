// ===================== script.js (공용 계층) =====================
// 포획·배틀 등 2개 이상 도메인에서 공통으로 쓰이는 함수/상수/DOM 참조만 모아둔 공용 계층.
// 로드 순서상 다른 모든 로직 파일보다 먼저 실행됨.

const monster     = document.getElementById('monster');
const gameContainer = document.getElementById('game-container');
const controlPanel = document.getElementById('control-panel');
const monsterInfo = document.getElementById('monster-info');
const monsterInfoText = document.getElementById('monster-info-text'); // monster-info 밖의 별도 요소 — hp바와 표시/페이드 상태를 함께 맞춰야 함
const monsterNameEl = document.getElementById('monster-name');
const monsterBstEl  = document.getElementById('monster-bst');
const monsterTypesEl = document.getElementById('monster-types');
const monsterOwnedBadgeEl = document.getElementById('monster-owned-badge');
// ===================== 반응형 스케일링 =====================
// #game-container(640x360 — 포케로그 논리 해상도 320x180의 2배)를 렌더링된 #game-frame 너비 기준 배율로 스케일링(비율은 CSS aspect-ratio가 고정)
const BASE_WIDTH = 640;
const PX = 2; // 포케로그 좌표 1 = 게임창 안쪽 2px (style.css :root의 화면 좌표 설명 참고)

const gameFrame = document.getElementById('game-frame');

// index.html의 인라인 스크립트가 같은 계산으로 첫 화면 배율을 먼저 적용함 — 계산을 바꾸면 그쪽도 같이 바꿀 것
function applyResponsiveScale() {
    const scale = gameFrame.clientWidth / BASE_WIDTH;
    gameContainer.style.transform = `scale(${scale})`;
}

// #game-frame의 실제 렌더링 크기가 바뀔 때마다 반응 (창 리사이즈, 화면 회전,
// 페이지 활성화로 display:none → flex 전환되는 순간까지 전부 포함)
let scaleRafId = null;
const resizeObserver = new ResizeObserver(() => {
    if (scaleRafId !== null) cancelAnimationFrame(scaleRafId);
    scaleRafId = requestAnimationFrame(() => {
        applyResponsiveScale();
        scaleRafId = null;
    });
});
resizeObserver.observe(gameFrame);

// 최초 로드 시 1회 적용(이후 크기 변화는 위 resizeObserver가 처리)
applyResponsiveScale();

// ===================== 카테고리(일반·메가·거다이맥스)와 종·폼 구분 =====================
// POKEMON_DATA의 각 항목은 category("normal"/"mega"/"gmax")와 species(폼 그룹핑용 기본 번호)를 가짐.

// 카테고리별 ID 목록으로 분리
const NORMAL_IDS = Object.keys(POKEMON_DATA).filter(id => POKEMON_DATA[id].category === 'normal');
const MEGA_IDS    = Object.keys(POKEMON_DATA).filter(id => POKEMON_DATA[id].category === 'mega');
const GMAX_IDS     = Object.keys(POKEMON_DATA).filter(id => POKEMON_DATA[id].category === 'gmax');

// 일반 카테고리는 종 → 폼 2단계로 균등 선택 — 폼이 많은 종(로토무 등)이 더 자주 나오지 않게
const NORMAL_BY_SPECIES = {};
NORMAL_IDS.forEach(id => {
    const sp = POKEMON_DATA[id].species;
    (NORMAL_BY_SPECIES[sp] = NORMAL_BY_SPECIES[sp] || []).push(id);
});
const NORMAL_SPECIES_LIST = Object.keys(NORMAL_BY_SPECIES);

// 종(species) 번호 오름차순으로 정렬된 도감 순서. 메가/거다이맥스는 실제 도감처럼
// 별도 항목으로 세지 않고, 포획 시 해당 species(기본형)을 도감에 등록하는 방식으로 흡수됨.
const DEX_SPECIES_ORDER = NORMAL_SPECIES_LIST.slice().sort((a, b) => Number(a) - Number(b));

// 이로치 등장 이펙트: 원본 GIF를 771x771 프레임으로 크롭해 이어붙인 필름스트립(31프레임)
const SHINY_EFFECT_SRC        = 'images/pokemon/layout/shiny.png';
const SHINY_FRAME_COUNT       = 31;
const SHINY_FRAME_INTERVAL_MS = 30; // 원본 gif의 실제 프레임(1~28번) 재생 속도와 동일하게 맞춤

// CP 합계를 천 단위 쉼표로 표시 (예: 1234 → "1,234")
function formatCpTotal(cp) {
    return Math.round(cp).toLocaleString('ko-KR');
}

// ===================== 프리로드 =====================
// 언제 무엇을 미리 받는지 —
//   1. 페이지를 열 때:            COMMON_IMAGES(아래). 기다리지 않음. 다 받으면 가장 큰 이로치 이펙트를 이어서 받음
//   2. 포획 시작(startGame):      그 판의 배경 + 첫 포켓몬. 최대 PRELOAD_TIMEOUT_MS. 이후의 포켓몬은 앞 포켓몬의 연출 동안 받음
//   3. 배틀 "불러오는 중...":     그 판의 배경(최대 ARENA_BATTLE_TIMEOUT_MS) + 양쪽 포켓몬 + COMMON_IMAGES(preloadBattleAssets)
// 화면에 쓰는 그림(버튼·창·아이콘·이펙트)을 추가하면 COMMON_IMAGES에 한 줄 넣으면 됨. 배경과 포켓몬은 뽑힌 것만 받으므로 적을 필요 없음
const COMMON_IMAGES = [
    'layout/action_box.png',       // 액션박스 테두리
    'layout/left_arrow.png',       // 기술·교체 메뉴 뒤로가기
    'layout/databox_thin.png',     // 내 데이터 박스
    'layout/databox_thin_foe.png', // 상대·야생 데이터 박스
    'layout/overlay_hp.png',       // HP 채움(색 띠)
    'layout/overlay_hp_back.png',  // 상태 확인 창 HP 바
    'layout/types.png',            // 타입 글자 뱃지
    'layout/types_short.png',      // 이름 옆 타입 아이콘
    'layout/judgment.png',         // 상성 아이콘
    'layout/random.png',           // 상태 확인 창 물음표
    'layout/icon_signal.png',      // 신호 아이콘
    'layout/icon_nosignal.png',    // 끊김 아이콘(끊긴 순간엔 못 받을 수 있음)
    'pokedex/icon_mega.png',       // 메가·거다이맥스 표시
    'pokedex/icon_dynamax.png',
    'pokedex/icon_own.png',        // 포획 완료 표시
    'pokeball/poke.png',           // 몬스터볼
    'pokeball/pb_particles.png',   // 잡혔을 때 별
    'battle/swords_dance.png',     // 랭크업 이펙트
    'battle/recover.png',          // 회복 이펙트
].map(path => `images/pokemon/${path}`);

// 이미지를 미리 받아 캐시에 올림 — 받으면 true, 오류(파일 없음 등)면 false, timeoutMs 안에 못 받으면 null
// (시간 초과여도 받기는 계속되고 진행은 막지 않음 — 호출하는 쪽이 "없는 그림"과 "느린 그림"을 구분할 수 있게).
// decode: 화면에 그릴 준비까지 기다림 — 창이 가려져 있으면 늦어질 수 있어 timeoutMs가 짧은 곳에만 씀
const PRELOAD_TIMEOUT_MS = 1000;
const ARENA_BATTLE_TIMEOUT_MS = 5000;   // 배틀이 배경을 기다리는 한계 — 배경 때문에 배틀이 취소되지 않게 전체 제한시간보다 훨씬 짧게
const COMMON_IMAGES_TIMEOUT_MS = 30000; // 이 시간이 지나면 덜 받았어도 이로치 이펙트를 받기 시작
function loadImage(src, timeoutMs = PRELOAD_TIMEOUT_MS, decode = false) {
    return new Promise((resolve) => {
        const img = new Image();
        const timer = setTimeout(() => resolve(null), timeoutMs);
        const done = (ok) => { clearTimeout(timer); resolve(ok); };
        img.onload = () => {
            if (decode) img.decode().catch(() => {}).then(() => done(true));
            else done(true);
        };
        img.onerror = () => done(false);
        img.src = src;
    });
}

Promise.all(COMMON_IMAGES.map(src => loadImage(src, COMMON_IMAGES_TIMEOUT_MS)))
    .then(() => loadImage(SHINY_EFFECT_SRC));

// 요소들을 즉시 투명으로 만들어 두는 페이드인 준비 — 포획 게임의 다음 몬스터 등장과 배틀의 첫 등장·기절 뒤 등장이 같이 씀.
// 트랜지션을 잠깐 끄고 한 프레임을 강제로 그려 둬야(offsetHeight 읽기) 나중에 opacity를 올릴 때 페이드인이 정상 재생됨.
// 눈에 보이는 교체처럼 페이드아웃을 기다리면 화면은 안 바뀌는 빈 시간만 생기므로, 이미 안 보이는 쪽은 이 함수로 건너뜀
function hideInstantly(els) {
    els.forEach(el => { el.style.transition = 'none'; el.style.opacity = '0'; });
    void els[0].offsetHeight;
    els.forEach(el => { el.style.transition = ''; });
}

// 초 단위 정수를 "mm:ss"로 표시
function formatMMSS(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ===================== 포켓몬 그림 =====================
// 앞모습(front)·뒷모습(back)·아이콘(icon)은 모두 "종류 + 카테고리(_mega/_gmax) + 이로치(_shiny)" 폴더의 id.png.
// 새 포켓몬은 pokemon_data.js에 정보, 이 폴더들에 그림을 넣고 python3 tools/update_sprites.py를 한 번 실행하면
// 크기·서는 자리·볼 조준·이펙트·기절 연출까지 같은 규칙으로 적용됨(포켓몬별 코드는 두지 않음)
const SPRITE_ROOT = 'images/pokemon/pokemon';
function spriteInfo(kind, id, isShiny) {
    const category = (POKEMON_DATA[id] && POKEMON_DATA[id].category) || 'normal';
    const folder = kind + (category === 'normal' ? '' : `_${category}`) + (isShiny ? '_shiny' : '');
    return { folder, id, src: `${SPRITE_ROOT}/${folder}/${id}.png` };
}
function frontSpriteSrc(id, isShiny) {
    return spriteInfo('front', id, isShiny).src;
}

// 그림 실측값(tools/update_sprites.py가 만든 값) — 아직 재지 않은 그림이면 null
function getSpriteMetrics({ folder, id }) {
    const table = SPRITE_OFFSETS[folder] || BACK_SPRITE_OFFSETS[folder];
    return (table && table[id]) || null;
}

const SPRITE_FRAME_INTERVAL_MS = 90; // Pokemon Essentials 기본 프레임 딜레이(90ms)와 동일하게 맞춤

// 원본 프레임이 이 값보다 작으면 그만큼 작게 표시해 종족 간 몸집 차이를 반영(평균이 박스의 약 54%)
const SPRITE_REFERENCE_SIZE = 140;

// 그림 한 장의 표시 크기·위치 계산 — 앞모습·뒷모습, 포획·배틀·도감·선택 슬롯이 모두 이 함수 하나를 씀.
// 돌려주는 값은 전부 화면 px. 실측값이 없는 그림은 프레임 전체를 몸으로 봄
// onField: 전장에서는 포케로그처럼 원본 크기 그대로 그림(큰 포켓몬도 줄이지 않음). 도감·슬롯은 칸에 맞춰 줄임
// maxHeight: 동작 전체(몸 중심이 가운데)가 이 높이를 넘는 포켓몬만 더 줄임 — 슬롯이 씀
function computeSpriteLayout(info, naturalW, naturalH, boxWidth, { onField = false, maxHeight = Infinity } = {}) {
    const frameCount = Math.max(1, Math.round(naturalW / naturalH));
    const frameW = naturalW / frameCount;
    const m = getSpriteMetrics(info) || { x: 0, y: 0, w: frameW, h: naturalH };
    const top = m.h / 2 + (m.topSafety || 0);       // 몸 중심에서 동작 중 가장 높은 지점까지(원본 px)
    const ground = m.h / 2 + (m.bottomSafety || 0); // 몸 중심에서 땅(동작 중 가장 낮은 지점)까지(원본 px)

    // 박스 너비 = SPRITE_REFERENCE_SIZE px 비율로 확대. size는 원본 그림 크기가 다른 것만 맞추는 배율
    let scale = (m.size || 1) * boxWidth / SPRITE_REFERENCE_SIZE; // 실측값은 원본 px 기준이라 모두 이 배율을 곱함
    if (onField) scale *= fieldSpriteScale(info.id);
    else scale = Math.min(scale, boxWidth / naturalH, maxHeight / (2 * Math.max(top, ground)));
    const displayH = naturalH * scale;

    return {
        frameCount,
        displayW: frameW * scale,
        displayH,
        dx: m.x * scale,                                      // 그림 중심을 박스 중심으로 옮기는 값
        dy: m.y * scale,
        centerX: (m.spanX || 0) * scale,                      // 몸 중심에서 전체 동작 폭의 가운데까지
        ground: ground * scale,
        top: top * scale,
        effectSize: getEffectSize(m.effectW || m.w, m.effectH || m.h, scale),
        effectH: (m.effectH || m.h) * scale,
    };
}

// 레이아웃을 안쪽 레이어에 적용 — 레이어 크기를 프레임 한 칸과 같게 맞춰 프레임이 겹쳐 보이지 않게 함
function applySpriteLayout(spriteEl, layout) {
    const { displayW, displayH, frameCount, dx, dy } = layout;
    spriteEl.style.width  = `${displayW}px`;
    spriteEl.style.height = `${displayH}px`;
    spriteEl.style.backgroundSize = `${displayW * frameCount}px ${displayH}px`;
    spriteEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
}

// 필름스트립 재생(앞모습/뒷모습 공통) — 가로로 이어 붙인 PNG를 background-position으로 옮김.
// 돌려주는 interval id(정지 이미지면 null)로 호출한 쪽이 멈춤.
// onFrame(번호)는 프레임이 바뀔 때마다 불림
function startFilmstrip(spriteEl, frameWidth, frameCount, onFrame) {
    let frameIndex = 0;
    const drawFrame = () => {
        spriteEl.style.backgroundPosition = `-${frameIndex * frameWidth}px 0px`;
        if (onFrame) onFrame(frameIndex);
        frameIndex = (frameIndex + 1) % frameCount;
    };
    drawFrame();
    return frameCount > 1 ? setInterval(drawFrame, SPRITE_FRAME_INTERVAL_MS) : null;
}

// ----- 전장에서의 크기(포케로그 pokemon.ts getSpriteScale, battle-scene.ts updateFieldScale) -----
// 거다이맥스는 1.5배로 그리고, 그동안 전장(#field — 배경만 빼고) 전체를 멀리서 보듯 줄임
const FIELD_SPRITE_SCALE = { normal: 1, mega: 1, gmax: 1.5 };
const fieldSprites = [];
function fieldSpriteScale(id) {
    return FIELD_SPRITE_SCALE[POKEMON_DATA[id] && POKEMON_DATA[id].category] || 1;
}
function updateFieldZoom() {
    const largest = Math.max(...fieldSprites.map(field => field.scale));
    const zoom = Math.floor(Math.pow(1 / largest, 0.7) * 40) / 40;
    gameContainer.style.setProperty('--field-zoom', zoom);
}

// ===================== 애니메이션 공통 도구 =====================
const EASE = {
    in: 'ease-in', out: 'ease-out', inOut: 'ease-in-out',
    inCubic:  'cubic-bezier(0.55, 0.055, 0.675, 0.19)',
    outCubic: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
    inSine:   'cubic-bezier(0.47, 0, 0.745, 0.715)',
    outSine:  'cubic-bezier(0.39, 0.575, 0.565, 1)',
    spring:   'cubic-bezier(0.34, 1.56, 0.64, 1)',
};
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 애니메이션이 실제로 끝날 때까지 기다림 — 시간이 아니라 화면을 기준으로 이어져, 느린 기기에서도 동작이 겹치지 않음
const play = (el, keyframes, options) => el.animate(keyframes, options).finished.catch(() => {});

// duration(ms) 동안 화면이 그려질 때마다 draw(진행도 0~1)를 불러 스타일을 직접 바꿈. 돌려주는 함수를 부르면 그 자리에서 멈춤.
// play()는 재생되는 동안 브라우저가 전장을 여러 겹으로 나눠 그려, 시작·끝에 도트가 1px쯤 밀림 —
// 크게 움직이는 동작은 티가 나지 않아 play()를 쓰고, 멈춰 있는 그림에 거는 효과와 값이 변하는 막대(hp바)는 이것을 씀
function playFrames(duration, draw) {
    let rafId, start;
    const step = (now) => {
        start ??= now;
        const t = Math.min(1, (now - start) / duration);
        if (t < 1) rafId = requestAnimationFrame(step);
        draw(t);
    };
    draw(0);
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
}

// el에 걸린(끝나고 멈춰 있는 것 포함) 애니메이션 목록 — CSS transition은 뺌
const animationsOf = (el) => el.getAnimations().filter(a => !(a instanceof CSSTransition));

// 전장에 서는 포켓몬 하나(바깥 박스 + 그림 + 이로치 이펙트) — 야생·상대는 foeSprite, 내 포켓몬은 mySprite가 같은 코드로 움직임.
// show()가 그림을 받아 크기를 정하고 spot 자리에 세워 재생하고, 이로치면 등장 이펙트까지 냄. layout은 이펙트·기절 연출이 그대로 가져다 씀
function createFieldSprite(kind, boxEl, spriteEl, shinyEl, defaultSpot) {
    let timerId = null;
    let shinyTimerId = null;
    let token = 0; // 받는 도중 다른 포켓몬으로 바뀌었는지 추적

    // 물들이기 — 지금 프레임을 그린 캔버스 위에 같은 모양의 단색 실루엣을 겹치고, 실루엣의 투명도만 바꿈(필터처럼 매 프레임
    // 다시 그리지 않음). 배경 그림과 캔버스는 화면 배율에 따라 가장자리가 1px 어긋나 외곽선이 비치므로, 물든 동안은
    // 배경 그림을 감추고(.tinted) 둘 다 캔버스로 보여줌. 작은 그림이라 CPU로 그림 — GPU 캔버스는 처음 쓸 때 멈칫함
    const [plainCtx, tintCtx] = ['sprite-plain', 'sprite-tint'].map(className => {
        const el = document.createElement('canvas');
        el.className = className;
        spriteEl.appendChild(el);
        return el.getContext('2d', { willReadFrequently: true });
    });
    const tintEl = tintCtx.canvas;
    let tintColor = null; // 물들어 있는 동안만 값이 있음
    let frameNo = 0;
    let image = null;
    const drawTint = (color) => {
        const { width, height } = tintEl;
        const frameW = image.naturalWidth / field.layout.frameCount; // 정수가 아닌 그림도 있어 반올림하지 않음(뒤 프레임일수록 밀림)
        [plainCtx, tintCtx].forEach(ctx => {
            ctx.globalCompositeOperation = 'copy';
            ctx.drawImage(image, frameNo * frameW, 0, frameW, height, 0, 0, width, height);
        });
        tintCtx.globalCompositeOperation = 'source-in';
        tintCtx.fillStyle = color;
        tintCtx.fillRect(0, 0, width, height);
    };
    const endTint = () => {
        tintColor = null;
        spriteEl.classList.remove('tinted');
    };

    const field = {
        boxEl, spriteEl,
        // 그림을 받기 전(느린 연결)이나 못 받았을 때도 이펙트·기절 연출이 멈추지 않게 표준 크기로 시작
        layout: computeSpriteLayout({}, SPRITE_REFERENCE_SIZE, SPRITE_REFERENCE_SIZE, parseFloat(getComputedStyle(boxEl).width), { onField: true }),
        scale: 1, // 지금 서 있는 포켓몬의 fieldSpriteScale() — 전장 축소가 씀
        // 재생을 전부 멈춤(그림·이로치 이펙트). 받는 중이던 그림도 나타나지 않음
        stop() {
            token++;
            clearInterval(timerId);
            timerId = null;
            field.stopShiny();
        },
        // 이로치 등장 이펙트 — 이로치 평균 크기 × 이 포켓몬의 표시 배율
        playShiny() {
            field.stopShiny();
            const { effectSize, effectH } = field.layout;
            shinyTimerId = playFrameEffect(shinyEl, boxEl, effectSize, effectH, SHINY_EFFECT);
        },
        stopShiny() {
            clearInterval(shinyTimerId);
            shinyTimerId = null;
            shinyEl.classList.add('hidden');
        },
        // 단색으로 물들임(바로)
        tint(color) {
            if (!image) return; // 아직 그림이 없으면 물들일 것도 없음
            animationsOf(tintEl).forEach(a => a.cancel());
            tintColor = color;
            drawTint(color);
            spriteEl.classList.add('tinted');
            tintEl.style.opacity = '1';
        },
        // 물든 색을 뺌. duration을 주면 그동안 서서히
        untint(duration = 0, easing = 'linear') {
            animationsOf(tintEl).forEach(a => a.cancel());
            tintEl.style.opacity = '0';
            if (!duration || !tintColor) { endTint(); return; }
            tintEl.animate({ opacity: [1, 0] }, { duration, easing }).finished.then(endTint, () => {});
        },
        // withShiny: 이로치 이펙트를 낼지(기절한 채 다시 그릴 때만 뺌)
        show(id, isShiny, spot, withShiny = isShiny) {
            field.stop();
            const myToken = token;
            spriteEl.style.backgroundImage = 'none'; // 새 그림을 받는 동안 이전 포켓몬이 보이지 않게
            image = null;
            const load = (info, fallback) => {
                const probe = new Image();
                probe.onload = () => {
                    if (myToken !== token) return;
                    const boxWidth = boxEl.clientWidth || parseFloat(getComputedStyle(boxEl).width);
                    const layout = field.layout = computeSpriteLayout(info, probe.naturalWidth, probe.naturalHeight, boxWidth, { onField: true });
                    field.scale = fieldSpriteScale(id);
                    updateFieldZoom();
                    spriteEl.style.backgroundImage = `url("${info.src}")`;
                    applySpriteLayout(spriteEl, layout);
                    placeOnField(boxEl, spot, layout);
                    image = probe;
                    [plainCtx, tintCtx].forEach(({ canvas }) => {
                        canvas.width  = Math.round(probe.naturalWidth / layout.frameCount);
                        canvas.height = probe.naturalHeight;
                    });
                    timerId = startFilmstrip(spriteEl, layout.displayW, layout.frameCount, (i) => {
                        frameNo = i;
                        if (tintColor) drawTint(tintColor);
                    });
                    drawTint('#000'); // 첫 흡수 때 몰리지 않게 등장할 때 미리 그려 둠
                    if (withShiny) field.playShiny(); // 크기·자리가 정해진 뒤라야 이펙트가 맞게 놓임
                };
                probe.onerror = () => {
                    if (myToken === token && fallback) load(fallback, null);
                };
                probe.src = info.src;
            };
            load(spriteInfo(kind, id, isShiny), fallbackSpriteInfo(kind, id, isShiny));
        },
    };
    placeOnField(boxEl, defaultSpot); // 첫 그림을 받기 전 기본 위치
    fieldSprites.push(field);
    return field;
}

// 그 폼의 그림 파일이 없을 때 대신 쓰는 기본 폼 그림(기본 폼 자신이면 null)
function fallbackSpriteInfo(kind, id, isShiny) {
    const species = POKEMON_DATA[id] && POKEMON_DATA[id].species;
    return species && species !== id ? spriteInfo(kind, species, isShiny) : null;
}

// ===================== 전장(포케로그 화면 구성) =====================
// 포켓몬이 서는 자리(포케로그와 같은 좌표) — 전체 동작 폭의 가운데가 x, 가장 낮은 지점이 y에 옴.
// 자리를 옮기려면 여기만 고치면 됨(볼 조준·이펙트·기절 연출은 따라감)
const FIELD_SPOT = {
    wild:   { x: 234 * PX, y: 84 * PX },  // 야생(encounter-phase.ts: -66에서 300만큼 들어옴)
    foe:    { x: 236 * PX, y: 84 * PX },  // 배틀 상대(pokemon.ts EnemyPokemon)
    player: { x: 106 * PX, y: 148 * PX }, // 내 포켓몬(pokemon.ts PlayerPokemon)
};

// 바깥 박스를 자리에 세움. layout은 computeSpriteLayout() 값(없으면 박스 아래쪽 가운데를 자리에 맞춤)
function placeOnField(boxEl, spot, layout) {
    const boxH = parseFloat(getComputedStyle(boxEl).height); // 숨겨져 있어도 CSS 지정값을 얻음
    const { centerX, ground } = layout || { centerX: 0, ground: boxH / 2 };
    boxEl.style.left = `${spot.x - centerX}px`;
    boxEl.style.top  = `${spot.y - boxH / 2 - ground}px`;
}

// 포켓몬 몸 중심(게임창 안쪽 좌표) — 그림이 박스 정중앙에 오도록 보정되므로 박스 중심이 곧 몸 중심.
// 박스가 translateX(-50%)라 offsetLeft가 가로 중심이고, 연출 중의 transform에는 영향받지 않음
function fieldCenter(boxEl) {
    return { x: boxEl.offsetLeft, y: boxEl.offsetTop + boxEl.offsetHeight / 2 };
}

const foeSprite = createFieldSprite('front', monster, monster.querySelector('#monster-sprite'),
    document.getElementById('shiny-effect'), FIELD_SPOT.wild);

// ===================== 배경(images/pokemon/background) =====================
// 이름_bg = 배경, 이름_a = 내 쪽 발판, 이름_b = 상대 쪽 발판, 이름_b_1~3 = 상대 발판 장식(각각 있을 수도 없을 수도 있음)
const ARENA_ROOT = 'images/pokemon/background';
const ARENAS_WITH_PROPS = 'abyss badlands beach cave construction_site desert end factory fairy_cave graveyard ice_cave island jungle laboratory lake meadow metropolis mountain plains power_plant rockycoast ruins seabed snowy_forest temple volcano wasteland well'.split(' ');
const ARENAS_PLAIN = 'dojo forest grass sea slum space swamp tall_grass town'.split(' ');
// 움직이는 그림 — 프레임별 [시트 x, 시트 y, 폭, 높이, 화면 x, 화면 y](포케로그 assets/images/arenas의 같은 이름 json에서 옮겨 적음 — file://에서는 json을 읽을 수 없음)
const ARENA_ANIMS = {
    end_a: { sheetW: 155, frames: [[0,0,147,31,43,101],[0,0,147,31,43,101],[0,31,147,31,43,101],[0,31,147,31,43,101],[0,62,147,31,43,101],[0,62,147,31,43,101],[0,93,147,31,43,101],[0,93,147,31,43,101],[0,124,147,31,43,101],[0,124,147,31,43,101],[0,93,147,31,43,101],[0,93,147,31,43,101],[0,62,147,31,43,101],[0,62,147,31,43,101],[0,31,147,31,43,101],[0,31,147,31,43,101]] },
    end_b: { sheetW: 170, frames: [[0,0,130,34,151,57],[0,0,130,34,151,57],[0,34,130,34,151,57],[0,34,130,34,151,57],[0,68,130,34,151,57],[0,68,130,34,151,57],[0,102,130,34,151,57],[0,102,130,34,151,57],[0,136,130,34,151,57],[0,136,130,34,151,57],[0,102,130,34,151,57],[0,102,130,34,151,57],[0,68,130,34,151,57],[0,68,130,34,151,57],[0,34,130,34,151,57],[0,34,130,34,151,57]] },
    end_b_3: { sheetW: 148, frames: [[0,0,74,41,220,29],[0,0,74,41,220,29],[74,0,74,41,220,29],[74,0,74,41,220,29],[0,41,74,41,220,29],[0,41,74,41,220,29],[74,41,74,41,220,29],[74,41,74,41,220,29],[0,82,74,41,220,29],[0,82,74,41,220,29],[74,41,74,41,220,29],[74,41,74,41,220,29],[0,41,74,41,220,29],[0,41,74,41,220,29],[74,0,74,41,220,29],[74,0,74,41,220,29]] },
    power_plant_b_3: { sheetW: 121, frames: [[85,0,36,47,243,26],[85,0,36,47,243,26],[0,0,43,49,243,24],[0,0,43,49,243,24],[43,0,42,49,243,24],[43,0,42,49,243,24]] },
};
const ARENA_FRAME_INTERVAL_MS = 1000 / 12;
const arenaEl = document.getElementById('arena');
const arenaBasesEl = document.getElementById('arena-bases');
let arenaTimerId = null;

// 전장을 비움(흰 바탕) — 시작 화면으로 돌아갈 때와 새 배경을 깔기 전. 움직이는 배경의 타이머도 여기서 멈춤
function clearArena() {
    clearInterval(arenaTimerId);
    arenaTimerId = null;
    arenaEl.replaceChildren();
    arenaBasesEl.replaceChildren();
    fieldSprites.forEach(field => { field.scale = 1; }); // 이전 게임의 포켓몬은 전장을 떠남
    updateFieldZoom();
}

// 배경을 무작위로 하나 골라 깖 — 포획 게임·배틀이 시작될 때마다 호출. name을 주면 그 배경으로.
// roll: 0~1 난수를 내는 함수 — 배경과 장식을 모두 이것으로 고르므로, 같은 값을 내면 같은 전장이 됨(함께하기).
// 돌려주는 Promise는 그 판의 그림을 다 받으면(못 받은 그림이 있거나 timeoutMs가 지나도) 끝남
function setArena(name, roll = Math.random, timeoutMs = PRELOAD_TIMEOUT_MS) {
    clearArena();
    const all = ARENAS_WITH_PROPS.concat(ARENAS_PLAIN);
    const arena = name || all[Math.floor(roll() * all.length)];
    const layers = [['bg', 'arena-layer'], ['b', 'arena-layer enemy']];
    if (battlePreviewActive) layers.splice(1, 0, ['a', 'arena-layer']); // 포획 화면엔 내 포켓몬이 없어 내 쪽 발판도 없음
    if (ARENAS_WITH_PROPS.includes(arena)) {
        [1, 2, 3].forEach(i => { if (roll() < 0.5) layers.push([`b_${i}`, 'arena-layer enemy']); });
    }
    const srcOf = (suffix) => `${ARENA_ROOT}/${arena}_${suffix}.png`;
    const ready = Promise.all(layers.map(([suffix]) => loadImage(srcOf(suffix), timeoutMs, true)));
    const drawers = [];
    const [bg, ...platforms] = layers.map(([suffix, cls]) => {
        const key = `${arena}_${suffix}`;
        const anim = ARENA_ANIMS[key];
        const el = document.createElement(anim ? 'div' : 'img');
        el.className = cls;
        if (!anim) {
            el.src = srcOf(suffix);
            el.alt = '';
            return el;
        }
        el.style.backgroundImage = `url("${srcOf(suffix)}")`;
        el.style.backgroundSize = `${anim.sheetW * PX}px auto`;
        const draw = (tick) => {
            const [sx, sy, w, h, x, y] = anim.frames[tick % anim.frames.length].map(v => v * PX);
            el.style.backgroundPosition = `-${sx}px -${sy}px`;
            el.style.width = `${w}px`;
            el.style.height = `${h}px`;
            el.style.transform = `translate(${x}px, ${y}px)`;
        };
        draw(0);
        drawers.push(draw);
        return el;
    });
    arenaEl.append(bg);
    arenaBasesEl.append(...platforms);
    if (drawers.length) {
        let tick = 0;
        arenaTimerId = setInterval(() => { tick++; drawers.forEach(draw => draw(tick)); }, ARENA_FRAME_INTERVAL_MS);
    }
    return ready;
}

const TYPE_ICON_ORDER = ["NORMAL", "FIGHTING", "FLYING", "POISON", "GROUND", "ROCK", "BUG", "GHOST",
    "STEEL", "QMARKS", "FIRE", "WATER", "GRASS", "ELECTRIC", "PSYCHIC", "ICE", "DRAGON", "DARK",
    "FAIRY", "STELLAR"];

// 타입 그림을 container에 types 순서대로 붙임. kind: 'type-badge'(글자 뱃지, types.png) | 'type-icon-short'(정사각형, types_short.png).
// 여기서는 몇 번째 줄인지(--type-row)만 정하고, 크기는 쓰는 자리마다 CSS의 --type-w/--type-h가 정함
function appendTypeIcons(container, types, kind) {
    (types || []).forEach(t => {
        const el = document.createElement('span');
        el.className = kind;
        el.style.setProperty('--type-row', Math.max(0, TYPE_ICON_ORDER.indexOf(t)));
        container.appendChild(el);
    });
}
function renderTypeIcons(container, types, kind) {
    container.innerHTML = '';
    appendTypeIcons(container, types, kind);
}

function updateMonsterInfo(picked) {
    currentBst = picked.bst;
    currentEffectiveBst = picked.effectiveBst;
    currentCategory = picked.category;
    currentMonsterName = picked.name;
    currentMonsterId = picked.id;
    currentIsShiny = picked.isShiny;
    // 포획 게임은 "이름: CP 값", 배틀은 이름 뒤에 타입 아이콘
    monsterNameEl.textContent = battlePreviewActive ? picked.name : `${picked.name}:`;
    monsterBstEl.classList.toggle('hidden', battlePreviewActive);
    monsterTypesEl.classList.toggle('hidden', !battlePreviewActive);
    if (battlePreviewActive) {
        renderTypeIcons(monsterTypesEl, (POKEMON_DATA[picked.id] || {}).types, 'type-icon-short');
    } else {
        monsterBstEl.textContent = `CP ${formatCpTotal(picked.effectiveBst)}`;
    }
    // 이 폼+이로치를 잡은 적 있으면 이름 앞에 포획 완료 아이콘(치트 반영). 배틀 화면에선 숨김
    const alreadyOwnedExact = picked.isShiny ? isFormShinyColored(picked.id) : isFormColored(picked.id);
    monsterOwnedBadgeEl.classList.toggle('hidden', battlePreviewActive || !alreadyOwnedExact);
    monsterInfo.classList.remove('hidden');
    monsterInfoText.classList.remove('hidden');
    // 포획 게임: 이름 줄(포획 아이콘 + 이름 + CP)이 데이터 박스 오른쪽 한계를 넘으면 글자를 줄임(보이는 상태에서 재야 하므로 hidden 해제 뒤)
    if (!battlePreviewActive) fitBattleName(monsterNameEl, monsterInfoText, FOE_NAME_ROW_RIGHT, [monsterBstEl]);
}

// ===================== 폼 아이콘(메가/다이맥스) 공통 로직 =====================
// 선택 슬롯·상태 확인 슬롯·도감 폼 칸의 좌측 상단 폼 아이콘 — 보여 줄 상황이 아니면 category에 null
function setBattleSlotFormIcon(slotEl, category) {
    const iconEl = slotEl.querySelector('.battle-slot-form-icon');
    if (!iconEl) return;
    const show = category === 'mega' || category === 'gmax';
    iconEl.classList.toggle('mega', category === 'mega');
    iconEl.classList.toggle('gmax', category === 'gmax');
    iconEl.classList.toggle('hidden', !show);
}

// ===================== 프레임 이펙트 공통 로직 =====================
// 이로치·칼춤·HP회복 이펙트 공통 — 모두 "프레임 한 변 = 모든 프레임 최대 범위의 긴 변, 중심 = 그 범위의 중심"으로 만듦
const SHINY_EFFECT = { src: SHINY_EFFECT_SRC, frameCount: SHINY_FRAME_COUNT };

// 이펙트 크기 = 포켓몬 그림의 모든 프레임 평균 가로·세로의 평균 × 표시 배율(세로만 보면 납작한 포켓몬에서 작아 보임)
function getEffectSize(w, h, pixelScale) {
    return ((w + h) / 2) * pixelScale;
}

// el을 boxEl 정중앙에 size 크기로 놓고 한 번 재생한 뒤 숨기고 onFinish 호출.
// effect.offsetY: 중심을 포켓몬 키의 그 비율만큼 세로 이동(-0.5 = 머리 끝). 그림 중심은 이미
// 박스 중심에 맞춰져 있어 따로 보정하지 않음
function playFrameEffect(el, boxEl, size, bodyHeight, effect, onFinish) {
    // boxEl의 지금 렌더링 위치를 매번 읽음. 가로는 translateX(-50%)라 offsetLeft가 이미 중심(절반 폭을 더하지 말 것),
    // 세로는 offsetTop이 윗변이라 +offsetHeight/2
    el.style.top = `${boxEl.offsetTop + boxEl.offsetHeight / 2 + (effect.offsetY || 0) * bodyHeight}px`;
    el.style.left = `${boxEl.offsetLeft}px`;
    el.style.width  = `${size}px`;
    el.style.height = `${size}px`;
    el.style.backgroundImage = `url("${effect.src}")`;
    el.style.backgroundSize  = `${size * effect.frameCount}px ${size}px`;
    el.style.transform = 'translate(-50%, -50%)';

    let frameIndex = 0;
    const drawFrame = () => {
        el.style.backgroundPosition = `-${frameIndex * size}px 0px`;
    };
    drawFrame();
    el.classList.remove('hidden');

    const timerId = setInterval(() => {
        frameIndex++;
        if (frameIndex >= effect.frameCount) {
            clearInterval(timerId);
            el.classList.add('hidden');
            if (onFinish) onFinish();
            return;
        }
        drawFrame();
    }, SHINY_FRAME_INTERVAL_MS);
    return timerId;
}

// ===================== 한국어 조사 =====================
// 이름 끝 글자의 받침에 맞춰 조사를 하나로 붙임(예: 피카츄는, 리자몽은, 꼬마돌로, 이상해씨를).
// 한글이 아닌 끝 글자는 읽는 소리로 판단 — X(엑스)·Y(와이)·Z(제트)·숫자 2(이) 등은 받침 없음,
// ♀/♂ 같은 기호는 건너뛰고 그 앞 글자로 판단. 판단할 수 없으면 "은(는)"처럼 둘 다 적음
const JOSA_PAIRS = { '은': ['은', '는'], '이': ['이', '가'], '을': ['을', '를'], '으로': ['으로', '로'] };
// 한글 외 끝 글자 → 받침 종류(0 = 받침 없음, 8 = ㄹ, 그 외 = 다른 받침)
const JOSA_NON_HANGUL_FINAL = {
    X: 0, Y: 0, Z: 0, '0': 21, '1': 8, '2': 0, '3': 1, '4': 0, '5': 0, '6': 1, '7': 8, '8': 8, '9': 0
};
function hangulFinalOf(word) {
    const text = String(word || '').replace(/[\s♀♂]+$/u, '');
    const last = text.charAt(text.length - 1);
    const code = last.charCodeAt(0) - 0xAC00;
    if (code >= 0 && code <= 11171) return code % 28;
    const upper = last.toUpperCase();
    return upper in JOSA_NON_HANGUL_FINAL ? JOSA_NON_HANGUL_FINAL[upper] : null;
}
// josa('피카츄', '은') → '피카츄는', josa('꼬마돌', '으로') → '꼬마돌로'
function josa(word, particle) {
    const pair = JOSA_PAIRS[particle];
    const fin = hangulFinalOf(word);
    if (!pair) return `${word}${particle}`;
    if (fin === null) return `${word}${pair[0]}(${pair[1]})`;
    // "(으)로"만 ㄹ 받침(8)일 때도 받침 없는 쪽("로")을 씀
    const noFinal = fin === 0 || (particle === '으로' && fin === 8);
    return `${word}${noFinal ? pair[1] : pair[0]}`;
}

// ===================== 메시지 줄바꿈(조사 단위) =====================
// 멘트를 만들 때 조사로 끝나는 어절 뒤에 MSG_BREAK(보이지 않는 표시)를 넣어 두면, 메시지창에 표시할 때:
//   - 한 줄에 다 들어가면 줄을 바꾸지 않고
//   - 넘치면 첫 줄에 들어가는 한도에서 가장 마지막 표시 자리에서 한 번만 줄을 바꿈
// 폭은 그 메시지창의 실제 글꼴·폭으로 재서 판단함. 표시 자리가 하나도 안 맞으면 CSS(word-break: keep-all)가
// 띄어쓰기 자리에서 알아서 줄을 바꿈. 직접 넣은 "\n"은 그대로 존중(그 줄 안에서만 위 규칙 적용)
const MSG_BREAK = '\u2063';
function layoutMessageBreaks(el, text) {
    if (!text.includes(MSG_BREAK)) return text;
    const stripped = text.split(MSG_BREAK).join('');
    const cs = getComputedStyle(el);
    const width = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (!(width > 0) || !el.parentElement) return stripped;

    const probe = document.createElement('div');
    ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'wordBreak', 'overflowWrap']
        .forEach(k => { probe.style[k] = cs[k]; });
    probe.style.cssText += `position:absolute;left:0;top:0;visibility:hidden;white-space:pre-line;width:${width}px;padding:0;`;
    el.parentElement.appendChild(probe);
    // 높이로 판단 — 화면 좌표(getClientRects)로 재면 세로로 든 기기에서 화면이 90도 돌아가 있을 때 틀림
    const lineHeight = parseFloat(cs.lineHeight);
    const fitsOneLine = (t) => {
        probe.textContent = t;
        return probe.offsetHeight < lineHeight * 1.5;
    };

    const lines = text.split('\n').map(line => {
        const parts = line.split(MSG_BREAK);
        const joined = parts.join('');
        if (parts.length === 1 || fitsOneLine(joined)) return joined;
        for (let i = parts.length - 2; i >= 0; i--) {
            const head = parts.slice(0, i + 1).join('').trimEnd();
            if (fitsOneLine(head)) return `${head}\n${parts.slice(i + 1).join('').trimStart()}`;
        }
        return joined;
    });
    probe.remove();
    return lines.join('\n');
}

// 안내 문구 공용 표시(로그인·관리자·함께하기·도감 코드) — 배틀·포획 메시지와 같은 줄바꿈 규칙을 씀:
// 문장이 끝나는 자리는 "\n", 넘칠 때만 바꿀 자리는 MSG_BREAK. type: 'success' | 'error' | 없음(회색)
// 폭을 재서 줄을 바꾸므로 화면에 보이는 상태에서 불러야 함
function setFieldFeedback(el, message, type) {
    if (!el) return;
    el.textContent = layoutMessageBreaks(el, message || '');
    el.classList.remove('success', 'error');
    if (type) el.classList.add(type);
}

// 같은 요소에 새 메시지를 시작하거나 cancelTypeMessage()를 부르면 이전 타이핑은 멈춤(onDone 없음).
// 아직 안 나온 글자도 투명하게(visibility:hidden) 미리 깔아 둬서 처음부터 최종 줄 수·줄 자리가 정해짐 —
// 세로 가운데 정렬인 배틀 메시지창에서 2줄 멘트가 1줄일 때 가운데 떴다가 위로 밀리지 않게 함
function typeMessage(el, text, charDelay, onDone) {
    const token = (el.typeMessageToken || 0) + 1;
    el.typeMessageToken = token;
    el.textContent = '';
    el.classList.remove('hidden');
    text = layoutMessageBreaks(el, text); // 보이게 한 뒤에 재야 메시지창 폭이 잡힘
    // flex 컨테이너라 글자를 한 덩어리로 묶어야 보이는 글자와 투명한 나머지가 한 문단으로 이어짐
    const wrap = document.createElement('span');
    const shown = document.createTextNode('');
    const rest = document.createElement('span');
    rest.style.visibility = 'hidden';
    rest.textContent = text;
    wrap.append(shown, rest);
    el.appendChild(wrap);
    let i = 0;
    (function step() {
        if (el.typeMessageToken !== token) return;
        if (i < text.length) {
            i++;
            shown.data = text.slice(0, i);
            rest.textContent = text.slice(i);
            setTimeout(step, charDelay);
        } else if (onDone) {
            onDone();
        }
    })();
}

function cancelTypeMessage(el) {
    el.typeMessageToken = (el.typeMessageToken || 0) + 1;
}
