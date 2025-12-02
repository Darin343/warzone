
import { Soldier, Position, Squad, GameMap, Flag, SoldierState, SquadType, Projectile, ProjectileType, Team } from "../../types";
import { distance, findNearestValidPosition } from "./utils";
import { SNIPER_RANGE, SNIPER_FOV, MORTAR_RANGE_MAX, MORTAR_RANGE_MIN, MORTAR_COOLDOWN, MORTAR_DAMAGE, MORTAR_SPEED, MINE_COOLDOWN, SNIPER_FIRE_RATE, SNIPER_DAMAGE, FIRE_RATE, DAMAGE, ATTACK_RANGE } from "../../constants";
import { hasLineOfSight } from "./pathfinding";
import { findSafeSpawn } from "./mapBuilders";
import { Mine } from "../../types";

export const getFormationOffset = (soldierId: string, squadSize: number): {x: number, y: number} => {
    const idNum = parseInt(soldierId.split('-').pop() || '0');
    const col = idNum % 3;
    const row = Math.floor(idNum / 3);
    return { x: (col - 1) * 2.5, y: (row - 1) * 2.5 }; 
};

export const updateStrikeAI = (soldier: Soldier, targetPos: Position | null, nearestEnemy: any, squad: Squad, flags: Flag[], map: GameMap) => {
    let desiredState = soldier.state;
    let explicitMove = false;
    let finalTarget = targetPos;

    const carriedFlag = flags.find(f => f.carrierId === soldier.id);
    
    if (carriedFlag) {
        desiredState = SoldierState.MOVING;
        explicitMove = true;
    } 
    else {
        if (nearestEnemy) {
            desiredState = SoldierState.ATTACKING;
        } else if (targetPos) {
            desiredState = SoldierState.MOVING;
            explicitMove = true;
        } else {
             desiredState = SoldierState.IDLE;
        }
    }

    return { desiredState, explicitMove, finalTarget };
};

export const updateSniperAI = (soldier: Soldier, nearestEnemy: any, squad: Squad, map: GameMap, time: number) => {
    let desiredState = soldier.state;
    let explicitMove = false;
    let finalTarget = squad.patrolTarget || soldier.position;

    if (nearestEnemy && distance(soldier.position, nearestEnemy.position) < SNIPER_RANGE) {
         desiredState = SoldierState.ATTACKING;
    } else {
         if (squad.patrolTarget && distance(soldier.position, squad.patrolTarget) > 2.0) {
             desiredState = SoldierState.MOVING;
             finalTarget = squad.patrolTarget;
             explicitMove = true;
         } else {
             desiredState = SoldierState.IDLE;
             if (time % 120 === 0) {
                 let bestAngle = soldier.facing;
                 let maxDist = 0;
                 for(let i=0; i<8; i++) {
                     const ang = (Math.PI * 2 / 8) * i;
                     let d = 0;
                     let tx = soldier.position.x, ty = soldier.position.y;
                     while(d < 40) {
                         tx += Math.cos(ang); ty += Math.sin(ang);
                         if (tx<0||tx>=map.width||ty<0||ty>=map.height||map.grid[Math.floor(ty)][Math.floor(tx)].isWall||map.grid[Math.floor(ty)][Math.floor(tx)].isVoid) break;
                         d++;
                     }
                     if (d > maxDist) { maxDist = d; bestAngle = ang; }
                 }
                 soldier.facing = bestAngle;
             }
         }
    }
    return { desiredState, explicitMove, finalTarget };
};

export const updateMortarAI = (soldier: Soldier, squad: Squad, map: GameMap, enemies: Soldier[]) => {
    let desiredState = soldier.state;
    let explicitMove = false;
    let finalTarget = squad.patrolTarget || soldier.position;
    let fireMortar = false;
    let mortarTarget: Position | null = null;

    const knownTargets = squad.knownEnemies.filter(e => {
        const d = distance(soldier.position, e);
        return d < MORTAR_RANGE_MAX;
    });

    const nearbyThreat = enemies.find(e => distance(soldier.position, e.position) < 15);
    
    if (nearbyThreat) {
        desiredState = SoldierState.ATTACKING; 
    } else {
        if (knownTargets.length > 0) {
            const validTargets = knownTargets.filter(e => {
                const d = distance(soldier.position, e);
                return d > MORTAR_RANGE_MIN;
            });

            if (validTargets.length > 0 && soldier.specialCooldown <= 0) {
                 fireMortar = true;
                 mortarTarget = validTargets[Math.floor(Math.random() * validTargets.length)];
                 desiredState = SoldierState.IDLE;
            } else {
                desiredState = SoldierState.IDLE;
            }
        } else {
            if (squad.patrolTarget && distance(soldier.position, squad.patrolTarget) > 2.0) {
                 desiredState = SoldierState.MOVING;
                 finalTarget = squad.patrolTarget;
                 explicitMove = true;
            } else {
                 desiredState = SoldierState.IDLE;
            }
        }
    }

    return { desiredState, explicitMove, finalTarget, fireMortar, mortarTarget };
};

export const updateDefenderAI = (soldier: Soldier, nearestEnemy: any, squad: Squad, map: GameMap) => {
    let desiredState = soldier.state;
    let explicitMove = false;
    let finalTarget = squad.patrolTarget || soldier.position;
    let placeMine = false;

    if (nearestEnemy) {
        desiredState = SoldierState.ATTACKING;
    } else {
        if (squad.patrolTarget && distance(soldier.position, squad.patrolTarget) > 2.0) {
             desiredState = SoldierState.MOVING;
             finalTarget = squad.patrolTarget;
             explicitMove = true;
         } else {
             desiredState = SoldierState.IDLE;
             const onRoad = map.grid[Math.floor(soldier.position.y)][Math.floor(soldier.position.x)]?.isRoad;
             
             if (soldier.specialCooldown <= 0) {
                 if (onRoad && Math.random() < 0.2) placeMine = true;
                 else if (Math.random() < 0.02) placeMine = true;
             }
        }
    }
    return { desiredState, explicitMove, finalTarget, placeMine };
};
