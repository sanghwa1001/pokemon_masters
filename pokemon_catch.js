// ===================== pokemon_catch.js (포켓몬 포획 게임) =====================
// script.js(공용)/pokemon_pokedex.js/pokemon_learning.js 다음, pokemon_battle.js보다 먼저
// 로드되어야 함(배틀이 MONSTER_SHRINK_DURATION·getCpMultiplier() 등을 같이 씀).

const startBtn    = document.getElementById('start-btn');
const throwBtn    = document.getElementById('throw-btn');
const runawayBtn  = document.getElementById('runaway-btn');
const chargeBtn   = document.getElementById('charge-btn');
const startScreen = document.getElementById('start-screen');
const pokeball    = document.getElementById('pokeball');
const ballFxEl    = document.getElementById('ball-fx');
const captureMessageEl = document.getElementById('capture-message');
const gameTimerEl = document.getElementById('game-timer');
const cpTotalEl   = document.getElementById('cp-total');
const gameCloseBtn = document.getElementById('game-close-btn');

// 결과 화면 요소
const resultScreen   = document.getElementById('result-screen');
const resultScoreEl  = document.getElementById('result-score');
const resultCorrectEl = document.getElementById('result-correct');
const resultWrongEl  = document.getElementById('result-wrong');
const resultHomeBtn  = document.getElementById('result-home-btn');
const retryBtn       = document.getElementById('retry-btn');
const capturedListBtn = document.getElementById('captured-list-btn');

// 포획한 포켓몬 목록 모달 요소
const capturedModal    = document.getElementById('captured-modal');
const capturedCloseBtn = document.getElementById('captured-close-btn');
const pauseModal       = document.getElementById('pause-modal');
const capturedListEl   = document.getElementById('captured-list');

// 남은 몬스터볼 / 도망치다 개수
let pokeballCount = 1;
let runawayCount  = 1;

// 이번 판에서 포획한 포켓몬(잡은 순서대로)
let capturedList = [];

// 몬스터볼/도망치다 버튼이 애니메이션 진행 중인지 여부 (진행 중엔 개수와 무관하게 비활성화)
let isAnimating = false;

// 게임을 시작하고 첫 포켓몬의 그림을 기다리는 중이면 그 판의 표시(객체), 아니면 null.
// 이때도 isAnimating이라 버튼은 잠기지만 닫기(×)는 됨 — 닫으면 null이 되어 뒤늦게 받은 포켓몬이 나타나지 않음
let pendingStart = null;

// 제한시간이 끝났는지 여부 (끝났어도 진행 중인 몬스터볼 애니메이션은 끝까지 보여준 뒤 결과 화면으로 전환)
let gameTimeUp = false;

// 볼 그림 — 종류마다 PNG 한 장(images/pokemon/pokeball/poke.png). 32×64 칸 9개를 가로로 이어 붙인 것이고 칸 순서는 모든 볼이 같음:
//   0 닫힘 / 1~7 회전 / 8 열림. 볼 중심은 칸 한가운데
// 새 종류는 같은 순서로 그린 PNG를 넣고 #pokeball의 background-image만 바꾸면 됨(궤적·크기·연출은 공통)
const BALL_CELLS = 9;     // 한 장에 든 칸 수
const BALL_FRAME_MS = 50; // 한 장면을 보여주는 시간
// 볼 모양마다 차례로 보여줄 장면 — cell: 그림 칸, tilt: 기울기(도, 생략하면 0). 흔들림은 닫힌 그림을 기울임(도트가 깨지지 않음)
const BALL_FRAMES = {
    closed: [{ cell: 0 }],
    throw:  [0, 1, 2, 3, 4, 5, 6, 7].map(cell => ({ cell })), // 다른 모양으로 바뀔 때까지 반복
    open:   [{ cell: 8 }],
    shake:  [0, -15, -30, -15, 0, 15, 30, 15, 0].map(tilt => ({ cell: 0, tilt })),
};

// 포획 연출 설정 — 볼의 경로·시간·색은 전부 여기서만 정함. 거리(px)는 게임창 안쪽 좌표, 시간은 ms.
// 맞는 곳은 포켓몬 몸 중심(fieldCenter), 흡수·탈출은 볼의 현재 위치를 따라가므로 포켓몬별 값은 필요 없음
const BALL = {
    start:  { x: 16 * PX, y: 80 * PX }, // 나타나 날아가기 시작하는 곳(포케로그)
    topY:   16 * PX,                    // 던진 볼이 솟는 높이(포케로그)이자 튕겨 오르는 한계 — 열린 볼이 화면 위로 잘리지 않음
    landX:  236 * PX,                   // 떨어지는 가로 위치 = 발판 중앙(포케로그). 맞는 곳은 몸 중심이고, 포물선을 그리며 여기로 옮겨 감
    landY:  FIELD_SPOT.wild.y - 12 * PX, // 발판에 멈추는 높이(포케로그: 발 위치보다 12 위)
    rebound: 125,                       // 맞은 뒤 튕겨 오르는 높이
    escapeHop: 20,                      // 나올 때 제자리를 넘어 튀어 오르는 폭(원작)
    tint:   '#d52929',                  // 드나드는 포켓몬이 물드는 색
    monsterScale: 0.05,                 // 볼 안에 들어간 포켓몬 크기
    star:   { x: 25 * PX, y: 10 * PX }, // 잡혔을 때 별이 튀는 폭·높이(포케로그)
    time: {
        throw:   500, // 던지기(포케로그)
        rebound: 525, // 맞은 뒤 정점까지
        open:    210, // 맞은 뒤 열리기까지
        absorb:  280, // 흡수
        drop:    350, // 첫 낙하(튈 때마다 높이·시간이 절반)
        shake:   BALL_FRAMES.shake.length * BALL_FRAME_MS, // 흔들림 1회(450)
        pause:   350, // 착지 뒤, 흔들림 사이, 탈출 전 대기
        escape:  350, // 탈출
        star:    500, // 잡혔을 때 별이 튀는 시간
        lock:    400, // 잡혔을 때 볼이 어두워졌다 돌아오는 시간
        untint:  250, // 나올 때 물든 색이 빠지는 시간(포케로그)
        fade:    250, // 나온 뒤 볼이 사라지는 시간이자 그 전 대기(포케로그)
    },
};
const MONSTER_SHRINK_DURATION = 400;  // ms - 몬스터 페이드 시간 — 포획 게임의 도망치다/새 몬스터 등장과 배틀의 교체·등장이 같이 씀
const CAPTURE_CHAR_DELAY      = 42;   // ms - 포획 메시지 한 글자당 타이핑 속도
const CAPTURE_MESSAGE_WAIT    = 1000; // ms - 메시지 완성 후 다음 몬스터로 넘어가기까지 대기 시간

// 몬스터 등장 카테고리 확률 (합 1.0)
const CATEGORY_RATE = { gmax: 0.005, mega: 0.025, normal: 0.97 };

const SHINY_CHANCE         = 0.1;   // 10% 확률로 shiny 등장 (카테고리와 무관하게 독립 적용)

// CP(점수 표시용) 배율 — bst는 항상 원본 종족값이고 카테고리·이로치 보정은 여기서 곱하기만 함
// (포획 확률·실패 모션 계산에는 섞지 않음). 이로치 메가/거다이맥스는 두 배율이 같이 적용됨
const SHINY_CP_MULTIPLIER  = 1.5;   // 이로치 포획 시 점수(CP) 배율. 카테고리 상관없이 통일
const MEGA_CP_MULTIPLIER   = 2;     // 메가진화 포획 시 점수(CP) 배율
const GMAX_CP_MULTIPLIER   = 3;     // 거다이맥스 포획 시 점수(CP) 배율

// 카테고리 배율 × 이로치 배율을 곱해서 최종 CP 표시 배율을 구하는 공용 함수(script.js보다
// 늦게 로드되지만 pokemon_catch.js가 pokemon_battle.js보다 먼저 로드되므로 양쪽에서 재사용 가능).
function getCpMultiplier(category, isShiny) {
    const categoryMult = category === 'mega' ? MEGA_CP_MULTIPLIER
        : category === 'gmax' ? GMAX_CP_MULTIPLIER
        : 1;
    return categoryMult * (isShiny ? SHINY_CP_MULTIPLIER : 1);
}

const CATCH_PROB_MAX  = 0.9;   // 종족값 최저(normal) 몬스터의 포획 성공률 (지수함수 곡선의 이론적 상한 참고값)
const CATCH_PROB_MIN  = 0.10;  // 종족값 최고(normal) 몬스터의 포획 성공률 (지수함수 곡선의 이론적 하한 참고값)
const CATCH_PROB_RARE = 0.10;  // 메가/거다이맥스 전용 고정 포획 성공률 (normal 최고와 동일)

// 일반 포켓몬 포획 확률 — BST 175→90%, 500→30%, 770→10%를 지나는 지수함수:
//   prob(bst) = CATCH_EXP_C + CATCH_EXP_A * exp(-CATCH_EXP_K * bst)
const CATCH_EXP_A = 1.6276185420670406;
const CATCH_EXP_K = 0.003028144951451861;
const CATCH_EXP_C = -0.058095865976901084;

// 현재 라운드 몬스터의 종족값 / 이름 / 번호(id) (포획 확률·실패 모션 결정, 포획 메시지·목록에 사용)
let currentBst = 0;          // 원본 종족값 (포획 확률/실패 모션 계산 전용)
let currentEffectiveBst = 0; // 표시/점수 계산용 값 (getCpMultiplier()의 메가·거다이맥스·이로치 배율 반영)
let currentCategory = 'normal'; // 'normal' / 'mega' / 'gmax'
let currentMonsterName = '';
let currentMonsterId = '';
let currentIsShiny = false;

// ===================== 제한시간 타이머 / 포획 CP 합계 =====================
const TIME_LIMIT_SECONDS = 300; // 게임 제한시간: 5분(300초)

let remainingSeconds  = TIME_LIMIT_SECONDS;
let timerIntervalId   = null;
let totalCapturedCp   = 0; // 지금까지 포획한 몬스터들의 종족값(CP) 합계

function updateTimerDisplay() {
    gameTimerEl.textContent = formatMMSS(Math.max(remainingSeconds, 0));
}

function updateCpTotalDisplay() {
    cpTotalEl.textContent = formatCpTotal(totalCapturedCp);
}

// 게임 시작 시 호출: 타이머/CP 합계 초기화 후 1초마다 카운트다운
function startGameTimer() {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
    remainingSeconds = TIME_LIMIT_SECONDS;
    updateTimerDisplay();
    resumeGameTimer();
}

// 타이머만 멈춤 (일시정지 화면 / 포획한 포켓몬 화면을 게임 중 열었을 때 사용)
function pauseGameTimer() {
    clearInterval(timerIntervalId);
    timerIntervalId = null;
}

// 멈췄던 타이머를 남은 시간 그대로 이어서 재개
function resumeGameTimer() {
    if (timerIntervalId || gameTimeUp) return; // 이미 돌고 있거나 게임이 끝난 상태면 무시
    timerIntervalId = setInterval(() => {
        remainingSeconds--;
        updateTimerDisplay();
        if (remainingSeconds <= 0) {
            clearInterval(timerIntervalId);
            timerIntervalId = null;
            onTimeUp();
        }
    }, 1000);
}

// 제한시간 종료: 몬스터볼을 던지는 중이면 그 애니메이션이 끝날 때까지 기다렸다가 결과 화면으로 전환
// (끝나기 직전에 던진 몬스터볼은 포획 성공/실패와 무관하게 끝까지 보여주고, 포획 성공 시엔 결과에 반영)
function onTimeUp() {
    gameTimeUp = true;
    quizModal.classList.add('hidden'); // 퀴즈는 더 이상 풀 수 없으므로 즉시 닫음

    if (!isAnimating) {
        // 진행 중인 애니메이션이 없으면 바로 결과 화면으로 전환
        finishGameToResult();
    }
    // 던지는 중/도망치는 중이면 그 애니메이션이 끝나는 지점에서 gameTimeUp을 보고 결과 화면으로 감
}

// 실제로 게임을 종료 상태로 만들고 결과 화면을 표시
function finishGameToResult() {
    pendingStart = null;
    isAnimating = true; // 몬스터볼/도망치다/충전하기 버튼 모두 비활성화
    refreshButtons();
    quizModal.classList.add('hidden');

    captureMessageEl.classList.add('hidden');
    captureMessageEl.textContent = '';

    // 포획 성공 처리 도중(onCaptureSuccess) 시간이 끝나 여기로 바로 넘어온 경우,
    // 버튼에 남아있을 수 있는 btn-hidden(투명 처리)을 정리해 다음 게임 시작 시 정상적으로 보이도록 함
    setCatchMenuHidden(false);

    showResultScreen();
}

// 결과 화면 표시: 게임 화면 요소를 숨기고 대기창 스타일의 결과창(점수/정답/오답 + 다시하기/포획목록)을 보여줌
function showResultScreen() {
    resultScoreEl.textContent   = `🏆 점수 : ${formatCpTotal(totalCapturedCp)}점`;
    resultCorrectEl.textContent = `⭕ 정답 : ${quizCorrectCount}개`;
    resultWrongEl.textContent   = `❌ 오답 : ${quizWrongCount}개`;

    // 게임 플레이 요소 숨김
    monster.classList.add('hidden');
    foeSprite.stop();
    monsterInfo.classList.add('hidden');
    monsterInfoText.classList.add('hidden');
    gameTimerEl.classList.add('hidden');
    cpTotalEl.classList.add('hidden');
    gameCloseBtn.classList.add('hidden');
    resetPokeball(); // 볼과 함께 몬스터의 물든 색도 지움(#monster는 배틀 화면도 같이 씀)
    controlPanel.classList.add('hidden');

    resultScreen.classList.remove('hidden');
}

// 종족값이 높을수록 포획 성공률이 지수적으로 낮아짐 (175→90%, 500→30%, 770→10%).
// 메가/거다이맥스는 항상 고정값(normal 최고와 동일)
function getCatchProbability(bst, category) {
    if (category === 'mega' || category === 'gmax') return CATCH_PROB_RARE;
    return CATCH_EXP_C + CATCH_EXP_A * Math.exp(-CATCH_EXP_K * bst);
}

// 포획 확률 곡선상의 난이도를 0(쉬움)~1(어려움)로 환산 — 실패 유형 비율도 같은 곡선을 따르게 함
function getFailTypeProgress(bst) {
    const prob = getCatchProbability(bst, 'normal');
    return (CATCH_PROB_MAX - prob) / (CATCH_PROB_MAX - CATCH_PROB_MIN);
}

// 종족값이 높을수록(정확히는 포획확률 기반 진행도가 높을수록) 실패 모션 1(무저항 탈출)이
// 잦고, 3(가장 오래 저항)은 드물어짐. 메가/거다이맥스는 t=1(난이도 최상단) 고정
function pickFailType(bst, category) {
    const t = (category === 'mega' || category === 'gmax')
        ? 1
        : getFailTypeProgress(bst);
    // 종족값이 가장 낮은 종(t=0): 실패1/2/3 = 20/30/50
    // 종족값이 가장 높은 종(t=1): 실패1/2/3 = 50/30/20 (같은 세 숫자를 반대로 배정)
    const w1 = 0.2 + 0.3 * t;  // 20% ~ 50% (무저항 탈출, 어려울수록 ↑)
    const w3 = 0.5 - 0.3 * t;  // 50% ~ 20% (오래 저항, 쉬울수록 ↑)
    const w2 = 1 - w1 - w3;    // 항상 30% (양 끝 값이 같아 기울기가 상쇄됨)
    const r = Math.random();
    if (r < w1) return 1;
    if (r < w1 + w2) return 2;
    return 3;
}

// 등장 카테고리(일반 97% / 메가 2.5% / 거다이맥스 0.5%)를 먼저 정하고 그 안에서 고름.
// 일반은 종 먼저 → 폼 순서로 균등 선택해 폼이 많은 종으로 쏠리지 않게 함
function pickCategory() {
    const r = Math.random();
    if (r < CATEGORY_RATE.gmax) return 'gmax';
    if (r < CATEGORY_RATE.gmax + CATEGORY_RATE.mega) return 'mega';
    return 'normal';
}

function pickRandomMonster() {
    const category = pickCategory();
    let id;
    if (category === 'normal') {
        const species = NORMAL_SPECIES_LIST[Math.floor(Math.random() * NORMAL_SPECIES_LIST.length)];
        const forms = NORMAL_BY_SPECIES[species];
        id = forms[Math.floor(Math.random() * forms.length)];
    } else if (category === 'mega') {
        id = MEGA_IDS[Math.floor(Math.random() * MEGA_IDS.length)];
    } else {
        id = GMAX_IDS[Math.floor(Math.random() * GMAX_IDS.length)];
    }

    const isShiny = Math.random() < SHINY_CHANCE;
    const info = POKEMON_DATA[id] || { name: '???', bst: 0, category: 'normal' };
    // bst: 포획 확률/실패 모션 계산에 쓰이는 원본 종족값 (shiny 여부와 무관하게 항상 동일)
    // effectiveBst: 표시/점수 계산에 쓰이는 값 (getCpMultiplier로 카테고리×이로치 배율 적용)
    const effectiveBst = info.bst * getCpMultiplier(category, isShiny);
    return {
        id, category,
        src: frontSpriteSrc(id, isShiny),
        isShiny, name: info.name, bst: info.bst, effectiveBst
    };
}

// 포획 연출을 던지기 전 상태로 되돌림 — 볼은 던질 때만 보이므로 숨기고, 몬스터에 걸린 흡수 상태와 물든 색도 지움
function resetPokeball() {
    pokeball.classList.add('hidden');
    [pokeball, monster].flatMap(animationsOf).forEach(a => a.cancel());
    stopBallLock.forEach(stop => stop());
    pokeball.style.filter = '';
    showBall('closed');
    monster.style.zIndex = '';
    placeBall(BALL.start);
    ballFxEl.replaceChildren();
    foeSprite.untint();
}

// 몬스터볼×N / 도망치다×N 버튼 라벨과 활성/비활성 상태를 현재 보유 개수 및 애니메이션 상태에 맞게 갱신
function refreshButtons() {
    throwBtn.textContent   = `몬스터볼×${pokeballCount}`;
    runawayBtn.textContent = `도망치다×${runawayCount}`;
    throwBtn.disabled   = isAnimating || pokeballCount <= 0;
    runawayBtn.disabled = isAnimating || runawayCount  <= 0;
    chargeBtn.disabled  = isAnimating || wordList.length < QUIZ_MIN_WORDS;
    // game-timer/cp-total도 <button>이라 다른 버튼과 같은 disabled 방식
    gameTimerEl.disabled = isAnimating;
    cpTotalEl.disabled   = isAnimating;
}

// 메시지가 나오는 동안 버튼 세 개를 자리는 둔 채 투명하게
function setCatchMenuHidden(hidden) {
    [throwBtn, runawayBtn, chargeBtn].forEach(b => b.classList.toggle('btn-hidden', hidden));
}

// 등장 페이드인이 끝난 뒤의 마무리 예약 — 다 나타나기 전에 도망치면 취소함(안 그러면 사라지던 포켓몬이 다시 비침)
let appearTimerId = null;

// 새 라운드 — 미리 뽑아 그림까지 받아 둔 포켓몬(pickRandomMonster())을 등장시키고 버튼을 풂. 게임 시작과 포획 뒤에 같이 씀
function initGame(picked) {
    isAnimating = false;
    refreshButtons();

    foeSprite.show(picked.id, picked.isShiny, FIELD_SPOT.wild);
    updateMonsterInfo(picked);

    // 몬스터 + hp바를 투명한 상태로 초기화한 뒤, 도망치기와 동일한 페이드인 효과로 나타나게 함
    resetPokeball();
    monster.classList.remove('hidden');
    hideInstantly([monster, monsterInfo, monsterInfoText]);
    monster.style.opacity    = '1';
    monsterInfo.style.opacity    = '1';
    monsterInfoText.style.opacity    = '1';

    appearTimerId = setTimeout(() => {
        monster.style.opacity = '';
        monsterInfo.style.opacity = '';
        monsterInfoText.style.opacity = '';
    }, MONSTER_SHRINK_DURATION);
}

// ===================== 포획 연출 =====================
// 볼 모양을 바꿈(BALL_FRAMES의 이름) — 바로 첫 장면부터 보이고, 장면이 여럿이면 반복
let ballTimerId = null;
function showBall(name) {
    clearInterval(ballTimerId);
    const frames = BALL_FRAMES[name];
    let i = 0;
    const drawFrame = () => {
        const { cell, tilt = 0 } = frames[i];
        pokeball.style.backgroundPosition = `${cell / (BALL_CELLS - 1) * 100}% 0`;
        pokeball.style.rotate = `${tilt}deg`;
        i = (i + 1) % frames.length;
    };
    drawFrame();
    ballTimerId = frames.length > 1 ? setInterval(drawFrame, BALL_FRAME_MS) : null;
}

let ballPos = { ...BALL.start }; // 볼 중심의 현재 위치
function placeBall(pos) {
    ballPos = { ...pos };
    pokeball.style.left = `${pos.x}px`;
    pokeball.style.top  = `${pos.y}px`;
}

// 볼을 지금 자리에서 옮기고, 마지막 위치에 둠. 가로·세로를 따로 움직여 곡선이 됨.
// x: 도착할 가로 위치(xEasing으로 움직임), ys: 세로로 거쳐 갈 키프레임 {y, offset, easing} 목록
function moveBall({ x, xEasing, ys, duration, easing }) {
    const fromX = ballPos.x;
    placeBall({ x, y: ys[ys.length - 1].y });
    return Promise.all([
        play(pokeball, { left: [`${fromX}px`, `${x}px`] }, { duration, easing: xEasing }),
        play(pokeball, ys.map(({ y, ...rest }) => ({ top: `${y}px`, ...rest })), { duration, easing }),
    ]);
}

// 포켓몬이 볼로 들어가거나(entering) 볼에서 나옴 — 몸 중심과 볼 중심을 잇고, 두 방향이 같은 "볼 안" 상태를 씀.
// 들어간 뒤에는 그 상태로 멈춰 있다가(fill) 나올 때나 resetPokeball()에서 풀림
function moveMonsterThroughBall(entering) {
    const center = fieldCenter(monster);
    const inside  = `translateX(-50%) translate(${ballPos.x - center.x}px, ${ballPos.y - center.y}px) scale(${BALL.monsterScale})`;
    const outside = 'translateX(-50%) translate(0px, 0px) scale(1)';
    const held = animationsOf(monster);
    const go = (prop, from, to, easing) => play(monster, { [prop]: entering ? [from, to] : [to, from] },
        { duration: entering ? BALL.time.absorb : BALL.time.escape, easing, fill: entering ? 'forwards' : 'none' });

    const moves = [go('transform', outside, inside, entering ? EASE.in : EASE.spring)];
    if (entering) {
        foeSprite.tint(BALL.tint);
        moves.push(go('opacity', 1, 0, EASE.in));
    } else {
        // 처음부터 불투명하게 나오고 색만 빠짐(포케로그)
        foeSprite.untint(BALL.time.untint, EASE.outSine);
        // 스프링은 이동 거리의 약 10%만 넘쳤다 돌아오므로, 볼과 가까운 포켓몬도 똑같이 튀어 오르도록 모자란 만큼 더함
        const hop = Math.max(0, BALL.escapeHop - 0.1 * (ballPos.y - center.y));
        moves.push(play(monster, { translate: ['0 0', `0 ${-hop}px`, '0 0'], offset: [0, 0.55, 1], easing: [EASE.outSine, EASE.inOut] },
            BALL.time.escape));
    }
    const done = Promise.all(moves);
    held.forEach(a => a.cancel());
    return done;
}

// 던진 볼의 세로 궤적 — 포케로그처럼 BALL.topY를 향해 빠르게 솟다가(Cubic.easeOut), 뒤로 갈수록 목표로 내려옴
function throwArc(fromY, targetY) {
    const STEPS = 30;
    return Array.from({ length: STEPS + 1 }, (_, i) => {
        const t = i / STEPS;
        return { y: fromY + (BALL.topY - fromY) * (1 - (1 - t) ** 3) + (targetY - BALL.topY) * t ** 3 };
    });
}

// 볼이 떨어져 발판에서 튀다가 중앙에 멈춤 — 튈 때마다 높이와 시간이 절반
function dropBall() {
    const fromY = ballPos.y;
    const steps = [{ y: fromY, t: 0, easing: EASE.inCubic }];
    let t = BALL.time.drop;
    for (let power = 0.5; power > 0.005; power /= 2) {
        steps.push({ y: BALL.landY, t, easing: EASE.outCubic });
        t += BALL.time.drop * power;
        steps.push({ y: BALL.landY - (BALL.landY - fromY) * power, t, easing: EASE.inCubic });
        t += BALL.time.drop * power;
    }
    steps.push({ y: BALL.landY, t, easing: 'linear' });
    return moveBall({
        x: BALL.landX, xEasing: EASE.outSine,
        ys: steps.map(s => ({ y: s.y, offset: s.t / t, easing: s.easing })), duration: t,
    });
}

// 던지기 → 맞고 튕겨 오르며 열림 → 정점에서 흡수 → 닫히고 떨어짐
async function throwBall() {
    showBall('throw');
    pokeball.classList.remove('hidden');
    const target = fieldCenter(monster);
    await moveBall({ x: target.x, xEasing: 'linear', ys: throwArc(ballPos.y, target.y), duration: BALL.time.throw });

    // 정점은 맞은 곳과 발판 중앙의 한가운데 — 남은 절반은 떨어지며 옮겨 가 포물선이 됨.
    // 키가 커 몸 중심이 높은 포켓몬도 볼이 화면 안에서 열리도록 topY보다 위로는 가지 않음
    const peak = { x: (target.x + BALL.landX) / 2, y: Math.max(BALL.topY, target.y - BALL.rebound) };
    const opened = wait(BALL.time.open).then(() => showBall('open')); // 튕겨 오르는 도중에 열림
    await moveBall({
        x: peak.x, xEasing: EASE.outSine,
        ys: [{ y: target.y }, { y: peak.y }], easing: EASE.spring, duration: BALL.time.rebound,
    });
    await opened;

    await moveMonsterThroughBall(true);

    showBall('closed');
    await dropBall();
    await wait(BALL.time.pause);
}

// 흔들기 count회(사이마다 대기)
async function shakeBall(count) {
    for (let i = 0; i < count; i++) {
        if (i > 0) await wait(BALL.time.pause);
        showBall('shake');
        await wait(BALL.time.shake);
        showBall('closed');
    }
}

// 잡힌 순간 — 별 3개가 왼쪽·가운데·오른쪽으로 대칭으로 튀어 오르고 볼이 잠깐 어두워짐.
// 볼이 멈춰 있을 때라 도트가 밀리면 움찔해 보이므로 playFrames()로 그림
let stopBallLock = [];
function playBallLock() {
    const stars = [-1, 0, 1].map(side => {
        const el = document.createElement('span');
        el.style.left = `${ballPos.x - 4 * PX}px`;
        el.style.top  = `${ballPos.y - 5 * PX}px`;
        ballFxEl.appendChild(el);
        return { el, side };
    });
    stopBallLock = [
        playFrames(BALL.time.star, (t) => {
            const rise = Math.sin(Math.PI * t);     // 절반은 솟고 절반은 떨어짐
            const opacity = t < 0.5 ? 0.5 : 0.5 * rise; // 떨어지는 만큼 사라짐
            for (const { el, side } of stars) {
                el.style.translate = `${side * BALL.star.x * t}px ${-BALL.star.y * rise}px`;
                el.style.opacity = opacity;
                if (t === 1) el.remove();
            }
        }),
        playFrames(BALL.time.lock, (t) => {
            pokeball.style.filter = t < 1 ? `brightness(${1 - 0.375 * (1 - Math.abs(2 * t - 1))})` : '';
        }),
    ];
}

// 포획 성공: 점수·목록·도감에 기록하고, 메시지를 보여준 뒤 다음 몬스터로 넘어감
function onCaptureSuccess() {
    setCatchMenuHidden(true);

    totalCapturedCp += currentEffectiveBst;
    updateCpTotalDisplay();

    // 포획한 순서대로 목록에 기록 (포획한 포켓몬 모달에 사용, CP는 카테고리·이로치 배율이 반영된 값)
    capturedList.push({ id: currentMonsterId, name: currentMonsterName, bst: currentEffectiveBst, isShiny: currentIsShiny });

    // 도감 등록: 이번 판 한정인 capturedList와 별개로, 브라우저에 계속 누적되는 전국도감에도 기록
    registerDexCatch(currentMonsterId, currentIsShiny);

    // 도감을 열 때 아이콘 요청이 몰리지 않도록 포획할 때마다 하나씩 미리 받아 둠
    loadImage(spriteInfo('icon', currentMonsterId, currentIsShiny).src);

    // 포획 메시지가 보이는 동안 다음 몬스터 이미지를 미리 로드하고, initGame 직전에 한 번 더 기다림
    const nextMonster = pickRandomMonster();
    const preloadPromise = loadImage(nextMonster.src);

    // "신난다!" 뒤는 항상 줄바꿈(고정). 둘째 줄은 다른 멘트와 같은 규칙(script.js layoutMessageBreaks)
    const message = `신난다!\n${josa(currentMonsterName, '을')}${MSG_BREAK} 잡았다`;
    typeMessage(captureMessageEl, message, CAPTURE_CHAR_DELAY, () => {
        setTimeout(() => {
            captureMessageEl.classList.add('hidden');
            captureMessageEl.textContent = '';

            if (gameTimeUp) {
                // 시간이 끝나기 직전에 던진 몬스터볼이었음 — 포획 성공은 이미 위에서 CP/목록에 반영되었으니
                // 새 몬스터로 넘어가지 않고 바로 결과 화면으로 전환
                finishGameToResult();
                return;
            }

            preloadPromise.then(() => {
                initGame(nextMonster); // 프리로드해둔 몬스터로 교체 (액션창은 계속 유지되어 있었음, initGame이 라벨/버튼상태도 갱신)
                setCatchMenuHidden(false);
            });
        }, CAPTURE_MESSAGE_WAIT);
    });
}

// 몬스터볼 던지기: 종족값 기반 확률로 성공/실패 결정
// 실패 모션은 종족값이 높을수록 1(무저항)이 잦고 3(장시간 저항)은 드묾
async function runThrow() {
    if (pokeballCount <= 0 || isAnimating) return;
    pokeballCount--;
    isAnimating = true;
    refreshButtons();

    await throwBall();

    if (Math.random() < getCatchProbability(currentBst, currentCategory)) {
        await shakeBall(3);
        playBallLock();
        onCaptureSuccess();
        return;
    }

    await shakeBall(pickFailType(currentBst, currentCategory) - 1); // 1→0회, 2→1회, 3→2회
    await wait(BALL.time.pause);
    showBall('open');
    monster.style.zIndex = 1; // 포켓몬이 볼 앞으로 나옴(전장에서 z-index를 쓰는 유일한 곳, resetPokeball()이 되돌림)
    await Promise.all([
        moveMonsterThroughBall(false),
        play(pokeball, { opacity: [1, 0] }, { delay: BALL.time.fade, duration: BALL.time.fade, easing: EASE.inSine }),
    ]);
    resetPokeball();

    if (gameTimeUp) {
        // 시간이 끝나기 직전에 던진 몬스터볼이 실패로 끝난 경우 — 탈출 연출까지 다 보여준 뒤 결과 화면으로 전환
        finishGameToResult();
        return;
    }
    // 몬스터는 바뀌지 않고 계속 도전 가능
    isAnimating = false;
    refreshButtons();
}

// 도망가기: 현재 몬스터가 사라졌다가 다른 몬스터로 바뀌어 다시 나타남
function runRunAway() {
    if (runawayCount <= 0 || isAnimating) return;
    runawayCount--;
    isAnimating = true;
    refreshButtons();

    // 페이드아웃 동안 다음 몬스터 이미지를 받고, 다 받을 때까지(최대 PRELOAD_TIMEOUT_MS) 기다렸다 교체
    const picked = pickRandomMonster();
    const preloadPromise = loadImage(picked.src);

    clearTimeout(appearTimerId);
    // 1. 페이드아웃 (CSS #monster / #monster-info 모두 동일한 opacity transition 사용)
    monster.style.opacity = '0';
    monsterInfo.style.opacity = '0';
    monsterInfoText.style.opacity = '0';

    const fadeOutPromise = wait(MONSTER_SHRINK_DURATION);

    // 페이드아웃 연출이 끝나는 것과 이미지 로딩이 끝나는 것, 둘 다 완료된 뒤에 교체
    // (로딩이 페이드아웃보다 빨리 끝나면 지금과 동일하게 400ms 뒤 바로 교체됨)
    Promise.all([fadeOutPromise, preloadPromise]).then(() => {
        // 2. 안 보이는 상태에서 다른 몬스터로 교체 (이미 로딩이 끝난 상태라 지연 없이 표시됨)
        foeSprite.show(picked.id, picked.isShiny, FIELD_SPOT.wild);
        updateMonsterInfo(picked);

        // 3. 페이드인 (몬스터 + hp바 동시에)
        monster.style.opacity = '1';
        monsterInfo.style.opacity = '1';
        monsterInfoText.style.opacity = '1';

        setTimeout(() => {
            monster.style.opacity = '';
            monsterInfo.style.opacity = '';
            monsterInfoText.style.opacity = '';

            if (gameTimeUp) {
                // 도망치는 도중 시간이 끝난 경우 — 연출까지 다 보여준 뒤 결과 화면으로 전환
                finishGameToResult();
                return;
            }

            isAnimating = false;
            refreshButtons();
        }, MONSTER_SHRINK_DURATION);

    });
}

// ===================== 퀴즈 보상 · 게임 시작 =====================

// 퀴즈 정답/오답 시 몬스터볼/도망치다 증감은 포획 게임만의 규칙이라 여기서 콜백으로 등록
setQuizAnswerHandlers(
    () => {
        quizFeedback.textContent = '정답! 몬스터볼×1, 도망치다×1 획득!';
        pokeballCount++;
        runawayCount++;
        refreshButtons();
    },
    () => {
        quizFeedback.textContent = '오답! 몬스터볼×1, 도망치다×1 차감!';
        // 정답 보상(+1/+1)과 대칭으로 -1/-1, 0 밑으로는 안 내려감
        pokeballCount = Math.max(0, pokeballCount - 1);
        runawayCount  = Math.max(0, runawayCount - 1);
        refreshButtons();
    }
);

chargeBtn.addEventListener('click', () => {
    if (wordList.length < QUIZ_MIN_WORDS) return;
    quizModal.classList.remove('hidden');
    // 이전에 닫기(×)로 나가서 아직 못 푼 문제가 있으면 새 문제 대신 그 문제를 이어서 보여줌
    if (currentQuiz && !quizAnswered) {
        renderQuiz();
    } else {
        pickQuizQuestion();
    }
});

function startGame() {
    if (wordList.length < QUIZ_MIN_WORDS) return;

    pokeballCount = 1;
    runawayCount  = 1;
    quizCorrectCount = 0;
    quizWrongCount   = 0;
    capturedList     = [];
    gameTimeUp       = false;
    capturedModalOpenedDuringGame = false;
    pauseModal.classList.add('hidden');
    capturedModal.classList.add('hidden');

    startScreen.classList.add('hidden');
    resultScreen.classList.add('hidden');

    // 결과 화면 표시 중 숨겨뒀던 게임 요소 복원 (다시하기 시 필요, 최초 시작 시엔 이미 보이는 상태라 영향 없음)
    const arenaReady = setArena();
    controlPanel.classList.remove('hidden');

    // 시간 종료 직전 포획 성공(onCaptureSuccess)이 btn-hidden을 지우지 못하고 끝난 경우를 대비한 안전장치
    setCatchMenuHidden(false);

    // 배경과 첫 포켓몬을 받은 뒤 등장시킴 — 그동안 버튼은 던지는 중과 똑같이 잠겨 있음(닫기만 됨)
    isAnimating = true;
    refreshButtons();
    const first = pickRandomMonster();
    const thisStart = pendingStart = {};
    Promise.all([arenaReady, loadImage(first.src)]).then(() => {
        if (pendingStart !== thisStart) return; // 기다리는 동안 닫았음(다시 시작했으면 새 판의 것만 나타남)
        pendingStart = null;
        initGame(first);
    });

    totalCapturedCp = 0;
    updateCpTotalDisplay();
    gameTimerEl.classList.remove('hidden');
    cpTotalEl.classList.remove('hidden');
    gameCloseBtn.classList.remove('hidden');
    startGameTimer();
}

// 포획한 포켓몬 목록을 포획한 순서대로 아이콘 + 이름 + CP로 렌더링
function renderCapturedList() {
    capturedListEl.innerHTML = '';

    if (capturedList.length === 0) {
        const empty = document.createElement('div');
        empty.id = 'captured-empty';
        empty.textContent = '아직 포획한 포켓몬이 없습니다';
        capturedListEl.appendChild(empty);
        return;
    }

    // 같은 포켓몬(id)끼리 묶되, 일반 개체와 shiny는 항상 별도 그룹으로 분리
    const groups = new Map(); // key: "id_isShiny" -> { id, name, bst, isShiny, count }
    capturedList.forEach(mon => {
        const key = `${mon.id}_${mon.isShiny}`;
        if (!groups.has(key)) {
            groups.set(key, { id: mon.id, name: mon.name, bst: mon.bst, isShiny: mon.isShiny, count: 0 });
        }
        groups.get(key).count++;
    });

    // CP 높은 순으로 정렬해서 표시
    const sortedGroups = Array.from(groups.values()).sort((a, b) => b.bst - a.bst);

    sortedGroups.forEach(group => {
        const row = document.createElement('div');
        row.className = 'captured-row';

        const icon = document.createElement('div');
        icon.className = 'captured-icon';
        icon.style.backgroundImage = `url(${spriteInfo('icon', group.id, group.isShiny).src})`;
        icon.title = group.name;

        const name = document.createElement('span');
        name.className = 'captured-name';
        const baseName = group.isShiny ? `${group.name}✨` : group.name;
        name.textContent = group.count > 1 ? `${baseName} ×${group.count}` : baseName;

        const cp = document.createElement('span');
        cp.className = 'captured-cp';
        cp.textContent = `CP ${formatCpTotal(group.bst)}`;

        row.appendChild(icon);
        row.appendChild(name);
        row.appendChild(cp);
        capturedListEl.appendChild(row);
    });
}

startBtn.addEventListener('click', startGame);
retryBtn.addEventListener('click', startGame);
// showResultScreen()에서 이미 몬스터/포켓볼/컨트롤패널 등 게임 진행 요소는 다 hidden 처리돼
// 있고 타이머도 멈춰있는 상태라, 결과창 대신 시작화면만 다시 보여주면 됨
function goHomeFromResult() {
    clearArena();
    resultScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
}
resultHomeBtn.addEventListener('click', goHomeFromResult);

// 게임 중 오른쪽 위 닫기(×) — 배틀 화면의 ×와 같이 결과 화면 없이 바로 시작 화면으로.
// 포획한 포켓몬은 잡는 즉시 도감에 저장돼 있어 잃는 것이 없음. 타이머 클릭(일시정지)과 같은 조건에서만 동작
gameCloseBtn.addEventListener('click', () => {
    if (gameTimeUp || (isAnimating && !pendingStart)) return; // 몬스터볼/도망치다 애니메이션 도중엔 무시
    if (!quizModal.classList.contains('hidden') || !capturedModal.classList.contains('hidden') || !pauseModal.classList.contains('hidden')) return;
    pauseGameTimer();
    gameTimeUp = true;       // 이 판은 끝난 상태 — 타이머가 다시 돌지 않게
    finishGameToResult();    // 게임 요소 숨김·정리(결과 화면을 거치는 기존 종료 경로 그대로)
    goHomeFromResult();      // 결과 화면은 건너뛰고 시작 화면
});

capturedListBtn.addEventListener('click', () => {
    renderCapturedList();
    capturedModal.classList.remove('hidden');
});

// 게임 중 점수(#cp-total)를 눌러 포획한 포켓몬 창을 열었을 때만 true.
// 결과 화면의 "포획한 포켓몬" 버튼으로 열었을 땐 타이머가 이미 멈춰있으므로 관여하지 않음.
let capturedModalOpenedDuringGame = false;

capturedCloseBtn.addEventListener('click', () => {
    capturedModal.classList.add('hidden');
    if (capturedModalOpenedDuringGame) {
        capturedModalOpenedDuringGame = false;
        resumeGameTimer();
    }
});

// ===================== 게임 중 타이머 클릭 → 일시정지 화면 =====================
// 대기 화면(시작/결과 화면)과 같은 스타일의 오버레이를 띄우고, 그동안 타이머를 멈춤
gameTimerEl.addEventListener('click', () => {
    // 몬스터볼/도망치다 애니메이션 도중엔 무시(악용 방지)
    if (!quizModal.classList.contains('hidden') || !capturedModal.classList.contains('hidden') || isAnimating) return;
    pauseGameTimer();
    pauseModal.classList.remove('hidden');
});

function resumeFromPause() {
    pauseModal.classList.add('hidden');
    resumeGameTimer();
}

function quitFromPause() {
    pauseModal.classList.add('hidden');
    onTimeUp(); // 제한시간이 끝났을 때와 동일한 방식으로 결과 화면으로 전환
}

// ===================== 게임 중 점수 클릭 → 포획한 포켓몬 화면 =====================
cpTotalEl.addEventListener('click', () => {
    // 몬스터볼/도망치다 애니메이션 도중엔 무시(악용 방지)
    if (!quizModal.classList.contains('hidden') || !pauseModal.classList.contains('hidden') || isAnimating) return;
    pauseGameTimer();
    capturedModalOpenedDuringGame = true;
    renderCapturedList();
    capturedModal.classList.remove('hidden');
});

throwBtn.addEventListener('click', runThrow);
runawayBtn.addEventListener('click', runRunAway);
