
import { Soldier, Position, Squad, GameMap, Flag, SpawnZone, GameConfig, Vehicle, SoldierState, SquadType, Projectile, ProjectileType, VehicleType, VehicleState } from "../../types";
import { distance, findNearestValidPosition, isInCone } from "./utils";
import { SNIPER_RANGE, SNIPER_FOV, MORTAR_COOLDOWN, MORTAR_DAMAGE, MORTAR_SPEED, MINE_COOLDOWN, ATTACK_RANGE, FIRE_RATE, SNIPER_FIRE_RATE, SNIPER_DAMAGE, DAMAGE, CLIP_SIZE, RELOAD_TIME, PROJECTILE_SPREAD, ACCURACY_PENALTY_SUPPRESSED, PROJECTILE_SPEED, SEPARATION_RADIUS, MOVEMENT_SPEED, MOVEMENT_PENALTY_SUPPRESSED, SEPARATION_FORCE, SOLDIER_RADIUS, SUPPRESSION_DECAY, SUPPRESSION_PER_SHOT, FIELD_OF_VIEW } from "../../constants";
import { findPath, hasLineOfSight, checkCircleCollision } from "./pathfinding";
import { findSafeSpawn } from "./maps";
import { Mine } from "../../types";
import { getFormationOffset, updateDefenderAI, updateMortarAI, updateSniperAI, updateStrikeAI } from "./soldierBehaviors";

export const updateSoldierAI = (soldier: Soldier, map: GameMap, nearbyEntities: Soldier[], squad: Squad, flags: Flag[], spawnZones: SpawnZone[], time: number, config: GameConfig, vehicles: Vehicle[]): { soldier: Soldier, projectile?: Projectile, newMine?: Mine } => {
    let updatedSoldier = { ...soldier };
    let newProjectile: Projectile | undefined = undefined;
    let newMine: Mine | undefined = undefined;
    
    if (updatedSoldier.state === SoldierState.DEAD) return { soldier: updatedSoldier };
    
    if (updatedSoldier.specialCooldown > 0) updatedSoldier.specialCooldown--;
    if (updatedSoldier.suppression > 0) updatedSoldier.suppression = Math.max(0, updatedSoldier.suppression - SUPPRESSION_DECAY);
    if (updatedSoldier.muzzleFlashTime > 0) updatedSoldier.muzzleFlashTime--;

    if (updatedSoldier.reloading) {
        updatedSoldier.reloadTimer--;
        if (updatedSoldier.reloadTimer <= 0) {
            updatedSoldier.reloading = false;
            updatedSoldier.clipAmmo = CLIP_SIZE;
        }
        if (updatedSoldier.state === SoldierState.ATTACKING) updatedSoldier.state = SoldierState.IDLE;
    }

    if (time - updatedSoldier.lastPositionTime > 60) {
        const dist = distance(updatedSoldier.position, updatedSoldier.lastPosition);
        if ((updatedSoldier.state === SoldierState.MOVING || updatedSoldier.state === SoldierState.ATTACKING) && dist < 0.5) {
             updatedSoldier.path = []; updatedSoldier.state = SoldierState.IDLE; updatedSoldier.stuckFrameCount = 0;
             updatedSoldier.position = findNearestValidPosition({x: updatedSoldier.position.x + (Math.random()-0.5), y: updatedSoldier.position.y + (Math.random()-0.5)}, map);
        }
        updatedSoldier.lastPosition = { ...updatedSoldier.position }; updatedSoldier.lastPositionTime = time;
    }

    const idHash = soldier.id.charCodeAt(soldier.id.length-1);
    const shouldThink = (time + idHash) % config.aiTickRate === 0 || (updatedSoldier.state === SoldierState.ATTACKING && (time + idHash) % 5 === 0);
    
    const enemies = nearbyEntities.filter(s => s.team !== soldier.team && s.hp > 0);
    const allies = nearbyEntities.filter(s => s.team === soldier.team && s.hp > 0 && s.id !== soldier.id);
    
    const enemyVehicles = vehicles.filter(v => v.team !== soldier.team && v.hp > 0 && v.state !== VehicleState.WRECKED && v.type !== VehicleType.UAV && v.type !== VehicleType.CUAV && v.type !== VehicleType.MISSILE);

    let nearestEnemy: {id: string, position: Position, type: 'soldier'|'vehicle'} | undefined;

    if (shouldThink) {
        const visibleTargets: {id: string, position: Position, type: 'soldier'|'vehicle', dist: number}[] = [];
        const visionRange = soldier.type === SquadType.SNIPER ? SNIPER_RANGE : config.visionRange;
        const fov = soldier.type === SquadType.SNIPER ? SNIPER_FOV : FIELD_OF_VIEW;

        enemies.forEach(e => {
            const d = distance(updatedSoldier.position, e.position);
            if (d <= visionRange) {
                if (isInCone(updatedSoldier.position, e.position, updatedSoldier.facing, fov)) {
                     if (hasLineOfSight(updatedSoldier.position, e.position, map)) visibleTargets.push({id: e.id, position: e.position, type: 'soldier', dist: d});
                }
            }
        });
        enemyVehicles.forEach(v => {
            const d = distance(updatedSoldier.position, v.position);
             if (d <= visionRange) {
                if (isInCone(updatedSoldier.position, v.position, updatedSoldier.facing, fov)) {
                     if (hasLineOfSight(updatedSoldier.position, v.position, map)) visibleTargets.push({id: v.id, position: v.position, type: 'vehicle', dist: d});
                }
            }
        });
        visibleTargets.sort((a,b) => a.dist - b.dist);
        nearestEnemy = visibleTargets[0];
    }

    let desiredState = updatedSoldier.state;
    let targetPos: Position | null = null;
    let explicitMove = false;

    if (shouldThink) {
        const carriedFlag = flags.find(f => f.carrierId === soldier.id);
        if (carriedFlag) {
            const homeZone = spawnZones.find(z => z.team === soldier.team);
            if (homeZone) { targetPos = { x: homeZone.x + homeZone.w/2, y: homeZone.y + homeZone.h/2 }; }
        } else if (squad.orders) {
            const d = distance(updatedSoldier.position, squad.orders);
            if (d > 1.5) { 
                 targetPos = squad.orders;
            } else {
                desiredState = SoldierState.IDLE;
            }
        } else {
             if (!targetPos && !nearestEnemy) {
                 const enemyFlag = flags.find(f => f.team !== soldier.team);
                 if (enemyFlag) targetPos = enemyFlag.position;
             }
        }

        if (soldier.type === SquadType.SNIPER) {
            const res = updateSniperAI(updatedSoldier, nearestEnemy, squad, map, time);
            desiredState = res.desiredState;
            if (res.explicitMove && res.finalTarget) { targetPos = res.finalTarget; explicitMove = true; }
        } else if (soldier.type === SquadType.MORTAR) {
            const res = updateMortarAI(updatedSoldier, squad, map, enemies);
            desiredState = res.desiredState;
            if (res.explicitMove && res.finalTarget) { targetPos = res.finalTarget; explicitMove = true; }
            if (res.fireMortar && res.mortarTarget && !updatedSoldier.reloading) {
                 updatedSoldier.specialCooldown = MORTAR_COOLDOWN;
                 const spawnPos = findSafeSpawn(map, res.mortarTarget.x, res.mortarTarget.y, 2);
                 const distToTarget = distance(updatedSoldier.position, spawnPos);
                 
                 newProjectile = {
                    id: `mortar-${soldier.id}-${Date.now()}`, type: ProjectileType.MORTAR_SHELL,
                    x: updatedSoldier.position.x, y: updatedSoldier.position.y,
                    vx: 0, vy: 0, 
                    ownerTeam: soldier.team, damage: MORTAR_DAMAGE,
                    targetPos: spawnPos,
                    startPos: { ...updatedSoldier.position },
                    progress: 0,
                    duration: distToTarget / (MORTAR_SPEED * 0.8), 
                    arcHeight: 0
                 };
            }
        } else if (soldier.type === SquadType.DEFENDER) {
            const res = updateDefenderAI(updatedSoldier, nearestEnemy, squad, map);
            desiredState = res.desiredState;
            if (res.explicitMove && res.finalTarget) { targetPos = res.finalTarget; explicitMove = true; }
            if (res.placeMine) {
                 updatedSoldier.specialCooldown = MINE_COOLDOWN;
                 newMine = { id: `mine-${soldier.id}-${Date.now()}`, team: soldier.team, position: { ...soldier.position }, active: true };
            }
        } else {
            const res = updateStrikeAI(updatedSoldier, targetPos, nearestEnemy, squad, flags, map);
            desiredState = res.desiredState;
            explicitMove = res.explicitMove;
            if (res.finalTarget) targetPos = res.finalTarget;
        }

        if (targetPos && explicitMove && soldier.type !== SquadType.SNIPER) { 
             const distToTarget = distance(soldier.position, targetPos);
             if (distToTarget > 6.0) {
                 const offset = getFormationOffset(soldier.id, squad.memberIds.length);
                 const formationTarget = { x: targetPos.x + offset.x, y: targetPos.y + offset.y };
                 if (findNearestValidPosition(formationTarget, map)) targetPos = formationTarget;
             }
        }

        if (updatedSoldier.state !== desiredState) {
            updatedSoldier.state = desiredState;
            updatedSoldier.stateDuration = 0;
            if (desiredState !== SoldierState.MOVING) updatedSoldier.path = [];
        } else updatedSoldier.stateDuration++;
        
        updatedSoldier.targetId = nearestEnemy ? nearestEnemy.id : null;
    }

    if (updatedSoldier.state === SoldierState.ATTACKING && !updatedSoldier.reloading) {
        let aimPos: Position | null = null;
        if (updatedSoldier.targetId) {
             const e = enemies.find(x => x.id === updatedSoldier.targetId);
             if (e) aimPos = e.position;
             else { const v = enemyVehicles.find(x => x.id === updatedSoldier.targetId); if(v) aimPos = v.position; }
        }
        
        if (aimPos) {
            const dx = aimPos.x - updatedSoldier.position.x;
            const dy = aimPos.y - updatedSoldier.position.y;
            updatedSoldier.facing = Math.atan2(dy, dx);
            const dist = distance(updatedSoldier.position, aimPos);
            
            const range = soldier.type === SquadType.SNIPER ? SNIPER_RANGE : ATTACK_RANGE;
            const rate = soldier.type === SquadType.SNIPER ? SNIPER_FIRE_RATE : FIRE_RATE;
            const dmg = soldier.type === SquadType.SNIPER ? SNIPER_DAMAGE : DAMAGE;

            if (dist <= range && Date.now() - updatedSoldier.lastShotTime > rate) {
                if (hasLineOfSight(updatedSoldier.position, aimPos, map)) {
                    updatedSoldier.lastShotTime = Date.now();
                    updatedSoldier.muzzleFlashTime = 3;

                    updatedSoldier.clipAmmo--;
                    if (updatedSoldier.clipAmmo <= 0) {
                        updatedSoldier.reloading = true;
                        updatedSoldier.reloadTimer = RELOAD_TIME;
                        updatedSoldier.state = SoldierState.IDLE;
                    } else {
                        let spread = (soldier.type === SquadType.SNIPER ? 0.01 : PROJECTILE_SPREAD);
                        if (updatedSoldier.suppression > 50) spread += ACCURACY_PENALTY_SUPPRESSED;
                        
                        const angle = updatedSoldier.facing + (Math.random() - 0.5) * spread;
                        
                        newProjectile = {
                            id: `${soldier.id}-${Date.now()}`, type: ProjectileType.BULLET,
                            x: updatedSoldier.position.x + Math.cos(angle)*0.5, y: updatedSoldier.position.y + Math.sin(angle)*0.5,
                            vx: Math.cos(angle) * PROJECTILE_SPEED * (soldier.type === SquadType.SNIPER ? 2 : 1),
                            vy: Math.sin(angle) * PROJECTILE_SPEED * (soldier.type === SquadType.SNIPER ? 2 : 1),
                            ownerTeam: soldier.team, damage: dmg
                        };
                    }
                }
            }
            if (dist > range * 0.9) { updatedSoldier.state = SoldierState.MOVING; } 
        } else updatedSoldier.state = SoldierState.MOVING;
    }
    else if (updatedSoldier.state === SoldierState.MOVING) {
        if (targetPos && (shouldThink || updatedSoldier.stuckFrameCount > 20)) {
             const tx = Math.floor(targetPos.x), ty = Math.floor(targetPos.y);
             const pathEnd = updatedSoldier.path.length > 0 ? updatedSoldier.path[updatedSoldier.path.length-1] : null;
             
             if (updatedSoldier.path.length === 0 || !pathEnd || Math.abs(pathEnd.x - tx) > 1 || Math.abs(pathEnd.y - ty) > 1 || updatedSoldier.stuckFrameCount > 20) {
                 let dangerZones: Position[] = [];
                 if (soldier.type === SquadType.STRIKE && !squad.orders) {
                     dangerZones = squad.knownEnemies;
                 }

                 updatedSoldier.path = findPath({x: Math.round(updatedSoldier.position.x), y: Math.round(updatedSoldier.position.y)}, {x: tx, y: ty}, map, true, false, dangerZones);
                 updatedSoldier.stuckFrameCount = 0; 
             }
        }
        if (updatedSoldier.path.length > 0) {
            const nextNode = updatedSoldier.path[0];
            const dx = (nextNode.x + 0.5) - updatedSoldier.position.x, dy = (nextNode.y + 0.5) - updatedSoldier.position.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            
            if (dist < 0.2) {
                 updatedSoldier.position.x = nextNode.x + 0.5;
                 updatedSoldier.position.y = nextNode.y + 0.5;
                 updatedSoldier.path.shift();
            } else {
                let sepX = 0, sepY = 0;
                allies.forEach(ally => {
                    const d = distance(updatedSoldier.position, ally.position);
                    if (d < SEPARATION_RADIUS && d > 0.1) {
                        const push = (SEPARATION_RADIUS - d) / SEPARATION_RADIUS;
                        sepX += (updatedSoldier.position.x - ally.position.x) / d * push;
                        sepY += (updatedSoldier.position.y - ally.position.y) / d * push;
                    }
                });
                
                let speed = MOVEMENT_SPEED;
                if (updatedSoldier.suppression > 50) speed *= MOVEMENT_PENALTY_SUPPRESSED;

                const moveVx = (dx / dist) * speed, moveVy = (dy / dist) * speed;
                updatedSoldier.facing = Math.atan2(dy, dx);
                const nextPosX = updatedSoldier.position.x + moveVx + (sepX * SEPARATION_FORCE);
                const nextPosY = updatedSoldier.position.y + moveVy + (sepY * SEPARATION_FORCE);
                if (!checkCircleCollision({x: nextPosX, y: updatedSoldier.position.y}, SOLDIER_RADIUS, map)) updatedSoldier.position.x = nextPosX; else updatedSoldier.stuckFrameCount++;
                if (!checkCircleCollision({x: updatedSoldier.position.x, y: nextPosY}, SOLDIER_RADIUS, map)) updatedSoldier.position.y = nextPosY; else updatedSoldier.stuckFrameCount++;
            }
        } else updatedSoldier.state = SoldierState.IDLE;
    }

    return { soldier: updatedSoldier, projectile: newProjectile, newMine };
};
