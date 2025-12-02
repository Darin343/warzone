
import { Vehicle, Soldier, Squad, GameMap, Explosion, Projectile, Team, VehicleType, VehicleState, Position, SquadType, ProjectileType, SoldierState } from "../../types";
import { distance, lerpAngle, isInCone, findNearestValidPosition } from "./utils";
import { ATTACK_HELI_RANGE, MISSILE_SPEED, MISSILE_RADIUS, MISSILE_DAMAGE, CUAV_RADIUS, DRONE_VIEW_RANGE, DRONE_SPEED, DRONE_EXPLOSION_RADIUS, DRONE_DAMAGE, TANK_SPEED, JEEP_SPEED, VEHICLE_STUCK_LIMIT, TANK_ROTATION_SPEED, TANK_VISION_RANGE, TANK_TURRET_SPEED, TANK_RELOAD_TIME, TANK_SHELL_SPEED, TANK_SHELL_DAMAGE, TANK_HMG_RANGE, TANK_HMG_COOLDOWN, PROJECTILE_SPEED, TANK_HMG_DAMAGE, CLIP_SIZE, ATTACK_HELI_SPEED, ROCKET_COOLDOWN, ROCKET_SPEED, ROCKET_DAMAGE, HELI_SPEED, UAV_ORBIT_RADIUS } from "../../constants";
import { findPath, checkCircleCollision } from "./pathfinding";
import { spawnExplosion } from "./mechanics";
import { findSafeSpawn } from "./maps";
import { calculateHeliStrikePath, SQUAD_NAMES } from "./vehicleUtils";

export const updateVehicles = (vehicles: Vehicle[], soldiers: Soldier[], squads: Squad[], map: GameMap, explosions: Explosion[], newProjectiles: Projectile[]): { vehicles: Vehicle[], newSoldiers: Soldier[], newSquads: Squad[], newExplosions: Explosion[] } => {
    const activeVehicles: Vehicle[] = [];
    const newSoldiers: Soldier[] = [];
    const newSquads: Squad[] = [];
    const newExplosions: Explosion[] = [];

    vehicles.forEach(v => {
        let keep = true;
        if (v.state === VehicleState.WRECKED) { activeVehicles.push(v); return; }

        if (v.type === VehicleType.MISSILE) {
            const dx = v.targetPos.x - v.position.x;
            const dy = v.targetPos.y - v.position.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            const angle = Math.atan2(dy, dx);
            v.rotation = angle;
            v.position.x += Math.cos(angle) * MISSILE_SPEED;
            v.position.y += Math.sin(angle) * MISSILE_SPEED;
            if (dist < 2.0) { keep = false; newExplosions.push(spawnExplosion(v.position, MISSILE_RADIUS, MISSILE_DAMAGE, v.team, 'MISSILE')); }
        }
        else if (v.type === VehicleType.DRONE) {
            // Drone Logic
            // Check for CUAV jamming
            const enemyCUAVs = vehicles.filter(c => c.team !== v.team && c.type === VehicleType.CUAV && c.state === VehicleState.ACTION);
            const jammed = enemyCUAVs.some(c => distance(v.position, c.position) < CUAV_RADIUS);
            
            if (jammed) {
                 v.state = VehicleState.WRECKED;
                 v.hp = 0;
                 activeVehicles.push(v); // Keep as wreck
                 return; // Exit without explosion
            }

            let targetPos = v.targetPos;
            let dive = false;
            const nearbyEnemies = soldiers.filter(s => s.team !== v.team && s.hp > 0 && distance(v.position, s.position) < DRONE_VIEW_RANGE);
            const nearbyEnemyVehicles = vehicles.filter(veh => veh.team !== v.team && veh.hp > 0 && veh.state !== VehicleState.WRECKED && veh.type !== VehicleType.UAV && veh.type !== VehicleType.CUAV && distance(v.position, veh.position) < DRONE_VIEW_RANGE);
            
            if (nearbyEnemies.length > 0 || nearbyEnemyVehicles.length > 0) {
                let closestEnemyDist = 9999;
                let closestEnemyPos = targetPos;
                nearbyEnemies.forEach(s => {
                    const d = distance(v.position, s.position);
                    if (d < closestEnemyDist) { closestEnemyDist = d; closestEnemyPos = s.position; }
                });
                nearbyEnemyVehicles.forEach(veh => {
                    const d = distance(v.position, veh.position);
                    if (d < closestEnemyDist) { closestEnemyDist = d; closestEnemyPos = veh.position; }
                });
                targetPos = closestEnemyPos;
                dive = true;
            }

            const dx = targetPos.x - v.position.x;
            const dy = targetPos.y - v.position.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            const desiredAngle = Math.atan2(dy, dx);
            v.rotation = lerpAngle(v.rotation, desiredAngle, 0.2);
            const speed = dive ? DRONE_SPEED * 1.5 : DRONE_SPEED;
            v.position.x += Math.cos(v.rotation) * speed;
            v.position.y += Math.sin(v.rotation) * speed;

            if (dist < 1.0) {
                keep = false;
                newExplosions.push(spawnExplosion(v.position, DRONE_EXPLOSION_RADIUS, DRONE_DAMAGE, v.team, 'DRONE'));
            }
        }
        else if (v.type === VehicleType.JEEP || v.type === VehicleType.TANK) {
            const isTank = v.type === VehicleType.TANK;
            let arrived = false;
            if (!isTank && v.hp < v.maxHp) arrived = true;
            
            if (!v.lastPosition) v.lastPosition = { ...v.position };
            const distMoved = distance(v.position, v.lastPosition);
            if (distMoved < 0.05 && distance(v.position, v.targetPos) > 4.0) v.stuckTime = (v.stuckTime || 0) + 1; else v.stuckTime = 0;
            v.lastPosition = { ...v.position };
            if ((v.stuckTime || 0) > VEHICLE_STUCK_LIMIT) arrived = true;

            const speed = isTank ? TANK_SPEED : JEEP_SPEED;
            const turnSpeed = isTank ? TANK_ROTATION_SPEED : 0.15;

            // Tank "Prowl" Logic in ACTION state
            if (isTank && v.state === VehicleState.ACTION) {
                 if ((!v.path || v.path.length === 0) || (Math.random() < 0.02)) {
                    // Find nearest enemy to hunt
                    let nearestDist = 9999;
                    let huntTarget: Position | null = null;
                    const enemies = soldiers.filter(s => s.team !== v.team && s.hp > 0);
                    enemies.forEach(s => {
                        const d = distance(v.position, s.position);
                        if (d < nearestDist) { nearestDist = d; huntTarget = s.position; }
                    });
                    if (!huntTarget) {
                        const enemyVehs = vehicles.filter(veh => veh.team !== v.team && veh.hp > 0 && veh.state !== VehicleState.WRECKED);
                        enemyVehs.forEach(veh => {
                            const d = distance(v.position, veh.position);
                            if (d < nearestDist) { nearestDist = d; huntTarget = veh.position; }
                        });
                    }

                    if (huntTarget) {
                         v.targetPos = huntTarget;
                         // Force recalc
                         v.path = [];
                    }
                }
            }

            const distToTarget = distance(v.position, v.targetPos);
            // Arrival Logic
            if (v.state === VehicleState.INBOUND && distToTarget < 3.0) {
                 if (isTank) v.state = VehicleState.ACTION;
                 else arrived = true;
            }

            const shouldMove = !arrived && (v.state === VehicleState.INBOUND || (isTank && v.state === VehicleState.ACTION && distToTarget > 5.0));
            
            if (shouldMove) {
                if (!v.path || v.path.length === 0) {
                    v.path = findPath({ x: Math.floor(v.position.x), y: Math.floor(v.position.y) }, { x: Math.floor(v.targetPos.x), y: Math.floor(v.targetPos.y) }, map, true, isTank);
                }
                let targetX = v.targetPos.x, targetY = v.targetPos.y;
                if (v.path && v.path.length > 0) {
                    if (distance(v.position, {x: v.path[0].x + 0.5, y: v.path[0].y + 0.5}) < 1.5) v.path.shift();
                    if (v.path.length > 0) { targetX = v.path[0].x + 0.5; targetY = v.path[0].y + 0.5; }
                }
                const dx = targetX - v.position.x, dy = targetY - v.position.y;
                const targetAngle = Math.atan2(dy, dx);
                
                let angleDiff = targetAngle - v.rotation;
                while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
                while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
                
                v.rotation += Math.sign(angleDiff) * Math.min(Math.abs(angleDiff), turnSpeed);

                let currentSpeed = speed;
                if (isTank && Math.abs(angleDiff) > 0.5) currentSpeed = 0; // Pivot turn if > ~30 degrees off

                const vx = Math.cos(v.rotation) * currentSpeed;
                const vy = Math.sin(v.rotation) * currentSpeed;
                const nextX = v.position.x + vx, nextY = v.position.y + vy;

                // Collision Logic
                if (isTank) {
                    const rad = 0.5; // Collision radius
                    const minX = Math.floor(nextX - rad);
                    const maxX = Math.floor(nextX + rad);
                    const minY = Math.floor(nextY - rad);
                    const maxY = Math.floor(nextY + rad);
                    
                    let blocked = false;
                    for (let cy = minY; cy <= maxY; cy++) {
                       for (let cx = minX; cx <= maxX; cx++) {
                           if (cx < 0 || cx >= map.width || cy < 0 || cy >= map.height) { blocked = true; continue; }
                           const c = map.grid[cy][cx];
                           if (c.isVoid) { blocked = true; continue; }

                           if (c.isWall || c.isCover || (c.isWindow && !c.isBroken)) {
                               c.isWall = false; c.isCover = false; c.isBroken = true; c.isWindow = false; c.cost = 1;
                           }
                       }
                    }
                    if (!blocked) {
                        v.position.x = nextX;
                        v.position.y = nextY;
                    }
                } else {
                    const checkCollision = (cx: number, cy: number) => {
                        return checkCircleCollision({x: cx, y: cy}, 0.35, map);
                    };

                    if (!checkCollision(nextX, nextY)) { v.position.x = nextX; v.position.y = nextY; }
                    else if (!checkCollision(nextX, v.position.y)) v.position.x = nextX;
                    else if (!checkCollision(v.position.x, nextY)) v.position.y = nextY;
                    else v.path = [];
                }
            }
            
            // Tank Combat Logic
            if (isTank) {
                 if (v.turretRotation === undefined) v.turretRotation = v.rotation;
                 if (v.attackCooldown === undefined) v.attackCooldown = 0;
                 if (v.secondaryCooldown === undefined) v.secondaryCooldown = 0;
                 if (v.attackCooldown > 0) v.attackCooldown--;
                 if (v.secondaryCooldown > 0) v.secondaryCooldown--;

                 let mainTarget: Position | null = null;
                 const enemyVehicles = vehicles.filter(veh => veh.team !== v.team && veh.hp > 0 && veh.state !== VehicleState.WRECKED && veh.type !== VehicleType.DRONE && veh.type !== VehicleType.UAV && veh.type !== VehicleType.CUAV);
                 let nearestVehicleDist = 9999;
                 
                 enemyVehicles.forEach(veh => {
                     const d = distance(v.position, veh.position);
                     if (d < TANK_VISION_RANGE && d < nearestVehicleDist) { nearestVehicleDist = d; mainTarget = veh.position; }
                 });

                 if (!mainTarget) {
                     const knownEnemies = squads.filter(s => s.team === v.team).flatMap(s => s.knownEnemies);
                     let nearestKnown = 9999;
                     let knownTarget: Position | null = null;
                     knownEnemies.forEach(pos => {
                          const d = distance(v.position, pos);
                          if (d < TANK_VISION_RANGE * 1.5 && d < nearestKnown) { nearestKnown = d; knownTarget = pos; }
                     });
                     
                     if (knownTarget) mainTarget = knownTarget;
                     else {
                         const visibleEnemies = soldiers.filter(s => s.team !== v.team && s.hp > 0 && distance(v.position, s.position) < TANK_VISION_RANGE);
                         if (visibleEnemies.length > 0) {
                              let nearestDist = 9999;
                              visibleEnemies.forEach(s => {
                                  const d = distance(v.position, s.position);
                                  if (d < nearestDist) { nearestDist = d; mainTarget = s.position; }
                              });
                         }
                     }
                 }

                 if (mainTarget) {
                      const dx = mainTarget.x - v.position.x;
                      const dy = mainTarget.y - v.position.y;
                      const angle = Math.atan2(dy, dx);
                      v.turretRotation = lerpAngle(v.turretRotation!, angle, TANK_TURRET_SPEED);

                      if (v.attackCooldown <= 0) {
                          let diff = angle - v.turretRotation!;
                          while (diff > Math.PI) diff -= Math.PI * 2;
                          while (diff < -Math.PI) diff += Math.PI * 2;
                          
                          if (Math.abs(diff) < 0.5) { 
                              v.attackCooldown = TANK_RELOAD_TIME;
                              const muzzleX = v.position.x + Math.cos(v.turretRotation!) * 1.2; 
                              const muzzleY = v.position.y + Math.sin(v.turretRotation!) * 1.2;
                              newProjectiles.push({
                                  id: `shell-${v.id}-${Date.now()}`, type: ProjectileType.TANK_SHELL,
                                  x: muzzleX, y: muzzleY,
                                  vx: Math.cos(v.turretRotation!) * TANK_SHELL_SPEED, vy: Math.sin(v.turretRotation!) * TANK_SHELL_SPEED,
                                  ownerTeam: v.team, damage: TANK_SHELL_DAMAGE
                              });
                          }
                      }
                 } else {
                     v.turretRotation = lerpAngle(v.turretRotation!, v.rotation, 0.05);
                 }

                 // 2. HMG (Soldiers > Air)
                 if (v.secondaryCooldown <= 0) {
                     const enemies = soldiers.filter(s => s.team !== v.team && s.hp > 0 && distance(v.position, s.position) < TANK_HMG_RANGE);
                     const airTargets = vehicles.filter(veh => veh.team !== v.team && (veh.type === VehicleType.HELICOPTER || veh.type === VehicleType.ATTACK_HELI || veh.type === VehicleType.DRONE) && veh.hp > 0 && distance(v.position, veh.position) < TANK_HMG_RANGE);
                     
                     let hmgTarget: Position | null = null;
                     if (enemies.length > 0) hmgTarget = enemies[0].position; 
                     else if (airTargets.length > 0) hmgTarget = airTargets[0].position;

                     if (hmgTarget) {
                         v.secondaryCooldown = TANK_HMG_COOLDOWN;
                         const dx = hmgTarget.x - v.position.x;
                         const dy = hmgTarget.y - v.position.y;
                         const angle = Math.atan2(dy, dx) + (Math.random()-0.5)*0.1;
                         newProjectiles.push({
                             id: `hmg-${v.id}-${Date.now()}`, type: ProjectileType.BULLET,
                             x: v.position.x, y: v.position.y,
                             vx: Math.cos(angle) * PROJECTILE_SPEED, vy: Math.sin(angle) * PROJECTILE_SPEED,
                             ownerTeam: v.team, damage: TANK_HMG_DAMAGE
                         });
                     }
                 }
            }

            if (arrived && !isTank) {
                if (v.payload && v.payload.type === 'SQUAD') {
                    const name = SQUAD_NAMES[Math.floor(Math.random() * SQUAD_NAMES.length)] + "-M" + Math.floor(Math.random()*10);
                    const squadId = `Mobile ${name}`;
                    const soldierIds: string[] = [];
                    for(let i=0; i<v.payload.count; i++) {
                        const sid = `${squadId}-${i}`;
                        soldierIds.push(sid);
                        newSoldiers.push({
                            id: sid, team: v.team, squadId: squadId, position: findSafeSpawn(map, v.position.x, v.position.y, 2),
                            hp: 100, maxHp: 100, state: SoldierState.IDLE, stateDuration: 0, type: SquadType.STRIKE,
                            path: [], targetId: null, facing: Math.random() * 6.28, lastShotTime: 0, ammo: 30, stuckFrameCount: 0, respawnTimer: 0, lastPosition: {x:0, y:0}, lastPositionTime: Date.now(), isVisibleToPlayer: true, specialCooldown: 0, suppression: 0, reloading: false, reloadTimer: 0, clipAmmo: CLIP_SIZE, muzzleFlashTime: 0
                        });
                    }
                    newSquads.push({
                        id: squadId, team: v.team, type: SquadType.STRIKE, memberIds: soldierIds, knownEnemies: [], orders: null, patrolTarget: null, color: v.team === Team.BLUE ? '#3b82f6' : '#f97316', lastBackupRequestTime: 0
                    });
                }
                const gx = Math.floor(v.position.x), gy = Math.floor(v.position.y);
                if (gx >= 0 && gx < map.width && gy >= 0 && gy < map.height) { map.grid[gy][gx].isCover = true; map.grid[gy][gx].isWall = false; map.grid[gy][gx].isVehicleWreck = true; map.grid[gy][gx].cost = 5; }
                v.state = VehicleState.WRECKED; v.hp = 0;
            }
        }
        else if (v.type === VehicleType.ATTACK_HELI) {
             v.stateTimer--;
             if (v.stateTimer <= 0) { v.state = VehicleState.OUTBOUND; v.targetPos = { x: -50, y: map.height / 2 }; }

             let targetMove = v.targetPos;
             
             if (v.state === VehicleState.ACTION) {
                 if (!v.path || v.path.length === 0 || distance(v.position, v.path[0]) < 5.0) {
                     v.path = calculateHeliStrikePath(v, squads, soldiers, vehicles);
                 }
                 if (v.path.length > 0) targetMove = v.path[0];

                 if (v.attackCooldown && v.attackCooldown > 0) v.attackCooldown--;
                 else {
                     // Check for tanks FIRST
                     const visibleTanks = vehicles.filter(veh => veh.team !== v.team && veh.type === VehicleType.TANK && veh.hp > 0 && distance(v.position, veh.position) < ATTACK_HELI_RANGE);
                     const knownEnemies = squads.filter(s => s.team === v.team).flatMap(s => s.knownEnemies);
                     const visibleEnemies = soldiers.filter(s => s.team !== v.team && s.hp > 0 && distance(v.position, s.position) < ATTACK_HELI_RANGE).map(s => s.position);
                     
                     // Prioritize tanks
                     let targetPos: Position | null = null;
                     if (visibleTanks.length > 0) {
                          for(const tank of visibleTanks) {
                             if (isInCone(v.position, tank.position, v.rotation, (Math.PI / 2))) {
                                 targetPos = tank.position;
                                 break;
                             }
                         }
                     }

                     if (!targetPos) {
                        const allPotential = [...knownEnemies, ...visibleEnemies];
                        for(const pos of allPotential) {
                             if (isInCone(v.position, pos, v.rotation, (Math.PI / 2))) {
                                 targetPos = pos;
                                 break;
                             }
                         }
                     }

                     if (targetPos) {
                          v.attackCooldown = ROCKET_COOLDOWN;
                          const dx = targetPos.x - v.position.x;
                          const dy = targetPos.y - v.position.y;
                          const angleToTarget = Math.atan2(dy, dx);
                          const spread = (Math.random() - 0.5) * 0.1;
                          const finalAngle = angleToTarget + spread; 
                          newProjectiles.push({
                              id: `rocket-${v.id}-${Date.now()}`, type: ProjectileType.ROCKET,
                              x: v.position.x, y: v.position.y,
                              vx: Math.cos(finalAngle) * ROCKET_SPEED, vy: Math.sin(finalAngle) * ROCKET_SPEED,
                              ownerTeam: v.team, damage: ROCKET_DAMAGE,
                              targetPos: { ...targetPos } 
                          });
                     }
                 }
             } else if (v.state === VehicleState.INBOUND && distance(v.position, v.targetPos) < 5.0) {
                 v.state = VehicleState.ACTION;
             }

             const dx = targetMove.x - v.position.x;
             const dy = targetMove.y - v.position.y;
             const desiredAngle = Math.atan2(dy, dx);
             v.rotation = lerpAngle(v.rotation, desiredAngle, 0.05);
             v.position.x += Math.cos(v.rotation) * ATTACK_HELI_SPEED;
             v.position.y += Math.sin(v.rotation) * ATTACK_HELI_SPEED;

             if (v.state === VehicleState.OUTBOUND && distance(v.position, v.targetPos) < 10) keep = false;
        }
        else if (v.type === VehicleType.HELICOPTER || v.type === VehicleType.UAV || v.type === VehicleType.CUAV) {
             if (v.type === VehicleType.UAV || v.type === VehicleType.CUAV) {
                v.rotation += 0.02; v.position.x = v.targetPos.x + Math.cos(v.rotation) * UAV_ORBIT_RADIUS; v.position.y = v.targetPos.y + Math.sin(v.rotation) * UAV_ORBIT_RADIUS;
                v.stateTimer--; if (v.stateTimer <= 0) keep = false;
            } else {
                const dist = distance(v.position, v.targetPos);
                if (v.state === VehicleState.INBOUND) {
                    v.rotation = Math.atan2(v.targetPos.y - v.position.y, v.targetPos.x - v.position.x);
                    v.position.x += Math.cos(v.rotation) * HELI_SPEED; v.position.y += Math.sin(v.rotation) * HELI_SPEED;
                    if (dist < 2) { v.state = VehicleState.ACTION; v.stateTimer = 30; }
                } else if (v.state === VehicleState.ACTION) {
                    v.stateTimer--;
                    if (v.stateTimer <= 0) {
                        if (v.payload && v.payload.type === 'SQUAD') {
                            const name = SQUAD_NAMES[Math.floor(Math.random() * SQUAD_NAMES.length)] + "-" + Math.floor(Math.random()*10);
                            const squadId = `Reinforce ${name}`;
                            const soldierIds: string[] = [];
                            const dropPos = findNearestValidPosition(v.position, map);
                            for(let i=0; i<v.payload.count; i++) {
                                const sid = `${squadId}-${i}`;
                                soldierIds.push(sid);
                                newSoldiers.push({
                                    id: sid, team: v.team, squadId: squadId, position: findSafeSpawn(map, dropPos.x, dropPos.y, 2),
                                    hp: 100, maxHp: 100, state: SoldierState.IDLE, stateDuration: 0, type: SquadType.STRIKE,
                                    path: [], targetId: null, facing: Math.random() * 6.28, lastShotTime: 0, ammo: 30, stuckFrameCount: 0, respawnTimer: 0, lastPosition: {x:0, y:0}, lastPositionTime: Date.now(), isVisibleToPlayer: true, specialCooldown: 0, suppression: 0, reloading: false, reloadTimer: 0, clipAmmo: CLIP_SIZE, muzzleFlashTime: 0
                                });
                            }
                            newSquads.push({
                                id: squadId, team: v.team, type: SquadType.STRIKE, memberIds: soldierIds, knownEnemies: [], orders: null, patrolTarget: null, color: v.team === Team.BLUE ? '#3b82f6' : '#f97316', lastBackupRequestTime: 0
                            });
                        }
                        v.state = VehicleState.OUTBOUND; v.targetPos = { x: -10, y: map.height / 2 };
                    }
                } else if (v.state === VehicleState.OUTBOUND) {
                    v.position.x += Math.cos(v.rotation) * HELI_SPEED; v.position.y += Math.sin(v.rotation) * HELI_SPEED;
                    if (dist < 2) keep = false;
                }
            }
        }
        
        if (v.hp <= 0 && v.type !== VehicleType.MISSILE && v.state !== VehicleState.WRECKED) {
            newExplosions.push(spawnExplosion(v.position, 3.0, 150, v.team, 'DEATH'));
            if (v.type === VehicleType.JEEP) {
                // Jeep logic handled above
            } else if (v.type === VehicleType.TANK) {
                 const gx = Math.floor(v.position.x), gy = Math.floor(v.position.y);
                 if (gx >= 0 && gx < map.width && gy >= 0 && gy < map.height) { map.grid[gy][gx].isCover = true; map.grid[gy][gx].isWall = false; map.grid[gy][gx].isVehicleWreck = true; map.grid[gy][gx].cost = 5; }
                 v.state = VehicleState.WRECKED; v.hp = 0;
            } else {
                 keep = false;
            }
        }

        if (keep) activeVehicles.push(v);
    });
    return { vehicles: activeVehicles, newSoldiers, newSquads, newExplosions };
};
