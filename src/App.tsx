import { lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { Onboarding } from '@/components/layout/Onboarding';
import { ThemeRuntime } from '@/components/layout/WallpaperLayer';
import { useAuthGate } from '@/db/cloudSync';
import { useProfile } from '@/lib/settings';

const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const PlayPage = lazy(() => import('@/pages/PlayPage'));
const ReviewPage = lazy(() => import('@/pages/ReviewPage'));
const GamesPage = lazy(() => import('@/pages/GamesPage'));
const MistakesPage = lazy(() => import('@/pages/MistakesPage'));
const TacticsPage = lazy(() => import('@/pages/TacticsPage'));
const LessonsPage = lazy(() => import('@/pages/LessonsPage'));
const StrategyPage = lazy(() => import('@/pages/StrategyPage'));
const CalculationPage = lazy(() => import('@/pages/CalculationPage'));
const MastersPage = lazy(() => import('@/pages/MastersPage'));
const AnalysisPage = lazy(() => import('@/pages/AnalysisPage'));
const OpeningsPage = lazy(() => import('@/pages/OpeningsPage'));
const VisionPage = lazy(() => import('@/pages/VisionPage'));
const EndgamesPage = lazy(() => import('@/pages/EndgamesPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const LearnPage = lazy(() => import('@/pages/HubPages').then((m) => ({ default: m.LearnPage })));
const MorePage = lazy(() => import('@/pages/HubPages').then((m) => ({ default: m.MorePage })));
const StatsPage = lazy(() => import('@/pages/StatsPage'));
const RoadmapPage = lazy(() => import('@/pages/RoadmapPage'));

export default function App() {
  const { onboarded } = useProfile();
  const authLocked = useAuthGate();

  // iOS ignores "user-scalable=no"; stop the pinch zoom that would break the board.
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener('gesturestart', stop);
    return () => document.removeEventListener('gesturestart', stop);
  }, []);

  // Warm up all core bottom-tab chunks quietly after initial paint so switching to Play, Tactics, Learn, or Home never pauses.
  useEffect(() => {
    if (!onboarded || authLocked) return;
    const timer = setTimeout(() => {
      void import('@/pages/DashboardPage');
      void import('@/pages/PlayPage');
      void import('@/pages/TacticsPage');
      void import('@/pages/HubPages');
    }, 400);
    return () => clearTimeout(timer);
  }, [onboarded, authLocked]);

  if (!onboarded || authLocked)
    return (
      <>
        <ThemeRuntime />
        <Onboarding />
      </>
    );

  // With its last slash: "/chess-dojo" without it lies outside the installed app, so the home
  // page would show the browser's address bar and could not be opened again offline.
  const basename = import.meta.env.BASE_URL;
  if (`${location.pathname}/` === basename) history.replaceState(history.state, '', `${basename}${location.search}${location.hash}`);

  return (
    <>
      <ThemeRuntime />
      <BrowserRouter basename={basename}>
        <AppShell>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/play" element={<PlayPage />} />
            <Route path="/review" element={<GamesPage />} />
            <Route path="/review/:id" element={<ReviewPage />} />
            <Route path="/mistakes" element={<MistakesPage />} />
            <Route path="/tactics" element={<TacticsPage />} />
            <Route path="/lessons" element={<LessonsPage />} />
            <Route path="/lessons/:motif" element={<LessonsPage />} />
            <Route path="/strategy" element={<StrategyPage />} />
            <Route path="/strategy/:lessonId" element={<StrategyPage />} />
            <Route path="/calculation" element={<CalculationPage />} />
            <Route path="/masters" element={<MastersPage />} />
            <Route path="/masters/:gameId" element={<MastersPage />} />
            <Route path="/analysis" element={<AnalysisPage />} />
            <Route path="/openings" element={<OpeningsPage />} />
            <Route path="/openings/:lineId" element={<OpeningsPage />} />
            <Route path="/vision" element={<VisionPage />} />
            <Route path="/endgames" element={<EndgamesPage />} />
            <Route path="/endgames/:drillId" element={<EndgamesPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/learn" element={<LearnPage />} />
            <Route path="/more" element={<MorePage />} />
            <Route path="/roadmap" element={<RoadmapPage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </BrowserRouter>
    </>
  );
}
