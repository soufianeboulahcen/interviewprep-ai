// Icônes vectorielles Lucide (trait fin strokeWidth 1.75) — aucun emoji, aucune dépendance graphique image.
// La couleur suit le contexte (currentColor) : vert sapin sur fond clair, clair sur la sidebar.
import {
  LayoutDashboard, Video, FileText, Briefcase, MessageCircle, Sparkles, TrendingUp, Lightbulb,
  Settings, CircleHelp, Bell, Search, Mic, Send, Menu, X, LogOut, Trash2, Plus, Pencil,
  Info, ChevronDown, Download, Play, Calendar, Clock, User, Mail, AlertCircle,
  Upload, CheckCircle, Target, Bot, Minimize2, Maximize2,
} from "lucide-react";

const MAP = {
  dashboard: LayoutDashboard,
  mock: Video,
  resume: FileText,
  jobs: Briefcase,
  questions: MessageCircle,
  progress: TrendingUp,
  insights: Lightbulb,
  settings: Settings,
  help: CircleHelp,
  bell: Bell,
  search: Search,
  mic: Mic,
  send: Send,
  menu: Menu,
  x: X,
  logout: LogOut,
  sparkles: Sparkles,
  trash: Trash2,
  plus: Plus,
  edit: Pencil,
  info: Info,
  "chevron-down": ChevronDown,
  download: Download,
  play: Play,
  calendar: Calendar,
  clock: Clock,
  user: User,
  mail: Mail,
  alert: AlertCircle,
  "file-text": FileText,
  upload: Upload,
  "check-circle": CheckCircle,
  target: Target,
  bot: Bot,
  "minimize-2": Minimize2,
  "maximize-2": Maximize2,
};

export default function Icon({ name, size = 20 }) {
  const Cmp = MAP[name] || LayoutDashboard;
  return <Cmp size={size} strokeWidth={1.75} aria-hidden="true" />;
}
