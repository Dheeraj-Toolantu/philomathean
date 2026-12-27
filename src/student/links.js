import { BookOpen, ClipboardCheck, ClipboardList, Crown, Gamepad2, LayoutDashboard, LineChart, Trophy, UserRound } from 'lucide-react'

export const DASHBOARD_TABS = [
  ['overview', 'Overview', LayoutDashboard],
  ['courses', 'My courses', BookOpen],
  ['activities', 'Activities', Gamepad2],
  ['progress', 'Progress', LineChart],
  ['report', 'My marks', ClipboardCheck],
  ['leaderboard', 'Leaderboard', Trophy],
  ['exams', 'Exams & attempts', ClipboardList],
  ['profile', 'Profile', UserRound],
  ['subscription', 'Subscription', Crown],
]
export const dashboardUrl = (tab) => tab === 'overview' ? '/dashboard' : `/dashboard?tab=${tab}`
