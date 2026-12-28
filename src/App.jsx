import { useState, useEffect, useLayoutEffect, lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Analytics } from '@vercel/analytics/react'
import { useSettingsStore } from './stores/settingsStore'
import { useLearnerStore } from './stores/learnerStore'
import { useProgressStore } from './stores/progressStore'
import { useEntitlementStore, entitlementKey } from './stores/entitlementStore'
import { entitlementAllowsMarketing } from './lib/entitlementMarketingBoundary.js'
import { useEnsureLearner } from './hooks/useLearner'
import { initAuthListener, useAuthStore } from './stores/authStore'
import { startBackgroundSync } from './db/sync'
import { isAutomated } from './lib/isAutomated'
import OfflineIndicator from './components/OfflineIndicator'
import InAppBrowserNotice from './components/InAppBrowserNotice'
import TrainingMarketingConsent from './components/TrainingMarketingConsent'
import { retireTrainingMarketing } from './lib/trainingMarketing'
import { anonymousLanding, eligibleLanding, canUseMarketingDocument } from './lib/trainingAds'
import BottomTabBar from './components/BottomTabBar'
import { HouseAdStrip } from './components/HouseAdBanner'
import RequireAdmin from './components/RequireAdmin'
import Seo from './components/Seo'
import { initPostHog, identifyLearner, phCapture } from './lib/posthog'
import { initAppUpdate, applyPendingUpdate } from './utils/appUpdate'

import Home from './pages/Home'
import Landing from './pages/Landing'
import Learn from './pages/Learn'
import LessonReader from './pages/LessonReader'
import ExamPage from './pages/ExamPage'
import AlgorithmIndex from './pages/AlgorithmIndex'
import AlgorithmDetail from './pages/AlgorithmDetail'
import SimulationSelect from './pages/SimulationSelect'
import SimulationRandom from './pages/SimulationRandom'
import SimulationRun from './pages/SimulationRun'
import Certification from './pages/Certification'
import EmergencyCall from './pages/EmergencyCall'
import CheckIn from './pages/CheckIn'
import CheckInScan from './pages/CheckInScan'
import MyQr from './pages/MyQr'
import JoinClass from './pages/JoinClass'
import RedeemVoucher from './pages/RedeemVoucher'
import Settings from './pages/Settings'
import News from './pages/News'
import Schedule from './pages/Schedule'
import LineCallback from './pages/LineCallback'
import HubCallback from './pages/HubCallback'
import NotFound from './pages/NotFound'
import { GUEST_AFTER_RECEIPT_KEY, readGuestPaid } from './utils/checkout'

// เกมโหมดโบนัส (FIRST AID HERO) — lazy เพื่อไม่ให้ chunk หลักโตจนชน PWA precache cap
const FirstAidGame = lazy(() => import('./pages/FirstAidGame'))
// คอร์ส CPR & AED ของคลาสรวม (เดิมอยู่ cpr.morroo.com) — lazy เพราะใช้เฉพาะนักเรียนคลาสรวม
const CprCourse = lazy(() => import('./pages/CprCourse'))
const CprGuide = lazy(() => import('./pages/CprGuide'))
// หน้าซื้อคอร์สออนไลน์ (Stripe: บัตร / PromptPay)
const Buy = lazy(() => import('./pages/Buy'))
// หน้าขายสำหรับผู้สอน/องค์กร (ราคาแพ็กเกจรายคลาส + ปุ่ม LINE)
const Instructors = lazy(() => import('./pages/Instructors'))
const HybridCourse = lazy(() => import('./pages/HybridCourse'))
// หน้าผู้สอนภายนอก: ใส่รหัสผู้สอนของคลาส แล้วดูความพร้อมของนักเรียนทั้งคลาส (อ่านอย่างเดียว)
const InstructorClass = lazy(() => import('./pages/InstructorClass'))

const AdminLogin = lazy(() => import('./pages/AdminLogin'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const AdminSessions = lazy(() => import('./pages/AdminSessions'))
const AdminCourses = lazy(() => import('./pages/AdminCourses'))
const AdminTeachGuide = lazy(() => import('./pages/AdminTeachGuide'))
const AdminSessionDetail = lazy(() => import('./pages/AdminSessionDetail'))
const AdminSessionScan = lazy(() => import('./pages/AdminSessionScan'))
const InstructorScan = lazy(() => import('./pages/InstructorScan'))
const Teach = lazy(() => import('./pages/Teach'))
const TeachLearner = lazy(() => import('./pages/TeachLearner'))
const TeachReport = lazy(() => import('./pages/TeachReport'))
const AdminCohorts = lazy(() => import('./pages/AdminCohorts'))
const AdminCohortDetail = lazy(() => import('./pages/AdminCohortDetail'))
const AdminLearnerDetail = lazy(() => import('./pages/AdminLearnerDetail'))
const AdminCertificates = lazy(() => import('./pages/AdminCertificates'))
const AdminMedia = lazy(() => import('./pages/AdminMedia'))
const AdminLessonMedia = lazy(() => import('./pages/AdminLessonMedia'))
const AdminLessonVideos = lazy(() => import('./pages/AdminLessonVideos'))
const AdminVouchers = lazy(() => import('./pages/AdminVouchers'))
const AdminSlips = lazy(() => import('./pages/AdminSlips'))

const AdminFallback = () => (
  <div className="page-container py-12 text-center text-caption">กำลังโหลด admin…</div>
)

function useCookieAnalytics() {
  const [allowed, setAllowed] = useState(() => !!window.jiaConsent?.analytics)
  useEffect(() => {
    const sync = event => setAllowed(!!event.detail?.analytics)
    window.addEventListener("jia-consent", sync)
    return () => window.removeEventListener("jia-consent", sync)
  }, [])
  return allowed
}

export default function App() {
  const analyticsAllowed = useCookieAnalytics()
  const theme = useSettingsStore((s) => s.theme)
  const location = useLocation()

  // มี learner ภายในเสมอ (anonymous) เพื่อเก็บโปรไฟล์/ความก้าวหน้า
  useEnsureLearner()
  const learner = useLearnerStore((s) => s.learner)
  const learningProgress = useProgressStore()
  const entitlements = useEntitlementStore()
  const authLoading = useAuthStore((s) => s.loading)
  const authSession = useAuthStore((s) => s.session)

  useEffect(() => { initPostHog() }, [])

  // ผู้ซื้อ guest กลับจากหน้าวัดผลการซื้อ (ลิงก์ "ไปหน้าบทเรียน") ยังไม่ล็อกอิน → พากลับ /buy ครั้งเดียว
  // ให้เห็นการ์ด "ชำระเงินสำเร็จ — เข้าสู่ระบบเพื่อเริ่มเรียน" (utils/checkout.js)
  const navigate = useNavigate()
  useEffect(() => {
    if (authLoading || location.pathname !== '/learn') return
    let pending = false
    try {
      pending = sessionStorage.getItem(GUEST_AFTER_RECEIPT_KEY) === '1'
      if (pending) sessionStorage.removeItem(GUEST_AFTER_RECEIPT_KEY)
    } catch { /* ไม่มี storage ก็ไม่พากลับ */ }
    if (pending && !authSession && readGuestPaid() != null) navigate('/buy', { replace: true })
  }, [authLoading, authSession, location.pathname, navigate])

  // เวอร์ชันใหม่ deploy แล้วต้องถึงมือผู้ใช้เอง ไม่ต้องรอปิด-เปิดแท็บ (ดู utils/appUpdate)
  useEffect(() => { initAppUpdate() }, [])
  useEffect(() => { applyPendingUpdate(location.pathname) }, [location.pathname])

  // เปิด listener สถานะล็อกอิน (LINE → Supabase Auth) ครั้งเดียวตอนแอปเริ่ม — จำเป็นสำหรับ
  // ระบบปลดล็อกบทเรียนที่ผูกสิทธิ์กับ learner_id ถาวร ไม่ใช่แค่ local id ที่สลับได้
  useEffect(() => initAuthListener(), [])

  useEffect(() => {
    if (learner?.id) identifyLearner({ learnerId: learner.id, lineUserId: learner.lineUserId, displayName: learner.name })
  }, [learner?.id, learner?.lineUserId, learner?.name])

  // Push offline-first progress up to Supabase (dashboards + cross-device) and,
  // for logged-in learners, pull progress from other devices back down.
  useEffect(() => {
    if (!learner?.id) return
    return startBackgroundSync(() => learner.id, {
      onPulled: (id) => useProgressStore.getState().refresh(id),
    })
  }, [learner?.id])

  // ยิง $pageview เข้า PostHog ทุกครั้งที่เปลี่ยนหน้า (init ตั้ง capture_pageview:false ไว้
  // เพราะเป็น SPA) — เพื่อให้ firstaid มีข้อมูล top-of-funnel วัด conversion ได้จริง
  useEffect(() => {
    phCapture('$pageview')
  }, [location.pathname])

  useEffect(() => {
    const root = document.documentElement
    const apply = (isDark) => root.classList.toggle('dark', isDark)
    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      apply(mq.matches)
      const onChange = (e) => apply(e.matches)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    }
    apply(theme === 'dark')
  }, [theme])

  const isAdmin = location.pathname.startsWith('/admin') || location.pathname.startsWith('/scan/')
  // เกมเป็นหน้า full-screen มีปุ่มกลับของตัวเอง — ซ่อนแท็บบาร์/แถบโฆษณาเหมือนกันกับฝั่ง admin
  const isGame = location.pathname === '/game'
  // Onboarding: ผู้ใช้ใหม่ (ยังไม่แอด LINE และยังไม่กดข้าม) เห็นหน้า landing เชิญชวนที่ "/"
  // แทนแดชบอร์ด Home — ไม่บังคับ redirect เข้าบทเรียนอีกแล้ว (คนคลิกจากแอดต้องเห็นก่อนว่า
  // คอร์สคืออะไร ฟรีไหม ได้อะไร แล้วค่อยกดเริ่มเอง) ส่วนคำชวนแอด LINE @jiacpr ยังอยู่ที่
  // ท้ายบทที่ 1 เหมือนเดิม (LineGateCard ใน LessonReader) — จบบท 1 แล้วแอด/ข้าม ถึงพ้นสถานะนี้
  const onboarding = !isAdmin && (!learner || (!learner.lineAdded && !learner.lineSkippedAt))
  const auth = { loading: authLoading, session: authSession }
  const anonymous = location.pathname === '/' && anonymousLanding(learner, learningProgress, onboarding, auth)
  const anonymousDocument = canUseMarketingDocument(window, {
    urlEligible: eligibleLanding(window.location, document.referrer),
    anonymous, auth, progress: learningProgress,
  })
  const entitlementPublic = entitlementAllowsMarketing(window, entitlements, entitlementKey(authSession, learner?.id))
  const publicLanding = anonymousDocument && entitlementPublic
  const leaveMarketingDocument = !!window.__firstaidMarketingLoaded
    && (!publicLanding || !eligibleLanding(window.location, document.referrer))
  useLayoutEffect(() => {
    if (!leaveMarketingDocument) return
    retireTrainingMarketing(window, document)
    // Tear down the SDK before a learning/admin/identity screen can mount.
    window.location.replace(window.__firstaidMarketingNavigationTarget || window.location.href)
  }, [leaveMarketingDocument])
  if (leaveMarketingDocument) return null

  // หน้า landing โชว์แท็บบาร์/แถบโฆษณาเหมือนหน้าปกติ — ผู้ใช้ใหม่ต้องเห็นทางเข้าทั้งระบบตั้งแต่แรก

  return (
    <div style={{ minHeight: '100vh' }}>
      <InAppBrowserNotice />
      <OfflineIndicator />
      <Routes>
        <Route path="/" element={onboarding ? <Landing /> : <Home />} />
        <Route path="/learn" element={<Learn />} />
        <Route path="/learn/:lessonId" element={<LessonReader />} />
        <Route path="/pre-test" element={<ExamPage kind="pre" />} />
        <Route path="/post-test" element={<ExamPage kind="post" />} />

        <Route path="/algorithms" element={<AlgorithmIndex />} />
        <Route path="/algorithms/:topic" element={<AlgorithmDetail />} />

        <Route path="/simulation" element={<SimulationSelect />} />
        <Route path="/simulation/random" element={<SimulationRandom />} />
        <Route path="/simulation/:scenarioId" element={<SimulationRun />} />
        {/* Seo ของเกมอยู่ตรงนี้ (ไม่อยู่ใน FirstAidGame) เพื่อให้ meta พร้อมตั้งแต่
            ก่อน lazy chunk โหลดเสร็จ — จำเป็นสำหรับ prerender ที่รอ title[data-seo] */}
        <Route path="/game" element={
          <>
            <Seo
              title="FIRST AID HERO — เกมฝึกช่วยชีวิต เล่นฟรี | Jia Training Center"
              description="เกมจำลองสถานการณ์ช่วยชีวิต 17 เคส — ตัดสินใจ CPR ใช้ AED แข่งกับเวลา พร้อม leaderboard เล่นฟรีบนมือถือ"
              path="/game"
            />
            <Suspense fallback={<div className="page-container py-12 text-center text-caption">กำลังโหลดเกม…</div>}>
              <FirstAidGame />
            </Suspense>
          </>
        } />

        <Route path="/cpr" element={<Suspense fallback={<div className="page-container text-caption">กำลังโหลด…</div>}><CprCourse /></Suspense>} />
        <Route path="/cpr/guide" element={<Suspense fallback={<div className="page-container text-caption">กำลังโหลด…</div>}><CprGuide /></Suspense>} />
        <Route path="/cpr/:moduleId" element={<Suspense fallback={<div className="page-container text-caption">กำลังโหลด…</div>}><CprCourse /></Suspense>} />
        <Route path="/certificate" element={<Certification />} />
        <Route path="/call" element={<EmergencyCall />} />
        <Route path="/checkin" element={<CheckIn />} />
        <Route path="/checkin/scan" element={<CheckInScan />} />
        <Route path="/checkin/:sessionCode" element={<CheckIn />} />
        <Route path="/my-qr" element={<MyQr />} />
        {/* หน้าผู้สอนอยู่ฝั่งแอดมิน (ต้องล็อกอิน) — ลิงก์เก่า /teach พาไปที่นี่ */}
        <Route path="/teach" element={<Navigate to="/admin/teach" replace />} />
        <Route path="/teach/*" element={<Navigate to="/admin/teach" replace />} />
        <Route path="/admin/teach" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><Teach /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/teach/report" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><TeachReport /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/courses" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminCourses /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/guide" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminTeachGuide /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/teach/learners/:learnerId" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><TeachLearner /></RequireAdmin></Suspense>
        } />
        <Route path="/scan/:id" element={
          <Suspense fallback={<AdminFallback />}><InstructorScan /></Suspense>
        } />
        <Route path="/join" element={<JoinClass />} />
        <Route path="/join/:code" element={<JoinClass />} />
        <Route path="/redeem" element={<RedeemVoucher />} />
        <Route path="/redeem/:code" element={<RedeemVoucher />} />
        <Route path="/buy" element={<Suspense fallback={<div className="page-container text-caption">กำลังโหลด…</div>}><Buy /></Suspense>} />
        <Route path="/class" element={<Suspense fallback={<div className="page-container text-caption">กำลังโหลด…</div>}><InstructorClass /></Suspense>} />
        <Route path="/instructors" element={<Suspense fallback={<div className="page-container text-caption">กำลังโหลด…</div>}><Instructors /></Suspense>} />
        <Route path="/hybrid-2h" element={<Suspense fallback={<div className="page-container text-caption">กำลังโหลด…</div>}><HybridCourse /></Suspense>} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/news" element={<News />} />
        <Route path="/schedule" element={<Schedule />} />
        <Route path="/auth/line/callback" element={<LineCallback />} />
        <Route path="/auth/hub/callback" element={<HubCallback />} />

        <Route path="/admin/login" element={
          <Suspense fallback={<AdminFallback />}><AdminLogin /></Suspense>
        } />
        <Route path="/admin" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminDashboard /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/cohorts" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminCohorts /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/cohorts/:id/learners/:learnerId" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminLearnerDetail /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/cohorts/:id" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminCohortDetail /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/sessions" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminSessions /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/sessions/:id/scan" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminSessionScan /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/sessions/:id" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminSessionDetail /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/certificates" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminCertificates /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/media" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminMedia /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/lesson-videos" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminLessonVideos /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/lesson-media" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminLessonMedia /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/vouchers" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminVouchers /></RequireAdmin></Suspense>
        } />
        <Route path="/admin/slips" element={
          <Suspense fallback={<AdminFallback />}><RequireAdmin><AdminSlips /></RequireAdmin></Suspense>
        } />

        <Route path="*" element={<NotFound />} />
      </Routes>
      {/* หน้า landing บนจอใหญ่มี top nav ของตัวเอง — ซ่อน chrome มือถือเฉพาะ lg ขึ้นไป */}
      <div className={onboarding && location.pathname === '/' ? 'lg:hidden' : undefined}>
        {!isAdmin && !isGame && <HouseAdStrip />}
        {!isAdmin && !isGame && <BottomTabBar />}
      </div>
      {analyticsAllowed && !isAutomated && <Analytics />}
      <TrainingMarketingConsent publicLanding={publicLanding} />
    </div>
  )
}
