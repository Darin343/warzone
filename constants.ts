
export const CELL_SIZE = 20;
export const MAP_WIDTH = 120; 
export const MAP_HEIGHT = 90; 
export const TICK_RATE = 60; 
export const MOVEMENT_SPEED = 0.25; 
export const FIRE_RATE = 800; 
export const VISION_RANGE = 25; // Standard Vision
export const ATTACK_RANGE = 25; 
export const COVER_BONUS = 0.4; 
export const DAMAGE = 55; 
export const CHATTER_CHANCE = 0.015; 
export const RESPAWN_TIME = 300; 
export const POINTS_PER_KILL = 10; 
export const PASSIVE_POINTS_TICK = 1.0; 

// Performance Caps
export const MAX_MINES_PER_TEAM = 40;

// Combat Mechanics
export const CLIP_SIZE = 20;
export const RELOAD_TIME = 120; // 2 seconds at 60fps
export const SUPPRESSION_DECAY = 0.5; // Suppression lost per tick
export const SUPPRESSION_PER_SHOT = 15; // Suppression gained per near-miss
export const ACCURACY_PENALTY_MOVING = 0.15; // Spread added when moving
export const ACCURACY_PENALTY_SUPPRESSED = 0.25; // Spread added when suppressed
export const MOVEMENT_PENALTY_SUPPRESSED = 0.5; // Speed multiplier when suppressed

// Combat Logic
export const ENGAGEMENT_RANGE_OVERRIDE = 10; 
export const FIELD_OF_VIEW = (120 * Math.PI) / 180; 

// Squad Specifics
export const SNIPER_RANGE = 60;
export const SNIPER_FOV = (20 * Math.PI) / 180; // Very narrow
export const SNIPER_DAMAGE = 200; // One shot kill mostly
export const SNIPER_FIRE_RATE = 2000;

export const MORTAR_RANGE_MIN = 25;
export const MORTAR_RANGE_MAX = 85; // Increased range
export const MORTAR_COOLDOWN = 300; // 5 seconds
export const MORTAR_DAMAGE = 120;
export const MORTAR_RADIUS = 4;
export const MORTAR_SPEED = 0.6; // Slower than bullets

export const MINE_COOLDOWN = 600; // 10 seconds
export const MINE_DAMAGE = 250;
export const MINE_TRIGGER_RADIUS = 1.2;

// Projectile Physics
export const PROJECTILE_SPEED = 2.5; 
export const PROJECTILE_SPREAD = 0.12; 
export const PROJECTILE_RADIUS = 0.2;
export const SOLDIER_RADIUS = 0.2; 

// Steering
export const SEPARATION_RADIUS = 1.0;
export const SEPARATION_FORCE = 0.15; 
export const ARRIVAL_THRESHOLD = 8.0; // Distance for full squad to be considered "Arrived"

// Commander Abilities
export const CP_START = 50;
export const COST_DRONE = 10;
export const COST_UAV = 25; 
export const COST_CUAV = 50; 
export const COST_REINFORCE = 75;
export const COST_JEEP = 50; 
export const COST_TANK = 150;
export const COST_MISSILE = 100;
export const COST_ATTACK_HELI = 200;

export const UAV_DURATION = 900; 
export const UAV_RADIUS = 35; 
export const UAV_ORBIT_RADIUS = 15; 
export const MAX_AERIAL_VEHICLES = 10; 

export const CUAV_DURATION = 900; 
export const CUAV_RADIUS = 20; 

export const MISSILE_DAMAGE = 1200; // High damage to ensure it hurts tanks
export const MISSILE_RADIUS = 6; 
export const MISSILE_SPEED = 3.5; 
export const HELI_SPEED = 0.8; 
export const JEEP_SPEED = 0.55; 
export const HELI_VIEW_RADIUS = 12;

export const JEEP_VISION_RANGE = 18;
export const JEEP_FOV = (90 * Math.PI) / 180;
export const VEHICLE_STUCK_LIMIT = 180; 

// Drone
export const DRONE_SPEED = 0.7;
export const DRONE_HP = 35;
export const DRONE_VIEW_RANGE = 15;
export const DRONE_EXPLOSION_RADIUS = 2.5;
export const DRONE_DAMAGE = 110;

// Tank
export const TANK_HP = 6000; // Reduced from 12500
export const TANK_SPEED = 0.2;
export const TANK_ROTATION_SPEED = 0.04;
export const TANK_TURRET_SPEED = 0.08; 
export const TANK_VISION_RANGE = 30;
export const TANK_SHELL_DAMAGE = 250;
export const TANK_SHELL_RADIUS = 2.5;
export const TANK_SHELL_SPEED = 3.0;
export const TANK_RELOAD_TIME = 150; 
export const TANK_HMG_DAMAGE = 30;
export const TANK_HMG_COOLDOWN = 2; // Faster fire rate (was 8)
export const TANK_HMG_RANGE = 18;

// Attack Heli
export const ATTACK_HELI_HP = 1200; // Significantly increased from 450 to make it a glass cannon that isn't too glass
export const ATTACK_HELI_SPEED = 0.9;
export const ATTACK_HELI_DURATION = 1800; // 30 seconds
export const ATTACK_HELI_RANGE = 35;
export const ROCKET_DAMAGE = 350; // Buffed from 90 to 350 to hurt Tanks
export const ROCKET_RADIUS = 3.5;
export const ROCKET_SPEED = 1.8;
export const ROCKET_COOLDOWN = 20; // Fast fire rate

// Enemy AI
export const ENEMY_CMD_TICK_RATE = 30; // Faster thinking (was 60)

// CTF Constants
export const FLAG_RADIUS = 1.0;
export const SCORE_CAPTURE = 100;
export const SCORE_RETURN = 25;
export const SCORE_PICKUP = 10;
export const CAPTURES_TO_WIN = 1; // Sudden Death Mode

export const GRID_SIZE = 10;

// Squad Sizing - Used in App.tsx spawn logic
export const SQUAD_SIZE_DEFENDER = 10;
export const SQUAD_SIZE_MORTAR = 2;
export const SQUAD_SIZE_DEFAULT = 6;

export const PRESETS = {
  [1]: "Urban Sector",
  [2]: "Forward Operating Base",
  [3]: "Siege Fortress",
  [4]: "Rural Village",
  [5]: "Underground Bunker",
  [6]: "Canyon Run",
  [7]: "Industrial Park",
  [8]: "Container Yard",
  [9]: "River Bridge",
  [10]: "The Summit",
  [11]: "Metro Sprawl",
  [12]: "Old Quarter",
  [13]: "Corporate District",
  [14]: "Sahel"
};

export const COMMANDER_PRESETS = {
  BALANCED: "Balanced: Mixed unit tactics.",
  BLITZ: "Blitz: High speed Jeeps and Helos.",
  KAMIKAZE: "Kamikaze: Waves of disposable infantry.",
  ARMOR: "Armor: Heavy Tank and Gunship focus.",
  MODERN: "Modern: Drone swarms and tactical missiles.",
  GUERILLA: "Guerilla: Cheap harassers and jamming.",
  SKYNET: "SkyNet: Air superiority doctrine."
};
