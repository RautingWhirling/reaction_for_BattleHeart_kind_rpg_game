export interface Vec2 {
  x: number;
  z: number;
}

export type TelegraphShape = 'circle' | 'cone';

export interface TelegraphState {
  id: string;
  owner: 'enemy' | 'player';
  sourceId: string;
  shape: TelegraphShape;
  pos: Vec2;
  yaw: number;
  radius: number;
  coneAngle: number;
  elapsed: number;
  duration: number;
  damage: number;
  damageType: 'physical' | 'magic' | 'true';
  stunDuration?: number;
  color: number;
  label?: string;
}

export interface WorldEvent {
  type: 'vfx';
  pos?: Vec2;
  vfxKind?:
    | 'slash'
    | 'fire_explosion'
    | 'frost_nova'
    | 'arcane_blink'
    | 'whirlwind'
    | 'shadow_poof'
    | 'shield_burst'
    | 'boss_slam'
    | 'level_up'
    | 'crate_break'
    | 'heal_pulse'
    | 'hit_spark';
  radius?: number;
  yaw?: number;
  color?: number;
}
