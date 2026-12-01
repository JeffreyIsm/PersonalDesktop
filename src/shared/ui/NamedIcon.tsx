import {
  BookOpen, Brain, Briefcase, Code, Coffee, Dumbbell, GraduationCap, Heart, Home, Languages, Leaf, List,
  Moon, Music, Palette, PenLine, Repeat, ShoppingCart, Sparkles, Sun, User, Utensils, Droplet, Footprints,
  type LucideIcon,
} from "lucide-react";

/** Icons users can pick for lists and routines (stored by name in the DB). */
export const ICONS: Record<string, LucideIcon> = {
  list: List,
  user: User,
  briefcase: Briefcase,
  "graduation-cap": GraduationCap,
  home: Home,
  "shopping-cart": ShoppingCart,
  repeat: Repeat,
  dumbbell: Dumbbell,
  code: Code,
  languages: Languages,
  "book-open": BookOpen,
  brain: Brain,
  coffee: Coffee,
  heart: Heart,
  leaf: Leaf,
  moon: Moon,
  sun: Sun,
  music: Music,
  palette: Palette,
  "pen-line": PenLine,
  sparkles: Sparkles,
  utensils: Utensils,
  droplet: Droplet,
  footprints: Footprints,
};

export const COLORS = ["#f2a65a", "#f7768e", "#e0af68", "#9ece6a", "#5ccfa3", "#7dcfff", "#7aa2f7", "#a99cf5", "#c0caf5", "#ff9e64"];

export function NamedIcon({ name, size = 15, className }: { name: string; size?: number; className?: string }) {
  const Icon = ICONS[name] ?? List;
  return <Icon size={size} className={className} />;
}
