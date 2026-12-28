import {
  ArrowUpRight,
  Atom,
  Ban,
  Bomb,
  Brain,
  Coins,
  Crosshair,
  Crown,
  Droplet,
  EyeOff,
  FastForward,
  Flag,
  Flame,
  FlaskConical,
  Footprints,
  Ghost,
  Hammer,
  Heart,
  HeartPulse,
  Hourglass,
  Megaphone,
  Orbit,
  PawPrint,
  Radio,
  Scissors,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Skull,
  Snowflake,
  Sparkles,
  Sun,
  Sword,
  Swords,
  Target,
  Wand2,
  Wind,
  Zap,
} from 'lucide-react';

interface Props {
  iconKey: string;
  className?: string;
  color?: string;
}

export function LegacySkillIcon({ iconKey, className = 'w-5 h-5', color }: Props) {
  const style = color ? { color } : undefined;
  switch (iconKey) {
    case 'swords':
      return <Swords className={className} style={style} />;
    case 'sword':
      return <Sword className={className} style={style} />;
    case 'wind':
      return <Wind className={className} style={style} />;
    case 'shield':
      return <Shield className={className} style={style} />;
    case 'shield-check':
      return <ShieldCheck className={className} style={style} />;
    case 'shield-alert':
      return <ShieldAlert className={className} style={style} />;
    case 'shield-off':
      return <ShieldOff className={className} style={style} />;
    case 'megaphone':
      return <Megaphone className={className} style={style} />;
    case 'heart':
      return <Heart className={className} style={style} />;
    case 'heart-pulse':
      return <HeartPulse className={className} style={style} />;
    case 'sun':
      return <Sun className={className} style={style} />;
    case 'paw-print':
      return <PawPrint className={className} style={style} />;
    case 'fast-forward':
      return <FastForward className={className} style={style} />;
    case 'hammer':
      return <Hammer className={className} style={style} />;
    case 'flag':
      return <Flag className={className} style={style} />;
    case 'crown':
      return <Crown className={className} style={style} />;
    case 'flame':
    case 'flame-kindling':
      return <Flame className={className} style={style} />;
    case 'zap':
      return <Zap className={className} style={style} />;
    case 'wand':
      return <Wand2 className={className} style={style} />;
    case 'sparkles':
      return <Sparkles className={className} style={style} />;
    case 'snowflake':
      return <Snowflake className={className} style={style} />;
    case 'orbit':
      return <Orbit className={className} style={style} />;
    case 'atom':
      return <Atom className={className} style={style} />;
    case 'bomb':
      return <Bomb className={className} style={style} />;
    case 'radio':
      return <Radio className={className} style={style} />;
    case 'arrow-up-right':
      return <ArrowUpRight className={className} style={style} />;
    case 'brain':
      return <Brain className={className} style={style} />;
    case 'hourglass':
      return <Hourglass className={className} style={style} />;
    case 'crosshair':
      return <Crosshair className={className} style={style} />;
    case 'droplet':
      return <Droplet className={className} style={style} />;
    case 'scissors':
      return <Scissors className={className} style={style} />;
    case 'eye-off':
      return <EyeOff className={className} style={style} />;
    case 'coins':
      return <Coins className={className} style={style} />;
    case 'ban':
      return <Ban className={className} style={style} />;
    case 'skull':
      return <Skull className={className} style={style} />;
    case 'flask':
      return <FlaskConical className={className} style={style} />;
    case 'footprints':
      return <Footprints className={className} style={style} />;
    case 'target':
      return <Target className={className} style={style} />;
    case 'ghost':
      return <Ghost className={className} style={style} />;
    default:
      return <Sparkles className={className} style={style} />;
  }
}
