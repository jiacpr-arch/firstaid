import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, RefreshCw, Home, Volume2, VolumeX } from 'lucide-react';
import {
  scenarios, LEVEL_META, TRACK_META, trackOf, getScenarioById, backgroundUrl,
} from '../courses/firstaid/gameScenarios';
import { lessons } from '../courses/firstaid/lessons';
import { useProgressStore } from '../stores/progressStore';
import { useLearnerStore } from '../stores/learnerStore';
import { submitGameResult, fetchLeaderboard } from '../services/gameResults';
import { getCharacter } from '../game/characters';
import CharacterSprite from '../game/CharacterSprite';
import EcgStrip from '../game/EcgStrip';
import {
  createInitialState, applyFx, nextNode, recordCorrect, recordWrong,
  gradeFor, fmtTime, shuffled, getDifficulty, pushEtco2, wasArrest, correctCount,
  scoreFor, speedBonus, avgSpeed, FAST_FRACTION, comboMultiplier,
  DIFFICULTY, DEFAULT_DIFFICULTY,
} from '../game/storyEngine';
import {
  initAudio, playShockSound, playROSCSound, playWarningBeep,
  playMetronomeClick, playBeep, playTapSound, playTypeBlip,
  playChoiceAppear, playTickSound, playCorrectSound, playComboBreakSound,
  playWinJingle, playLoseSound, playAchievementSound, playImpactSound,
  playHeartbeatThump,
} from '../utils/sound';
import { track } from '../utils/analytics';
import {
  recordGrade, syncAwards, listWithEarned, readGrades, ACHIEVEMENTS,
} from '../game/achievements';
import { CLIP_SALES_LINE, visitorClip } from '../game/clipVisitor';
import './firstAidGame.css';

// บูธรู้ดี งานเด็กดี (ต.ค. 2569) — ปุ่มแอด LINE @roodee.me ท้ายเกม (ดู boothLineOa)
// signupStart–signupEnd = วันงานจริง → โชว์ให้ทุกคนที่เล่นจบ เป็นปุ่ม "สมัครสมาชิกฟรีผ่าน LINE"
// (แอด OA แล้วข้อความต้อนรับส่งลิงก์เข้าเว็บสมัครสมาชิก)
const BOOTH_CTA = {
  key: 'dekd', start: '2026-10-01', end: '2026-10-31',
  signupStart: '2026-10-03', signupEnd: '2026-10-05', oa: '@roodee.me',
};

// เกมโหมดโบนัสของ FirstAid Morroo — engine เดียวกับ Code Blue Sim (acls-emr)
// แต่เนื้อหา/ตัวละคร/ป้ายเป็นปฐมพยาบาลสำหรับคนทั่วไป และไม่ผูกกับ progress/ใบเซอร์
const GAME_NAME = 'FIRST AID HERO';
const GAME_EYEBROW = 'ฮีโร่ปฐมพยาบาล';

const HISCORE_PREFIX = 'firstaid_game_hiscore';
const MUTE_KEY = 'firstaid_game_muted';
const DIFF_KEY = 'firstaid_game_difficulty';
/** เคยเห็นคำใบ้ "แตะเพื่อเล่นต่อ" แล้วหรือยัง — โชว์ครั้งเดียวต่อเครื่อง */
const TAP_COACH_KEY = 'firstaid_game_tap_coach';
const hiscoreKey = (diff) => `${HISCORE_PREFIX}_${diff}`;

/** บทพูดอนุญาต HTML แค่ <span class="cbs-em"> สำหรับเน้นคำ (ดู courses/firstaid/gameScenarios.js) —
 * parse เฉพาะ pattern นี้แทนการ dangerouslySetInnerHTML ทั้งก้อน กันเนื้อเรื่องที่แอดมิน/AI
 * แต่งเองในอนาคตแทรก HTML ตามใจชอบได้ ข้อความนอก tag นี้ (รวม `<`/`>` หลุดๆ) render เป็น
 * literal text เสมอ ไม่ถูกตีความเป็น HTML */
const EM_OPEN = '<span class="cbs-em">';
const EM_CLOSE = '</span>';
function parseEmphasis(text) {
  const segments = [];
  let i = 0;
  while (i < text.length) {
    const openIdx = text.indexOf(EM_OPEN, i);
    if (openIdx === -1) {
      segments.push({ em: false, text: text.slice(i) });
      break;
    }
    if (openIdx > i) segments.push({ em: false, text: text.slice(i, openIdx) });
    const closeIdx = text.indexOf(EM_CLOSE, openIdx + EM_OPEN.length);
    if (closeIdx === -1) {
      // แท็กไม่ปิด — กันเกมค้าง: ถือว่าที่เหลือทั้งหมดเป็นข้อความเน้นแทน
      segments.push({ em: true, text: text.slice(openIdx + EM_OPEN.length) });
      break;
    }
    segments.push({ em: true, text: text.slice(openIdx + EM_OPEN.length, closeIdx) });
    i = closeIdx + EM_CLOSE.length;
  }
  return segments;
}

/** บทพูดที่พิมพ์ทีละตัว — reveal ตามจำนวนตัวอักษร ไม่มี HTML */
function DlgText({ segments, count }) {
  const parts = [];
  let remaining = count;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const take = Math.max(0, Math.min(s.text.length, remaining));
    remaining -= take;
    if (take) parts.push({ key: i, em: s.em, text: s.text.slice(0, take) });
  }
  return parts.map((p) => (
    <span key={p.key} className={p.em ? 'cbs-em' : undefined}>{p.text}</span>
  ));
}

// สำเนาสถานะ engine สำหรับ render (render ห้ามอ่าน ref ตรงๆ)
function snapshot(st) {
  return { ...st, timeline: [...st.timeline], etco2Trace: [...st.etco2Trace] };
}

// ป้ายบนจอ AED (โชว์เฉพาะหลังแปะแผ่น AED — คนทั่วไปไม่มี monitor ก่อนหน้านั้น)
const RHYTHM_NAMES = {
  flat: 'ไม่มีสัญญาณชีพ ⚠',
  vf: 'AED: แนะนำช็อกไฟฟ้า ⚠',
  nsr: 'ฟื้นแล้ว — มีชีพจร',
  brady: 'ชีพจรช้าผิดปกติ ⚠',
  pacing: 'เครื่องกระตุ้นทำงาน',
  tachy: 'ชีพจรเร็วผิดปกติ ⚠',
};
// rhythm ที่ "มีชีพจรแต่ไม่เสถียร" — เตือนสีทอง ไม่ blink (ต่างจาก shockable/arrest ที่ blink แดง)
const WARN_RHYTHMS = new Set(['brady', 'pacing', 'tachy']);

const CLEARED_KEY = 'firstaid_game_cleared'; // เก็บ id เคสที่เคยผ่าน
const readCleared = () => {
  try { return new Set(JSON.parse(localStorage.getItem(CLEARED_KEY)) || []); }
  catch { return new Set(); }
};

// ปลดล็อกราย "หมวด" (track): เคสยากของหมวดปลดเมื่อผ่าน basic ของหมวดนั้นก่อน
// — บังคับลำดับการเรียนให้ไต่ทีละหมวด แทนปลดทั้งคลังพร้อมกัน
const TRACK_BASIC_TO_UNLOCK = 2; // ต้องผ่าน basic ของหมวดอย่างน้อยเท่านี้ (หรือเท่าที่หมวดมี)
// หมวดที่ไม่มีเคส basic เลย ใช้เกณฑ์รวม: ผ่าน basic หมวดไหนก็ได้
const BASIC_TO_UNLOCK = 3;

const isBasic = (s) => (LEVEL_META[s.level]?.order || 0) === 0;

// จำนวนเคส basic (ในคลังปัจจุบัน) ที่ผู้เล่นผ่านแล้ว
function clearedBasicCount(cleared, pool) {
  return pool.filter((s) => isBasic(s) && cleared.has(s.id)).length;
}

// เคสนี้ล็อกอยู่ไหม: left = ต้องผ่าน basic อีกกี่เคส (0 = ปลดแล้ว),
// inTrack = เกณฑ์นับเฉพาะ basic ของหมวดนี้ (ไว้เลือกข้อความบนป้ายล็อก)
function lockInfo(sc, cleared, pool) {
  if (isBasic(sc)) return { left: 0, inTrack: false };
  const basics = pool.filter((s) => isBasic(s) && trackOf(s) === trackOf(sc));
  if (basics.length > 0) {
    const need = Math.min(TRACK_BASIC_TO_UNLOCK, basics.length);
    const done = basics.filter((s) => cleared.has(s.id)).length;
    return { left: Math.max(0, need - done), inTrack: true };
  }
  return { left: Math.max(0, BASIC_TO_UNLOCK - clearedBasicCount(cleared, pool)), inTrack: false };
}

const isUnlocked = (sc, cleared, pool) => lockInfo(sc, cleared, pool).left === 0;

// สุ่มเคสให้ปุ่ม 🎲 — แยกไว้นอก component (react-hooks/purity ไม่ให้เรียก Math.random ใน render)
const pickRandom = (list) => list[Math.floor(Math.random() * list.length)];

// สุ่มเคสจากที่ปลดล็อกแล้ว (เอาเคสที่ยังไม่ผ่านก่อน) — ใช้ทั้งปุ่ม 🎲 และลิงก์ /game?random=1
function randomUnlockedCase(cleared, casePool) {
  const unlockedAll = casePool.filter((c) => isUnlocked(c, cleared, casePool));
  const fresh = unlockedAll.filter((c) => !cleared.has(c.id));
  const src = fresh.length ? fresh : unlockedAll;
  return src.length ? pickRandom(src) : null;
}

// คลังโจทย์คงที่จากไฟล์ในโค้ด (v1 ไม่มีโหลดจาก backend)
const pool = scenarios;

export default function FirstAidGame() {
  const navigate = useNavigate();
  // ชวนไปเรียนต่อหลังจบเคส — คนเพิ่งเล่นจบคือคนที่กำลังอินกับเรื่องช่วยชีวิตที่สุด
  // ชี้ไปบทถัดไปที่ยังไม่อ่าน (คนใหม่ = บทแรก) ถ้าเรียนครบแล้วไม่ต้องโชว์
  const readLessonIds = useProgressStore((s) => s.readLessonIds);
  const nextLesson = lessons.find((l) => !readLessonIds.has(l.id));
  const goLearn = (sc, placement) => {
    track('game_learn_cta_click', { scenario_id: sc?.id, lesson_id: nextLesson?.id, placement });
    navigate(`/learn/${nextLesson.id}`);
  };
  const [reducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  const [difficulty, setDifficulty] = useState(
    () => localStorage.getItem(DIFF_KEY) || DEFAULT_DIFFICULTY,
  );
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_KEY) === '1');
  const mutedRef = useRef(muted);
  useEffect(() => { mutedRef.current = muted; }, [muted]);

  // ตัวตนผู้เล่น (learner ภายในเครื่อง) — ใช้ส่งผลขึ้น leaderboard และ mark แถวของตัวเอง
  const learner = useLearnerStore((s) => s.learner);
  // อันดับผู้เล่น: 'loading' | 'error' | rows[] — โหลดเมื่อกดเปิดหน้า board
  const [board, setBoard] = useState('loading');
  // ขอบเขตอันดับ: 'all' ทุกคน | 'class' เฉพาะคลาสของผู้เล่น (มีเมื่อ join คลาสแล้ว)
  const [boardScope, setBoardScope] = useState('all');

  function openBoard(scope = boardScope) {
    setBoardScope(scope);
    setScreen('board');
    window.scrollTo(0, 0);
    setBoard('loading');
    fetchLeaderboard(learner?.id, scope === 'class' ? learner?.cohortCode : null).then((rows) => {
      setBoard(rows || 'error');
    });
  }

  // ---- engine state: mutable ใน ref (logic) + snapshot state (render) ----
  const S = useRef(createInitialState(DEFAULT_DIFFICULTY));
  const [view, setView] = useState(() => snapshot(createInitialState(DEFAULT_DIFFICULTY)));

  // เลือกเคส: ถ้ามีเคสเดียวข้ามหน้าเลือกไปหน้า title เลย
  const [sc, setSc] = useState(pool[0]);
  const [cleared, setCleared] = useState(readCleared);
  const [screen, setScreen] = useState(pool.length > 1 ? 'select' : 'title'); // select | title | game | debrief
  const [selectFilter, setSelectFilter] = useState('all'); // all | <track id>
  const [quitMenu, setQuitMenu] = useState(false); // เมนูออก/เล่นใหม่ ระหว่างเล่น
  // ส่ง game_abandoned ได้ครั้งเดียวต่อเกม — รู้ว่าคนออกกลางเคสตอนไหน (เดิมหายเงียบหลัง game_started)
  const abandonSentRef = useRef(true);
  const [freshAwards, setFreshAwards] = useState([]); // เหรียญที่เพิ่งปลดล็อก (โชว์ใน debrief)
  const [awardsTick, setAwardsTick] = useState(0); // บังคับ re-read เหรียญหลังจบเคส

  // ลิงก์ตรงแบบสุ่มเคส: /game?random=1 (ไว้แปะใน LINE OA welcome message / QR หน้างานบูธ)
  // เปิดมาแล้วสุ่มเคสที่ปลดล็อกให้ทันที — ลบ param ทิ้งกัน refresh กลางเกมแล้วสุ่มซ้ำ
  // ผูกกับ searchParams (ไม่ใช่ mount-only) ให้ลิงก์ทำงานแม้หน้าเกมเปิดค้างอยู่แล้ว
  // เช่นกดลิงก์ซ้ำใน PWA ที่แอปยังเปิดอยู่
  //
  // /game?random=play (ใช้กับการ์ด Games Hub ที่ game.morroo.com) — สุ่มเคส
  // แบบเดียวกัน แต่ข้ามจอ title ต่อไปเข้าเกมทันทีด้วย ไม่ต้องกดเริ่มเอง
  const [searchParams, setSearchParams] = useSearchParams();
  // มาจากบูธรู้ดี งานเด็กดี (ลิงก์ใน LINE ?camp=dekd หรือ QR โปสเตอร์ ?random=1) ในช่วงงาน
  // → ท้ายเกมชวนแอด LINE @roodee.me รับดาว/รางวัล — คิดครั้งเดียวตอนเปิด เพราะ param ถูกลบทิ้งด้านล่าง
  const [{ boothLineOa, boothSignup }] = useState(() => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
    if (today < BOOTH_CTA.start || today > BOOTH_CTA.end) return { boothLineOa: null, boothSignup: false };
    if (today >= BOOTH_CTA.signupStart && today <= BOOTH_CTA.signupEnd) return { boothLineOa: BOOTH_CTA.oa, boothSignup: true };
    const fromBooth = searchParams.get('camp') === BOOTH_CTA.key || searchParams.has('random');
    return { boothLineOa: fromBooth ? BOOTH_CTA.oa : null, boothSignup: false };
  });
  // เก็บว่าจะกดเริ่มให้อัตโนมัติหลังสุ่มเคสไหม — เป็น counter (ไม่ใช่ boolean)
  // เพราะ startGame() ต้องรอ sc อัพเดต/re-render ก่อนถึงจะอ่านค่าที่ถูกต้อง
  // (เรียก startGame() ในเอฟเฟกต์เดียวกับ setSc จะได้ closure ของ sc ค่าเก่า)
  // ใช้ตัวนับแทนอ้างอิงจาก sc โดยตรง กัน edge case ที่สุ่มได้เคสเดิมกับ sc ปัจจุบัน
  // (setSc ค่าเดิม React จะไม่ re-render ทำให้เอฟเฟกต์ที่ผูกกับ sc ไม่ทำงาน)
  const [autoStartTick, setAutoStartTick] = useState(0);
  useEffect(() => {
    if (!searchParams.has('random')) return undefined;
    const wantsPlay = searchParams.get('random') === 'play';
    // ทำงานใน callback (ไม่ setState ตรงๆ ใน effect body — react-hooks/set-state-in-effect)
    // และลบ param ใน callback เดียวกัน: ถ้าลบใน effect body ตรงๆ deps จะเปลี่ยน
    // แล้ว cleanup มา clearTimeout ทิ้งก่อนได้สุ่ม
    const t = setTimeout(() => {
      setSearchParams({}, { replace: true });
      const chosen = randomUnlockedCase(readCleared(), pool);
      if (chosen) {
        track('game_random_link', { scenario_id: chosen.id, autostart: wantsPlay });
        setSc(chosen);
        setScreen('title'); // ข้ามหน้าเลือกเคส ไปหน้า title ของเคสที่สุ่มได้เลย
        if (wantsPlay) setAutoStartTick((n) => n + 1);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [searchParams, setSearchParams]);

  // อุ่นรูปฉากของเคสที่เลือกไว้ล่วงหน้า — กันเวที gradient วาบก่อนภาพจริงโหลดเสร็จ
  useEffect(() => {
    const url = backgroundUrl(sc);
    if (url && typeof Image !== 'undefined') { new Image().src = url; }
  }, [sc]);

  const [speaker, setSpeaker] = useState(null); // { who, pose, popN }
  const [plate, setPlate] = useState(null); // { name } override (time-skip)
  const [dlgSegments, setDlgSegments] = useState([]);
  const [dlgCount, setDlgCount] = useState(0);
  const [typing, setTyping] = useState(false);
  const [choice, setChoice] = useState(null); // { q, options, hintTgt }
  const [decisionLeft, setDecisionLeft] = useState(getDifficulty(difficulty).decisionTime);
  const [drama, setDrama] = useState(null); // null | 'red' | 'white'
  const [inter, setInter] = useState(null); // { text, green }
  const [flashN, setFlashN] = useState(0);
  const [redN, setRedN] = useState(0);
  const [shaking, setShaking] = useState(false);
  const [comboBreak, setComboBreak] = useState(null); // { n, k } โชว์ตอนคอมโบขาด
  const [result, setResult] = useState(null); // { won, grade, score, isHiscore }
  const [hiscore, setHiscore] = useState(() => Number(localStorage.getItem(hiscoreKey(difficulty)) || 0));

  const timers = useRef({ type: null, dec: null, misc: [], metronome: null });
  const busyRef = useRef(false);
  const [awaitTap, setAwaitTap] = useState(false);
  // คำใบ้เต็มจอตอนเปิดเกมครั้งแรก — ปิดทิ้งก่อนแตะสักครั้ง
  const [tapCoach, setTapCoach] = useState(false);
  const currentChoiceRef = useRef(null);
  const retryChoiceRef = useRef(null);
  // ข้อที่ตอบผิดไปแล้วของคำถามปัจจุบัน — ขีดฆ่า + ปิดไม่ให้เลือกซ้ำตอนตอบใหม่
  const wrongPicksRef = useRef(new Set());
  const decisionLeftRef = useRef(0); // เวลาที่เหลือ ณ วินาทีที่กดเลือก (คำนวณโบนัสความไว)
  const comboBreakN = useRef(0);     // key ให้อนิเมชัน COMBO BREAK เล่นซ้ำได้
  const hintUsedRef = useRef(false); // โหมดง่าย: ใบ้ target หลังตอบผิดครั้งแรกของแต่ละจุด
  const typeDoneRef = useRef(null);
  const fullSegmentsRef = useRef([]);
  const popCounter = useRef(0);

  const stopMetronome = useCallback(() => {
    if (timers.current.metronome) {
      clearInterval(timers.current.metronome);
      timers.current.metronome = null;
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    const t = timers.current;
    if (t.type) clearTimeout(t.type);
    if (t.dec) clearInterval(t.dec);
    if (t.metronome) clearInterval(t.metronome);
    t.misc.forEach(clearTimeout);
    t.type = null; t.dec = null; t.metronome = null; t.misc = [];
  }, []);
  useEffect(() => clearAllTimers, [clearAllTimers]);

  // เลเยอร์ความกดดัน: เสียงหัวใจเต้น "ตุบ-ตุบ" พื้นหลังระหว่างเล่น
  // คำนวณ "ความตึงเครียด" ใหม่ทุกจังหวะเต้น จาก HP + ภาวะผู้ป่วย + นาทีบีบคั้นตอนตัดสินใจ
  // ยิ่งแย่/ยิ่งลุ้น ยิ่งเต้นเร็วและดังขึ้นพร้อมกัน (~55→130 ครั้ง/นาที)
  // — ระหว่าง CPR เว้นจังหวะให้ metronome นำแทน (110/นาทีคือสาระของบทเรียน)
  useEffect(() => {
    if (screen !== 'game' || muted) return undefined;
    let t = null;
    const tick = () => {
      const st = S.current;
      let period = 800; // ช่วงที่งดตุบ (CPR/หมด HP) — เช็คซ้ำถี่พอให้กลับมาทันเมื่อสถานะเปลี่ยน
      if (st.hp > 0 && !(st.cpr && !st.rosc)) {
        if (st.rosc) {
          // ฟื้นแล้ว — จังหวะสงบ เบาๆ ให้รู้สึกโล่ง
          if (!mutedRef.current) playHeartbeatThump(0.09);
          period = Math.round(60000 / 64);
        } else {
          const maxHp = st.maxHp || getDifficulty(st.difficulty).hp;
          const frac = Math.max(0, Math.min(1, st.hp / maxHp));
          let tension = (1 - frac) * 0.7; // ฐาน: อาการผู้ป่วยยิ่งแย่ยิ่งเครียด
          if (st.alarm) tension += 0.15; // หมดสติ/ไม่หายใจ
          if (currentChoiceRef.current) { // กำลังลุ้นตัดสินใจ = ช่วงตื่นเต้นสุด
            tension += 0.15;
            const dt = getDifficulty(st.difficulty).decisionTime;
            const leftFrac = dt > 0 ? Math.max(0, decisionLeftRef.current / dt) : 1;
            tension += (1 - leftFrac) * 0.3; // เวลายิ่งงวด ยิ่งระทึก
          }
          tension = Math.min(1, tension);
          // ดัง (0.10→0.36) และเร็ว (55→130 bpm) ไปด้วยกันตามระดับความตึงเครียด
          if (!mutedRef.current) playHeartbeatThump(0.1 + tension * 0.26);
          period = Math.round(60000 / (55 + tension * 75));
        }
      }
      t = setTimeout(tick, period);
    };
    t = setTimeout(tick, 600);
    return () => clearTimeout(t);
  }, [screen, muted]);

  // ---- flow ทั้งหมดเป็น plain functions: เรียกไขว้/เรียกซ้ำกันได้อิสระ
  //      ปลอดภัยจาก stale closure เพราะแตะเฉพาะ ref + state setter (stable) ----

  function syncView() {
    setView(snapshot(S.current));
  }

  function later(fn, ms) {
    timers.current.misc.push(setTimeout(fn, ms));
  }

  function vibrate(pattern) {
    if (navigator.vibrate) navigator.vibrate(pattern);
  }

  function sfx(fn) {
    if (!mutedRef.current) fn();
  }

  // metronome ~110/นาที ระหว่าง CPR (หยุดเมื่อ shock/ฟื้น/ผิด/จบเคส)
  function startMetronome() {
    stopMetronome();
    if (mutedRef.current) return;
    timers.current.metronome = setInterval(() => {
      if (!mutedRef.current) playMetronomeClick();
    }, 545);
  }

  // ผูกเสียงกับ fx ที่ node ทำ (เรียกก่อน applyFx เพื่ออ่านสถานะ cpr เดิม)
  function soundForFx(fx) {
    if (!fx) return;
    if (fx.shock) { sfx(playShockSound); stopMetronome(); }
    if (fx.rosc) { sfx(playROSCSound); stopMetronome(); }
    if (fx.alarm) sfx(playWarningBeep);
    if (fx.cpr && !S.current.cpr) startMetronome();
  }

  function totalChars(segments) {
    return segments.reduce((n, s) => n + s.text.length, 0);
  }

  function finishTyping() {
    if (timers.current.type) clearTimeout(timers.current.type);
    timers.current.type = null;
    setDlgCount(totalChars(fullSegmentsRef.current));
    setTyping(false);
    const done = typeDoneRef.current;
    typeDoneRef.current = null;
    if (done) done();
  }

  function typeText(text, onDone) {
    if (timers.current.type) clearTimeout(timers.current.type);
    const segments = parseEmphasis(text);
    fullSegmentsRef.current = segments;
    typeDoneRef.current = onDone || null;
    setTyping(true);
    setDlgSegments(segments);
    setDlgCount(0);
    const full = segments.map((s) => s.text).join('');
    const total = full.length;
    let i = 0;
    let blipN = 0;
    const step = () => {
      if (i >= total) { finishTyping(); return; }
      // เสียงพิมพ์ทีละตัว (สไตล์ visual novel) — เว้นทุก 3 ตัวอักษรกันถี่เกิน
      if (!reducedMotion && full[i] !== ' ' && blipN++ % 3 === 0) sfx(playTypeBlip);
      i += 1;
      setDlgCount(i);
      timers.current.type = setTimeout(step, reducedMotion ? 0 : 16);
    };
    step();
  }

  function doShake() {
    setShaking(true);
    later(() => setShaking(false), 450);
  }

  function doBigMoment() {
    vibrate([90, 50, 160]);
    if (!reducedMotion) {
      setFlashN((n) => n + 1);
      doShake();
    }
  }

  function endCase(won) {
    clearAllTimers();
    const st = S.current;
    const grade = gradeFor(st, won);
    const score = scoreFor(st, won);
    const bonus = speedBonus(st, won);
    const speed = avgSpeed(st);
    // เคลียร์แบบ "ไว": ชนะ ไม่ผิดเลย และเฉลี่ยตอบถูกในครึ่งแรกของเวลา → เหรียญสายฟ้า
    const fastClear = won && st.wrong === 0 && speed >= FAST_FRACTION;
    const key = hiscoreKey(st.difficulty);
    let isHiscore = false;
    if (score > Number(localStorage.getItem(key) || 0)) {
      localStorage.setItem(key, String(score));
      setHiscore(score);
      isHiscore = score > 0;
    }
    let fresh = [];
    if (won) {
      const nextCleared = new Set(cleared);
      nextCleared.add(sc.id);
      setCleared(nextCleared);
      localStorage.setItem(CLEARED_KEY, JSON.stringify([...nextCleared]));
      // บันทึกเกรด + ปลดล็อกเหรียญ (client-side ล้วน) — โชว์เหรียญใหม่ในหน้า debrief
      const grades = recordGrade(sc.id, grade, st.difficulty, fastClear);
      const { fresh: freshIds } = syncAwards(pool, nextCleared, grades);
      fresh = ACHIEVEMENTS.filter((a) => freshIds.includes(a.id));
      setAwardsTick((n) => n + 1);
    }
    setFreshAwards(fresh);
    // ส่งผลขึ้น leaderboard (best-effort — ออฟไลน์/ล่มก็ไม่กระทบเกม)
    if (learner?.id) {
      submitGameResult({
        uuid: crypto.randomUUID(),
        learnerId: learner.id,
        displayName: learner.name || null,
        scenarioId: sc.id,
        difficulty: st.difficulty,
        won,
        grade,
        score,
        wrong: st.wrong,
        durationSeconds: Math.round(st.simTime),
        finishedAt: new Date().toISOString(),
      });
    }
    abandonSentRef.current = true;
    track('game_completed', {
      scenario_id: sc.id,
      difficulty: st.difficulty,
      won,
      grade,
      wrong: st.wrong,
      time_to_cpr: st.firstCPRAt,
      time_to_shock: st.firstShockAt,
      duration: st.simTime,
    });
    syncView();
    setResult({ won, grade, score, isHiscore, bonus, speed });
    setChoice(null);
    setInter(null);
    setScreen('debrief');
    window.scrollTo(0, 0);
    // เสียงปิดเคส: ชนะ = แตรสั้น, แพ้ = โน้ตลง — ถ้ามีเหรียญใหม่ตามด้วยเสียงประกาย
    sfx(won ? playWinJingle : playLoseSound);
    if (fresh.length > 0) later(() => sfx(playAchievementSound), 1100);
  }

  function showChoice(c) {
    if (currentChoiceRef.current !== c) wrongPicksRef.current = new Set();
    currentChoiceRef.current = c;
    setDrama('white');
    const diff = getDifficulty(S.current.difficulty);
    // โหมดง่าย: หลังพลาดจุดนี้ไปแล้วครั้งนึง ใบ้หมวด target ที่ถูก + dim ตัวที่ผิด
    const hintTgt = diff.hints && hintUsedRef.current
      ? (c.options.find((o) => o.ok)?.tgt || null)
      : null;
    // snapshot ชุดข้อผิดเข้า state — อ่าน ref ระหว่าง render ไม่ได้ (react-hooks/refs)
    setChoice({ q: c.q, options: shuffled(c.options), hintTgt, tried: new Set(wrongPicksRef.current) });
    sfx(playChoiceAppear); // มีคำถามเด้งขึ้น — เรียกสมาธิ
    setDecisionLeft(diff.decisionTime);
    decisionLeftRef.current = diff.decisionTime;
    if (timers.current.dec) clearInterval(timers.current.dec);
    let left = diff.decisionTime;
    timers.current.dec = setInterval(() => {
      left -= 0.25;
      decisionLeftRef.current = left;
      setDecisionLeft(left);
      // 5 วิสุดท้ายติ๊กเตือนรายวินาที (2 วิสุดท้ายโทนสูงขึ้น) — เร่งจังหวะหัวใจ
      if (left > 0 && left <= 5 && Number.isInteger(left)) {
        sfx(() => playTickSound(left <= 2));
      }
      if (left <= 0) {
        clearInterval(timers.current.dec);
        timers.current.dec = null;
        pick({
          ok: false,
          timeout: true,
          why: 'หมดเวลา — ในเหตุฉุกเฉิน ความลังเลทำให้ผู้ป่วยแย่ลง',
          worsen: true,
        });
      }
    }, 250);
  }

  function runNode(node) {
    const st = S.current;
    if (node.t) st.simTime += node.t;
    syncView();

    if (node.say) {
      const { who, pose, text, fx } = node.say;
      soundForFx(fx);
      applyFx(st, fx);
      pushEtco2(st);
      setDrama(pose === 'panic' ? 'red' : null);
      popCounter.current += 1;
      setSpeaker({ who, pose, popN: popCounter.current });
      setPlate(null);
      setAwaitTap(true);
      typeText(text);
      syncView();
      return;
    }

    if (node.inter) {
      busyRef.current = true;
      soundForFx(node.fx);
      applyFx(st, node.fx);
      pushEtco2(st);
      if (node.drama) setDrama(node.drama);
      syncView();
      doBigMoment();
      // ป้ายเด้ง: เหตุดี = โน้ตชื่นชม, เหตุวิกฤต = เสียงตุบกระแทก
      sfx(node.green ? playCorrectSound : playImpactSound);
      setInter({ text: node.inter, green: !!node.green });
      later(() => {
        setInter(null);
        busyRef.current = false;
        advance();
      }, reducedMotion ? 350 : 1050);
      return;
    }

    if (node.skip) {
      busyRef.current = true;
      setDrama(null);
      popCounter.current += 1;
      // ก่อนโทร 1669 เสียง mentor คือครูฟ้า — จนท. 1669 โผล่ได้เฉพาะหลังผู้เล่นสั่งโทรแล้ว
      setSpeaker({ who: st.called1669 ? 'opr_1669' : 'kru_fah', pose: 'idle', popN: popCounter.current });
      setPlate({ name: '— เวลาเดินต่อ —' });
      setAwaitTap(false);
      typeText(`⏩ ${node.skip}…`, () => {
        later(() => {
          busyRef.current = false;
          advance();
        }, reducedMotion ? 200 : 700);
      });
      return;
    }

    if (node.choice) {
      showChoice(node.choice);
      return;
    }

    if (node.end) {
      endCase(true);
      return;
    }

    advance();
  }

  function advance() {
    const node = nextNode(S.current, sc.story);
    if (!node) { endCase(true); return; }
    runNode(node);
  }

  function pick(option) {
    if (timers.current.dec) { clearInterval(timers.current.dec); timers.current.dec = null; }
    setChoice(null);
    const st = S.current;

    if (option.ok) {
      // สัดส่วนเวลาที่เหลือ = ความไว (ตอบทันที ≈ 1, ตอบตอนจวนหมดเวลา ≈ 0)
      const dt = getDifficulty(st.difficulty).decisionTime;
      const speedFrac = dt > 0 ? decisionLeftRef.current / dt : 0;
      recordCorrect(st, option, speedFrac);
      currentChoiceRef.current = null;
      hintUsedRef.current = false; // จุดถัดไปเริ่มใหม่ ไม่ใบ้
      // เสียงตอบถูก — คอมโบยิ่งยาวโทนยิ่งสูงขึ้น (juice), ตอบถูกธรรมดาก็มีเสียงชม
      if (st.combo >= 2) sfx(() => playBeep(360 + Math.min(st.combo, 8) * 70, 0.1, 0.22));
      else sfx(playCorrectSound);
      syncView();
      advance();
      return;
    }

    // คอมโบขาด — ถ้าสตรีคเคยยาวพอ โชว์ "BREAK" ให้รู้สึกถึงการเสีย streak
    const broke = st.combo >= 3;
    if (broke) {
      setComboBreak({ n: st.combo, k: comboBreakN.current++ });
      later(() => setComboBreak(null), reducedMotion ? 300 : 900);
    }
    recordWrong(st, option);
    pushEtco2(st);
    if (option.label) wrongPicksRef.current.add(option.label); // timeout ไม่มี label — ไม่ต้องขีด
    hintUsedRef.current = true; // จุดนี้เคยพลาด — โหมดง่ายจะใบ้ตอนเล่นซ้ำ
    vibrate([60, 40, 60]);
    // เสียงผิดต่ำ / ถ้าสตรีคขาดใช้เสียงไล่โน้ตลงแทน ให้เจ็บกว่า
    sfx(broke ? playComboBreakSound : () => playBeep(160, 0.28, 0.35));
    if (!reducedMotion) {
      setRedN((n) => n + 1);
      doShake();
    }
    stopMetronome();
    syncView();

    popCounter.current += 1;
    // คนดุเมื่อตอบผิด: ก่อนโทร 1669 คือครูฟ้า หลังโทรแล้วคือ จนท. 1669 ปลายสาย
    setSpeaker({ who: st.called1669 ? 'opr_1669' : 'kru_fah', pose: 'stern', popN: popCounter.current });
    setPlate(null);
    setDrama('red');

    // โหมดยาก: ไม่เฉลยเหตุผลตอนพลาด (เก็บไว้ debrief) — เพิ่มความกดดัน
    const showWhy = getDifficulty(st.difficulty).showWhyOnWrong;
    const whyText = showWhy ? ` ${option.why}` : '';

    if (st.hp <= 0) {
      setAwaitTap(false);
      typeText(`<span class="cbs-em">ผู้ป่วยไปแล้ว…</span>${whyText}`, () => {
        later(() => endCase(false), reducedMotion ? 400 : 1400);
      });
      return;
    }

    // ดุแล้วให้ตัดสินใจข้อเดิมซ้ำ (สภาพแย่ลงแล้ว)
    retryChoiceRef.current = currentChoiceRef.current;
    setAwaitTap(true);
    typeText(
      `<span class="cbs-em">ช้าก่อน!</span>${whyText}${option.worsen ? ' — ผู้ป่วยแย่ลง อาการทรุดหนักขึ้น!' : ''} แตะจอเพื่อ<span class="cbs-em">ตอบใหม่</span> (ข้อที่ผิดถูกขีดฆ่าไว้แล้ว)`,
    );
  }

  function onDialogTap() {
    // แตะครั้งแรก = เข้าใจแล้ว ไม่ต้องสอนอีก (เก็บถาวรต่อเครื่อง)
    if (tapCoach) {
      setTapCoach(false);
      try { localStorage.setItem(TAP_COACH_KEY, '1'); } catch { /* โหมดส่วนตัว */ }
    }
    if (busyRef.current) return;
    if (timers.current.type) { sfx(playTapSound); finishTyping(); return; }
    if (!awaitTap) return;
    sfx(playTapSound);
    setAwaitTap(false);
    if (retryChoiceRef.current) {
      const c = retryChoiceRef.current;
      retryChoiceRef.current = null;
      showChoice(c);
      return;
    }
    advance();
  }

  function reportAbandon(reason) {
    if (abandonSentRef.current) return;
    abandonSentRef.current = true;
    const st = S.current;
    track('game_abandoned', {
      scenario_id: sc.id,
      difficulty: st.difficulty,
      reason,
      steps: st.timeline.length,
      sim_time: Math.round(st.simTime),
    });
  }

  function startGame() {
    clearAllTimers();
    setQuitMenu(false);
    if (!mutedRef.current) initAudio(); // ปลดล็อก AudioContext ตอนผู้ใช้แตะปุ่ม
    S.current = createInitialState(difficulty);
    syncView();
    busyRef.current = false;
    setAwaitTap(false);
    currentChoiceRef.current = null;
    retryChoiceRef.current = null;
    wrongPicksRef.current = new Set();
    hintUsedRef.current = false;
    setResult(null);
    setFreshAwards([]);
    setComboBreak(null);
    setChoice(null);
    setInter(null);
    setDrama(null);
    setSpeaker(null);
    setPlate(null);
    setDlgSegments([]);
    setDlgCount(0);
    setScreen('game');
    // สอนเฉพาะคนที่ไม่เคยเล่น — คนเล่นซ้ำไม่ต้องเจอซ้ำ
    try { setTapCoach(localStorage.getItem(TAP_COACH_KEY) !== '1'); } catch { setTapCoach(false); }
    abandonSentRef.current = false;
    track('game_started', { scenario_id: sc.id, difficulty });
    later(() => advance(), reducedMotion ? 100 : 400);
  }

  // กดเริ่มให้อัตโนมัติหลัง /game?random=play — แยกเป็นเอฟเฟกต์ที่สอง (วางไว้หลัง
  // startGame ประกาศ ให้ปิดด้วย closure ของ render ปัจจุบัน) ให้ทำงานหลัง sc
  // อัพเดต/re-render แล้วเท่านั้น (ดูคอมเมนต์ที่ autoStartTick ด้านบน)
  useEffect(() => {
    if (autoStartTick === 0) return undefined;
    // เลื่อนไป setTimeout เช่นเดียวกับเอฟเฟกต์ ?random ด้านบน — กัน lint
    // react-hooks/set-state-in-effect (startGame เรียก setState หลายตัวตรงๆ)
    const t = setTimeout(() => startGame(), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartTick]);

  // ปิดแท็บ/สลับแอปกลางเคส → game_abandoned (reason: left_page)
  // pagehide ยิงตอนออกจริง, visibilitychange=hidden จับเคสสลับแอปบนมือถือที่ pagehide ไม่มา
  useEffect(() => {
    if (screen !== 'game') return undefined;
    const onHide = () => reportAbandon('left_page');
    const onVisibility = () => { if (document.visibilityState === 'hidden') onHide(); };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
      // ออกจากจอเกมทางอื่น (เปลี่ยน route ใน SPA) — จบเคส/เมนูออก ตั้ง guard ไว้แล้วจึงไม่ยิงซ้ำ
      reportAbandon('left_route');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, sc]);

  function pickScenario(chosen) {
    setSc(chosen);
    setScreen('title');
    window.scrollTo(0, 0);
  }

  function backToSelect() {
    if (screen === 'game') reportAbandon('quit_menu');
    clearAllTimers();
    stopMetronome();
    setQuitMenu(false);
    if (pool.length > 1) setScreen('select');
    else navigate('/');
  }

  function chooseDifficulty(id) {
    setDifficulty(id);
    localStorage.setItem(DIFF_KEY, id);
    setHiscore(Number(localStorage.getItem(hiscoreKey(id)) || 0));
  }

  function toggleMute() {
    setMuted((m) => {
      const next = !m;
      localStorage.setItem(MUTE_KEY, next ? '1' : '0');
      // เก็บสถิติว่าคนเปิด/ปิดเสียงจากหน้าไหน — ใช้ตัดสินใจเรื่อง backing track/จูนความดัง
      track('game_mute_toggle', { muted: next, screen });
      mutedRef.current = next; // อัพเดตทันที ไม่รอ effect — ให้ startMetronome ด้านล่างไม่โดนเบรก
      if (next) {
        stopMetronome();
      } else {
        initAudio();
        // เปิดเสียงกลางเคสที่กำลังปั๊มหัวใจอยู่ — จังหวะ metronome ต้องกลับมาเอง
        if (S.current.cpr && !S.current.rosc) startMetronome();
      }
      return next;
    });
  }

  // ============ LEADERBOARD (อันดับผู้เล่น) ============
  if (screen === 'board') {
    return (
      <div className="cbs-app">
        <section className="cbs-select">
          <div className="cbs-eyebrow">{GAME_EYEBROW} · อันดับผู้เล่น</div>
          <h1 className="cbs-select-title">
            <span className="cbs-gold-text">TOP 20</span> {boardScope === 'class' ? 'ในคลาสของคุณ' : 'ฮีโร่คะแนนสูงสุด'}
          </h1>
          <p className="cbs-select-sub">คะแนนรอบเดียวที่ดีที่สุดของแต่ละคน — ตั้งชื่อของคุณได้ที่หน้า "ใบประกาศของฉัน"</p>
          {learner?.cohortCode && (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 12 }}>
              {[['all', 'ทุกคน'], ['class', `คลาส ${learner.cohortName || learner.cohortCode}`]].map(([scope, label]) => (
                <button
                  key={scope}
                  type="button"
                  className="cbs-btn-ghost"
                  style={boardScope === scope ? { borderColor: '#F5C142', color: '#F5C142' } : undefined}
                  onClick={() => boardScope !== scope && openBoard(scope)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {board === 'loading' && <div className="cbs-board-empty">กำลังโหลดอันดับ…</div>}
          {board === 'error' && <div className="cbs-board-empty">โหลดอันดับไม่ได้ตอนนี้ — ลองใหม่อีกครั้งภายหลัง</div>}
          {Array.isArray(board) && board.length === 0 && (
            <div className="cbs-board-empty">ยังไม่มีใครขึ้นกระดาน — ผ่านเคสแรกให้ได้ แล้วชื่อคุณจะอยู่ตรงนี้!</div>
          )}
          {Array.isArray(board) && board.length > 0 && (
            <div className="cbs-board">
              {board.map((r) => (
                <div key={r.rank} className={`cbs-board-row ${r.you ? 'cbs-board-you' : ''}`}>
                  <span className="cbs-board-rank">
                    {r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}
                  </span>
                  <span className="cbs-board-name">
                    {r.name}{r.you ? ' (คุณ)' : ''}
                    <span className="cbs-board-meta">
                      {getScenarioById(r.scenarioId)?.id === r.scenarioId ? getScenarioById(r.scenarioId).title : r.scenarioId}
                      {' · '}{getDifficulty(r.difficulty).label}{r.grade ? ` · เกรด ${r.grade}` : ''}
                    </span>
                  </span>
                  <span className="cbs-board-score">{r.score}</span>
                </div>
              ))}
            </div>
          )}
          <button type="button" className="cbs-btn-ghost" onClick={() => { setScreen('select'); window.scrollTo(0, 0); }}>
            ← กลับไปเลือกเคส
          </button>
        </section>
      </div>
    );
  }

  // ============ AWARDS (รางวัล/เหรียญ) ============
  if (screen === 'awards') {
    // awardsTick อ้างในนี้เพื่อให้ re-read localStorage หลังจบเคส (ค่าเหรียญ sticky)
    void awardsTick;
    const badges = listWithEarned(pool, cleared, readGrades());
    const earnedN = badges.filter((b) => b.earned).length;
    return (
      <div className="cbs-app">
        <section className="cbs-select">
          <div className="cbs-eyebrow">{GAME_EYEBROW} · รางวัลของฉัน</div>
          <h1 className="cbs-select-title"><span className="cbs-gold-text">เหรียญ</span> ที่ปลดล็อกได้</h1>
          <p className="cbs-select-sub">ปลดล็อกแล้ว {earnedN}/{badges.length} — เก็บครบทุกเหรียญเพื่อพิสูจน์ฝีมือฮีโร่ปฐมพยาบาล</p>
          <div className="cbs-award-grid">
            {badges.map((b) => (
              <div key={b.id} className={`cbs-badge ${b.earned ? 'cbs-badge-on' : 'cbs-badge-off'}`}>
                <span className="cbs-badge-icon">{b.earned ? b.icon : '🔒'}</span>
                <span className="cbs-badge-title">{b.title}</span>
                <span className="cbs-badge-desc">{b.desc}</span>
              </div>
            ))}
          </div>
          <button type="button" className="cbs-btn-ghost" onClick={() => { setScreen('select'); window.scrollTo(0, 0); }}>
            ← กลับไปเลือกเคส
          </button>
        </section>
      </div>
    );
  }

  // ============ CASE SELECT ============
  if (screen === 'select') {
    // awardsTick บังคับให้คำนวณเหรียญใหม่หลังจบเคส (ค่าอยู่ใน localStorage)
    void awardsTick;
    const badgeList = listWithEarned(pool, cleared, readGrades());
    // จัดกลุ่มตาม "หมวด" — level เหลือเป็นป้ายความยากบนการ์ด
    const tracksInPool = [...new Set(pool.map(trackOf))]
      .sort((a, b) => (TRACK_META[a]?.order ?? 9) - (TRACK_META[b]?.order ?? 9));
    const shownTracks = selectFilter === 'all' ? tracksInPool : tracksInPool.filter((t) => t === selectFilter);
    // เคสในหมวดเรียงง่าย→ยาก ให้แต่ละหมวดเป็นบันไดของตัวเอง
    const casesInTrack = (tk) => pool
      .filter((c) => trackOf(c) === tk)
      .sort((a, b) => (LEVEL_META[a.level]?.order ?? 0) - (LEVEL_META[b.level]?.order ?? 0));
    const orderedAll = tracksInPool.flatMap(casesInTrack);
    // เคสแนะนำถัดไป: เคสแรก (ตามลำดับหมวด+ความยาก) ที่ปลดแล้วแต่ยังไม่ผ่าน — กดปุ่มเดียวเล่นต่อได้เลย
    const nextCase = orderedAll.find((c) => !cleared.has(c.id) && isUnlocked(c, cleared, pool));

    // สุ่มเคสจากที่ปลดล็อกแล้ว (เอาเคสที่ยังไม่ผ่านก่อน) — โหมดทบทวนไม่ต้องเลือกเอง
    const randomCase = () => {
      const chosen = randomUnlockedCase(cleared, pool);
      if (chosen) pickScenario(chosen);
    };

    const renderCase = (c) => {
      const { left, inTrack } = lockInfo(c, cleared, pool);
      const unlocked = left === 0;
      const done = cleared.has(c.id);
      return (
        <button
          key={c.id}
          type="button"
          className={`cbs-case ${unlocked ? '' : 'cbs-case-locked'}`}
          onClick={() => unlocked && pickScenario(c)}
          disabled={!unlocked}
        >
          <div className="cbs-case-top">
            <span className={`cbs-case-level cbs-lvl-${c.level}`}>{LEVEL_META[c.level]?.label || c.level}</span>
            {done && <span className="cbs-case-done">✓ ผ่านแล้ว</span>}
            {!unlocked && (
              <span className="cbs-case-lock">🔒 ผ่านพื้นฐาน{inTrack ? 'หมวดนี้' : ''}อีก {left} เคส</span>
            )}
          </div>
          <div className="cbs-case-name">{c.title}</div>
          <div className="cbs-case-desc">{c.subtitle}</div>
        </button>
      );
    };

    return (
      <div className="cbs-app">
        <section className="cbs-select">
          <div className="cbs-eyebrow">{GAME_EYEBROW} · เลือกเคส</div>
          <h1 className="cbs-select-title"><span className="cbs-gold-text">{GAME_NAME}</span> ภารกิจช่วยชีวิต</h1>
          <p className="cbs-select-sub">
            ฝึกตัดสินใจช่วยชีวิตทีละสถานการณ์ — ผ่านเคสพื้นฐานของหมวด เพื่อปลดเคสที่ยากขึ้นในหมวดนั้น
          </p>
          {(nextCase || pool.length > 1) && (
            <div className="cbs-quick-row">
              {nextCase && (
                <button type="button" className="cbs-next" onClick={() => pickScenario(nextCase)}>
                  <span className="cbs-next-eyebrow">▶ เคสแนะนำถัดไป</span>
                  <span className="cbs-next-name">{nextCase.title}</span>
                  <span className="cbs-next-meta">
                    {TRACK_META[trackOf(nextCase)].icon} {TRACK_META[trackOf(nextCase)].label}
                    {' · '}
                    {LEVEL_META[nextCase.level]?.label || nextCase.level}
                  </span>
                </button>
              )}
              {pool.length > 1 && (
                <button type="button" className="cbs-dice" onClick={randomCase} aria-label="สุ่มเคส">
                  🎲
                  <span className="cbs-dice-label">สุ่มเคส</span>
                </button>
              )}
            </div>
          )}
          {tracksInPool.length > 1 && (
            <div className="cbs-select-tabs" role="group" aria-label="กรองตามหมวด">
              <button
                type="button"
                className={`cbs-tab ${selectFilter === 'all' ? 'cbs-tab-on' : ''}`}
                onClick={() => setSelectFilter('all')}
                aria-pressed={selectFilter === 'all'}
              >
                ทั้งหมด
              </button>
              {tracksInPool.map((tk) => (
                <button
                  key={tk}
                  type="button"
                  className={`cbs-tab ${selectFilter === tk ? 'cbs-tab-on' : ''}`}
                  onClick={() => setSelectFilter(tk)}
                  aria-pressed={selectFilter === tk}
                >
                  {TRACK_META[tk]?.icon} {TRACK_META[tk]?.label || tk}
                </button>
              ))}
            </div>
          )}
          <div className="cbs-case-groups">
            {shownTracks.map((tk) => {
              const cases = casesInTrack(tk);
              const doneCount = cases.filter((c) => cleared.has(c.id)).length;
              const meta = TRACK_META[tk] || TRACK_META.other;
              return (
                <div key={tk} className="cbs-case-group">
                  <div className="cbs-group-head">
                    <span className="cbs-track-name">{meta.icon} {meta.label}</span>
                    <span className="cbs-group-prog">ผ่าน {doneCount}/{cases.length}</span>
                  </div>
                  {meta.desc && <div className="cbs-track-desc">{meta.desc}</div>}
                  <div className="cbs-case-list">
                    {cases.map(renderCase)}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="cbs-cert-note">
            🎮 โหมดเกมเป็นของแถมสนุกๆ — ไม่มีผลต่อใบเซอร์และแบบฝึกหลักในเมนู "ฝึกสถานการณ์"
          </div>
          <button type="button" className="cbs-btn-ghost" onClick={() => { setScreen('awards'); window.scrollTo(0, 0); }}>
            🏅 รางวัลของฉัน ({badgeList.filter((b) => b.earned).length}/{badgeList.length})
          </button>
          <button type="button" className="cbs-btn-ghost" onClick={openBoard}>
            🏆 อันดับผู้เล่น TOP 20
          </button>
          <button type="button" className="cbs-btn-ghost" onClick={() => navigate('/')}>
            <Home size={15} strokeWidth={2.4} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
            กลับหน้าแรก
          </button>
        </section>
      </div>
    );
  }

  // ============ TITLE ============
  if (screen === 'title') {
    return (
      <div className="cbs-app">
        <section className="cbs-title">
          <div className="cbs-eyebrow">{GAME_EYEBROW} · {LEVEL_META[sc.level]?.label || 'เคส'}</div>
          <h1><span className="cbs-gold-text">{sc.title}</span></h1>
          <p className="cbs-title-sub">
            {sc.subtitle}<br />
            คุณคือ <b>ผู้ช่วยเหลือคนแรก</b> — ทุกคนรอบตัวรอการตัดสินใจของคุณ<br />
            ตัดสินใจผิด ผู้ป่วยแย่ลงจริง เวลาไม่เคยรอใคร
          </p>
          <div className="cbs-diff-group" role="group" aria-label="เลือกระดับความยาก">
            <span className="cbs-diff-label">ระดับความยาก</span>
            <div className="cbs-diff-btns">
              {Object.values(DIFFICULTY).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`cbs-diff-btn ${difficulty === d.id ? 'cbs-diff-on' : ''}`}
                  onClick={() => chooseDifficulty(d.id)}
                  aria-pressed={difficulty === d.id}
                >
                  <span className="cbs-diff-name">{d.label}</span>
                  <span className="cbs-diff-meta">{d.decisionTime}s · ♥{d.hp}</span>
                </button>
              ))}
            </div>
            <div className="cbs-diff-hint">⚡ ตอบถูกเร็ว = ได้โบนัสคะแนน</div>
          </div>
          <div className="cbs-title-row">
            {hiscore > 0 && <div className="cbs-hiscore-chip">HI-SCORE {hiscore}</div>}
            <button
              type="button"
              className="cbs-icon-btn"
              onClick={toggleMute}
              aria-label={muted ? 'เปิดเสียง' : 'ปิดเสียง'}
            >
              {muted ? <VolumeX size={16} strokeWidth={2.4} /> : <Volume2 size={16} strokeWidth={2.4} />}
            </button>
          </div>
          <button type="button" className="cbs-btn-main" onClick={startGame}>
            <AlertTriangle size={18} strokeWidth={2.6} style={{ display: 'inline', verticalAlign: '-3px', marginRight: 8 }} />
            รับเคส
          </button>
          <button type="button" className="cbs-btn-ghost" onClick={backToSelect}>
            {pool.length > 1
              ? <>← เลือกเคสอื่น</>
              : <><Home size={15} strokeWidth={2.4} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />กลับหน้าแรก</>}
          </button>
          <div className="cbs-note">FIRST AID GAME · MORROO</div>
        </section>
      </div>
    );
  }

  // ============ DEBRIEF ============
  if (screen === 'debrief' && result) {
    const st = view;
    const arrest = wasArrest(st);
    // ป้าย/ข้อความผลลัพธ์: เคสหัวใจหยุดเต้น → ฟื้น, เคสอื่น → พ้นวิกฤต
    // scenario ตั้ง sc.outcome:{stamp,win} มา override ได้
    const winStamp = result.won ? (sc.outcome?.stamp || (arrest ? 'ฟื้นแล้ว!' : 'พ้นวิกฤต!')) : 'จบเคส…';
    const winSub = result.won
      ? (sc.outcome?.win || (arrest
        ? 'ผู้ป่วยกลับมาหายใจอีกครั้ง — เคสนี้เป็นของคุณ'
        : 'ผู้ป่วยพ้นภาวะวิกฤต — อ่านสรุปด้านล่างเพื่อฝึกให้แม่นขึ้น'))
      : 'ผู้ป่วยไม่รอด — อ่านสรุปด้านล่าง แล้วกลับมาแก้มือ';
    return (
      <div className="cbs-app">
        <section className={`cbs-debrief ${result.won ? 'cbs-winbg' : 'cbs-losebg'}`}>
          <div className={`cbs-stamp ${result.won ? 'cbs-win' : 'cbs-lose'}`}>
            {winStamp}
          </div>
          <div className="cbs-diff-badge">โหมด {getDifficulty(st.difficulty).label}</div>
          <p className="cbs-verdict-sub">
            {winSub}
            {result.won && result.bonus > 0 && (
              <><br />⚡ โบนัสความไว +{result.bonus} คะแนน (ตอบถูกเร็ว)</>
            )}
            {result.won && comboMultiplier(st) > 1 && (
              <><br />🔥 สตรีคสูงสุด ×{st.maxCombo} — ตัวคูณคะแนน ×{comboMultiplier(st).toFixed(2)}</>
            )}
            {result.isHiscore && <><br />🏆 New Hi-Score: {result.score}</>}
          </p>
          {freshAwards.length > 0 && (
            <div className="cbs-award-reveal">
              <div className="cbs-award-reveal-head">🎖 ปลดล็อกรางวัลใหม่!</div>
              <div className="cbs-award-reveal-row">
                {freshAwards.map((a) => (
                  <div key={a.id} className="cbs-badge cbs-badge-new">
                    <span className="cbs-badge-icon">{a.icon}</span>
                    <span className="cbs-badge-title">{a.title}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* วันงานเด็กดี 3–5 ต.ค. — ปุ่มหลักชวนสมัครสมาชิกเว็บผ่าน LINE OA โชว์ให้ทุกคนที่เล่นจบ */}
          {boothLineOa && boothSignup && (
            <div className="cbs-learn-cta cbs-learn-cta-signup">
              <div className="cbs-learn-cta-head">🎉 สมัครสมาชิกฟรี! รับสิทธิ์ทันทีผ่าน LINE</div>
              <div className="cbs-learn-cta-sub">
                แอด LINE {boothLineOa} → รับลิงก์สมัครสมาชิกเว็บ เรียนปฐมพยาบาล/CPR ออนไลน์ฟรี + ใบเซอร์
                แล้วไปปั๊มหัวใจบน SimCPR ที่บูธรู้ดี ลุ้นตุ๊กตา + ส่วนลด/BLS ฟรี
              </div>
              <a
                className="cbs-btn-learn cbs-btn-line"
                href={`https://line.me/R/ti/p/${encodeURIComponent(boothLineOa)}`}
                target="_blank" rel="noopener noreferrer"
                onClick={() => track('game_booth_line_cta', { scenario_id: sc?.id, won: result?.won, signup: true })}
              >
                📲 สมัครสมาชิกฟรีผ่าน LINE {boothLineOa}
              </a>
            </div>
          )}
          {boothLineOa && !boothSignup && (
            <div className="cbs-learn-cta">
              <div className="cbs-learn-cta-head">🎁 มาจากบูธรู้ดี งานเด็กดี?</div>
              <div className="cbs-learn-cta-sub">
                แอด LINE {boothLineOa} แล้วไปปั๊มหัวใจบน SimCPR ที่บูธ ลุ้นตุ๊กตา + ส่วนลด/BLS ฟรี — รางวัลทั้งหมดส่งให้ทางแชท LINE
              </div>
              <a
                className="cbs-btn-learn"
                href={`https://line.me/R/ti/p/${encodeURIComponent(boothLineOa)}`}
                target="_blank" rel="noopener noreferrer"
                onClick={() => track('game_booth_line_cta', { scenario_id: sc?.id, won: result?.won })}
              >
                แอด LINE {boothLineOa} รับรางวัล →
              </a>
            </div>
          )}
          {/* มาจากคลิป LINE @jia1669 — ชวนคุยกับเซลล์ก่อน (ผู้เล่นทางอื่นไม่เห็นการ์ดนี้) */}
          {visitorClip && (
            <div className="cbs-learn-cta">
              <div className="cbs-learn-cta-head">🏢 อยากจัดอบรม หรือหา AED ให้ที่ทำงาน?</div>
              <div className="cbs-learn-cta-sub">
                อบรมปฐมพยาบาล/CPR ฝึกกับหุ่นจริง และ AED ทั้งซื้อและเช่า — สอบถามราคาได้เลย
              </div>
              <a
                className="cbs-btn-learn cbs-btn-line"
                href={CLIP_SALES_LINE}
                target="_blank" rel="noopener noreferrer"
                onClick={() => track('game_line_cta', { scenario_id: sc?.id, won: result?.won, clip: visitorClip })}
              >
                💬 คุยกับเจ้าหน้าที่ / ขอใบเสนอราคา
              </a>
            </div>
          )}
          {/* ชวนเรียนต่อไว้บนสุดของสรุปผล — เดิมอยู่ใต้ timeline ยาว คนบนมือถือเลื่อนไม่ถึง */}
          {nextLesson && (
            <div className="cbs-learn-cta">
              <div className="cbs-learn-cta-head">
                💚 อยากช่วยคนตรงหน้าได้จริง ไม่ใช่แค่ในเกม?
              </div>
              <div className="cbs-learn-cta-sub">
                เรียนปฐมพยาบาลออนไลน์ฟรี บทละ 5–10 นาที จบหลักสูตรสอบรับใบเซอร์ได้เลย
              </div>
              <button type="button" className="cbs-btn-learn" onClick={() => goLearn(sc, 'debrief_top')}>
                เรียนฟรี รับใบเซอร์ →
              </button>
            </div>
          )}
          <div className="cbs-grade-row">
            <div className="cbs-grade-box">
              <span className={`cbs-grade cbs-g-${result.grade.toLowerCase()}`}>{result.grade}</span>
              <span className="cbs-grade-label">GRADE</span>
            </div>
            <div className="cbs-metric-grid">
              <Metric label="ตัดสินใจถูก" value={String(correctCount(st))} tone="good" />
              <Metric label="ตัดสินใจพลาด" value={String(st.wrong)}
                tone={st.wrong === 0 ? 'good' : st.wrong <= 2 ? 'warn' : 'badv'} />
              {result.won && st.speedCount > 0 && (
                <Metric label="ความไวเฉลี่ย" value={`${Math.round(result.speed * 100)}%`}
                  tone={result.speed >= FAST_FRACTION ? 'good' : 'warn'} />
              )}
              {result.won && st.maxCombo >= 2 && (
                <Metric label="สตรีคสูงสุด" value={`×${st.maxCombo}`} tone="good" />
              )}
              {/* เมตริกเฉพาะเคสหัวใจหยุดเต้น — โชว์เฉพาะเมื่อเกิดจริง ไม่ขึ้น "—" ในเคสที่ไม่เกี่ยวข้อง */}
              {st.firstCPRAt >= 0 && (
                <Metric label="เริ่มปั๊มหัวใจภายใน" value={fmtTime(st.firstCPRAt)}
                  tone={st.firstCPRAt <= 90 ? 'good' : 'warn'} />
              )}
              {st.firstShockAt >= 0 && (
                <Metric label="ช็อก AED ภายใน" value={fmtTime(st.firstShockAt)}
                  tone={st.firstShockAt <= 300 ? 'good' : 'warn'} />
              )}
              <Metric label="เวลาทั้งเคส" value={fmtTime(st.simTime)} tone="" />
            </div>
          </div>
          {arrest && st.etco2Trace.length > 1 && (
            <div className="cbs-etco2">
              <div className="cbs-tl-title">คุณภาพการปั๊มหัวใจตลอดเคส</div>
              <Etco2Sparkline trace={st.etco2Trace} />
              <div className="cbs-etco2-cap">ยิ่งสูง = ปั๊มต่อเนื่องไม่สะดุด · เส้นพุ่งขึ้นตอนท้าย = ผู้ป่วยฟื้น</div>
            </div>
          )}
          <div className="cbs-tl-title">TIMELINE การตัดสินใจของคุณ</div>
          <div className="cbs-timeline">
            {st.timeline.map((it, i) => (
              <div key={i} className={`cbs-tl-item ${it.ok ? 'cbs-ok' : 'cbs-err'}`}>
                <span className="cbs-tl-time">{fmtTime(it.t)}</span>
                <span className="cbs-tl-dot" />
                <span>
                  {it.text}
                  {it.note && <span className="cbs-tl-note">{it.note}</span>}
                </span>
              </div>
            ))}
          </div>
          <div className="cbs-debrief-actions">
            <button type="button" className="cbs-btn-main" onClick={startGame}>
              <RefreshCw size={16} strokeWidth={2.6} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 8 }} />
              เล่นเคสนี้อีกครั้ง
            </button>
            {pool.length > 1 && (
              <button type="button" className="cbs-btn-ghost" onClick={() => { setScreen('select'); window.scrollTo(0, 0); }}>
                ← เลือกเคสอื่น
              </button>
            )}
            <button type="button" className="cbs-btn-ghost" onClick={() => navigate('/')}>
              กลับหน้าแรก
            </button>
          </div>
        </section>
      </div>
    );
  }

  // ============ GAME ============
  const st = view;
  const char = speaker ? getCharacter(speaker.who) : null;
  const plateName = plate?.name || char?.name || ' ';
  const plateColors = plate ? null : char?.plate || null;
  const gameDiff = getDifficulty(st.difficulty);
  const maxHp = st.maxHp || gameDiff.hp;
  const timerPct = Math.max(0, (decisionLeft / gameDiff.decisionTime) * 100);
  const rhythmBad = st.rhythm === 'vf' || st.rhythm === 'flat';
  const rhythmWarn = WARN_RHYTHMS.has(st.rhythm);
  // แผงสถานะผู้ป่วยแบบไม่มีจอ (ก่อนแปะ AED) — คนทั่วไปไม่เห็นคลื่นหัวใจ
  const statusText = st.rosc ? 'ฟื้นแล้ว — หายใจได้เอง'
    : st.cpr ? 'กำลังปั๊มหัวใจ…'
      : st.alarm ? 'หมดสติ · ไม่หายใจ ⚠'
        : 'ประเมินสถานการณ์…';
  const statusTone = st.rosc ? 'cbs-good' : st.cpr ? 'cbs-warn' : st.alarm ? 'cbs-bad' : '';

  return (
    <div className={`cbs-app ${shaking ? 'cbs-shake' : ''}`}>
      <section className="cbs-game">
        {/* พื้นที่แตะ = ทั้งเวที ไม่ใช่แค่กล่องบทพูด — คนมักแตะกลางจอ ซึ่งเดิม
            ไม่มีผลอะไรเลยจนคิดว่าเกมค้าง (onDialogTap กันไว้อยู่แล้วเมื่อกำลัง
            แสดงตัวเลือก จึงไม่ชนกับปุ่มตอบ) */}
        <div
          className={`cbs-stage ${drama === 'red' ? 'cbs-drama-red' : drama === 'white' ? 'cbs-drama' : ''}`}
          style={backgroundUrl(sc) ? { '--cbs-stage-bg': `url('${backgroundUrl(sc)}')` } : undefined}
          onClick={onDialogTap}
        >
          <div className="cbs-hud">
            <div className="cbs-hud-monitor">
              {st.aed ? (
                <>
                  <span className={`cbs-rhythm-name ${rhythmBad ? 'cbs-bad' : rhythmWarn ? 'cbs-warn' : ''}`}>
                    {RHYTHM_NAMES[st.rhythm] || 'AED — กำลังวิเคราะห์'}
                  </span>
                  <EcgStrip rhythm={st.rhythm} cpr={st.cpr} />
                </>
              ) : (
                <>
                  <span className="cbs-rhythm-name">สถานะผู้ป่วย</span>
                  <span className={`cbs-status-line ${statusTone}`}>{statusText}</span>
                </>
              )}
            </div>
            <div className="cbs-hud-right">
              <div className="cbs-gauge">
                <span className="cbs-gauge-label">PATIENT</span>
                <div className="cbs-gauge-cells">
                  {Array.from({ length: maxHp }).map((_, i) => (
                    <span
                      key={i}
                      className={`cbs-cell ${i >= st.hp ? 'cbs-off' : (st.hp === 1 && i === 0 ? 'cbs-last' : '')}`}
                    />
                  ))}
                </div>
              </div>
              <div className="cbs-timechip">{fmtTime(st.simTime)}</div>
            </div>
          </div>

          {/* คอมโบสด — ยิ่งสตรีคยาว ป้ายยิ่งใหญ่/ร้อน (juice), รีปั๊มทุกครั้งที่เพิ่ม */}
          {st.combo >= 2 && (
            <div className={`cbs-combo cbs-combo-t${Math.min(st.combo, 6)}`} key={`combo-${st.combo}`}>
              <span className="cbs-combo-label">COMBO</span>
              <span className="cbs-combo-n">×{st.combo}</span>
            </div>
          )}
          {comboBreak && (
            <div className="cbs-combo-break" key={`brk-${comboBreak.k}`}>
              COMBO ×{comboBreak.n} BREAK!
            </div>
          )}

          {/* ปุ่มเมนูระหว่างเล่น — ซ่อนตอนกำลังเลือก (choices overlay) กันกดพลาด */}
          {!choice && (
            <button
              type="button"
              className="cbs-menu-btn"
              onClick={(e) => { e.stopPropagation(); setQuitMenu(true); }}
              aria-label="เมนู"
            >
              ☰
            </button>
          )}

          {speaker && (
            <div className={`cbs-sprite ${reducedMotion ? '' : 'cbs-pop'}`} key={`sp-${speaker.popN}`}>
              <CharacterSprite charId={speaker.who} pose={speaker.pose} talking={typing} />
            </div>
          )}

          {choice && (
            <div className="cbs-choices">
              {/* กลับมาตอบใหม่หลังตอบผิด — แบนเนอร์ต้องเห็นแม้ไม่อ่านบทพูด */}
              {choice.tried && choice.tried.size > 0 && (
                <div className="cbs-retry-banner">✗ ตอบผิดไปแล้ว {choice.tried.size} ข้อ — เลือกตอบใหม่อีกครั้ง</div>
              )}
              <div className="cbs-qbanner">⚖ {choice.q}</div>
              {choice.hintTgt && (
                <div className="cbs-hint">💡 ลองเลือกแนว <b>{choice.hintTgt}</b> ดูสิ</div>
              )}
              {choice.options.map((o, i) => {
                const tried = choice.tried && choice.tried.has(o.label);
                const dim = !tried && choice.hintTgt && o.tgt !== choice.hintTgt;
                const glow = choice.hintTgt && o.tgt === choice.hintTgt;
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={tried}
                    className={`cbs-choice ${tried ? 'cbs-choice-tried' : ''} ${dim ? 'cbs-choice-dim' : ''} ${glow ? 'cbs-choice-hint' : ''}`}
                    onClick={() => pick(o)}
                  >
                    <span className="cbs-choice-tgt">▸ {o.tgt}</span>
                    {o.label}
                  </button>
                );
              })}
              <div className="cbs-choice-timer">
                <div
                  className={`cbs-choice-timer-fill ${timerPct < 30 ? 'cbs-low' : ''}`}
                  style={{ width: `${timerPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="cbs-dlg-area">
          {/* กล่องบทพูดแบบ AA: แตะเพื่อข้าม/ไปต่อ */}
          <div
            className="cbs-dlg"
            onClick={onDialogTap}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDialogTap(); }
            }}
          >
            <div
              className="cbs-nameplate"
              style={plateColors ? { background: `linear-gradient(180deg, ${plateColors[0]}, ${plateColors[1]})` } : undefined}
            >
              {plateName}
            </div>
            {/* บทพูดมาจาก scenario data (จำกัด <span class="cbs-em"> เท่านั้น) —
                parse ผ่าน parseEmphasis ก่อนเสมอ ไม่ inject HTML ตรงๆ */}
            <div className="cbs-dlg-text">
              <DlgText segments={dlgSegments} count={dlgCount} />
            </div>
            {/* เดิมเป็น "▼" 13px มุมขวาล่าง และโผล่เฉพาะตอนพิมพ์จบ — ช่วงที่คน
                เพิ่งเปิดเกม (กำลังพิมพ์) จึงไม่มีอะไรบอกเลยว่าแตะได้ */}
            {(typing || awaitTap) && (
              <div className={`cbs-adv ${typing ? 'cbs-adv-typing' : ''}`}>
                {typing ? 'แตะเพื่อข้าม' : 'แตะเพื่อไปต่อ'}
                <span className="cbs-adv-caret" aria-hidden>▼</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* คำใบ้ครั้งแรก — pointer-events: none เพื่อให้แตะทะลุไปโดนเวทีจริง
          ผู้เล่นจะได้เดินเรื่องต่อด้วยการแตะเดียว ไม่ต้องปิดคำใบ้ก่อน */}
      {tapCoach && (
        <div className="cbs-tap-coach" aria-hidden>
          <div className="cbs-tap-coach-ring" />
          <p className="cbs-tap-coach-text">แตะที่หน้าจอเพื่อเล่นต่อ</p>
        </div>
      )}

      {quitMenu && (
        <div className="cbs-quit" role="dialog" aria-label="เมนูระหว่างเล่น">
          <div className="cbs-quit-card">
            <div className="cbs-quit-title">หยุดพักเคสนี้</div>
            <button type="button" className="cbs-btn-main cbs-quit-resume" onClick={() => setQuitMenu(false)}>
              เล่นต่อ
            </button>
            <button type="button" className="cbs-btn-ghost" onClick={startGame}>
              <RefreshCw size={15} strokeWidth={2.4} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
              เริ่มเคสนี้ใหม่
            </button>
            <button type="button" className="cbs-btn-ghost" onClick={toggleMute}>
              {muted
                ? <><VolumeX size={15} strokeWidth={2.4} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />เปิดเสียง</>
                : <><Volume2 size={15} strokeWidth={2.4} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />ปิดเสียง</>}
            </button>
            <button type="button" className="cbs-btn-ghost" onClick={backToSelect}>
              {pool.length > 1 ? 'ออกไปเลือกเคสอื่น' : 'ออกไปหน้าแรก'}
            </button>
            <div className="cbs-quit-note">ออกกลางเคส = เคสนี้ไม่ถูกบันทึกผล</div>
          </div>
        </div>
      )}

      {inter && (
        <div className="cbs-inter">
          <div className="cbs-inter-burst" />
          <div className={`cbs-inter-bubble ${inter.green ? 'cbs-green-bubble' : ''}`}>
            <span className="cbs-inter-text">{inter.text}</span>
          </div>
        </div>
      )}
      {flashN > 0 && <div key={`fl-${flashN}`} className="cbs-flash cbs-go" />}
      {redN > 0 && <div key={`rf-${redN}`} className="cbs-redflash cbs-go" />}
    </div>
  );
}

function Metric({ label, value, tone }) {
  return (
    <div className="cbs-metric">
      <span className="cbs-metric-label">{label}</span>
      <span className={`cbs-metric-val ${tone ? `cbs-${tone}` : ''}`}>{value}</span>
    </div>
  );
}

// กราฟคุณภาพ CPR แบบ area sparkline — เน้นจุดปลาย (ฟื้น) และเส้นเป้า
function Etco2Sparkline({ trace }) {
  const W = 300;
  const H = 60;
  const maxV = 45;
  const tMax = trace[trace.length - 1].t || 1;
  const x = (t) => (t / tMax) * W;
  const y = (v) => H - (Math.min(v, maxV) / maxV) * (H - 6) - 3;
  const pts = trace.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`);
  const line = `M ${pts.join(' L ')}`;
  const area = `${line} L ${W},${H} L 0,${H} Z`;
  const last = trace[trace.length - 1];
  const targetY = y(35);
  return (
    <svg className="cbs-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="กราฟคุณภาพการปั๊มหัวใจ">
      <line x1="0" y1={targetY} x2={W} y2={targetY} className="cbs-spark-target" strokeDasharray="4 4" />
      <path d={area} className="cbs-spark-area" />
      <path d={line} className="cbs-spark-line" />
      <circle cx={x(last.t)} cy={y(last.v)} r="3.5" className="cbs-spark-dot" />
    </svg>
  );
}
