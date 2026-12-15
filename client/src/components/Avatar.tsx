import { avatarGradient, initials } from '../lib/format';

interface AvatarProps {
  name: string | null | undefined;
  email: string;
  size?: number;
}

export function Avatar({ name, email, size = 36 }: AvatarProps) {
  return (
    <span
      className="avatar"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, Math.round(size * 0.36)),
        backgroundImage: avatarGradient(email)
      }}
    >
      {initials(name, email)}
    </span>
  );
}
