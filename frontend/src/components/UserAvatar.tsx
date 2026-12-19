import Avatar, { AvatarGroup, type AvatarProps } from '@winkfold/avatars';
import type { UserRole } from '../types/domain';

const BLANKET_RUN_AVATAR_PALETTE = [
  '#132338',
  '#0f766e',
  '#d97706',
  '#2d4d6e',
  '#cbdcf0',
] as const;

const ROLE_VARIANT_MAP: Record<UserRole | string, AvatarProps['variant']> = {
  ADMIN: 'stamps',
  CENTER_MANAGER: 'blocks',
  SHELTER_COORDINATOR: 'doodles',
  VOLUNTEER: 'profiles',
};

interface UserAvatarProps {
  name: string;
  role?: UserRole | string;
  size?: number;
  shape?: AvatarProps['shape'];
  interactive?: boolean;
  title?: string;
  className?: string;
}

export function UserAvatar({
  name,
  role,
  size = 28,
  shape = 'circle',
  interactive = false,
  title,
  className,
}: UserAvatarProps) {
  const variant = role ? (ROLE_VARIANT_MAP[role] ?? 'profiles') : 'profiles';
  return (
    <Avatar
      name={name || 'Blanket Run'}
      variant={variant}
      size={size}
      shape={shape}
      season="winter"
      colors={[...BLANKET_RUN_AVATAR_PALETTE]}
      interactive={interactive}
      title={title}
      className={className}
    />
  );
}

interface TeamAvatarClusterProps {
  names: string[];
  size?: number;
  max?: number;
  interactive?: boolean;
}

export function TeamAvatarCluster({
  names,
  size = 34,
  max = 5,
  interactive = true,
}: TeamAvatarClusterProps) {
  return (
    <AvatarGroup
      names={names}
      variant="profiles"
      season="winter"
      colors={[...BLANKET_RUN_AVATAR_PALETTE]}
      size={size}
      max={max}
      avoidDuplicates
      interactive={interactive}
      ringColor="#ffffff"
      ringWidth={2}
    />
  );
}
