
import { GameState, Soldier, Position, Projectile, ProjectileType, VehicleType, VehicleState, Team, SoldierState, SquadType, Vehicle } from "../types";
import { PROJECTILE_SPEED, PROJECTILE_SPREAD, TANK_SHELL_SPEED, TANK_SHELL_RADIUS, COVER_BONUS, RESPAWN_TIME, CAPTURES_TO_WIN, CUAV_RADIUS, SNIPER_RANGE, SNIPER_FOV, FIELD_OF_VIEW, UAV_RADIUS, HELI_VIEW_RADIUS, JEEP_VISION_RANGE, JEEP_FOV, ATTACK_HELI_RANGE, DRONE_VIEW_RANGE, TANK_VISION_RANGE, SUPPRESSION_PER_SHOT, MAX_MINES_PER_TEAM, MORTAR_RADIUS, ROCKET_RADIUS, ROCKET_SPEED, CLIP_SIZE } from "../constants";

import { buildSpatialGrid, getNearbyEntities, distance, isInCone, findNearestValidPosition } from "./engine/utils";
import { hasLineOfSight } from "./engine/pathfinding";
import { updateVehicles } from "./engine/vehicles";
import { spawnExplosion, updateExplosions, updateMines, updateFlags } from "./engine/mechanics";
import { updateSoldierAI } from "./engine/soldiers";
import { updateSquadTactics } from "./engine/squads";
import { updateEnemyCommander } from "./engine/commander";
import { findSafeSpawn } from "./engine/maps";

export { createMap, findSafeSpawn, getVehicleSpawnPoint } from "./engine/maps";
export { findNearestValidPosition } from "./engine/utils";
export { spawnExplosion } from "./engine/mechanics";
export { findPath } from "./engine/pathfinding";

export const updateGame = (state: GameState): GameState => {
  if (state.winner) return state;
  const newState = { ...state, time: state.time + 1 };
  if (newState.time % 20 === 0) { newState.points += newState.config.passivePoints; newState.enemyPoints += newState.config.passivePoints; }

  // Shallow copy arrays to allow mutation of specific items without deep copying everything
  newState.soldiers = [...state.soldiers];
  newState.vehicles = [...state.vehicles];

  const spatialGrid = buildSpatialGrid(newState.soldiers, newState.map.width, newState.map.height);
  const soldierMap = new Map<string, Soldier>();
  newState.soldiers.forEach(s => soldierMap.set(s.id, s));

  // --- GLOBAL INTEL SYSTEM (THROTTLED) ---
  const UPDATE_INTEL_FREQUENCY = 15;
  if (newState.time % UPDATE_INTEL_FREQUENCY === 0) {
      const blueSpotsSet = new Set<string>();
      const orangeSpotsSet = new Set<string>();
      
      const key = (p: Position) => `${Math.round(p.x)},${Math.round(p.y)}`;
      
      newState.squads.forEach(s => {
          if (s.team === Team.BLUE) s.knownEnemies.forEach(p => blueSpotsSet.add(key(p)));
          else s.knownEnemies.forEach(p => orangeSpotsSet.add(key(p)));
      });

      const uniqueBlueSpots: Position[] = [];
      const uniqueOrangeSpots: Position[] = [];
      
      let count = 0;
      for (const k of blueSpotsSet) {
          if (count > 40) break;
          const [x,y] = k.split(',').map(Number);
          uniqueBlueSpots.push({x, y});
          count++;
      }
      
      count = 0;
      for (const k of orangeSpotsSet) {
          if (count > 40) break;
          const [x,y] = k.split(',').map(Number);
          uniqueOrangeSpots.push({x, y});
          count++;
      }

      newState.squads = newState.squads.map(s => ({
          ...s,
          knownEnemies: s.team === Team.BLUE ? uniqueBlueSpots : uniqueOrangeSpots
      }));
  }

  const enemyCmd = updateEnemyCommander(newState);
  newState.enemyPoints = enemyCmd.points;
  newState.vehicles = [...newState.vehicles, ...enemyCmd.vehicles];
  newState.radioLog = [...newState.radioLog, ...enemyCmd.radioLog].slice(-50);

  newState.squads = updateSquadTactics(newState.squads, newState.soldiers, newState.flags, newState.map, newState.time);

  const newProjectiles: Projectile[] = [];
  
  state.projectiles.forEach(p => {
    if (p.type === ProjectileType.MORTAR_SHELL && p.targetPos && p.startPos && p.duration) {
        p.progress = (p.progress || 0) + (1 / p.duration);
        if (p.progress >= 1) {
            newState.explosions.push(spawnExplosion(p.targetPos, MORTAR_RADIUS, p.damage, p.ownerTeam, 'MORTAR'));
        } else {
            const t = p.progress;
            const ease = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
            p.x = p.startPos.x + (p.targetPos.x - p.startPos.x) * ease;
            p.y = p.startPos.y + (p.targetPos.y - p.startPos.y) * ease;
            p.arcHeight = Math.sin(t * Math.PI) * 1.5; 
            newProjectiles.push(p);
        }
        return;
    }
    
    // ROCKETS (Simple flight, explode on wall/target)
    if (p.type === ProjectileType.ROCKET) {
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < 0 || p.x >= newState.map.width || p.y < 0 || p.y >= newState.map.height) {
            newState.explosions.push(spawnExplosion({x: p.x, y: p.y}, ROCKET_RADIUS, p.damage, p.ownerTeam, 'ROCKET'));
            return; 
        }

        const cell = state.map.grid[Math.floor(p.y)][Math.floor(p.x)];
        if (cell && (cell.isWall || cell.isVoid) && !cell.isBroken) {
             newState.explosions.push(spawnExplosion({x: p.x, y: p.y}, ROCKET_RADIUS, p.damage, p.ownerTeam, 'ROCKET'));
             return;
        }

        if (p.targetPos) {
            const dx = p.targetPos.x - p.x;
            const dy = p.targetPos.y - p.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            if (dist < ROCKET_SPEED) {
                newState.explosions.push(spawnExplosion(p.targetPos, ROCKET_RADIUS, p.damage, p.ownerTeam, 'ROCKET'));
                return;
            }
        }
        
        newProjectiles.push(p);
        return;
    }

    // BULLETS AND TANK SHELLS
    const steps = Math.ceil(p.type === ProjectileType.TANK_SHELL ? TANK_SHELL_SPEED : PROJECTILE_SPEED);
    const stepVx = p.vx / steps, stepVy = p.vy / steps;
    let px = p.x, py = p.y, hit = false;

    for(let i=0; i<steps; i++) {
        px += stepVx; py += stepVy;
        if (px < 0 || px >= newState.map.width || py < 0 || py >= newState.map.height) { 
            if (p.type === ProjectileType.TANK_SHELL) {
                 newState.explosions.push(spawnExplosion({x: px, y: py}, TANK_SHELL_RADIUS, p.damage, p.ownerTeam, 'TANK_SHELL'));
            }
            hit = true; break; 
        }
        const cell = state.map.grid[Math.floor(py)][Math.floor(px)];
        if (cell.isVoid) { hit = true; break; }
        if (cell.isWindow && !cell.isBroken) cell.isBroken = true; 
        if (cell?.isWall) { 
             if (p.type === ProjectileType.TANK_SHELL) {
                 newState.explosions.push(spawnExplosion({x: px, y: py}, TANK_SHELL_RADIUS, p.damage, p.ownerTeam, 'TANK_SHELL'));
             }
             hit = true; break; 
        }

        const nearby = getNearbyEntities({x: px, y: py}, spatialGrid, soldierMap);
        
        for (const s of nearby) {
          if (s.hp > 0 && s.team !== p.ownerTeam) {
            const hitDist = p.type === ProjectileType.TANK_SHELL ? 0.8 : 0.2 * 3; // SOLDIER_RADIUS * 3
            if (distance({x: px, y: py}, s.position) < hitDist) { 
              if (p.type === ProjectileType.TANK_SHELL) {
                  newState.explosions.push(spawnExplosion({x: px, y: py}, TANK_SHELL_RADIUS, p.damage, p.ownerTeam, 'TANK_SHELL'));
                  hit = true; break;
              } else {
                  const damageMult = cell.isCover ? COVER_BONUS : 1.0;
                  s.hp -= p.damage * damageMult;
                  if (s.hp <= 0) { 
                      s.state = SoldierState.DEAD; s.respawnTimer = RESPAWN_TIME; 
                      if (p.ownerTeam === Team.BLUE) newState.points += newState.config.pointsPerKill; 
                      else newState.enemyPoints += newState.config.pointsPerKill; 
                  }
                  hit = true; break;
              }
            }
          }
        }

        if (!hit && p.type === ProjectileType.BULLET) {
            for (const s of nearby) {
                if (s.hp > 0 && s.team !== p.ownerTeam) {
                     const dist = distance({x: px, y: py}, s.position);
                     if (dist < 1.5) s.suppression = Math.min(100, s.suppression + SUPPRESSION_PER_SHOT);
                }
            }
        }

        if (!hit) {
            for(const v of newState.vehicles) {
                if (v.team !== p.ownerTeam && v.hp > 0 && v.type !== VehicleType.MISSILE && v.type !== VehicleType.UAV && v.type !== VehicleType.CUAV && v.state !== VehicleState.WRECKED) {
                     if (v.type === VehicleType.DRONE && Math.abs(px - v.position.x) < 1.0 && Math.abs(py - v.position.y) < 1.0) { v.hp -= p.damage; hit = true; break; }
                     else if (Math.abs(px - v.position.x) < 2.0 && Math.abs(py - v.position.y) < 2.0) { 
                         if (p.type === ProjectileType.TANK_SHELL) {
                             newState.explosions.push(spawnExplosion({x: px, y: py}, TANK_SHELL_RADIUS, p.damage, p.ownerTeam, 'TANK_SHELL'));
                             hit = true; break;
                         } else {
                             v.hp -= p.damage; hit = true; break; 
                         }
                     }
                }
            }
        }
        if(hit) break;
    }
    if (!hit) newProjectiles.push({ ...p, x: px, y: py });
  });

  const vehicleUpdate = updateVehicles(newState.vehicles, newState.soldiers, newState.squads, newState.map, newState.explosions, newProjectiles);
  newState.vehicles = vehicleUpdate.vehicles;
  newState.explosions = [...newState.explosions, ...vehicleUpdate.newExplosions];
  if (vehicleUpdate.newSoldiers.length > 0) { newState.soldiers = [...newState.soldiers, ...vehicleUpdate.newSoldiers]; newState.squads = [...newState.squads, ...vehicleUpdate.newSquads]; }

  const expUpdate = updateExplosions(newState.explosions, newState.soldiers, newState.vehicles, newState.map);
  newState.explosions = expUpdate.explosions;

  const mineUpdate = updateMines(newState.mines, spatialGrid, soldierMap, newState.explosions);
  newState.mines = mineUpdate.activeMines;
  newState.explosions = [...newState.explosions, ...mineUpdate.newExplosions];

  const ctfUpdate = updateFlags(newState.flags, newState.soldiers, newState.spawnZones, newState.blueCaptures, newState.orangeCaptures);
  newState.flags = ctfUpdate.updatedFlags;
  newState.radioLog = [...newState.radioLog, ...ctfUpdate.events].slice(-50);
  if (ctfUpdate.scoreBlue > 0) newState.points += ctfUpdate.scoreBlue;
  if (ctfUpdate.scoreOrange > 0) newState.enemyPoints += ctfUpdate.scoreOrange;
  if (ctfUpdate.blueCaps > 0) { newState.blueCaptures += ctfUpdate.blueCaps; if (newState.blueCaptures >= CAPTURES_TO_WIN) newState.winner = Team.BLUE; }
  if (ctfUpdate.orangeCaps > 0) { newState.orangeCaptures += ctfUpdate.orangeCaps; if (newState.orangeCaptures >= CAPTURES_TO_WIN) newState.winner = Team.ORANGE; }

  newState.squads = newState.squads.filter(squad => newState.soldiers.some(s => s.squadId === squad.id && s.hp > 0));
  newState.soldiers = newState.soldiers.filter(s => newState.squads.some(sq => sq.id === s.squadId));

  const enemyCUAVs = newState.vehicles.filter(v => v.team === Team.ORANGE && v.type === VehicleType.CUAV && v.state === VehicleState.ACTION);
  const isJammed = (pos: Position, cuavs: Vehicle[]) => cuavs.some(c => distance(c.position, pos) < CUAV_RADIUS);

  if (newState.time % UPDATE_INTEL_FREQUENCY === 0) {
    newState.squads = newState.squads.map(squad => {
        const activeMembers = newState.soldiers.filter(s => s.squadId === squad.id && s.hp > 0);
        const newSpotted: Position[] = [];

        activeMembers.forEach(member => {
            const visionRange = member.type === SquadType.SNIPER ? SNIPER_RANGE : newState.config.visionRange;
            const fov = member.type === SquadType.SNIPER ? SNIPER_FOV : FIELD_OF_VIEW;
            
            getNearbyEntities(member.position, spatialGrid, soldierMap).forEach(enemy => {
                if (enemy.team !== squad.team && enemy.hp > 0) {
                    const d = distance(member.position, enemy.position);
                    if (d < visionRange) {
                        if (isInCone(member.position, enemy.position, member.facing, fov)) {
                            if(hasLineOfSight(member.position, enemy.position, newState.map)) {
                                newSpotted.push(enemy.position);
                                if (member.type === SquadType.SNIPER && Math.random() < 0.05) {
                                    newState.radioLog.push({ id: `snip-spot-${Date.now()}`, senderId: `SNIPER-${member.id.split('-')[1]}`, type: 'chatter', timestamp: Date.now(), content: `HVI Spotted at Sector ${Math.floor(enemy.position.x/10)}.` });
                                }
                            }
                        }
                    }
                }
            });
        });
        
        return { ...squad, knownEnemies: [...squad.knownEnemies, ...newSpotted] };
    });
  }

  const soldiersAfterUpdate: Soldier[] = [];
  newState.soldiers.forEach((soldier) => {
      if (soldier.team === Team.BLUE) soldier.isVisibleToPlayer = true;
      else {
          if (!newState.config.fogOfWar) soldier.isVisibleToPlayer = true;
          else {
              let visible = false;
              const nearby = getNearbyEntities(soldier.position, spatialGrid, soldierMap);
              for(const other of nearby) {
                  if (other.team === Team.BLUE && other.hp > 0) {
                       const vr = other.type === SquadType.SNIPER ? SNIPER_RANGE : newState.config.visionRange;
                       const vf = other.type === SquadType.SNIPER ? SNIPER_FOV : FIELD_OF_VIEW;
                       if (distance(soldier.position, other.position) < vr && isInCone(other.position, soldier.position, other.facing, vf) && hasLineOfSight(soldier.position, other.position, newState.map)) { visible = true; break; }
                  }
              }
              if(!visible) {
                 for(const v of newState.vehicles) {
                     if (v.team === Team.BLUE && v.state !== VehicleState.WRECKED) {
                         const d = distance(v.position, soldier.position);
                         if (d > 40) continue; 
                         if (v.type === VehicleType.UAV && v.state === VehicleState.ACTION && d < UAV_RADIUS && !isJammed(soldier.position, enemyCUAVs)) { visible = true; break; }
                         if (v.type === VehicleType.HELICOPTER && d < HELI_VIEW_RADIUS) { visible = true; break; }
                         if (v.type === VehicleType.JEEP && d < JEEP_VISION_RANGE && isInCone(v.position, soldier.position, v.rotation, JEEP_FOV) && hasLineOfSight(v.position, soldier.position, newState.map)) { visible = true; break; }
                         if (v.type === VehicleType.ATTACK_HELI && d < ATTACK_HELI_RANGE && isInCone(v.position, soldier.position, v.rotation, Math.PI/2)) { visible = true; break; }
                         if (v.type === VehicleType.DRONE && d < DRONE_VIEW_RANGE) { visible = true; break; }
                         if (v.type === VehicleType.TANK && d < TANK_VISION_RANGE) { visible = true; break; }
                     }
                 }
              }
              soldier.isVisibleToPlayer = visible;
          }
      }

      if (soldier.state === SoldierState.DEAD) {
        if (soldier.respawnTimer && soldier.respawnTimer > 0) soldier.respawnTimer--;
        else {
            const zone = newState.spawnZones.find(z => z.team === soldier.team);
            if (zone) {
                soldier.state = SoldierState.IDLE; soldier.hp = soldier.maxHp; soldier.position = findSafeSpawn(newState.map, zone.x + zone.w/2, zone.y + zone.h/2, 4);
                soldier.path = []; soldier.stateDuration = 0; soldier.lastPosition = { ...soldier.position }; soldier.lastPositionTime = newState.time;
                soldier.suppression = 0; soldier.reloading = false; soldier.clipAmmo = CLIP_SIZE;
            }
        }
        soldiersAfterUpdate.push(soldier); return;
      }

      const squad = newState.squads.find(s => s.id === soldier.squadId)!;
      const nearby = getNearbyEntities(soldier.position, spatialGrid, soldierMap);
      const { soldier: updatedSoldier, projectile, newMine } = updateSoldierAI(soldier, newState.map, nearby, squad, newState.flags, newState.spawnZones, newState.time, newState.config, newState.vehicles);
      soldiersAfterUpdate.push(updatedSoldier);
      if (projectile) newProjectiles.push(projectile);
      if (newMine && newState.mines.filter(m => m.team === newMine.team && m.active).length < MAX_MINES_PER_TEAM) newState.mines.push(newMine);
  });
  newState.soldiers = soldiersAfterUpdate;
  newState.projectiles = newProjectiles;
  
  return newState;
};
