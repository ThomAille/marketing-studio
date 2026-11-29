import {
  BookOpen, CalendarDays, CalendarRange, ChartColumn, Check, ChevronLeft, ChevronRight, Circle, CircleAlert,
  CircleCheck, Clock, Copy, ExternalLink, FolderOpen, Image, Inbox, LayoutDashboard, Lightbulb, Link,
  Megaphone, MessageSquare, Music, Play, Plus, RefreshCw, Rocket, Send, Settings, Share2, SlidersHorizontal,
  Sparkles, Square, Target, Trash2, TrendingUp, X, createElement,
  ArrowUp, Brain, ChevronDown, Eye, FilePen, Globe, Hand, ListChecks, MessageCircleQuestion, Search, ShieldCheck,
  ShieldQuestion, SquareSlash, SquareTerminal, Users, Wrench,
} from 'lucide';

const ICONS = {
  book: BookOpen, calendar: CalendarDays, calendarRange: CalendarRange, chart: ChartColumn, check: Check,
  left: ChevronLeft, right: ChevronRight, circle: Circle, alert: CircleAlert, ok: CircleCheck, clock: Clock,
  copy: Copy, external: ExternalLink, folder: FolderOpen, image: Image, inbox: Inbox, overview: LayoutDashboard,
  idea: Lightbulb, link: Link, megaphone: Megaphone, message: MessageSquare, music: Music, play: Play, plus: Plus,
  refresh: RefreshCw, rocket: Rocket, send: Send, settings: Settings, share: Share2, sliders: SlidersHorizontal,
  sparkles: Sparkles, stop: Square, target: Target, trash: Trash2, trending: TrendingUp, x: X,
  arrowUp: ArrowUp, brain: Brain, chevronDown: ChevronDown, eye: Eye, filePen: FilePen, globe: Globe, hand: Hand,
  listChecks: ListChecks, question: MessageCircleQuestion, search: Search, shieldCheck: ShieldCheck,
  shieldQuestion: ShieldQuestion, slash: SquareSlash, terminal: SquareTerminal, users: Users, wrench: Wrench,
};

export type IconName = keyof typeof ICONS;

const cache = new Map<string, string>();

/** Icône Lucide en SVG (texte), mise en cache. */
export function icon(name: IconName, size = 16): string {
  const key = `${name}:${size}`;
  let svg = cache.get(key);
  if (!svg) {
    svg = createElement(ICONS[name], { width: size, height: size, 'stroke-width': 1.8 }).outerHTML;
    cache.set(key, svg);
  }
  return svg;
}
