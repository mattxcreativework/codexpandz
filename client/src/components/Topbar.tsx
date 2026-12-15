import { MenuIcon } from './icons';
import { ProfileMenu } from './ProfileMenu';

interface TopbarProps {
  onOpenSidebar: () => void;
}

export function Topbar({ onOpenSidebar }: TopbarProps) {
  return (
    <header className="topbar">
      <button
        type="button"
        className="btn btn-icon btn-ghost topbar-menu"
        onClick={onOpenSidebar}
        aria-label="Abrir menu de navegação"
      >
        <MenuIcon />
      </button>
      <div className="topbar-spacer" />
      <ProfileMenu />
    </header>
  );
}
