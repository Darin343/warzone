export enum Team {
  BLUE = 'BLUE',
  ORANGE = 'ORANGE'
}

export enum SquadType {
  STRIKE = 'STRIKE',       // Standard Aggressive
  DEFENDER = 'DEFENDER',   // Patrols + Mines
  MORTAR = 'MORTAR',       // Long range indirect fire
  SNIPER = 'SNIPER'        // Long range vision, low FOV
}

export enum CommanderType {
  BALANCED = 'BALANCED',
  BLITZ = 'BLITZ',
  KAMIKAZE = 'KAMIKAZE',
  ARMOR = 'ARMOR',
  MODERN = 'MODERN',
  GUERILLA = 'GUERILLA',
  SKYNET = 'SKYNET'
}

export enum SoldierState {
  IDLE = 'IDLE',
  MOVING = 'MOVING',
  ATTACKING = 'ATTACKING',
  TAKING_COVER = 'TAKING_COVER',
  RETREATING = 'RETREATING',
  DEAD = 'DEAD'
}

export enum VehicleType {
  HELICOPTER = 'HELICOPTER', 
  ATTACK_HELI = 'ATTACK_HELI', 
  TANK = 'TANK',
  JEEP = 'JEEP', 
  UAV = 'UAV',
  MISSILE = 'MISSILE',
  CUAV = 'CUAV',
  DRONE = 'DRONE'
}

export enum VehicleState {
  INBOUND = 'INBOUND',
  ACTION = 'ACTION', 
  OUTBOUND = 'OUTBOUND',
  WRECKED = 'WRECKED'
}

export type AbilityType = 'NONE' | 'UAV' | 'CUAV' | 'REINFORCE' | 'MISSILE' | 'JEEP' | 'ATTACK_HELI' | 'DRONE' | 'TANK';

export interface Position {
  x: number;
  y: number;
}

export interface Vehicle {
  id: string;
  type: VehicleType;
  team: Team;
  position: Position;
  rotation: number; 
  targetPos: Position; 
  path?: Position[]; 
  state: VehicleState;
  stateTimer: number;
  payload?: any; 
  maxHp: number;
  hp: number;
  lastPosition?: Position; 
  stuckTime?: number;
  // Attack Heli / Tank Specifics
  attackCooldown?: number;      
  // Tank Specifics
  turretRotation?: number;
  secondaryCooldown?: number; // For Tank HMG
}

export interface Explosion {
  id: string;
  position: Position;
  radius: number;
  maxRadius: number;
  damage: number;
  age: number; 
  maxAge: number;
  team: Team; 
  source?: string; // Tracks what caused the explosion for damage modifiers (e.g. 'MISSILE', 'DRONE')
}

export interface RadioMessage {
  id: string;
  senderId: string;
  content: string;
  timestamp: number;
  type: 'chatter' | 'alert' | 'command';
}

export enum ProjectileType {
  BULLET = 'BULLET',
  MORTAR_SHELL = 'MORTAR_SHELL',
  ROCKET = 'ROCKET',
  TANK_SHELL = 'TANK_SHELL'
}

export interface Projectile {
  id: string;
  type: ProjectileType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerTeam: Team;
  damage: number;
  targetPos?: Position; // For Mortars (to know when to explode)
  startPos?: Position;  // For parabolic arc calc
  progress?: number;    // 0.0 to 1.0
  duration?: number;    // Total frames to target
  arcHeight?: number;   // Visual only (scale factor)
}

export interface Mine {
  id: string;
  team: Team;
  position: Position;
  active: boolean;
}

export interface GridCell {
  x: number;
  y: number;
  isWall: boolean;
  isWindow: boolean;
  isCover: boolean;
  isBroken: boolean;
  isCrater: boolean;
  isVehicleWreck?: boolean;
  isVoid?: boolean; // New property for organic map borders
  isRoad?: boolean; // New property for organic map roads
  cost: number;
}

export interface GameMap {
  width: number;
  height: number;
  grid: GridCell[][];
}

export interface Soldier {
  id: string;
  team: Team;
  squadId: string;
  position: Position;
  hp: number;
  maxHp: number;
  state: SoldierState;
  stateDuration: number;
  type: SquadType; // Individual soldier inherits squad type
  path: Position[];
  targetId: string | null;
  facing: number;
  lastShotTime: number;
  specialCooldown: number; // For Mines/Mortars
  ammo: number;
  stuckFrameCount: number;
  respawnTimer: number;
  lastPosition: Position;
  lastPositionTime: number;
  isVisibleToPlayer: boolean;
  // New Combat Mechanics
  suppression: number; // 0-100. High suppression reduces accuracy and speed.
  reloading: boolean;
  reloadTimer: number;
  clipAmmo: number; // Current rounds in magazine
  muzzleFlashTime: number;
}

export interface Squad {
  id: string;
  team: Team;
  type: SquadType;
  memberIds: string[];
  knownEnemies: Position[];
  orders: Position | null;
  patrolTarget: Position | null; 
  color: string;
  lastBackupRequestTime: number;
}

export interface Flag {
  id: string;
  team: Team;
  position: Position;
  homePosition: Position;
  isHome: boolean;
  isDropped: boolean;
  carrierId: string | null;
}

export interface SpawnZone {
  team: Team;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GameConfig {
  width: number;
  height: number;
  visionRange: number;
  pointsPerKill: number;
  passivePoints: number;
  aiTickRate: number;
  fogOfWar: boolean;
  commanderType: CommanderType;
  unlimitedPoints: boolean;
}

export interface GameSettings {
  mapType: number;
  mapSize: string;
  difficulty: string;
  blueStartingPoints: number;
  orangeStartingPoints: number;
  unlimitedPoints: boolean;
  blueSquads: number;
  orangeSquads: number;
  squadSize: number;
  fogOfWar: boolean;
  enemyCommander: CommanderType;
}

export interface GameState {
  config: GameConfig;
  map: GameMap;
  soldiers: Soldier[];
  squads: Squad[];
  projectiles: Projectile[];
  vehicles: Vehicle[];
  explosions: Explosion[];
  mines: Mine[];
  spawnZones: SpawnZone[];
  flags: Flag[];
  radioLog: RadioMessage[];
  time: number;
  points: number;
  enemyPoints: number;
  blueCaptures: number;
  orangeCaptures: number;
  winner: Team | null;
}