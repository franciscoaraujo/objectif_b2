export type NavItem = { href: string; label: string; icon: string };

export const ALL_ITEMS: NavItem[] = [
  { href: "/", label: "Início", icon: "home" },
  { href: "/sessoes", label: "Sessões", icon: "timer" },
  { href: "/livros", label: "Livros", icon: "auto_stories" },
  { href: "/material-ia", label: "Material IA", icon: "auto_awesome" },
  { href: "/configuracoes-ia", label: "Configurar IAs", icon: "psychology" },
  { href: "/rotina", label: "Rotina", icon: "calendar_view_week" },
  { href: "/checkpoints", label: "Simulação", icon: "assignment" },
  { href: "/estatisticas", label: "Estatísticas", icon: "monitoring" },
  { href: "/erros", label: "Caderno de erros", icon: "spellcheck" },
  { href: "/vocabulario", label: "Vocabulário", icon: "style" },
  { href: "/perfil", label: "Meu plano", icon: "tune" },
  { href: "/tutorial", label: "Tutorial", icon: "help" },
];
