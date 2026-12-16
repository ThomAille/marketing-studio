import {
  BookOpen, CalendarDays, CalendarRange, ChartColumn, Check, ChevronLeft, ChevronRight, Circle, CircleAlert,
  CircleCheck, Clock, Copy, ExternalLink, FolderOpen, Image, Inbox, LayoutDashboard, Lightbulb, Link,
  Megaphone, MessageSquare, Music, Play, Plus, RefreshCw, Rocket, Send, Settings, Share2, SlidersHorizontal,
  Sparkles, Square, Target, Trash2, TrendingUp, X, createElement, Languages,
  ArrowUp, Brain, ChevronDown, Eye, FilePen, Globe, Hand, Heart, ListChecks, MessageCircleQuestion, Search, ShieldCheck,
  ShieldQuestion, SquareSlash, SquareTerminal, Users, Wrench,
  ArrowDown, CalendarPlus, Clapperboard, MapPin, MessageSquarePlus, Pause, Palette, Type, RotateCcw, Download,
  Paperclip, Zap, FileText, Mic, Volume2,
  TextAlignStart, TextAlignCenter, TextAlignEnd, Undo2, Redo2, GalleryHorizontalEnd, CopyPlus, Minus,
  AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
  Smartphone, Ellipsis, Kanban, Star, Lock, LockOpen, EyeOff, RotateCw, Shapes, Leaf, Layers, LayoutTemplate, Bold, Crop, Gauge,
} from 'lucide';

const ICONS = {
  download: Download, book: BookOpen, calendar: CalendarDays, calendarRange: CalendarRange, chart: ChartColumn, check: Check,
  left: ChevronLeft, right: ChevronRight, circle: Circle, alert: CircleAlert, ok: CircleCheck, clock: Clock,
  copy: Copy, external: ExternalLink, folder: FolderOpen, image: Image, inbox: Inbox, overview: LayoutDashboard,
  idea: Lightbulb, link: Link, megaphone: Megaphone, message: MessageSquare, music: Music, play: Play, plus: Plus,
  refresh: RefreshCw, rocket: Rocket, send: Send, settings: Settings, share: Share2, sliders: SlidersHorizontal,
  sparkles: Sparkles, languages: Languages, stop: Square, target: Target, trash: Trash2, trending: TrendingUp, x: X,
  arrowUp: ArrowUp, brain: Brain, chevronDown: ChevronDown, eye: Eye, filePen: FilePen, globe: Globe, hand: Hand, heart: Heart,
  listChecks: ListChecks, question: MessageCircleQuestion, search: Search, shieldCheck: ShieldCheck,
  shieldQuestion: ShieldQuestion, slash: SquareSlash, terminal: SquareTerminal, users: Users, wrench: Wrench,
  arrowDown: ArrowDown, calendarPlus: CalendarPlus, clapper: Clapperboard, pin: MapPin, notePlus: MessageSquarePlus, pause: Pause,
  palette: Palette, type: Type, undo: RotateCcw, paperclip: Paperclip, zap: Zap, file: FileText, mic: Mic, volume: Volume2,
  alignLeft: TextAlignStart, alignCenter: TextAlignCenter, alignRight: TextAlignEnd, back: Undo2, redo: Redo2,
  carousel: GalleryHorizontalEnd, duplicate: CopyPlus, minus: Minus, phone: Smartphone, more: Ellipsis, board: Kanban, star: Star,
  lock: Lock, unlock: LockOpen, eyeOff: EyeOff, rotate: RotateCw, shapes: Shapes, leaf: Leaf, layers: Layers, layout: LayoutTemplate, bold: Bold, crop: Crop, gauge: Gauge,
  placeLeft: AlignStartVertical, placeCenter: AlignCenterVertical, placeRight: AlignEndVertical,
  placeTop: AlignStartHorizontal, placeMiddle: AlignCenterHorizontal, placeBottom: AlignEndHorizontal,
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
