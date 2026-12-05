export function discordColorToHex(color: number): string | null {
  return color > 0 ? `#${(color & 0xffffff).toString(16).padStart(6, '0')}` : null;
}

export function RoleChip({ name, color }: { name: string; color: number }) {
  const hex = discordColorToHex(color);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel-2 px-2.5 py-1 text-xs font-medium">
      <span className="size-2.5 rounded-full ring-1 ring-white/10" style={{ backgroundColor: hex ?? '#6b6a75' }} aria-hidden="true" />
      {name}
    </span>
  );
}
